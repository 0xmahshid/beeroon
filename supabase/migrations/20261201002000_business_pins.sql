alter table public.businesses add column if not exists pinned_until timestamptz;
create index if not exists businesses_approved_pin_idx on public.businesses(city_id, pinned_until)
  where status = 'approved' and pinned_until is not null;

-- A promotion changes placement without changing the editable profile snapshot.
create or replace function public.trigger_set_updated_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.pinned_until is distinct from old.pinned_until
    and (to_jsonb(new) - 'pinned_until' - 'updated_at') = (to_jsonb(old) - 'pinned_until' - 'updated_at') then
    new.updated_at := old.updated_at;
  else
    new.updated_at := now();
  end if;
  return new;
end;
$$;

create table if not exists public.business_pin_orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses(id) on delete set null,
  owner_id uuid references auth.users(id) on delete set null,
  business_name text not null,
  amount_toman integer not null check (amount_toman between 500000 and 500099),
  recipient_card text check (recipient_card ~ '^[0-9]{16}$'),
  recipient_name text check (char_length(recipient_name) between 2 and 100),
  status text not null default 'awaiting_payment'
    check (status in ('awaiting_payment', 'pending_review', 'approved', 'rejected', 'expired')),
  transaction_reference text check (transaction_reference ~ '^[A-Z0-9]{6,40}$'),
  reference_digest text unique check (reference_digest ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  payable_until timestamptz not null,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  active_from timestamptz,
  active_until timestamptz,
  rejection_reason text check (char_length(rejection_reason) between 1 and 600),
  check (payable_until > created_at),
  check ((status in ('pending_review', 'approved', 'rejected')) = (reference_digest is not null and submitted_at is not null)),
  check ((status in ('approved', 'rejected')) = (reviewed_at is not null)),
  check ((status = 'approved') = (active_from is not null and active_until is not null)),
  check ((status = 'rejected') = (rejection_reason is not null)),
  check (status <> 'approved' or active_until = active_from + interval '720 hours'),
  check ((owner_id is null and recipient_card is null and recipient_name is null and transaction_reference is null)
    or (owner_id is not null and recipient_card is not null and recipient_name is not null
      and ((transaction_reference is not null) = (reference_digest is not null))))
);
create unique index if not exists business_pin_orders_open_amount_idx on public.business_pin_orders(amount_toman)
  where status in ('awaiting_payment', 'pending_review');
create unique index if not exists business_pin_orders_open_listing_idx on public.business_pin_orders(business_id)
  where status in ('awaiting_payment', 'pending_review');
create index if not exists business_pin_orders_listing_idx on public.business_pin_orders(business_id);
create index if not exists business_pin_orders_owner_idx on public.business_pin_orders(owner_id, business_id, created_at desc);
create index if not exists business_pin_orders_previous_quote_idx on public.business_pin_orders(created_at desc, id);
create index if not exists business_pin_orders_review_idx on public.business_pin_orders(submitted_at, id) where status = 'pending_review';

create table if not exists public.business_pin_order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.business_pin_orders(id) on delete restrict,
  prior_status text,
  status text not null,
  changed_at timestamptz not null default clock_timestamp()
);
create index if not exists business_pin_order_events_order_idx on public.business_pin_order_events(order_id, id);

alter table public.business_pin_orders enable row level security;
alter table public.business_pin_order_events enable row level security;
revoke all on public.business_pin_orders, public.business_pin_order_events from public, anon, authenticated, service_role;
grant select (id, business_id, owner_id, business_name, amount_toman, recipient_card, recipient_name, status,
  transaction_reference, created_at, payable_until, submitted_at, reviewed_at, active_from, active_until, rejection_reason)
  on public.business_pin_orders to authenticated;
grant select on public.business_pin_orders, public.business_pin_order_events to service_role;
drop policy if exists "member reads own pin orders" on public.business_pin_orders;
create policy "member reads own pin orders" on public.business_pin_orders for select to authenticated
  using (owner_id = (select auth.uid()));

create or replace function public.preserve_business_pin_terms()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.amount_toman is distinct from old.amount_toman
    or (old.owner_id is not null and new.owner_id is not null and
      (new.recipient_card is distinct from old.recipient_card or new.recipient_name is distinct from old.recipient_name
        or (old.transaction_reference is not null and new.transaction_reference is distinct from old.transaction_reference)))
    or (old.reference_digest is not null and new.reference_digest is distinct from old.reference_digest)
    or (old.status = 'approved' and
      (new.active_from is distinct from old.active_from or new.active_until is distinct from old.active_until))
  then raise exception using errcode = '22023', message = 'immutable-pin-terms'; end if;
  if old.status = 'awaiting_payment' and old.business_id is not null and new.business_id is null then
    new.status := 'expired';
  end if;
  return new;
end;
$$;
revoke all on function public.preserve_business_pin_terms() from public, anon, authenticated, service_role;
drop trigger if exists preserve_business_pin_terms on public.business_pin_orders;
create trigger preserve_business_pin_terms before update on public.business_pin_orders
  for each row execute function public.preserve_business_pin_terms();

create or replace function public.record_business_pin_order_event()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.business_pin_order_events(order_id, prior_status, status)
      values (new.id, case when tg_op = 'UPDATE' then old.status end, new.status);
  end if;
  return new;
end;
$$;
revoke all on function public.record_business_pin_order_event() from public, anon, authenticated, service_role;
drop trigger if exists record_business_pin_order_event on public.business_pin_orders;
create trigger record_business_pin_order_event after insert or update on public.business_pin_orders
  for each row execute function public.record_business_pin_order_event();

create or replace function public.create_business_pin_order(
  p_owner_id uuid, p_business_id uuid, p_recipient_card text, p_recipient_name text
) returns setof public.business_pin_orders
language plpgsql security definer set search_path = ''
as $$
declare
  listing public.businesses%rowtype;
  pin_order public.business_pin_orders%rowtype;
  recipient text := btrim(p_recipient_name);
  last_amount integer;
  quoted_amount integer;
  quote_time timestamptz;
begin
  if p_business_id is null or coalesce(p_recipient_card, '') !~ '^[0-9]{16}$'
    or coalesce(char_length(recipient), 0) not between 2 and 100 or recipient ~ '[[:cntrl:]]'
  then raise exception using errcode = '22023', message = 'invalid-input'; end if;
  perform 1 from auth.users u where u.id = p_owner_id and u.deleted_at is null
    and (u.banned_until is null or u.banned_until <= now()) for share;
  if not found then raise exception using errcode = '42501', message = 'not-authenticated'; end if;

  -- Serialize allocation of the 100 exact amounts. An unpaid quote releases
  -- its amount at the deadline. A received reference reserves it until reviewed.
  perform pg_advisory_xact_lock(586049, 1);
  select b.* into listing from public.businesses b join public.business_reviews r on r.business_id = b.id
    where b.id = p_business_id and b.status = 'approved' and r.owner_id = p_owner_id for update of b;
  if not found then raise exception using errcode = '42501', message = 'pin-unavailable'; end if;
  quote_time := clock_timestamp();
  if listing.pinned_until > quote_time then raise exception using errcode = '22023', message = 'pin-active'; end if;

  with expired as (
    select o.id from public.business_pin_orders o
      where o.status = 'awaiting_payment' and o.payable_until <= quote_time
      for update skip locked
  )
  update public.business_pin_orders o set status = 'expired' from expired e where o.id = e.id;
  select o.* into pin_order from public.business_pin_orders o where o.business_id = p_business_id
    and o.owner_id = p_owner_id and o.status in ('awaiting_payment', 'pending_review');
  if found then
    return next pin_order;
    return;
  end if;

  select o.amount_toman into last_amount from public.business_pin_orders o order by o.created_at desc, o.id limit 1;
  select candidate.amount into quoted_amount
    from generate_series(1, 100) step
    cross join lateral (select 500000 + mod(coalesce(last_amount - 500000, -1) + step, 100) as amount) candidate
    where not exists (select 1 from public.business_pin_orders o
      where o.amount_toman = candidate.amount and o.status in ('awaiting_payment', 'pending_review'))
    order by step limit 1;
  if quoted_amount is null then raise exception using errcode = '22023', message = 'pin-capacity'; end if;

  insert into public.business_pin_orders(business_id, owner_id, business_name, amount_toman, recipient_card,
    recipient_name, created_at, payable_until)
    values (p_business_id, p_owner_id, listing.name, quoted_amount, p_recipient_card,
      recipient, quote_time, quote_time + interval '24 hours')
    returning * into pin_order;
  return next pin_order;
end;
$$;

create or replace function public.submit_business_pin_reference(p_owner_id uuid, p_order_id uuid, p_reference text)
returns table(order_id uuid, is_new boolean)
language plpgsql security definer set search_path = ''
as $$
declare
  v_business_id uuid;
  pin_order public.business_pin_orders%rowtype;
  reference text;
  digest text;
  submission_time timestamptz;
  violated_constraint text;
begin
  if p_order_id is null or coalesce(char_length(p_reference), 0) not between 6 and 100 then
    raise exception using errcode = '22023', message = 'invalid-input';
  end if;
  reference := upper(regexp_replace(translate(p_reference, '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789'), '[[:space:]-]+', '', 'g'));
  if reference !~ '^[A-Z0-9]{6,40}$' then raise exception using errcode = '22023', message = 'invalid-input'; end if;
  digest := encode(sha256(convert_to(reference, 'UTF8')), 'hex');
  perform 1 from auth.users u where u.id = p_owner_id and u.deleted_at is null
    and (u.banned_until is null or u.banned_until <= now()) for share;
  if not found then raise exception using errcode = '42501', message = 'not-authenticated'; end if;
  select o.business_id into v_business_id from public.business_pin_orders o where o.id = p_order_id and o.owner_id = p_owner_id;
  if not found then raise exception using errcode = '42501', message = 'pin-unavailable'; end if;
  perform 1 from public.businesses b where b.id = v_business_id for update;
  select o.* into pin_order from public.business_pin_orders o where o.id = p_order_id and o.owner_id = p_owner_id for update;
  if not found then raise exception using errcode = '42501', message = 'pin-unavailable'; end if;
  if pin_order.reference_digest = digest then
    return query select p_order_id, false;
    return;
  end if;
  submission_time := clock_timestamp();
  if pin_order.status = 'expired' or (pin_order.status = 'awaiting_payment' and pin_order.payable_until <= submission_time)
    then raise exception using errcode = '22023', message = 'pin-expired'; end if;
  if pin_order.status <> 'awaiting_payment' then raise exception using errcode = '22023', message = 'pin-closed'; end if;
  if not exists (select 1 from public.business_reviews r where r.business_id = pin_order.business_id and r.owner_id = p_owner_id)
    then raise exception using errcode = '42501', message = 'pin-unavailable'; end if;

  begin
    update public.business_pin_orders set transaction_reference = reference, reference_digest = digest,
      status = 'pending_review', submitted_at = submission_time where id = p_order_id;
  exception when unique_violation then
    get stacked diagnostics violated_constraint = constraint_name;
    if violated_constraint <> 'business_pin_orders_reference_digest_key' then raise; end if;
    raise exception using errcode = '22023', message = 'reference-in-use';
  end;
  return query select p_order_id, true;
end;
$$;

create or replace function public.review_business_pin(p_order_id uuid, p_status text, p_rejection_reason text default null)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_owner_id uuid;
  v_business_id uuid;
  owner_active boolean;
  listing public.businesses%rowtype;
  pin_order public.business_pin_orders%rowtype;
  review_time timestamptz;
  expires_at timestamptz;
begin
  if p_order_id is null or p_status is null or p_status not in ('approved', 'rejected') then
    raise exception using errcode = '22023', message = 'invalid-review';
  end if;
  select o.owner_id, o.business_id into v_owner_id, v_business_id from public.business_pin_orders o where o.id = p_order_id;
  if not found then return 'missing'; end if;
  select u.deleted_at is null and (u.banned_until is null or u.banned_until <= now()) into owner_active
    from auth.users u where u.id = v_owner_id for share;
  select b.* into listing from public.businesses b where b.id = v_business_id for update;
  select o.* into pin_order from public.business_pin_orders o where o.id = p_order_id for update;
  if not found then return 'missing'; end if;
  if pin_order.status in ('approved', 'rejected') then return 'already_' || pin_order.status; end if;
  if pin_order.status <> 'pending_review' then return 'not_pending'; end if;
  review_time := clock_timestamp();

  if p_status = 'rejected' then
    update public.business_pin_orders set status = 'rejected', reviewed_at = review_time,
      rejection_reason = coalesce(left(nullif(btrim(p_rejection_reason), ''), 600),
        'پرداخت تأیید نشد. اگر مبلغ از حسابت کم شده، شمارهٔ پیگیری را برای پشتیبانی بفرست.')
      where id = p_order_id;
    return 'rejected';
  end if;
  if owner_active is distinct from true or pin_order.owner_id is distinct from v_owner_id
    or listing.id is distinct from pin_order.business_id or listing.status is distinct from 'approved'
    or listing.pinned_until > review_time
    or not exists (select 1 from public.business_reviews r where r.business_id = listing.id and r.owner_id = pin_order.owner_id)
  then return 'not_eligible'; end if;

  expires_at := review_time + interval '720 hours';
  update public.businesses set pinned_until = expires_at where id = listing.id;
  update public.business_pin_orders set status = 'approved', reviewed_at = review_time, active_from = review_time,
    active_until = expires_at where id = p_order_id;
  return 'approved';
end;
$$;

-- Preserve the audit and duplicate-prevention digest after account deletion.
-- Clear customer associations and payment instructions as part of the same transaction.
create or replace function public.scrub_deleted_owner_pin_orders()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.businesses b set pinned_until = null
    where b.pinned_until is not null and exists (select 1 from public.business_pin_orders o
      where o.business_id = b.id and o.owner_id = old.id and o.status = 'approved' and o.active_until = b.pinned_until);
  update public.business_pin_orders o set business_id = null, owner_id = null, business_name = 'کسب‌وکار حذف‌شده',
    recipient_card = null, recipient_name = null, transaction_reference = null,
    status = case o.status when 'awaiting_payment' then 'expired' when 'pending_review' then 'rejected' else o.status end,
    reviewed_at = case when o.status = 'pending_review' then clock_timestamp() else o.reviewed_at end,
    rejection_reason = case when o.status in ('pending_review', 'rejected') then 'حساب مالک حذف شد.' else null end
    where o.owner_id = old.id;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.scrub_deleted_owner_pin_orders() from public, anon, authenticated, service_role;
drop trigger if exists scrub_deleted_owner_pin_orders on auth.users;
create trigger scrub_deleted_owner_pin_orders after update of deleted_at on auth.users
  for each row when (old.deleted_at is null and new.deleted_at is not null)
  execute function public.scrub_deleted_owner_pin_orders();
drop trigger if exists scrub_hard_deleted_owner_pin_orders on auth.users;
create trigger scrub_hard_deleted_owner_pin_orders before delete on auth.users
  for each row execute function public.scrub_deleted_owner_pin_orders();

revoke all on function public.create_business_pin_order(uuid, uuid, text, text),
  public.submit_business_pin_reference(uuid, uuid, text), public.review_business_pin(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.create_business_pin_order(uuid, uuid, text, text),
  public.submit_business_pin_reference(uuid, uuid, text), public.review_business_pin(uuid, text, text)
  to service_role;

notify pgrst, 'reload schema';
