create table if not exists public.telegram_account_links (
  user_id uuid primary key references auth.users(id) on delete cascade,
  chat_id bigint not null unique check (chat_id between 1 and 4503599627370495),
  linked_at timestamptz not null default now()
);

create table if not exists public.telegram_link_codes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code_hash text not null unique check (code_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null
);

alter table public.telegram_account_links enable row level security;
alter table public.telegram_link_codes enable row level security;
revoke all on public.telegram_account_links, public.telegram_link_codes from anon, authenticated;
grant select, insert, update, delete on public.telegram_account_links, public.telegram_link_codes to service_role;

create or replace function public.redeem_telegram_link(p_code_hash text, p_chat_id bigint)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_user_id uuid;
begin
  if p_chat_id is null or p_chat_id not between 1 and 4503599627370495 then
    return false;
  end if;

  select user_id into v_user_id
  from public.telegram_link_codes
  where code_hash = p_code_hash and expires_at > now();
  if v_user_id is null then
    return false;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user_id::text, 22197));
  delete from public.telegram_link_codes
  where user_id = v_user_id and code_hash = p_code_hash and expires_at > now();
  if not found then
    return false;
  end if;

  begin
    insert into public.telegram_account_links(user_id, chat_id)
    values (v_user_id, p_chat_id)
    on conflict (user_id) do update set chat_id = excluded.chat_id, linked_at = now();
  exception when unique_violation then
    return false;
  end;
  return true;
end;
$$;

create or replace function public.drop_telegram_link(p_user_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 22197));
  delete from public.telegram_link_codes where user_id = p_user_id;
  delete from public.telegram_account_links where user_id = p_user_id;
end;
$$;

revoke execute on function public.redeem_telegram_link(text, bigint) from public, anon, authenticated;
revoke execute on function public.drop_telegram_link(uuid) from public, anon, authenticated;
grant execute on function public.redeem_telegram_link(text, bigint) to service_role;
grant execute on function public.drop_telegram_link(uuid) to service_role;
