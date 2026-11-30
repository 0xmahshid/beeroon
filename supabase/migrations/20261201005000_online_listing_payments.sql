insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('online-listing-receipts', 'online-listing-receipts', false, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
create policy "online listing receipt objects are server only" on storage.objects as restrictive
  for all to anon, authenticated using (bucket_id <> 'online-listing-receipts') with check (bucket_id <> 'online-listing-receipts');

create table public.online_listing_payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses(id) on delete set null,
  owner_id uuid references auth.users(id) on delete set null,
  business_name text not null,
  city_id text references public.cities(id),
  listing_version integer not null check (listing_version > 0),
  amount_toman integer not null check (amount_toman between 179991 and 180009 and amount_toman <> 180000),
  recipient_card text check (recipient_card ~ '^[0-9]{16}$'),
  recipient_name text check (char_length(recipient_name) between 2 and 100),
  status text not null default 'awaiting_payment'
    check (status in ('awaiting_payment','pending_review','approved','rejected','changes_requested')),
  receipt_path text unique,
  receipt_mime text check (receipt_mime in ('image/jpeg','image/png','image/webp')),
  receipt_bytes integer check (receipt_bytes between 1 and 3145728),
  receipt_sha256 text unique check (receipt_sha256 ~ '^[a-f0-9]{64}$'),
  receipt_upload_attempts smallint not null default 0 check (receipt_upload_attempts between 0 and 8),
  has_receipt boolean generated always as (receipt_path is not null) stored,
  created_at timestamptz not null default now(),
  submitted_at timestamptz,
  reviewed_at timestamptz,
  rejection_reason text check (char_length(rejection_reason) between 1 and 600),
  check ((receipt_path is not null) = (receipt_mime is not null) and (receipt_path is not null) = (receipt_bytes is not null)),
  check ((receipt_sha256 is not null) = (submitted_at is not null)),
  check (status not in ('pending_review','approved','changes_requested') or receipt_sha256 is not null),
  check ((reviewed_at is not null) = (status in ('approved','rejected','changes_requested'))),
  check ((rejection_reason is not null) = (status in ('rejected','changes_requested'))),
  check ((owner_id is null and recipient_card is null and recipient_name is null and receipt_path is null)
    or (owner_id is not null and recipient_card is not null and recipient_name is not null
      and (receipt_path is not null) = (receipt_sha256 is not null)))
);
create unique index online_listing_payment_open_idx on public.online_listing_payments(business_id)
  where status in ('awaiting_payment','pending_review','changes_requested');
create unique index online_listing_payment_approved_idx on public.online_listing_payments(business_id)
  where status = 'approved';
create index online_listing_payments_owner_idx on public.online_listing_payments(owner_id,business_id,created_at desc);
create index online_listing_payments_review_idx on public.online_listing_payments(submitted_at,id) where status = 'pending_review';

create table public.online_listing_publications (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  city_id text references public.cities(id),
  published_at timestamptz not null default now(),
  payment_id uuid unique references public.online_listing_payments(id) on delete restrict
);
insert into public.online_listing_publications(business_id,city_id,published_at)
select b.id,b.city_id,coalesce(
  (select min(h.changed_at) from public.business_review_history h where h.business_id=b.id and h.status='approved'),
  r.reviewed_at,b.created_at,now())
from public.businesses b left join public.business_reviews r on r.business_id=b.id
where b.business_type='online_shop' and (b.status='approved' or exists (
  select 1 from public.business_review_history h where h.business_id=b.id and (h.status='approved' or h.prior_status='approved')
));

create table public.online_listing_receipt_uploads (
  order_id uuid primary key references public.online_listing_payments(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  path text not null unique,
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  mime text not null check (mime in ('image/jpeg','image/png','image/webp')),
  bytes integer not null check (bytes between 1 and 3145728),
  expires_at timestamptz not null
);
create index online_listing_receipt_uploads_expiry_idx on public.online_listing_receipt_uploads(expires_at);
create index online_listing_receipt_uploads_owner_idx on public.online_listing_receipt_uploads(owner_id);

create table public.online_listing_storefront_claims (
  storefront_key text not null,
  business_id uuid not null references public.businesses(id) on delete cascade,
  primary key (storefront_key,business_id)
);
create index online_listing_storefront_claims_business_idx on public.online_listing_storefront_claims(business_id);

alter table public.online_listing_payments enable row level security;
alter table public.online_listing_publications enable row level security;
alter table public.online_listing_receipt_uploads enable row level security;
alter table public.online_listing_storefront_claims enable row level security;
revoke all on public.online_listing_payments, public.online_listing_publications, public.online_listing_receipt_uploads,
  public.online_listing_storefront_claims from public, anon, authenticated, service_role;
grant select on public.online_listing_payments, public.online_listing_publications to service_role;
grant select (id,business_id,owner_id,business_name,city_id,listing_version,amount_toman,recipient_card,recipient_name,status,
  has_receipt,created_at,submitted_at,reviewed_at,rejection_reason) on public.online_listing_payments to authenticated;
grant select (business_id,city_id,published_at) on public.online_listing_publications to authenticated;
create policy "member reads own online listing payments" on public.online_listing_payments
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "member reads own online publication" on public.online_listing_publications
  for select to authenticated using (exists (select 1 from public.business_reviews r
    where r.business_id = online_listing_publications.business_id and r.owner_id = (select auth.uid())));

create or replace function public.business_owner_has_telegram(p_owner_id uuid)
returns boolean language plpgsql set search_path = ''
as $$
begin
  perform 1 from public.telegram_account_links a where a.user_id=p_owner_id for key share;
  return found;
end;
$$;

create or replace function public.protect_business_telegram_unlink()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from auth.users u where u.id=old.user_id and u.deleted_at is null)
    and exists (select 1 from public.business_reviews r where r.owner_id=old.user_id)
  then raise exception using errcode='23514', message='telegram-required'; end if;
  return old;
end;
$$;
create trigger protect_business_telegram_unlink before delete on public.telegram_account_links
  for each row execute function public.protect_business_telegram_unlink();

create or replace function public.online_storefront_key(p_network text,p_value text)
returns text language plpgsql immutable set search_path = ''
as $$
declare
  raw text := lower(btrim(p_value));
  base text;
begin
  if raw is null or raw='' or char_length(raw)>350 or raw ~ '[[:space:][:cntrl:]]' then return null; end if;
  if p_network='website' or raw ~ '^https?://' or raw ~ '^[a-z0-9.-]+\.[a-z]{2,}/' then
    raw := regexp_replace(raw, '^https?://', '');
  else
    base := case p_network
      when 'instagram' then 'instagram.com/' when 'telegram' then 't.me/'
      when 'telegram_group' then 't.me/' when 'telegram_channel' then 't.me/'
      when 'whatsapp' then 'wa.me/' when 'bale' then 'ble.ir/' when 'eitaa' then 'eitaa.com/'
      when 'rubika' then 'rubika.ir/' when 'soroush' then 'splus.ir/' when 'tiktok' then 'tiktok.com/@'
      when 'youtube' then 'youtube.com/@' when 'linkedin' then 'linkedin.com/' when 'facebook' then 'facebook.com/'
      when 'x' then 'x.com/' when 'aparat' then 'aparat.com/' end;
    raw := base || ltrim(raw,'@+');
  end if;
  raw := regexp_replace(raw, '^www\.', '');
  raw := regexp_replace(raw, '^(telegram\.me|telegram\.dog)/', 't.me/');
  raw := regexp_replace(raw, '^twitter\.com/', 'x.com/');
  raw := regexp_replace(raw, '^instagram\.com/@', 'instagram.com/');
  raw := regexp_replace(raw, '^t\.me/@', 't.me/');
  raw := rtrim(split_part(split_part(raw,'?',1),'#',1),'/');
  if raw !~ '^[a-z0-9][a-z0-9.-]*\.[a-z0-9]{2,}([:/].*)?$' then return null; end if;
  return raw;
end;
$$;

create or replace function public.online_storefront_keys(b public.businesses)
returns text[] language sql immutable set search_path = ''
as $$
  select coalesce(array_agg(distinct key order by key),'{}'::text[])
  from (
    select public.online_storefront_key('website',b.website_url) as key
    union all
    select public.online_storefront_key(s.network,s.value) from jsonb_each_text(
      jsonb_strip_nulls(jsonb_build_object('instagram',b.instagram,'telegram',b.telegram,
        'whatsapp',b.whatsapp,'bale',b.bale)) || coalesce(b.social_links,'{}'::jsonb)
    ) s(network,value)
    where s.network in ('instagram','telegram','telegram_group','telegram_channel','whatsapp','bale','eitaa',
      'rubika','soroush','tiktok','youtube','linkedin','facebook','x','aparat')
  ) candidate where key is not null;
$$;

insert into public.online_listing_storefront_claims(storefront_key,business_id)
select key,b.id from public.businesses b cross join lateral unnest(public.online_storefront_keys(b)) key
where b.business_type='online_shop';

create or replace function public.assert_online_storefront_available(
  p_business_id uuid,p_owner_id uuid,p_keys text[],p_keep_existing boolean default false
) returns void language plpgsql set search_path = ''
as $$
declare key text;
begin
  foreach key in array p_keys loop
    perform pg_advisory_xact_lock(hashtextextended(key,755140));
    if (not p_keep_existing or not exists (select 1 from public.online_listing_storefront_claims own
          where own.business_id=p_business_id and own.storefront_key=key))
      and exists (select 1 from public.online_listing_storefront_claims c where c.storefront_key=key and c.business_id<>p_business_id
        and (exists (select 1 from public.online_listing_publications p where p.business_id=c.business_id)
          or exists (select 1 from public.business_reviews r where r.business_id=c.business_id and r.owner_id=p_owner_id)))
    then raise exception using errcode='23505', message='storefront-in-use'; end if;
  end loop;
end;
$$;

create or replace function public.require_online_listing_taxonomy(p_category_id uuid,p_subcategory_id uuid)
returns void language plpgsql set search_path = ''
as $$
begin
  if not exists (select 1 from public.categories c join public.subcategories s on s.category_id=c.id
    where c.id=p_category_id and c.slug='online-shops' and s.id=p_subcategory_id)
  then raise exception using errcode='22023', message='online-subcategory-required'; end if;
end;
$$;

create or replace function public.guard_online_listing_fields()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  published public.online_listing_publications%rowtype;
  owner_id uuid;
  keys text[];
begin
  if new.business_type <> 'online_shop' then return new; end if;
  select p.* into published from public.online_listing_publications p where p.business_id=new.id;
  if published.business_id is not null and new.city_id is distinct from published.city_id
    then raise exception using errcode='22023', message='online-city-fixed'; end if;
  perform public.require_online_listing_taxonomy(new.category_id,new.subcategory_id);
  select r.owner_id into owner_id from public.business_reviews r where r.business_id=new.id;
  keys := public.online_storefront_keys(new);
  perform public.assert_online_storefront_available(new.id, owner_id, keys, published.business_id is not null);
  delete from public.online_listing_storefront_claims c where c.business_id=new.id and not (c.storefront_key=any(keys));
  insert into public.online_listing_storefront_claims(storefront_key,business_id)
    select key,new.id from unnest(keys) key on conflict do nothing;
  return new;
end;
$$;
create trigger guard_online_listing_fields after insert or update of city_id,category_id,subcategory_id,
  website_url,social_links,instagram,telegram,whatsapp,bale on public.businesses
  for each row execute function public.guard_online_listing_fields();

-- Preserve existing registration and edit implementations behind the mandatory gate.
alter function public.submit_owned_business(uuid,jsonb,jsonb,uuid,uuid) rename to submit_owned_business_before_telegram_gate;
alter function public.submit_owned_business_edit(uuid,uuid,jsonb,jsonb,uuid,timestamptz) rename to submit_owned_business_edit_before_telegram_gate;
revoke all on function public.submit_owned_business_before_telegram_gate(uuid,jsonb,jsonb,uuid,uuid),
  public.submit_owned_business_edit_before_telegram_gate(uuid,uuid,jsonb,jsonb,uuid,timestamptz) from public,anon,authenticated,service_role;

create function public.submit_owned_business(p_owner_id uuid,p_business jsonb,p_shop jsonb default null,
  p_retry_id uuid default null,p_request_id uuid default null)
returns table(business_id uuid,version integer,is_new boolean)
language plpgsql security definer set search_path = ''
as $$
declare submission record; b public.businesses%rowtype;
begin
  perform 1 from auth.users u where u.id=p_owner_id and u.deleted_at is null for share;
  if not found then raise exception using errcode='42501', message='not-authenticated'; end if;
  if not public.business_owner_has_telegram(p_owner_id) then raise exception using errcode='42501', message='telegram-required'; end if;
  select * into submission from public.submit_owned_business_before_telegram_gate(p_owner_id,p_business,p_shop,p_retry_id,p_request_id);
  if submission.is_new and p_shop is not null then
    select * into b from public.businesses where id=submission.business_id;
    perform public.assert_online_storefront_available(b.id,p_owner_id,public.online_storefront_keys(b),
      exists (select 1 from public.online_listing_publications p where p.business_id=b.id));
  end if;
  return query select submission.business_id,submission.version,submission.is_new;
end;
$$;

create function public.submit_owned_business_edit(p_owner_id uuid,p_business_id uuid,p_business jsonb,p_shop jsonb,
  p_request_id uuid,p_published_at timestamptz default null)
returns table(business_id uuid,version integer,is_new boolean)
language plpgsql security definer set search_path = ''
as $$
declare published public.online_listing_publications%rowtype; b public.businesses%rowtype;
begin
  perform 1 from auth.users u where u.id=p_owner_id and u.deleted_at is null for share;
  if not found then raise exception using errcode='42501', message='not-authenticated'; end if;
  if not public.business_owner_has_telegram(p_owner_id) then raise exception using errcode='42501', message='telegram-required'; end if;
  select p.* into published from public.online_listing_publications p where p.business_id=p_business_id;
  if published.business_id is not null and p_shop is not null then
    if (p_business->>'city_id') is distinct from published.city_id then
      raise exception using errcode='22023', message='online-city-fixed';
    end if;
    b := jsonb_populate_record(null::public.businesses,p_business);
    perform public.require_online_listing_taxonomy(b.category_id,b.subcategory_id);
  end if;
  return query select * from public.submit_owned_business_edit_before_telegram_gate(p_owner_id,p_business_id,p_business,p_shop,p_request_id,p_published_at);
end;
$$;

-- Generic moderation can still reject or restore a previously published listing.
-- First publication of a new online shop requires the payment ledger.
alter function public.review_business(uuid,integer,text,text) rename to review_business_before_online_payments;
revoke all on function public.review_business_before_online_payments(uuid,integer,text,text) from public,anon,authenticated,service_role;

create function public.review_business(p_business_id uuid,p_version integer,p_status text,p_rejection_reason text default null)
returns text language plpgsql security definer set search_path = ''
as $$
declare owner uuid; b public.businesses%rowtype; actual_version integer; linked boolean := false;
begin
  if p_status='approved' then
    select r.owner_id into owner from public.business_reviews r where r.business_id=p_business_id;
    perform 1 from auth.users u where u.id=owner and u.deleted_at is null
      and (u.banned_until is null or u.banned_until<=now()) for share;
    if found then linked := public.business_owner_has_telegram(owner); end if;
    select * into b from public.businesses where id=p_business_id for update;
    if not found then return 'missing'; end if;
    select r.version into actual_version from public.business_reviews r where r.business_id=p_business_id;
    if coalesce(actual_version,1)<>p_version or b.status<>'pending' or owner is null then
      return public.review_business_before_online_payments(p_business_id,p_version,p_status,p_rejection_reason);
    end if;
    if not linked then return 'telegram_required'; end if;
    if b.business_type='online_shop' and not exists (select 1 from public.online_listing_publications p where p.business_id=b.id)
      then return 'payment_required'; end if;
  end if;
  return public.review_business_before_online_payments(p_business_id,p_version,p_status,p_rejection_reason);
end;
$$;

create function public.guard_initial_listing_publication()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare owner uuid;
begin
  select r.owner_id into owner from public.business_reviews r where r.business_id=new.id;
  if not public.business_owner_has_telegram(owner) then raise exception using errcode='42501', message='telegram-required'; end if;
  if new.business_type='online_shop' and not exists (
    select 1 from public.online_listing_publications p where p.business_id=new.id and p.city_id is not distinct from new.city_id
  ) then raise exception using errcode='42501', message='payment-required'; end if;
  return new;
end;
$$;
create trigger guard_initial_listing_publication before update of status on public.businesses
  for each row when (new.status='approved' and old.status is distinct from new.status)
  execute function public.guard_initial_listing_publication();

create function public.create_online_listing_payment(
  p_owner_id uuid,p_business_id uuid,p_recipient_card text,p_recipient_name text
) returns setof public.online_listing_payments
language plpgsql security definer set search_path = ''
as $$
declare
  b public.businesses%rowtype;
  payment public.online_listing_payments%rowtype;
  listing_version integer;
  quote integer;
  recipient text := btrim(p_recipient_name);
begin
  if p_business_id is null or coalesce(p_recipient_card,'') !~ '^[0-9]{16}$'
    or coalesce(char_length(recipient),0) not between 2 and 100 or recipient ~ '[[:cntrl:]]'
    then raise exception using errcode='22023', message='invalid-input'; end if;
  perform 1 from auth.users u where u.id=p_owner_id and u.deleted_at is null
    and (u.banned_until is null or u.banned_until<=now()) for share;
  if not found then raise exception using errcode='42501', message='not-authenticated'; end if;
  if not public.business_owner_has_telegram(p_owner_id) then raise exception using errcode='42501', message='telegram-required'; end if;
  perform pg_advisory_xact_lock(755149,1);
  select l.* into b from public.businesses l join public.business_reviews r on r.business_id=l.id
    where l.id=p_business_id and l.business_type='online_shop' and l.status='pending' and r.owner_id=p_owner_id for update of l;
  if not found or exists (select 1 from public.online_listing_publications p where p.business_id=p_business_id)
    then raise exception using errcode='42501', message='payment-unavailable'; end if;
  perform public.require_online_listing_taxonomy(b.category_id,b.subcategory_id);
  select p.* into payment from public.online_listing_payments p
    where p.business_id=p_business_id and p.owner_id=p_owner_id and p.status in ('awaiting_payment','pending_review','changes_requested');
  if found then return next payment; return; end if;
  select r.version into listing_version from public.business_reviews r where r.business_id=p_business_id;
  select p.amount_toman into quote from public.online_listing_payments p
    where p.business_id=p_business_id order by p.created_at,p.id limit 1;
  if quote is null then
    -- Prefer unused amounts, with no global checkout capacity limit or deadline.
    select 180000+offset_value into quote
      from generate_series(-9,9) offset_value where offset_value<>0
      order by (select count(*) from public.online_listing_payments p where p.amount_toman=180000+offset_value
        and p.status in ('awaiting_payment','pending_review','changes_requested')),gen_random_uuid()
      limit 1;
  end if;
  insert into public.online_listing_payments(business_id,owner_id,business_name,city_id,listing_version,amount_toman,recipient_card,recipient_name)
    values (b.id,p_owner_id,b.name,b.city_id,listing_version,quote,p_recipient_card,recipient) returning * into payment;
  return next payment;
end;
$$;

create function public.lock_owned_online_listing_payment(p_owner_id uuid,p_order_id uuid)
returns public.online_listing_payments
language plpgsql set search_path = ''
as $$
declare listing_id uuid; payment public.online_listing_payments%rowtype;
begin
  perform 1 from auth.users u where u.id=p_owner_id and u.deleted_at is null
    and (u.banned_until is null or u.banned_until<=now()) for share;
  if not found then raise exception using errcode='42501', message='not-authenticated'; end if;
  if not public.business_owner_has_telegram(p_owner_id) then raise exception using errcode='42501', message='telegram-required'; end if;
  select p.business_id into listing_id from public.online_listing_payments p where p.id=p_order_id and p.owner_id=p_owner_id;
  if not found then raise exception using errcode='42501', message='payment-unavailable'; end if;
  perform 1 from public.businesses b where b.id=listing_id for update;
  select * into payment from public.online_listing_payments p where p.id=p_order_id and p.owner_id=p_owner_id for update;
  if not found then raise exception using errcode='42501', message='payment-unavailable'; end if;
  return payment;
end;
$$;

create function public.check_online_listing_payment_open(payment public.online_listing_payments,p_owner_id uuid,p_sha256 text)
returns void language plpgsql set search_path = ''
as $$
begin
  if payment.status<>'awaiting_payment' then raise exception using errcode='22023', message='payment-closed'; end if;
  if not exists (select 1 from public.businesses b join public.business_reviews r on r.business_id=b.id
    where b.id=payment.business_id and b.status='pending' and b.business_type='online_shop' and r.owner_id=p_owner_id
      and r.version=payment.listing_version)
    or exists (select 1 from public.online_listing_publications p where p.business_id=payment.business_id)
  then raise exception using errcode='42501', message='payment-unavailable'; end if;
  if exists (select 1 from public.online_listing_payments p where p.receipt_sha256=p_sha256)
    or exists (select 1 from public.business_pin_orders p where p.receipt_sha256=p_sha256)
    then raise exception using errcode='22023', message='receipt-in-use'; end if;
end;
$$;

create function public.protect_online_listing_payment()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.amount_toman is distinct from old.amount_toman
    or (old.owner_id is not null and new.owner_id is not null and
      (new.recipient_card is distinct from old.recipient_card or new.recipient_name is distinct from old.recipient_name
       or (old.receipt_path is not null and (new.receipt_path is distinct from old.receipt_path
          or new.receipt_mime is distinct from old.receipt_mime or new.receipt_bytes is distinct from old.receipt_bytes))))
    or (old.receipt_sha256 is not null and new.receipt_sha256 is distinct from old.receipt_sha256)
  then raise exception using errcode='22023', message='immutable-payment-terms'; end if;
  return new;
end;
$$;
create trigger protect_online_listing_payment before update on public.online_listing_payments
  for each row execute function public.protect_online_listing_payment();

create function public.check_shared_receipt_digest()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.receipt_sha256,755159));
  if (tg_table_name='online_listing_payments' and exists (
      select 1 from public.business_pin_orders p where p.receipt_sha256=new.receipt_sha256))
    or (tg_table_name='business_pin_orders' and exists (
      select 1 from public.online_listing_payments p where p.receipt_sha256=new.receipt_sha256))
  then raise exception using errcode='22023', message='receipt-in-use'; end if;
  return new;
end;
$$;
create trigger check_shared_receipt_digest before update of receipt_sha256 on public.online_listing_payments
  for each row when (old.receipt_sha256 is null and new.receipt_sha256 is not null)
  execute function public.check_shared_receipt_digest();
create trigger check_shared_receipt_digest before update of receipt_sha256 on public.business_pin_orders
  for each row when (old.receipt_sha256 is null and new.receipt_sha256 is not null)
  execute function public.check_shared_receipt_digest();

create function public.reserve_online_listing_receipt(p_owner_id uuid,p_order_id uuid,p_sha256 text,p_mime text,p_bytes integer)
returns table(receipt_path text,is_new boolean)
language plpgsql security definer set search_path = ''
as $$
declare
  payment public.online_listing_payments%rowtype;
  stage public.online_listing_receipt_uploads%rowtype;
  upload_path text;
  extension text := case p_mime when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/webp' then 'webp' end;
begin
  if p_order_id is null or coalesce(p_sha256,'') !~ '^[a-f0-9]{64}$' or extension is null or coalesce(p_bytes,0) not between 1 and 3145728
    then raise exception using errcode='22023', message='invalid-receipt'; end if;
  payment := public.lock_owned_online_listing_payment(p_owner_id,p_order_id);
  if payment.receipt_sha256=p_sha256 then return query select null::text,false; return; end if;
  perform public.check_online_listing_payment_open(payment,p_owner_id,p_sha256);
  select * into stage from public.online_listing_receipt_uploads u where u.order_id=p_order_id for update;
  if found and stage.expires_at>clock_timestamp() and stage.sha256=p_sha256 and stage.mime=p_mime and stage.bytes=p_bytes
    then return query select stage.path,true; return; end if;
  if payment.receipt_upload_attempts>=8 then raise exception using errcode='22023', message='receipt-attempt-limit'; end if;
  if found then delete from public.online_listing_receipt_uploads u where u.order_id=p_order_id; end if;
  update public.online_listing_payments set receipt_upload_attempts=receipt_upload_attempts+1 where id=p_order_id;
  upload_path := p_owner_id::text || '/' || p_order_id::text || '/' || gen_random_uuid()::text || '.' || extension;
  insert into public.online_listing_receipt_uploads(order_id,owner_id,path,sha256,mime,bytes,expires_at)
    values (p_order_id,p_owner_id,upload_path,p_sha256,p_mime,p_bytes,clock_timestamp()+interval '10 minutes');
  return query select upload_path,true;
end;
$$;

create function public.submit_online_listing_receipt(p_owner_id uuid,p_order_id uuid,p_sha256 text)
returns table(order_id uuid,is_new boolean)
language plpgsql security definer set search_path = ''
as $$
declare
  payment public.online_listing_payments%rowtype;
  stage public.online_listing_receipt_uploads%rowtype;
  violated_constraint text;
begin
  if p_order_id is null or coalesce(p_sha256,'') !~ '^[a-f0-9]{64}$'
    then raise exception using errcode='22023', message='invalid-receipt'; end if;
  payment := public.lock_owned_online_listing_payment(p_owner_id,p_order_id);
  if payment.receipt_sha256=p_sha256 then return query select p_order_id,false; return; end if;
  perform public.check_online_listing_payment_open(payment,p_owner_id,p_sha256);
  select * into stage from public.online_listing_receipt_uploads u where u.order_id=p_order_id
    and u.owner_id=p_owner_id and u.sha256=p_sha256 and u.expires_at>clock_timestamp() for update;
  if not found or not exists (select 1 from storage.objects o where o.bucket_id='online-listing-receipts' and o.name=stage.path
    and o.metadata->>'size'=stage.bytes::text and o.metadata->>'mimetype'=stage.mime)
  then raise exception using errcode='22023', message='invalid-receipt'; end if;
  begin
    update public.online_listing_payments set receipt_path=stage.path,receipt_mime=stage.mime,receipt_bytes=stage.bytes,
      receipt_sha256=stage.sha256,status='pending_review',submitted_at=clock_timestamp() where id=p_order_id;
  exception when unique_violation then
    get stacked diagnostics violated_constraint = constraint_name;
    if violated_constraint <> 'online_listing_payments_receipt_sha256_key' then raise; end if;
    raise exception using errcode='22023', message='receipt-in-use';
  end;
  delete from public.online_listing_receipt_uploads u where u.order_id=p_order_id;
  return query select p_order_id,true;
end;
$$;

create function public.review_online_listing_payment(p_order_id uuid,p_version integer,p_status text,p_rejection_reason text default null)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  owner uuid;
  listing_id uuid;
  owner_active boolean := false;
  telegram_linked boolean := false;
  b public.businesses%rowtype;
  payment public.online_listing_payments%rowtype;
  notice text;
  verdict text;
begin
  if p_order_id is null or coalesce(p_version,0)<1 or p_status is null or p_status not in ('approved','rejected','changes_requested')
    then raise exception using errcode='22023', message='invalid-review'; end if;
  select p.owner_id,p.business_id into owner,listing_id from public.online_listing_payments p where p.id=p_order_id;
  if not found then return 'missing'; end if;
  perform 1 from auth.users u where u.id=owner and u.deleted_at is null
    and (u.banned_until is null or u.banned_until<=now()) for share;
  owner_active := found;
  if owner_active then telegram_linked := public.business_owner_has_telegram(owner); end if;
  select * into b from public.businesses where id=listing_id for update;
  select * into payment from public.online_listing_payments p where p.id=p_order_id for update;
  if not found then return 'missing'; end if;
  if payment.listing_version<>p_version then return 'stale'; end if;
  if payment.status in ('approved','rejected') then return 'already_' || payment.status; end if;
  if payment.status<>'pending_review' then return 'not_pending'; end if;

  if p_status='rejected' then
    update public.online_listing_payments set status='rejected',reviewed_at=clock_timestamp(),
      rejection_reason=coalesce(left(nullif(btrim(p_rejection_reason),''),600),
        'واریز تأیید نشد. اگر مبلغ از حسابت کم شده، با پشتیبانی پیگیری کن.')
    where id=p_order_id;
    return 'rejected';
  end if;
  if not owner_active or payment.owner_id is distinct from owner or b.id is null or b.status<>'pending' or b.business_type<>'online_shop'
    or not exists (select 1 from public.business_reviews r where r.business_id=b.id and r.owner_id=owner and r.version=p_version)
    or exists (select 1 from public.online_listing_publications p where p.business_id=b.id)
  then return 'not_eligible'; end if;
  if not telegram_linked then return 'telegram_required'; end if;

  if p_status='changes_requested' then
    notice := coalesce(left(nullif(btrim(p_rejection_reason),''),600),
      'برای انتشار، اطلاعات فروشگاه را اصلاح و دوباره ارسال کن. عکس فیش در همین سفارش مانده است.');
    update public.online_listing_payments set status='changes_requested',reviewed_at=clock_timestamp(),rejection_reason=notice where id=p_order_id;
    verdict := public.review_business(b.id,p_version,'rejected',notice);
    if verdict is distinct from 'rejected' then raise exception using errcode='22023', message='payment-review-conflict'; end if;
    return 'changes_requested';
  end if;

  perform public.require_online_listing_taxonomy(b.category_id,b.subcategory_id);
  begin
    perform public.assert_online_storefront_available(b.id,owner,public.online_storefront_keys(b),false);
  exception when unique_violation then
    return 'storefront_in_use';
  end;
  insert into public.online_listing_publications(business_id,city_id,payment_id)
    values (b.id,b.city_id,p_order_id);
  update public.online_listing_payments set status='approved',reviewed_at=clock_timestamp() where id=p_order_id;
  verdict := public.review_business(b.id,p_version,'approved',null);
  if verdict is distinct from 'approved' then raise exception using errcode='22023', message='payment-review-conflict'; end if;
  return 'approved';
end;
$$;

create function public.requeue_online_listing_payment()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare current_version integer;
begin
  select r.version into current_version from public.business_reviews r where r.business_id=new.id;
  update public.online_listing_payments p set listing_version=current_version,business_name=new.name,city_id=new.city_id,
    status=case when p.receipt_sha256 is not null then 'pending_review' else 'awaiting_payment' end,
    reviewed_at=null,rejection_reason=null
    where p.business_id=new.id and p.status in ('awaiting_payment','pending_review','changes_requested')
      and current_version is not null;
  return new;
end;
$$;
create trigger requeue_online_listing_payment after update of status on public.businesses
  for each row when (new.business_type='online_shop' and new.status='pending' and old.status is distinct from new.status)
  execute function public.requeue_online_listing_payment();

alter table public.telegram_outbox drop constraint telegram_outbox_kind_check;
alter table public.telegram_outbox add constraint telegram_outbox_kind_check check (kind in (
  'registration-pending','registration-approved','registration-rejected',
  'edit-pending','edit-approved','edit-rejected','pin-pending','pin-approved','pin-rejected',
  'go2viral-pending','go2viral-contacted','go2viral-cancelled',
  'online-payment-pending','online-payment-approved','online-payment-rejected','online-payment-changes_requested',
  'owner_business_report_reviewed'
));

create or replace function public.queue_telegram_notification()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare event_kind text; entity uuid; event_version integer := 1;
begin
  if tg_op='UPDATE' and new.status is not distinct from old.status then
    if tg_table_name<>'online_listing_payments' then return new; end if;
    if new.listing_version is not distinct from old.listing_version then return new; end if;
  end if;
  case tg_table_name
    when 'businesses' then
      event_kind := 'registration-' || new.status;
      entity := new.id;
      event_version := coalesce((select r.version from public.business_reviews r where r.business_id=new.id),1);
      if new.business_type='online_shop' then
        if new.status='pending' and not exists (select 1 from public.online_listing_publications p where p.business_id=new.id)
          then return new; end if;
        if new.status='rejected' and exists (select 1 from public.online_listing_payments p
          where p.business_id=new.id and p.status='changes_requested' and p.listing_version=event_version)
          then return new; end if;
      end if;
    when 'business_edit_reviews' then
      event_kind := 'edit-' || new.status;
      entity := new.business_id;
      event_version := new.version;
    when 'business_pin_orders' then
      if new.owner_id is null or new.status not in ('pending_review','approved','rejected') then return new; end if;
      event_kind := 'pin-' || case when new.status='pending_review' then 'pending' else new.status end;
      entity := new.id;
    when 'online_listing_payments' then
      if new.owner_id is null or new.status not in ('pending_review','approved','rejected','changes_requested') then return new; end if;
      event_kind := 'online-payment-' || case when new.status='pending_review' then 'pending' else new.status end;
      entity := new.id;
      event_version := new.listing_version;
    when 'go2viral_consultations' then
      event_kind := 'go2viral-' || new.status;
      entity := new.id;
    else return new;
  end case;
  insert into public.telegram_outbox(kind,entity_id,version) values (event_kind,entity,event_version)
    on conflict (kind,entity_id,version) do nothing;
  return new;
end;
$$;
create trigger telegram_online_listing_payment_notification after insert or update of status,listing_version on public.online_listing_payments
  for each row execute function public.queue_telegram_notification();

-- Use the same Storage cleanup scheduler and completion/recheck transaction for both buckets.
alter table public.business_pin_receipt_cleanup
  add column bucket_id text not null default 'business-pin-receipts'
    check (bucket_id in ('business-pin-receipts','online-listing-receipts'));

create function public.enqueue_online_listing_receipt_cleanup()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name='online_listing_payments' then
    insert into public.business_pin_receipt_cleanup(path,bucket_id,recheck_after_removal)
      values (old.receipt_path,'online-listing-receipts',true) on conflict (path) do nothing;
    return new;
  end if;
  if not exists (select 1 from public.online_listing_payments p where p.receipt_path=old.path) then
    insert into public.business_pin_receipt_cleanup(path,bucket_id,not_before)
      values (old.path,'online-listing-receipts',greatest(old.expires_at,clock_timestamp())+interval '2 minutes')
      on conflict (path) do nothing;
  end if;
  return old;
end;
$$;
create trigger queue_erased_online_listing_receipt after update of receipt_path on public.online_listing_payments
  for each row when (old.receipt_path is not null and new.receipt_path is null)
  execute function public.enqueue_online_listing_receipt_cleanup();
create trigger queue_abandoned_online_listing_receipt after delete on public.online_listing_receipt_uploads
  for each row execute function public.enqueue_online_listing_receipt_cleanup();

create or replace function public.queue_stale_business_pin_receipts(p_limit integer default 25)
returns void language plpgsql security definer set search_path = ''
as $$
declare batch_limit integer := greatest(1,least(coalesce(p_limit,25),100));
begin
  with expired as (select u.order_id from public.business_pin_receipt_uploads u where u.expires_at<=now()
    order by u.expires_at limit batch_limit for update skip locked)
  delete from public.business_pin_receipt_uploads u using expired e where u.order_id=e.order_id;
  with expired as (select u.order_id from public.online_listing_receipt_uploads u where u.expires_at<=now()
    order by u.expires_at limit batch_limit for update skip locked)
  delete from public.online_listing_receipt_uploads u using expired e where u.order_id=e.order_id;
end;
$$;

create function public.scrub_deleted_owner_online_payments()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.online_listing_payments p set business_id=null,owner_id=null,business_name='فروشگاه حذف‌شده',city_id=null,
    recipient_card=null,recipient_name=null,receipt_path=null,receipt_mime=null,receipt_bytes=null,
    status=case when p.status='approved' then 'approved' else 'rejected' end,
    reviewed_at=coalesce(p.reviewed_at,clock_timestamp()),
    rejection_reason=case when p.status='approved' then null else 'حساب مالک حذف شد.' end
    where p.owner_id=old.id;
  delete from public.online_listing_receipt_uploads u where u.owner_id=old.id;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
create trigger scrub_deleted_owner_online_payments after update of deleted_at on auth.users
  for each row when (old.deleted_at is null and new.deleted_at is not null) execute function public.scrub_deleted_owner_online_payments();
create trigger scrub_hard_deleted_owner_online_payments before delete on auth.users
  for each row execute function public.scrub_deleted_owner_online_payments();

revoke all on function public.business_owner_has_telegram(uuid), public.protect_business_telegram_unlink(),
  public.online_storefront_key(text,text),public.online_storefront_keys(public.businesses),
  public.assert_online_storefront_available(uuid,uuid,text[],boolean),public.require_online_listing_taxonomy(uuid,uuid),
  public.guard_online_listing_fields(),public.guard_initial_listing_publication(),
  public.lock_owned_online_listing_payment(uuid,uuid),
  public.check_online_listing_payment_open(public.online_listing_payments,uuid,text),
  public.protect_online_listing_payment(),public.check_shared_receipt_digest(), public.requeue_online_listing_payment(),
  public.enqueue_online_listing_receipt_cleanup(),public.scrub_deleted_owner_online_payments()
  from public,anon,authenticated,service_role;
revoke all on function public.submit_owned_business(uuid,jsonb,jsonb,uuid,uuid),
  public.submit_owned_business_edit(uuid,uuid,jsonb,jsonb,uuid,timestamptz),public.review_business(uuid,integer,text,text),
  public.create_online_listing_payment(uuid,uuid,text,text),public.reserve_online_listing_receipt(uuid,uuid,text,text,integer),
  public.submit_online_listing_receipt(uuid,uuid,text),public.review_online_listing_payment(uuid,integer,text,text)
  from public,anon,authenticated;
grant execute on function public.submit_owned_business(uuid,jsonb,jsonb,uuid,uuid),
  public.submit_owned_business_edit(uuid,uuid,jsonb,jsonb,uuid,timestamptz),public.review_business(uuid,integer,text,text),
  public.create_online_listing_payment(uuid,uuid,text,text),public.reserve_online_listing_receipt(uuid,uuid,text,text,integer),
  public.submit_online_listing_receipt(uuid,uuid,text),public.review_online_listing_payment(uuid,integer,text,text) to service_role;
notify pgrst,'reload schema';
