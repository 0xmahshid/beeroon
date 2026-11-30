create table if not exists public.go2viral_consultations (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  business_id uuid references public.businesses(id) on delete set null,
  business_name text not null,
  contact_name text not null check (char_length(btrim(contact_name)) between 2 and 100),
  contact_phone text not null check (contact_phone ~ '^09[0-9]{9}$'),
  package_id text check (package_id ~ '^[a-z][a-z0-9-]{0,39}$'),
  package_name text check (char_length(btrim(package_name)) between 2 and 100),
  notes text check (char_length(notes) <= 1000),
  status text not null default 'pending' check (status in ('pending', 'contacted', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((package_id is null) = (package_name is null))
);

create index if not exists go2viral_consultations_owner_idx
  on public.go2viral_consultations(owner_id, created_at desc);
create index if not exists go2viral_consultations_business_idx
  on public.go2viral_consultations(business_id);
create index if not exists go2viral_consultations_pending_idx
  on public.go2viral_consultations(created_at, id) where status = 'pending';

alter table public.go2viral_consultations enable row level security;
revoke all on public.go2viral_consultations from public, anon, authenticated, service_role;
grant select on public.go2viral_consultations to authenticated, service_role;
drop policy if exists "owner reads advertising consultations" on public.go2viral_consultations;
create policy "owner reads advertising consultations" on public.go2viral_consultations
  for select to authenticated using (owner_id = (select auth.uid()));

create or replace function public.submit_go2viral_consultation(
  p_owner_id uuid, p_business_id uuid, p_request_id uuid, p_contact_name text,
  p_contact_phone text, p_package_id text, p_package_name text, p_notes text
) returns table(consultation_id uuid, is_new boolean)
language plpgsql security definer set search_path = ''
as $$
declare
  listing_name text;
  previous_request public.go2viral_consultations%rowtype;
begin
  if p_business_id is null or p_request_id is null
    or coalesce(char_length(btrim(p_contact_name)), 0) not between 2 and 100
    or not coalesce(p_contact_phone ~ '^09[0-9]{9}$', false)
    or (p_package_id is null) <> (p_package_name is null)
    or (p_package_id is not null and p_package_id !~ '^[a-z][a-z0-9-]{0,39}$')
    or (p_package_name is not null and char_length(btrim(p_package_name)) not between 2 and 100)
    or char_length(p_notes) > 1000 then
    raise exception using errcode = '22023', message = 'invalid-input';
  end if;

  perform 1 from auth.users u where u.id = p_owner_id and u.deleted_at is null
    and (u.banned_until is null or u.banned_until <= now()) for share;
  if not found then raise exception using errcode = '42501', message = 'not-authenticated'; end if;

  perform pg_advisory_xact_lock(hashtextextended('go2viral:' || p_owner_id::text, 0));
  select b.name into listing_name from public.businesses b
    join public.business_reviews r on r.business_id = b.id
    where b.id = p_business_id and r.owner_id = p_owner_id
    for share of b, r;
  if not found then raise exception using errcode = '42501', message = 'not-owned'; end if;

  select * into previous_request from public.go2viral_consultations c where c.id = p_request_id;
  if found then
    if previous_request.owner_id <> p_owner_id or previous_request.business_id is distinct from p_business_id then
      raise exception using errcode = '22023', message = 'invalid-input';
    end if;
    return query select p_request_id, false;
    return;
  end if;

  if (select count(*) from public.go2viral_consultations c
    where c.owner_id = p_owner_id and c.created_at > now() - interval '1 hour') >= 6 then
    raise exception using errcode = 'P0001', message = 'rate-limited';
  end if;

  insert into public.go2viral_consultations (
    id, owner_id, business_id, business_name, contact_name, contact_phone, package_id, package_name, notes
  ) values (
    p_request_id, p_owner_id, p_business_id, listing_name, btrim(p_contact_name),
    p_contact_phone, p_package_id, btrim(p_package_name), nullif(btrim(p_notes), '')
  ) on conflict (id) do nothing;

  if not found then raise exception using errcode = '22023', message = 'invalid-input'; end if;
  return query select p_request_id, true;
end;
$$;

create or replace function public.resolve_go2viral_consultation(p_request_id uuid, p_status text)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if p_status is null or p_status not in ('contacted', 'cancelled') then
    raise exception using errcode = '22023', message = 'invalid-input';
  end if;
  update public.go2viral_consultations
    set status = p_status, updated_at = now() where id = p_request_id and status = 'pending';
  return found;
end;
$$;

create or replace function public.remove_soft_deleted_consultations()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.go2viral_consultations where owner_id = new.id;
  return new;
end;
$$;
drop trigger if exists remove_soft_deleted_consultations on auth.users;
create trigger remove_soft_deleted_consultations after update of deleted_at on auth.users
  for each row when (old.deleted_at is null and new.deleted_at is not null)
  execute function public.remove_soft_deleted_consultations();

revoke all on function public.submit_go2viral_consultation(uuid, uuid, uuid, text, text, text, text, text),
  public.resolve_go2viral_consultation(uuid, text), public.remove_soft_deleted_consultations()
  from public, anon, authenticated, service_role;
grant execute on function public.submit_go2viral_consultation(uuid, uuid, uuid, text, text, text, text, text),
  public.resolve_go2viral_consultation(uuid, text) to service_role;
