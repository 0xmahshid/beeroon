create table if not exists public.telegram_outbox (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in (
    'registration-pending', 'registration-approved', 'registration-rejected',
    'edit-pending', 'edit-approved', 'edit-rejected',
    'pin-pending', 'pin-approved', 'pin-rejected',
    'go2viral-pending', 'go2viral-contacted', 'go2viral-cancelled'
  )),
  entity_id uuid not null,
  version integer not null check (version >= 1),
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  lease_token uuid,
  lease_until timestamptz,
  completed_at timestamptz,
  unique (kind, entity_id, version)
);

alter table public.telegram_outbox enable row level security;
revoke all on public.telegram_outbox from public, anon, authenticated, service_role;
create index if not exists telegram_outbox_pending_idx on public.telegram_outbox (next_attempt_at, id)
  where completed_at is null;
create index if not exists telegram_outbox_completed_idx on public.telegram_outbox (completed_at)
  where completed_at is not null;

-- The committed review, payment, or consultation and its notification share a
-- transaction. Delivery looks up the current record and notification consent.
create or replace function public.queue_telegram_notification()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  event_kind text;
  entity uuid;
  event_version integer := 1;
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then return new; end if;
  case tg_table_name
    when 'businesses' then
      event_kind := 'registration-' || new.status;
      entity := new.id;
      event_version := coalesce((select r.version from public.business_reviews r where r.business_id = new.id), 1);
    when 'business_edit_reviews' then
      event_kind := 'edit-' || new.status;
      entity := new.business_id;
      event_version := new.version;
    when 'business_pin_orders' then
      if new.owner_id is null or new.status not in ('pending_review', 'approved', 'rejected') then return new; end if;
      event_kind := 'pin-' || case when new.status = 'pending_review' then 'pending' else new.status end;
      entity := new.id;
    when 'go2viral_consultations' then
      event_kind := 'go2viral-' || new.status;
      entity := new.id;
    else return new;
  end case;

  insert into public.telegram_outbox (kind, entity_id, version) values (event_kind, entity, event_version)
    on conflict (kind, entity_id, version) do nothing;
  return new;
end;
$$;

revoke all on function public.queue_telegram_notification() from public, anon, authenticated, service_role;

drop trigger if exists telegram_registration_notification on public.businesses;
create trigger telegram_registration_notification after insert or update of status on public.businesses
  for each row execute function public.queue_telegram_notification();
drop trigger if exists telegram_edit_notification on public.business_edit_reviews;
create trigger telegram_edit_notification after insert or update of status on public.business_edit_reviews
  for each row execute function public.queue_telegram_notification();
drop trigger if exists telegram_pin_notification on public.business_pin_orders;
create trigger telegram_pin_notification after insert or update of status on public.business_pin_orders
  for each row execute function public.queue_telegram_notification();
drop trigger if exists telegram_consultation_notification on public.go2viral_consultations;
create trigger telegram_consultation_notification after insert or update of status on public.go2viral_consultations
  for each row execute function public.queue_telegram_notification();

create or replace function public.claim_telegram_outbox(p_limit integer default 6)
returns table(id uuid, kind text, entity_id uuid, version integer, lease_token uuid)
language sql security definer set search_path = ''
as $$
  with ready as (
    select item.id from public.telegram_outbox item
    where item.completed_at is null and item.next_attempt_at <= now()
      and (item.lease_until is null or item.lease_until <= now())
    order by item.next_attempt_at, item.id
    limit greatest(1, least(coalesce(p_limit, 6), 30))
    for update skip locked
  )
  update public.telegram_outbox item set attempts = item.attempts + 1,
      lease_token = gen_random_uuid(), lease_until = now() + interval '2 minutes'
    from ready where item.id = ready.id
    returning item.id, item.kind, item.entity_id, item.version, item.lease_token;
$$;

create or replace function public.finish_telegram_outbox(p_id uuid, p_lease_token uuid, p_outcome text)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if p_outcome is null or p_outcome not in ('sent', 'skip', 'retry') then
    raise exception using errcode = '22023', message = 'invalid-outcome';
  end if;
  update public.telegram_outbox item set lease_token = null, lease_until = null,
      completed_at = case when p_outcome <> 'retry' then now() else null end,
      next_attempt_at = case when p_outcome = 'retry'
        then now() + make_interval(secs => 30 * (1 << least(item.attempts - 1, 8))) else item.next_attempt_at end
    where item.id = p_id and item.lease_token = p_lease_token and item.completed_at is null;
  return found;
end;
$$;

create or replace function public.prune_telegram_outbox()
returns void language sql security definer set search_path = ''
as $$
  delete from public.telegram_outbox where completed_at < now() - interval '30 days';
$$;

revoke all on function public.claim_telegram_outbox(integer), public.finish_telegram_outbox(uuid, uuid, text), public.prune_telegram_outbox()
  from public, anon, authenticated, service_role;
grant execute on function public.claim_telegram_outbox(integer), public.finish_telegram_outbox(uuid, uuid, text), public.prune_telegram_outbox()
  to service_role;

notify pgrst, 'reload schema';
