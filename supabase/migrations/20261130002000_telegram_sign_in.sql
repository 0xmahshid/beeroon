-- Passwordless Telegram identity is independent from notification-only links.
create table if not exists public.telegram_auth_identities (
  chat_id bigint primary key check (chat_id between 1 and 4503599627370495),
  user_id uuid not null unique references auth.users(id) on delete cascade
);
create table if not exists public.telegram_auth_challenges (
  browser_hash text primary key check (browser_hash ~ '^[a-f0-9]{64}$'),
  start_hash text not null unique check (start_hash ~ '^[a-f0-9]{64}$'),
  pin_hash text not null check (pin_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null default (now() + interval '5 minutes'),
  chat_id bigint check (chat_id between 1 and 4503599627370495),
  requested_at timestamptz,
  confirmed_at timestamptz,
  attempts smallint not null default 0 check (attempts between 0 and 5)
);
create index if not exists telegram_auth_challenges_expires_idx on public.telegram_auth_challenges(expires_at);
create index if not exists telegram_auth_challenges_chat_idx
  on public.telegram_auth_challenges(chat_id, requested_at desc) where confirmed_at is null;

alter table public.telegram_auth_identities enable row level security;
alter table public.telegram_auth_challenges enable row level security;
revoke all on public.telegram_auth_identities, public.telegram_auth_challenges from public, anon, authenticated;
grant select, insert, update, delete on public.telegram_auth_identities, public.telegram_auth_challenges to service_role;

create or replace function public.create_telegram_auth_challenge(p_browser_hash text, p_start_hash text, p_pin_hash text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  delete from public.telegram_auth_challenges where expires_at <= now();
  insert into public.telegram_auth_challenges(browser_hash, start_hash, pin_hash)
    values (p_browser_hash, p_start_hash, p_pin_hash);
end;
$$;

create or replace function public.bind_telegram_auth_challenge(p_start_hash text, p_chat_id bigint)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  if p_chat_id is null or p_chat_id not between 1 and 4503599627370495 then return false; end if;
  update public.telegram_auth_challenges
  set chat_id = p_chat_id, requested_at = now()
  where start_hash = p_start_hash and expires_at > now() and confirmed_at is null and attempts < 5
    and (chat_id is null or chat_id = p_chat_id);
  return found;
end;
$$;

create or replace function public.confirm_telegram_auth_challenge(p_start_hash text, p_chat_id bigint, p_pin_hash text)
returns text
language plpgsql
set search_path = ''
as $$
declare
  accepted boolean;
  used_attempts integer;
begin
  update public.telegram_auth_challenges
  set attempts = attempts + 1,
      confirmed_at = case when pin_hash = p_pin_hash then now() end
  where start_hash = p_start_hash and chat_id = p_chat_id and expires_at > now()
    and confirmed_at is null and attempts < 5
  returning confirmed_at is not null, attempts into accepted, used_attempts;

  if not found or (not accepted and used_attempts >= 5) then return 'expired'; end if;
  if accepted then return 'confirmed'; end if;
  return 'incorrect';
end;
$$;

create or replace function public.consume_telegram_auth_challenge(p_browser_hash text)
returns bigint
language plpgsql
set search_path = ''
as $$
declare
  verified_chat bigint;
begin
  delete from public.telegram_auth_challenges
  where browser_hash = p_browser_hash and expires_at > now() and confirmed_at is not null
  returning chat_id into verified_chat;
  return verified_chat;
end;
$$;

-- Resolve the owner after a concurrent first sign-in. Auth's unique email is
-- authoritative and the app metadata can be set only by the service role.
create or replace function public.ensure_telegram_identity(p_chat_id bigint, p_email text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  verified_user uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_chat_id::text, 63234));
  select user_id into verified_user from public.telegram_auth_identities where chat_id = p_chat_id;
  if found then return verified_user; end if;

  select id into verified_user from auth.users
  where lower(email) = lower(p_email) and raw_app_meta_data->>'beeroon_login' = 'telegram';
  if not found then return null; end if;

  insert into public.telegram_auth_identities(chat_id, user_id) values (p_chat_id, verified_user);
  insert into public.telegram_account_links(user_id, chat_id) values (verified_user, p_chat_id)
    on conflict do nothing;
  return verified_user;
end;
$$;

revoke all on function public.create_telegram_auth_challenge(text, text, text),
  public.bind_telegram_auth_challenge(text, bigint), public.confirm_telegram_auth_challenge(text, bigint, text),
  public.consume_telegram_auth_challenge(text), public.ensure_telegram_identity(bigint, text)
  from public, anon, authenticated;
grant execute on function public.create_telegram_auth_challenge(text, text, text),
  public.bind_telegram_auth_challenge(text, bigint), public.confirm_telegram_auth_challenge(text, bigint, text),
  public.consume_telegram_auth_challenge(text), public.ensure_telegram_identity(bigint, text)
  to service_role;
