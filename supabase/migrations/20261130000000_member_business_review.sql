-- Ownership and review metadata stay separate from publicly readable business rows.
create table if not exists public.business_reviews (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  owner_id uuid references auth.users(id) on delete set null,
  version integer not null default 1 check (version > 0),
  submission_key uuid,
  submitted_at timestamptz not null default now(),
  rejection_reason text check (char_length(rejection_reason) <= 600),
  reviewed_at timestamptz
);
create unique index if not exists business_reviews_owner_submission_idx
  on public.business_reviews(owner_id, submission_key);
create index if not exists business_reviews_owner_idx on public.business_reviews(owner_id, submitted_at desc);
create index if not exists businesses_approved_media_idx on public.businesses(image_url)
  where status = 'approved' and image_url is not null;
create index if not exists businesses_pending_review_idx on public.businesses(created_at)
  where status = 'pending';

alter table public.business_reviews enable row level security;
revoke all on public.business_reviews from public, anon, authenticated;
grant select on public.business_reviews to authenticated;
grant all on public.business_reviews to service_role;
drop policy if exists "owner or admin can read business review" on public.business_reviews;
create policy "owner or admin can read business review" on public.business_reviews
  for select to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "public read approved businesses" on public.businesses;
create policy "public read approved businesses" on public.businesses
  for select to anon, authenticated using (status = 'approved');
drop policy if exists "owner can read business" on public.businesses;
create policy "owner can read business" on public.businesses
  for select to authenticated using (exists (
    select 1 from public.business_reviews r
    where r.business_id = businesses.id and r.owner_id = (select auth.uid())
  ));

drop policy if exists "public read approved online shop details" on public.online_shop_details;
create policy "public read approved online shop details" on public.online_shop_details
  for select to anon, authenticated using (exists (
    select 1 from public.businesses b
    where b.id = online_shop_details.business_id and b.status = 'approved'
  ));
drop policy if exists "owner can read online shop details" on public.online_shop_details;
create policy "owner can read online shop details" on public.online_shop_details
  for select to authenticated using (exists (
    select 1 from public.business_reviews r
    where r.business_id = online_shop_details.business_id and r.owner_id = (select auth.uid())
  ));

drop policy if exists "public insert pending business" on public.businesses;
do $$
declare
  legacy regprocedure;
begin
  for legacy in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'submit_online_shop'
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', legacy);
  end loop;
end;
$$;

-- Separate private images from the existing public legacy bucket. Customers can
-- read only images explicitly attached to an approved business.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('member-business-images', 'member-business-images', false, 5242880,
  array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "member uploads own business image" on storage.objects;
create policy "member uploads own business image" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'member-business-images'
    and split_part(name, '/', 1) = (select auth.uid())::text
    and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}\.(jpg|png|webp)$'
  );
drop policy if exists "member or admin reads private business image" on storage.objects;
create policy "member or admin reads private business image" on storage.objects
  for select to authenticated using (
    bucket_id = 'member-business-images'
    and (split_part(name, '/', 1) = (select auth.uid())::text or (select public.is_admin()))
  );
drop policy if exists "public reads images for approved businesses" on storage.objects;
create policy "public reads images for approved businesses" on storage.objects
  for select to anon, authenticated using (
    bucket_id = 'member-business-images' and exists (
      select 1 from public.businesses b
      where b.status = 'approved' and b.image_url = '/api/business-image/' || storage.objects.name
    )
  );

-- The application authenticates the owner before this service-only call. A
-- request key makes retries of the same form submission safe.
create or replace function public.submit_owned_business(
  p_owner_id uuid, p_business jsonb, p_shop jsonb default null,
  p_retry_id uuid default null, p_request_id uuid default null
) returns table(business_id uuid, version integer, is_new boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid;
  v_version integer;
  v_kind text := case when p_shop is null then 'physical' else 'online_shop' end;
  v_name text := nullif(btrim(p_business->>'name'), '');
  v_city_id text := nullif(btrim(p_business->>'city_id'), '');
  v_category_id uuid := nullif(p_business->>'category_id', '')::uuid;
  v_subcategory_id uuid := nullif(p_business->>'subcategory_id', '')::uuid;
  v_address text := nullif(btrim(p_business->>'address'), '');
  v_phone text := nullif(btrim(p_business->>'phone'), '');
  v_hours text := nullif(btrim(p_business->>'hours'), '');
  v_neshan text := nullif(btrim(p_business->>'neshan'), '');
  v_website text := nullif(btrim(p_business->>'website_url'), '');
  v_summary text := nullif(btrim(p_business->>'short_description'), '');
  v_description text := nullif(btrim(p_business->>'description'), '');
  v_image text := nullif(btrim(p_business->>'image_url'), '');
  v_stored_image text;
  v_links jsonb := '{}'::jsonb;
  v_sales_type text := p_shop->>'sales_type';
  v_shipping_area text := nullif(btrim(p_shop->>'shipping_area'), '');
  v_specialty text := nullif(btrim(p_shop->>'specialty_category'), '');
  v_shipping_methods text[];
  v_payment_methods text[];
begin
  if p_owner_id is null or not exists (select 1 from auth.users u where u.id = p_owner_id) then
    raise exception using errcode = '42501', message = 'not-authenticated';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_owner_id::text, 0));
  if p_request_id is not null then
    select r.business_id, r.version into v_business_id, v_version
    from public.business_reviews r where r.owner_id = p_owner_id and r.submission_key = p_request_id;
    if found then
      return query select v_business_id, v_version, false;
      return;
    end if;
  end if;

  if coalesce(jsonb_typeof(p_business), '') <> 'object'
      or (p_shop is not null and jsonb_typeof(p_shop) <> 'object')
      or coalesce(char_length(v_name), 0) not between 2 and 100
      or coalesce(char_length(v_phone), 0) not between 5 and 30
      or v_phone !~ '^[+0-9۰-۹٠-٩ ()-]+$'
      or not exists (select 1 from public.cities c where c.id = v_city_id and c.active)
      or (v_kind = 'physical' and (v_address is null or v_category_id is null))
      or char_length(v_address) > 350 or char_length(v_hours) > 150
      or char_length(v_summary) > 180 or char_length(v_description) > 1200
      or (v_neshan is not null and (char_length(v_neshan) > 350 or v_neshan !~* '^https?://[^[:space:]]+$'))
      or (v_website is not null and (char_length(v_website) > 350 or v_website !~* '^https?://[^[:space:]]+$')) then
    raise exception using errcode = '22023', message = 'invalid-input';
  end if;

  if jsonb_typeof(p_business->'social_links') = 'object' then
    select coalesce(jsonb_object_agg(field, btrim(value #>> '{}')), '{}'::jsonb) into v_links
    from jsonb_each(p_business->'social_links') as links(field, value)
    where field in ('instagram', 'telegram', 'telegram_group', 'telegram_channel', 'whatsapp',
      'bale', 'eitaa', 'rubika', 'soroush', 'tiktok', 'youtube', 'linkedin', 'facebook', 'x', 'aparat')
      and jsonb_typeof(value) = 'string' and char_length(btrim(value #>> '{}')) between 1 and 350;
  end if;

  if v_kind = 'online_shop' then
    select c.id into v_category_id from public.categories c where c.slug = 'online-shops';
    if v_website is null and v_links = '{}'::jsonb then
      raise exception using errcode = '22023', message = 'invalid-input';
    end if;
    if coalesce(v_sales_type, '') not in ('retail', 'wholesale', 'both')
      or coalesce(char_length(v_shipping_area), 0) not between 1 and 350
      or coalesce(char_length(v_specialty), 0) not between 1 and 150
      or coalesce(jsonb_typeof(p_shop->'shipping_methods'), '') <> 'array'
      or coalesce(jsonb_typeof(p_shop->'payment_methods'), '') <> 'array' then
      raise exception using errcode = '22023', message = 'invalid-input';
    end if;

    select array_agg(distinct method) into v_shipping_methods
      from jsonb_array_elements_text(p_shop->'shipping_methods') as methods(method)
      where method in ('courier', 'post', 'tipax', 'pickup', 'other');
    select array_agg(distinct method) into v_payment_methods
      from jsonb_array_elements_text(p_shop->'payment_methods') as methods(method)
      where method in ('gateway', 'card', 'cod', 'wallet');
    if v_shipping_methods is null or v_payment_methods is null then
      raise exception using errcode = '22023', message = 'invalid-input';
    end if;
  end if;

  if not exists (select 1 from public.categories c where c.id = v_category_id)
    or (v_subcategory_id is not null and not exists (
      select 1 from public.subcategories s where s.id = v_subcategory_id and s.category_id = v_category_id
    )) then
    raise exception using errcode = '22023', message = 'invalid-input';
  end if;

  if p_retry_id is not null then
    select b.id, r.version + 1, b.image_url into v_business_id, v_version, v_stored_image
    from public.businesses b join public.business_reviews r on r.business_id = b.id
    where b.id = p_retry_id and r.owner_id = p_owner_id and b.status = 'rejected'
      and b.business_type = v_kind
    for update of b;
    if not found then
      raise exception using errcode = '22023', message = 'retry-unavailable';
    end if;
  end if;

  if v_image is not null and v_image is distinct from v_stored_image and (
    v_image !~ ('^/api/business-image/' || p_owner_id::text || '/[a-f0-9-]{36}\.(jpg|png|webp)$')
    or not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'member-business-images' and '/api/business-image/' || o.name = v_image
    )
  ) then
    raise exception using errcode = '22023', message = 'invalid-input';
  end if;

  if v_business_id is null then
    insert into public.businesses as b (
      name, city_id, business_type, category_id, subcategory_id, address, phone, hours, neshan, website_url,
      short_description, description, image_url, social_links, instagram, telegram, whatsapp, bale, status
    ) values (
      v_name, v_city_id, v_kind, v_category_id, v_subcategory_id, v_address, v_phone, v_hours, v_neshan, v_website,
      v_summary, v_description, v_image, v_links, v_links->>'instagram', v_links->>'telegram',
      v_links->>'whatsapp', v_links->>'bale', 'pending'
    ) returning b.id into v_business_id;
    insert into public.business_reviews as r (business_id, owner_id, submission_key)
      values (v_business_id, p_owner_id, p_request_id) returning r.version into v_version;
  else
    update public.business_reviews r
      set version = v_version, submission_key = p_request_id, submitted_at = now(), rejection_reason = null, reviewed_at = null
      where r.business_id = v_business_id;
    update public.businesses b set
      name = v_name, city_id = v_city_id, category_id = v_category_id, subcategory_id = v_subcategory_id,
      address = v_address, phone = v_phone, hours = v_hours, neshan = v_neshan, website_url = v_website,
      short_description = v_summary, description = v_description, image_url = v_image, social_links = v_links,
      instagram = v_links->>'instagram', telegram = v_links->>'telegram', whatsapp = v_links->>'whatsapp',
      bale = v_links->>'bale', status = 'pending'
      where b.id = v_business_id;
  end if;

  if v_kind = 'online_shop' then
    insert into public.online_shop_details as detail (
      business_id, website_url, sales_type, shipping_area, shipping_methods, payment_methods, specialty_category
    ) values (v_business_id, v_website, v_sales_type, v_shipping_area, v_shipping_methods, v_payment_methods, v_specialty)
    on conflict on constraint online_shop_details_pkey do update set
      website_url = excluded.website_url, sales_type = excluded.sales_type,
      shipping_area = excluded.shipping_area, shipping_methods = excluded.shipping_methods,
      payment_methods = excluded.payment_methods, specialty_category = excluded.specialty_category,
      updated_at = now();
  end if;

  return query select v_business_id, v_version, true;
end;
$$;

revoke all on function public.submit_owned_business(uuid, jsonb, jsonb, uuid, uuid) from public, anon, authenticated;
grant execute on function public.submit_owned_business(uuid, jsonb, jsonb, uuid, uuid) to service_role;

-- Existing web administrators can still make a decision. The trigger records
-- a default notice for their actions too.
create or replace function public.record_business_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_default_reason constant text := 'پشتیبانی نتوانست درستی اطلاعات ثبت‌شده را تأیید کند. نام، شماره تماس و نشانی یا لینک‌ها را بررسی کن و دوباره بفرست.';
begin
  if old.status is distinct from new.status and new.status in ('approved', 'rejected') then
    insert into public.business_reviews as r (business_id, rejection_reason, reviewed_at)
    values (new.id, case when new.status = 'rejected' then v_default_reason end, now())
    on conflict on constraint business_reviews_pkey do update
    set rejection_reason = case when new.status = 'rejected' then coalesce(r.rejection_reason, v_default_reason) end,
        reviewed_at = excluded.reviewed_at;
  end if;
  return new;
end;
$$;

revoke all on function public.record_business_review() from public, anon, authenticated;
drop trigger if exists record_business_review on public.businesses;
create trigger record_business_review after update of status on public.businesses
  for each row execute function public.record_business_review();

create or replace function public.review_business(
  p_business_id uuid, p_version integer, p_status text, p_rejection_reason text default null
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_version integer;
begin
  if p_status is null or p_status not in ('approved', 'rejected') or coalesce(p_version, 0) < 1 then
    raise exception using errcode = '22023', message = 'invalid-review';
  end if;
  select b.status into v_status from public.businesses b where b.id = p_business_id for update;
  if not found then return 'missing'; end if;
  select r.version into v_version from public.business_reviews r where r.business_id = p_business_id;
  if coalesce(v_version, 1) <> p_version then return 'stale'; end if;
  if v_status <> 'pending' then return 'already_' || v_status; end if;

  if p_status = 'rejected' and nullif(btrim(p_rejection_reason), '') is not null then
    insert into public.business_reviews (business_id, rejection_reason)
    values (p_business_id, left(btrim(p_rejection_reason), 600))
    on conflict on constraint business_reviews_pkey do update set rejection_reason = excluded.rejection_reason;
  end if;
  update public.businesses set status = p_status where id = p_business_id;
  return p_status;
end;
$$;

revoke all on function public.review_business(uuid, integer, text, text) from public, anon, authenticated;
grant execute on function public.review_business(uuid, integer, text, text) to service_role;
