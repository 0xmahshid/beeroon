-- Public rows remain the published version while the owner and moderators
-- review a private copy. Request keys survive later revisions without retaining drafts.
create table if not exists public.business_edit_reviews (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  version integer not null check (version > 0),
  base_listing_version integer not null check (base_listing_version > 0),
  base_published_at timestamptz not null,
  status text not null check (status in ('pending', 'rejected', 'approved')),
  draft_business jsonb,
  draft_online_shop jsonb,
  rejection_reason text check (char_length(rejection_reason) <= 600),
  submitted_at timestamptz not null default now(),
  decided_at timestamptz,
  check ((status = 'approved' and draft_business is null and draft_online_shop is null)
    or (status <> 'approved' and coalesce(jsonb_typeof(draft_business), '') = 'object')),
  check (draft_online_shop is null or jsonb_typeof(draft_online_shop) = 'object'),
  check ((status = 'pending') = (decided_at is null))
);
create index if not exists business_edit_reviews_owner_idx on public.business_edit_reviews(owner_id, business_id);
create index if not exists business_edit_reviews_pending_idx on public.business_edit_reviews(submitted_at, business_id)
  where status = 'pending';

create table if not exists public.business_edit_requests (
  owner_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  business_id uuid not null references public.businesses(id) on delete cascade,
  version integer not null check (version > 0),
  primary key (owner_id, request_id)
);
create index if not exists business_edit_requests_business_idx on public.business_edit_requests(business_id);

alter table public.business_edit_reviews enable row level security;
alter table public.business_edit_requests enable row level security;
revoke all on public.business_edit_reviews, public.business_edit_requests from public, anon, authenticated, service_role;
grant select on public.business_edit_reviews to authenticated, service_role;
drop policy if exists "owner or admin can read business edit" on public.business_edit_reviews;
create policy "owner or admin can read business edit" on public.business_edit_reviews for select to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_admin()));

-- Only the service RPCs may create or change directory rows through the API.
-- Leave administrator removal and report review privileges intact.
drop policy if exists "admin insert businesses" on public.businesses;
drop policy if exists "admin update businesses" on public.businesses;
drop policy if exists "admin insert online shop details" on public.online_shop_details;
drop policy if exists "admin update online shop details" on public.online_shop_details;
drop policy if exists "admin delete online shop details" on public.online_shop_details;
revoke insert, update on public.businesses, public.online_shop_details from public, anon, authenticated, service_role;
revoke delete on public.online_shop_details from public, anon, authenticated, service_role;

create or replace function public.require_directory_write_rpc()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated', 'service_role') then
    raise exception using errcode = '42501', message = 'moderated-write-required';
  end if;
  return new;
end;
$$;
revoke all on function public.require_directory_write_rpc() from public, anon, authenticated, service_role;
drop trigger if exists require_directory_write_rpc on public.businesses;
create trigger require_directory_write_rpc before insert or update on public.businesses
  for each row execute function public.require_directory_write_rpc();
drop trigger if exists require_directory_write_rpc on public.online_shop_details;
create trigger require_directory_write_rpc before insert or update on public.online_shop_details
  for each row execute function public.require_directory_write_rpc();

revoke execute on function public.set_owned_business_phone_visibility(uuid, boolean),
  public.set_owned_business_installments(uuid, text[]), public.set_owned_business_offerings(uuid, text[])
  from public, anon, authenticated, service_role;

create or replace function public.business_edit_image_available(p_owner_id uuid, p_candidate text, p_published text)
returns boolean language sql stable set search_path = ''
as $$
  select p_candidate is null or p_candidate is not distinct from p_published or (
    p_candidate ~ ('^/api/business-image/' || p_owner_id::text || '/[a-f0-9-]{36}\.(jpg|png|webp)$')
    and exists (select 1 from storage.objects o where o.bucket_id = 'member-business-images'
      and '/api/business-image/' || o.name = p_candidate)
  );
$$;
revoke all on function public.business_edit_image_available(uuid, text, text) from public, anon, authenticated, service_role;

create or replace function public.submit_owned_business_edit(
  p_owner_id uuid, p_business_id uuid, p_business jsonb, p_shop jsonb,
  p_request_id uuid, p_published_at timestamptz default null
) returns table(business_id uuid, version integer, is_new boolean)
language plpgsql security definer set search_path = ''
as $$
declare
  published public.businesses%rowtype;
  edited public.businesses%rowtype;
  shop public.online_shop_details%rowtype;
  previous_request public.business_edit_requests%rowtype;
  latest public.business_edit_reviews%rowtype;
  next_version integer;
  listing_version integer;
  published_at timestamptz;
  show_phone boolean;
  previous_image text;
  draft jsonb;
  shop_draft jsonb;
begin
  perform 1 from auth.users u where u.id = p_owner_id and u.deleted_at is null
    and (u.banned_until is null or u.banned_until <= now()) for share;
  if not found then raise exception using errcode = '42501', message = 'not-authenticated'; end if;
  if p_request_id is null or p_business_id is null then
    raise exception using errcode = '22023', message = 'invalid-input';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_owner_id::text, 0));
  select r.* into previous_request from public.business_edit_requests r
    where r.owner_id = p_owner_id and r.request_id = p_request_id;
  if found then
    if previous_request.business_id <> p_business_id then
      raise exception using errcode = '22023', message = 'invalid-input';
    end if;
    return query select p_business_id, previous_request.version, false;
    return;
  end if;

  select b.* into published from public.businesses b join public.business_reviews r on r.business_id = b.id
    where b.id = p_business_id and b.status = 'approved' and r.owner_id = p_owner_id for update of b;
  if not found then raise exception using errcode = '22023', message = 'edit-unavailable'; end if;
  select r.version into listing_version from public.business_reviews r where r.business_id = p_business_id;
  published_at := coalesce(published.updated_at, published.created_at);

  select e.* into latest from public.business_edit_reviews e where e.business_id = p_business_id;
  if latest.status = 'pending' then raise exception using errcode = '22023', message = 'edit-pending'; end if;
  if p_published_at is not null and p_published_at is distinct from published_at then
    raise exception using errcode = '22023', message = 'edit-stale';
  end if;

  -- The authenticated server already validated form fields. Recheck the
  -- listing type, catalogue references, image ownership and constrained choices.
  if coalesce(jsonb_typeof(p_business), '') <> 'object' or pg_column_size(p_business) > 16000
    or (p_business ? 'show_phone' and jsonb_typeof(p_business->'show_phone') <> 'boolean')
    or (p_business ? 'social_links' and jsonb_typeof(p_business->'social_links') <> 'object')
    or (published.business_type = 'physical' and p_shop is not null)
    or (published.business_type = 'online_shop' and (coalesce(jsonb_typeof(p_shop), '') <> 'object'
          or pg_column_size(p_shop) > 4000))
  then raise exception using errcode = '22023', message = 'invalid-input'; end if;

  edited := jsonb_populate_record(null::public.businesses, p_business);
  edited.social_links := coalesce(edited.social_links, '{}'::jsonb);
  previous_image := coalesce(published.image_url, published.social_links->>'_image_url');
  if not p_business ? 'image_url' then edited.image_url := previous_image; end if;
  if not p_business ? 'description' then edited.description := published.description; end if;
  edited.installment_methods := public.normalize_installment_methods(coalesce(edited.installment_methods, published.installment_methods));
  edited.offerings := public.validate_business_offerings(coalesce(edited.offerings, published.offerings));
  show_phone := coalesce((p_business->>'show_phone')::boolean, published.phone is not null);

  if coalesce(char_length(edited.name), 0) not between 2 and 120
    or coalesce(edited.phone, '') !~ '^[0-9]{8,15}$'
    or not exists (select 1 from public.cities c where c.id = edited.city_id and c.active)
    or not exists (select 1 from public.categories c where c.id = edited.category_id
      and (published.business_type <> 'online_shop' or c.slug = 'online-shops'))
    or (edited.subcategory_id is not null and not exists (
      select 1 from public.subcategories s where s.id = edited.subcategory_id and s.category_id = edited.category_id))
    or (published.business_type = 'physical' and coalesce(char_length(edited.address), 0) < 4)
    or not public.business_edit_image_available(p_owner_id, edited.image_url, previous_image)
  then raise exception using errcode = '22023', message = 'invalid-input'; end if;

  if p_shop is not null then
    shop := jsonb_populate_record(null::public.online_shop_details, p_shop);
    if (edited.website_url is null and edited.social_links = '{}'::jsonb)
      or coalesce(shop.sales_type, '') not in ('retail', 'wholesale', 'both')
      or coalesce(char_length(shop.shipping_area), 0) not between 2 and 180
      or coalesce(char_length(shop.specialty_category), 0) not between 2 and 120
      or coalesce(cardinality(shop.shipping_methods), 0) not between 1 and 5
      or coalesce(cardinality(shop.payment_methods), 0) not between 1 and 4
      or exists (select 1 from unnest(shop.shipping_methods) m where m is null or m not in ('courier', 'post', 'tipax', 'pickup', 'other'))
      or exists (select 1 from unnest(shop.payment_methods) m where m is null or m not in ('gateway', 'card', 'cod', 'wallet'))
    then raise exception using errcode = '22023', message = 'invalid-input'; end if;
    shop_draft := jsonb_build_object('sales_type', shop.sales_type, 'shipping_area', shop.shipping_area,
      'shipping_methods', shop.shipping_methods, 'payment_methods', shop.payment_methods,
      'specialty_category', shop.specialty_category);
  end if;

  draft := jsonb_build_object('name', edited.name, 'city_id', edited.city_id, 'category_id', edited.category_id,
    'subcategory_id', edited.subcategory_id, 'address', edited.address, 'phone', edited.phone, 'show_phone', show_phone,
    'hours', edited.hours, 'neshan', edited.neshan, 'website_url', edited.website_url, 'short_description', edited.short_description,
    'description', edited.description, 'image_url', edited.image_url, 'social_links', edited.social_links,
    'installment_methods', edited.installment_methods, 'offerings', edited.offerings);
  next_version := coalesce(latest.version, 0) + 1;
  insert into public.business_edit_reviews
    (business_id, owner_id, version, base_listing_version, base_published_at, status, draft_business, draft_online_shop)
    values (p_business_id, p_owner_id, next_version, listing_version, published_at, 'pending', draft, shop_draft)
    on conflict on constraint business_edit_reviews_pkey do update set owner_id = excluded.owner_id,
      version = excluded.version, base_listing_version = excluded.base_listing_version,
      base_published_at = excluded.base_published_at, status = 'pending',
      draft_business = excluded.draft_business, draft_online_shop = excluded.draft_online_shop,
      rejection_reason = null, submitted_at = now(), decided_at = null;
  insert into public.business_edit_requests (owner_id, request_id, business_id, version)
    values (p_owner_id, p_request_id, p_business_id, next_version);
  return query select p_business_id, next_version, true;
end;
$$;

-- Keep the existing RPC and callback versions for initial registrations.
create or replace function public.review_business(
  p_business_id uuid, p_version integer, p_status text, p_rejection_reason text default null
) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_status text;
  v_version integer;
  v_owner_id uuid;
  v_owner_active boolean := false;
begin
  if p_status is null or p_status not in ('approved', 'rejected') or coalesce(p_version, 0) < 1 then
    raise exception using errcode = '22023', message = 'invalid-review';
  end if;
  if p_status = 'approved' then
    select r.owner_id into v_owner_id from public.business_reviews r where r.business_id = p_business_id;
    perform 1 from auth.users u where u.id = v_owner_id and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= now()) for share;
    v_owner_active := found;
  end if;
  select b.status into v_status from public.businesses b where b.id = p_business_id for update;
  if not found then return 'missing'; end if;
  select r.version into v_version from public.business_reviews r where r.business_id = p_business_id;
  if coalesce(v_version, 1) <> p_version then return 'stale'; end if;
  if v_status <> 'pending' then return 'already_' || v_status; end if;
  if p_status = 'approved' and (not v_owner_active or not exists (
    select 1 from public.business_reviews r where r.business_id = p_business_id and r.owner_id = v_owner_id
  )) then return 'owner_required'; end if;
  if p_status = 'rejected' and nullif(btrim(p_rejection_reason), '') is not null then
    insert into public.business_reviews (business_id, rejection_reason)
      values (p_business_id, left(btrim(p_rejection_reason), 600))
      on conflict on constraint business_reviews_pkey do update set rejection_reason = excluded.rejection_reason;
  end if;
  update public.businesses set status = p_status where id = p_business_id;
  return p_status;
end;
$$;

create or replace function public.review_business_edit(
  p_business_id uuid, p_version integer, p_status text, p_rejection_reason text default null
) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_owner_id uuid;
  v_owner_active boolean := false;
  published public.businesses%rowtype;
  revision public.business_edit_reviews%rowtype;
  edited public.businesses%rowtype;
  shop public.online_shop_details%rowtype;
  same_location boolean;
  notice text;
begin
  if p_status is null or p_status not in ('approved', 'rejected') or coalesce(p_version, 0) < 1 then
    raise exception using errcode = '22023', message = 'invalid-review';
  end if;
  select e.owner_id into v_owner_id from public.business_edit_reviews e where e.business_id = p_business_id;
  if not found then return 'missing'; end if;
  if p_status = 'approved' then
    perform 1 from auth.users u where u.id = v_owner_id and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= now()) for share;
    v_owner_active := found;
  end if;
  select b.* into published from public.businesses b where b.id = p_business_id for update;
  if not found then return 'missing'; end if;
  select e.* into revision from public.business_edit_reviews e where e.business_id = p_business_id;
  if revision.version is distinct from p_version then return 'stale'; end if;
  if revision.status <> 'pending' then return 'already_' || revision.status; end if;
  if (p_status = 'approved' and not v_owner_active) or revision.owner_id is distinct from v_owner_id or not exists (
    select 1 from public.business_reviews r where r.business_id = p_business_id and r.owner_id = v_owner_id
  ) then return 'owner_required'; end if;

  if p_status = 'rejected' then
    notice := coalesce(left(nullif(btrim(p_rejection_reason), ''), 600),
      'تغییرات تأیید نشد. اطلاعات را بازبینی کن و دوباره برای بررسی بفرست.');
    update public.business_edit_reviews set status = 'rejected', rejection_reason = notice, decided_at = now()
      where business_id = p_business_id;
    return 'rejected';
  end if;

  edited := jsonb_populate_record(null::public.businesses, revision.draft_business);
  if published.status <> 'approved' or revision.base_published_at is distinct from coalesce(published.updated_at, published.created_at)
    or not exists (select 1 from public.business_reviews r
      where r.business_id = p_business_id and r.version = revision.base_listing_version)
    or not public.business_edit_image_available(v_owner_id, edited.image_url, coalesce(published.image_url, published.social_links->>'_image_url'))
    or not exists (select 1 from public.cities c where c.id = edited.city_id and c.active)
    or not exists (select 1 from public.categories c where c.id = edited.category_id)
    or (edited.subcategory_id is not null and not exists (
      select 1 from public.subcategories s where s.id = edited.subcategory_id and s.category_id = edited.category_id))
  then
    update public.business_edit_reviews set status = 'rejected', decided_at = now(),
      rejection_reason = 'صفحه یا اطلاعات مرجع تغییر کرده. اطلاعات را بازبینی کن و دوباره برای بررسی بفرست.'
      where business_id = p_business_id;
    return 'stale';
  end if;

  same_location := edited.city_id is not distinct from published.city_id
    and edited.address is not distinct from published.address and edited.neshan is not distinct from published.neshan;
  update public.businesses b set name = edited.name, city_id = edited.city_id,
    category_id = edited.category_id, subcategory_id = edited.subcategory_id, address = edited.address,
    phone = case when (revision.draft_business->>'show_phone')::boolean then edited.phone end,
    neshan = edited.neshan, hours = edited.hours, website_url = edited.website_url,
    short_description = edited.short_description, description = edited.description, image_url = edited.image_url,
    social_links = edited.social_links, instagram = edited.social_links->>'instagram', telegram = edited.social_links->>'telegram',
    whatsapp = edited.social_links->>'whatsapp', bale = edited.social_links->>'bale',
    installment_methods = edited.installment_methods, offerings = edited.offerings,
    lat = case when same_location then b.lat end, lng = case when same_location then b.lng end,
    neighborhood_slug = case when same_location then b.neighborhood_slug end
    where b.id = p_business_id;
  update public.business_reviews r set verification_phone = edited.phone where r.business_id = p_business_id;

  if revision.draft_online_shop is not null then
    shop := jsonb_populate_record(null::public.online_shop_details, revision.draft_online_shop);
    insert into public.online_shop_details (business_id, website_url, sales_type,
      shipping_area, shipping_methods, payment_methods, specialty_category)
      values (p_business_id, edited.website_url, shop.sales_type,
        shop.shipping_area, shop.shipping_methods, shop.payment_methods, shop.specialty_category)
      on conflict on constraint online_shop_details_pkey do update set website_url = excluded.website_url,
        sales_type = excluded.sales_type, shipping_area = excluded.shipping_area, shipping_methods = excluded.shipping_methods,
        payment_methods = excluded.payment_methods, specialty_category = excluded.specialty_category, updated_at = now();
  end if;

  update public.business_edit_reviews set status = 'approved', draft_business = null, draft_online_shop = null, decided_at = now()
    where business_id = p_business_id;
  return 'approved';
end;
$$;

-- A paused profile closes any open revision, independently of the original
-- listing's subsequent resubmission and review.
create or replace function public.close_paused_business_edit()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.business_edit_reviews set status = 'rejected', decided_at = now(),
    rejection_reason = 'نمایش این صفحه متوقف شده و تغییرات در صف بررسی بسته شد.'
    where business_id = new.id and status = 'pending';
  return new;
end;
$$;
revoke all on function public.close_paused_business_edit() from public, anon, authenticated, service_role;
drop trigger if exists close_paused_business_edit on public.businesses;
create trigger close_paused_business_edit after update of status on public.businesses
  for each row when (old.status = 'approved' and new.status <> 'approved')
  execute function public.close_paused_business_edit();

revoke all on function public.submit_owned_business_edit(uuid, uuid, jsonb, jsonb, uuid, timestamptz),
  public.review_business_edit(uuid, integer, text, text), public.review_business(uuid, integer, text, text)
  from public, anon, authenticated;
grant execute on function public.submit_owned_business_edit(uuid, uuid, jsonb, jsonb, uuid, timestamptz),
  public.review_business_edit(uuid, integer, text, text), public.review_business(uuid, integer, text, text)
  to service_role;

notify pgrst, 'reload schema';
