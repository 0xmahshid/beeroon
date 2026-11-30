insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('business-pin-receipts', 'business-pin-receipts', false, 3145728,
  array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Only the server can put, retrieve, or remove payment evidence.
drop policy if exists "receipt objects are server only" on storage.objects;
create policy "receipt objects are server only" on storage.objects as restrictive
  for all to anon, authenticated
  using (bucket_id <> 'business-pin-receipts') with check (bucket_id <> 'business-pin-receipts');

alter table public.business_pin_orders
  add column receipt_path text unique,
  add column receipt_mime text check (receipt_mime in ('image/jpeg', 'image/png', 'image/webp')),
  add column receipt_bytes integer check (receipt_bytes between 1 and 3145728),
  add column receipt_sha256 text unique check (receipt_sha256 ~ '^[a-f0-9]{64}$'),
  add column receipt_upload_attempts smallint not null default 0 check (receipt_upload_attempts between 0 and 8),
  add column has_receipt boolean generated always as (receipt_path is not null) stored;
grant select (has_receipt) on public.business_pin_orders to authenticated;

-- The previous evidence checks have generated names. Preserve all unrelated checks.
do $$
declare
  prior_name text;
begin
  for prior_name in
    select c.conname from pg_constraint c
    where c.conrelid = 'public.business_pin_orders'::regclass and c.contype = 'c'
      and strpos(pg_get_constraintdef(c.oid), 'reference_digest') > 0
      and (strpos(pg_get_constraintdef(c.oid), 'submitted_at') > 0
        or strpos(pg_get_constraintdef(c.oid), 'recipient_card') > 0)
  loop
    execute format('alter table public.business_pin_orders drop constraint %I', prior_name);
  end loop;
end;
$$;

alter table public.business_pin_orders
  add constraint business_pin_orders_evidence_check check (
    ((status in ('pending_review', 'approved', 'rejected')) = (submitted_at is not null))
    and num_nonnulls(reference_digest, receipt_sha256) = (case when submitted_at is null then 0 else 1 end)
  ),
  add constraint business_pin_orders_private_fields_check check (
    (owner_id is null and recipient_card is null and recipient_name is null and transaction_reference is null
      and receipt_path is null and receipt_mime is null and receipt_bytes is null)
    or (owner_id is not null and recipient_card is not null and recipient_name is not null
      and ((transaction_reference is not null) = (reference_digest is not null))
      and ((receipt_path is not null) = (receipt_sha256 is not null))
      and ((receipt_mime is not null) = (receipt_path is not null))
      and ((receipt_bytes is not null) = (receipt_path is not null))
      and (receipt_path is null or receipt_path ~ ('^' || owner_id::text || '/' || id::text || '/[a-f0-9-]{36}\.(jpg|png|webp)$')))
  );

create table public.business_pin_receipt_uploads (
  order_id uuid primary key references public.business_pin_orders(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  path text not null unique,
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  mime text not null check (mime in ('image/jpeg', 'image/png', 'image/webp')),
  bytes integer not null check (bytes between 1 and 3145728),
  expires_at timestamptz not null
);
create index business_pin_receipt_uploads_expiry_idx on public.business_pin_receipt_uploads(expires_at);
create index business_pin_receipt_uploads_owner_idx on public.business_pin_receipt_uploads(owner_id);

create table public.business_pin_receipt_cleanup (
  path text primary key,
  created_at timestamptz not null default now(),
  not_before timestamptz not null default now(),
  recheck_after_removal boolean not null default false
);
create index business_pin_receipt_cleanup_due_idx on public.business_pin_receipt_cleanup(not_before);

alter table public.business_pin_receipt_uploads enable row level security;
alter table public.business_pin_receipt_cleanup enable row level security;
revoke all on public.business_pin_receipt_uploads, public.business_pin_receipt_cleanup from public, anon, authenticated, service_role;
grant select on public.business_pin_receipt_cleanup to service_role;

create or replace function public.preserve_business_pin_terms()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.amount_toman is distinct from old.amount_toman
    or (old.owner_id is not null and new.owner_id is not null and
      (new.recipient_card is distinct from old.recipient_card or new.recipient_name is distinct from old.recipient_name
        or (old.transaction_reference is not null and new.transaction_reference is distinct from old.transaction_reference)
        or (old.receipt_path is not null and (new.receipt_path is distinct from old.receipt_path
          or new.receipt_mime is distinct from old.receipt_mime or new.receipt_bytes is distinct from old.receipt_bytes))))
    or (old.reference_digest is not null and new.reference_digest is distinct from old.reference_digest)
    or (old.receipt_sha256 is not null and new.receipt_sha256 is distinct from old.receipt_sha256)
    or (old.status = 'approved' and
      (new.active_from is distinct from old.active_from or new.active_until is distinct from old.active_until))
  then raise exception using errcode = '22023', message = 'immutable-pin-terms'; end if;
  if old.status = 'awaiting_payment' and old.business_id is not null and new.business_id is null then
    new.status := 'expired';
  end if;
  return new;
end;
$$;

create or replace function public.enqueue_business_pin_receipt_cleanup()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name = 'business_pin_orders' then
    insert into public.business_pin_receipt_cleanup(path, recheck_after_removal)
      values (old.receipt_path, true) on conflict (path) do nothing;
    return new;
  end if;
  -- Paths are unique per attempt. Leave time for an in-flight Storage write
  -- after expiry or replacement, and retain every accepted object.
  if not exists (select 1 from public.business_pin_orders o where o.receipt_path = old.path) then
    insert into public.business_pin_receipt_cleanup(path, not_before)
      values (old.path, greatest(old.expires_at, clock_timestamp()) + interval '2 minutes')
      on conflict (path) do nothing;
  end if;
  return old;
end;
$$;
revoke all on function public.enqueue_business_pin_receipt_cleanup() from public, anon, authenticated, service_role;
create trigger queue_erased_business_pin_receipt after update of receipt_path on public.business_pin_orders
  for each row when (old.receipt_path is not null and new.receipt_path is null)
  execute function public.enqueue_business_pin_receipt_cleanup();
create trigger queue_abandoned_business_pin_receipt after delete on public.business_pin_receipt_uploads
  for each row execute function public.enqueue_business_pin_receipt_cleanup();

-- Lock in account, listing, order order, matching the rest of the pin workflow.
create or replace function public.lock_owned_business_pin_order(p_owner_id uuid, p_order_id uuid)
returns public.business_pin_orders
language plpgsql set search_path = ''
as $$
declare
  v_business_id uuid;
  pin_order public.business_pin_orders%rowtype;
begin
  perform 1 from auth.users u where u.id = p_owner_id and u.deleted_at is null
    and (u.banned_until is null or u.banned_until <= now()) for share;
  if not found then raise exception using errcode = '42501', message = 'not-authenticated'; end if;
  select o.business_id into v_business_id from public.business_pin_orders o where o.id = p_order_id and o.owner_id = p_owner_id;
  if not found then raise exception using errcode = '42501', message = 'pin-unavailable'; end if;
  perform 1 from public.businesses b where b.id = v_business_id for update;
  select o.* into pin_order from public.business_pin_orders o where o.id = p_order_id and o.owner_id = p_owner_id for update;
  if not found then raise exception using errcode = '42501', message = 'pin-unavailable'; end if;
  return pin_order;
end;
$$;
revoke all on function public.lock_owned_business_pin_order(uuid, uuid) from public, anon, authenticated, service_role;

create or replace function public.check_business_pin_receipt_open(
  pin_order public.business_pin_orders, p_owner_id uuid, p_sha256 text
) returns void
language plpgsql set search_path = ''
as $$
begin
  if pin_order.status = 'expired' or (pin_order.status = 'awaiting_payment' and pin_order.payable_until <= clock_timestamp())
    then raise exception using errcode = '22023', message = 'pin-expired'; end if;
  if pin_order.status <> 'awaiting_payment' then raise exception using errcode = '22023', message = 'pin-closed'; end if;
  if not exists (select 1 from public.business_reviews r where r.business_id = pin_order.business_id and r.owner_id = p_owner_id)
    then raise exception using errcode = '42501', message = 'pin-unavailable'; end if;
  if exists (select 1 from public.business_pin_orders o where o.receipt_sha256 = p_sha256)
    then raise exception using errcode = '22023', message = 'receipt-in-use'; end if;
end;
$$;
revoke all on function public.check_business_pin_receipt_open(public.business_pin_orders, uuid, text)
  from public, anon, authenticated, service_role;

create or replace function public.reserve_business_pin_receipt(
  p_owner_id uuid, p_order_id uuid, p_sha256 text, p_mime text, p_bytes integer
) returns table(receipt_path text, is_new boolean)
language plpgsql security definer set search_path = ''
as $$
declare
  pin_order public.business_pin_orders%rowtype;
  stage public.business_pin_receipt_uploads%rowtype;
  upload_path text;
  extension text := case p_mime when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/webp' then 'webp' end;
begin
  if p_order_id is null or coalesce(p_sha256, '') !~ '^[a-f0-9]{64}$' or extension is null or coalesce(p_bytes, 0) not between 1 and 3145728
    then raise exception using errcode = '22023', message = 'invalid-receipt'; end if;
  pin_order := public.lock_owned_business_pin_order(p_owner_id, p_order_id);
  if pin_order.receipt_sha256 = p_sha256 then
    return query select null::text, false;
    return;
  end if;
  perform public.check_business_pin_receipt_open(pin_order, p_owner_id, p_sha256);
  select * into stage from public.business_pin_receipt_uploads o where o.order_id = p_order_id for update;
  if found and stage.expires_at > clock_timestamp() and stage.sha256 = p_sha256
      and stage.mime = p_mime and stage.bytes = p_bytes then
    return query select stage.path, true;
    return;
  end if;
  if pin_order.receipt_upload_attempts >= 8 then
    raise exception using errcode = '22023', message = 'receipt-attempt-limit';
  end if;
  if found then delete from public.business_pin_receipt_uploads o where o.order_id = p_order_id; end if;
  update public.business_pin_orders set receipt_upload_attempts = receipt_upload_attempts + 1 where id = p_order_id;
  upload_path := p_owner_id::text || '/' || p_order_id::text || '/' || gen_random_uuid()::text || '.' || extension;
  insert into public.business_pin_receipt_uploads(order_id, owner_id, path, sha256, mime, bytes, expires_at)
    values (p_order_id, p_owner_id, upload_path, p_sha256, p_mime, p_bytes,
      least(pin_order.payable_until, clock_timestamp() + interval '10 minutes'));
  return query select upload_path, true;
end;
$$;

create or replace function public.submit_business_pin_receipt(p_owner_id uuid, p_order_id uuid, p_sha256 text)
returns table(order_id uuid, is_new boolean)
language plpgsql security definer set search_path = ''
as $$
declare
  pin_order public.business_pin_orders%rowtype;
  stage public.business_pin_receipt_uploads%rowtype;
  violated_constraint text;
begin
  if p_order_id is null or coalesce(p_sha256, '') !~ '^[a-f0-9]{64}$'
    then raise exception using errcode = '22023', message = 'invalid-receipt'; end if;
  pin_order := public.lock_owned_business_pin_order(p_owner_id, p_order_id);
  if pin_order.receipt_sha256 = p_sha256 then
    return query select p_order_id, false;
    return;
  end if;
  perform public.check_business_pin_receipt_open(pin_order, p_owner_id, p_sha256);

  select * into stage from public.business_pin_receipt_uploads u
    where u.order_id = p_order_id and u.owner_id = p_owner_id and u.sha256 = p_sha256
      and u.expires_at > clock_timestamp() for update;
  if not found or not exists (select 1 from storage.objects o where o.bucket_id = 'business-pin-receipts' and o.name = stage.path
    and o.metadata->>'size' = stage.bytes::text and o.metadata->>'mimetype' = stage.mime)
  then raise exception using errcode = '22023', message = 'invalid-receipt'; end if;

  begin
    update public.business_pin_orders set receipt_path = stage.path, receipt_mime = stage.mime,
      receipt_bytes = stage.bytes, receipt_sha256 = stage.sha256, status = 'pending_review', submitted_at = clock_timestamp()
      where id = p_order_id;
  exception when unique_violation then
    get stacked diagnostics violated_constraint = constraint_name;
    if violated_constraint <> 'business_pin_orders_receipt_sha256_key' then raise; end if;
    raise exception using errcode = '22023', message = 'receipt-in-use';
  end;
  delete from public.business_pin_receipt_uploads u where u.order_id = p_order_id;
  return query select p_order_id, true;
end;
$$;

create or replace function public.queue_stale_business_pin_receipts(p_limit integer default 25)
returns void
language sql security definer set search_path = ''
as $$
  with expired as (
    select u.order_id from public.business_pin_receipt_uploads u where u.expires_at <= now()
      order by u.expires_at limit greatest(1, least(coalesce(p_limit, 25), 100)) for update skip locked
  )
  delete from public.business_pin_receipt_uploads u using expired e where u.order_id = e.order_id;
$$;

-- The first pass erases an accepted image immediately. A second pass covers
-- an already-issued duplicate upload that arrives after that erasure.
create or replace function public.complete_business_pin_receipt_cleanup(p_paths text[], p_cutoff timestamptz)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if coalesce(cardinality(p_paths), 0) not between 1 and 25 or p_cutoff is null then return; end if;
  delete from public.business_pin_receipt_cleanup q
    where q.path = any(p_paths) and q.not_before <= p_cutoff and not q.recheck_after_removal;
  update public.business_pin_receipt_cleanup q set
    recheck_after_removal = false, not_before = clock_timestamp() + interval '12 minutes'
    where q.path = any(p_paths) and q.not_before <= p_cutoff and q.recheck_after_removal;
end;
$$;

create or replace function public.scrub_deleted_owner_pin_orders()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.businesses b set pinned_until = null
    where b.pinned_until is not null and exists (select 1 from public.business_pin_orders o
      where o.business_id = b.id and o.owner_id = old.id and o.status = 'approved' and o.active_until = b.pinned_until);
  update public.business_pin_orders o set business_id = null, owner_id = null, business_name = 'کسب‌وکار حذف‌شده',
    recipient_card = null, recipient_name = null, transaction_reference = null, receipt_path = null, receipt_mime = null, receipt_bytes = null,
    status = case o.status when 'awaiting_payment' then 'expired' when 'pending_review' then 'rejected' else o.status end,
    reviewed_at = case when o.status = 'pending_review' then clock_timestamp() else o.reviewed_at end,
    rejection_reason = case when o.status in ('pending_review', 'rejected') then 'حساب مالک حذف شد.' else null end
    where o.owner_id = old.id;
  delete from public.business_pin_receipt_uploads u where u.owner_id = old.id;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function public.reserve_business_pin_receipt(uuid, uuid, text, text, integer),
  public.submit_business_pin_receipt(uuid, uuid, text), public.queue_stale_business_pin_receipts(integer),
  public.complete_business_pin_receipt_cleanup(text[], timestamptz),
  public.submit_business_pin_reference(uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.reserve_business_pin_receipt(uuid, uuid, text, text, integer),
  public.submit_business_pin_receipt(uuid, uuid, text), public.queue_stale_business_pin_receipts(integer),
  public.complete_business_pin_receipt_cleanup(text[], timestamptz)
  to service_role;

notify pgrst, 'reload schema';
