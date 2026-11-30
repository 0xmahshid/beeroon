create table if not exists public.phone_auth_challenges (
  browser_hash text primary key check (browser_hash ~ '^[a-f0-9]{64}$'),
  mobile_key text not null check (mobile_key ~ '^[a-f0-9]{64}$'),
  pin_hash text not null check (pin_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null default (now() + interval '5 minutes'),
  attempts smallint not null default 0 check (attempts between 0 and 5)
);
create index if not exists phone_auth_challenges_expires_idx on public.phone_auth_challenges(expires_at);

-- Send reservations count SMS attempts across all application instances. Pseudonyms
-- do not include a phone number or an IP address in the ledger.
create table if not exists public.phone_auth_sends (
  browser_hash text primary key check (browser_hash ~ '^[a-f0-9]{64}$'),
  mobile_key text not null check (mobile_key ~ '^[a-f0-9]{64}$'),
  connection_key text not null check (connection_key ~ '^[a-f0-9]{64}$'),
  sent_at timestamptz not null default now()
);
create index if not exists phone_auth_sends_sent_idx on public.phone_auth_sends(sent_at);
create index if not exists phone_auth_sends_mobile_idx on public.phone_auth_sends(mobile_key, sent_at);
create index if not exists phone_auth_sends_connection_idx on public.phone_auth_sends(connection_key, sent_at);

alter table public.phone_auth_challenges enable row level security;
alter table public.phone_auth_sends enable row level security;
revoke all on public.phone_auth_challenges, public.phone_auth_sends from public, anon, authenticated;
grant select, insert, update, delete on public.phone_auth_challenges, public.phone_auth_sends to service_role;

create or replace function public.reserve_phone_auth_send(
  p_browser_hash text, p_mobile_key text, p_connection_key text, p_pin_hash text,
  p_previous_browser_hash text, p_daily_limit integer
) returns integer
language plpgsql
set search_path = ''
as $$
begin
  if p_daily_limit is null or p_daily_limit not between 1 and 1000 then return 86400; end if;

  perform pg_advisory_xact_lock(581774, 1);
  delete from public.phone_auth_sends where sent_at <= now() - interval '24 hours';
  delete from public.phone_auth_challenges where expires_at <= now();

  if exists (
    select 1 from public.phone_auth_sends
    where mobile_key = p_mobile_key and sent_at > now() - interval '1 minute'
  ) then return 60; end if;

  if (
    select count(*) from public.phone_auth_sends
    where mobile_key = p_mobile_key and sent_at > now() - interval '1 hour'
  ) >= 4 or (
    select count(*) from public.phone_auth_sends
    where connection_key = p_connection_key and sent_at > now() - interval '1 hour'
  ) >= 24 then return 3600; end if;

  if (select count(*) from public.phone_auth_sends where mobile_key = p_mobile_key) >= 8
     or (select count(*) from public.phone_auth_sends where connection_key = p_connection_key) >= 80
     or (select count(*) from public.phone_auth_sends) >= p_daily_limit
  then return 86400; end if;

  delete from public.phone_auth_challenges where browser_hash = p_previous_browser_hash;
  insert into public.phone_auth_sends(browser_hash, mobile_key, connection_key)
    values (p_browser_hash, p_mobile_key, p_connection_key);
  insert into public.phone_auth_challenges(browser_hash, mobile_key, pin_hash)
    values (p_browser_hash, p_mobile_key, p_pin_hash);
  return 0;
end;
$$;

create or replace function public.verify_phone_auth_challenge(p_browser_hash text, p_mobile_key text, p_pin_hash text)
returns text
language plpgsql
set search_path = ''
as $$
declare
  accepted boolean;
  used_attempts integer;
begin
  update public.phone_auth_challenges
  set attempts = attempts + 1
  where browser_hash = p_browser_hash and mobile_key = p_mobile_key and expires_at > now() and attempts < 5
  returning pin_hash = p_pin_hash, attempts into accepted, used_attempts;

  if not found then return 'expired'; end if;
  if accepted or used_attempts >= 5 then
    delete from public.phone_auth_challenges where browser_hash = p_browser_hash;
    if accepted then return 'verified'; end if;
    return 'expired';
  end if;
  return 'incorrect';
end;
$$;

-- A verified mobile number identifies only an account created by this method.
-- Reusing a number already attached to an unrelated account cannot sign it in.
create or replace function public.phone_auth_user_id(p_phone text)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select id from auth.users
  where p_phone ~ '^989[0-9]{9}$' and phone in (p_phone, '+' || p_phone)
    and phone_confirmed_at is not null and deleted_at is null
    and raw_app_meta_data->>'beeroon_login' = 'phone'
  limit 1;
$$;

revoke all on function public.reserve_phone_auth_send(text, text, text, text, text, integer),
  public.verify_phone_auth_challenge(text, text, text), public.phone_auth_user_id(text)
  from public, anon, authenticated;
grant execute on function public.reserve_phone_auth_send(text, text, text, text, text, integer),
  public.verify_phone_auth_challenge(text, text, text), public.phone_auth_user_id(text)
  to service_role;
