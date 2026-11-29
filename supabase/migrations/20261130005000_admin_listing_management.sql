-- Moderator views receive status history and limited records of deletion.
create table if not exists public.deleted_business_listings (
  business_id uuid primary key,
  name text,
  business_type text not null,
  prior_status text not null,
  deleted_at timestamptz not null default now()
);
create index if not exists deleted_business_listings_deleted_at_idx
  on public.deleted_business_listings(deleted_at desc, business_id);

create table if not exists public.deleted_auth_accounts (
  account_id uuid primary key,
  created_at timestamptz,
  deleted_at timestamptz not null,
  listing_count integer not null check (listing_count >= 0)
);
create index if not exists deleted_auth_accounts_deleted_at_idx
  on public.deleted_auth_accounts(deleted_at desc, account_id);

create table if not exists public.business_review_history (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses(id) on delete cascade,
  version integer not null check (version > 0),
  prior_status text not null,
  status text not null,
  changed_at timestamptz not null default now()
);
create index if not exists business_review_history_listing_idx
  on public.business_review_history(business_id, changed_at desc, id);

alter table public.deleted_business_listings enable row level security;
alter table public.deleted_auth_accounts enable row level security;
alter table public.business_review_history enable row level security;
revoke all on public.deleted_business_listings, public.deleted_auth_accounts, public.business_review_history
  from public, anon, authenticated;
grant select on public.deleted_business_listings, public.deleted_auth_accounts, public.business_review_history
  to service_role;

create or replace function public.record_business_deletion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.deleted_business_listings (business_id, name, business_type, prior_status)
  values (old.id, case when old.status = 'approved' then left(old.name, 100) end, old.business_type, old.status)
  on conflict (business_id) do update set name = excluded.name, business_type = excluded.business_type,
    prior_status = excluded.prior_status, deleted_at = now();
  return old;
end;
$$;

revoke all on function public.record_business_deletion() from public, anon, authenticated;
drop trigger if exists record_business_deletion on public.businesses;
create trigger record_business_deletion after delete on public.businesses
  for each row execute function public.record_business_deletion();

create or replace function public.record_business_review_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  review_version integer;
begin
  if old.status is distinct from new.status then
    select r.version into review_version from public.business_reviews r where r.business_id = new.id;
    insert into public.business_review_history (business_id, version, prior_status, status)
    values (new.id, coalesce(review_version, 1), old.status, new.status);
  end if;
  return new;
end;
$$;

revoke all on function public.record_business_review_history() from public, anon, authenticated;
drop trigger if exists record_business_review_history on public.businesses;
create trigger record_business_review_history after update of status on public.businesses
  for each row execute function public.record_business_review_history();

create or replace function public.manage_business_review(
  p_business_id uuid, p_version integer, p_action text, p_rejection_reason text default null
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_status text;
  old_version integer;
  new_status text;
  notice text;
begin
  if p_action is null or p_action not in ('pause', 'requeue') or coalesce(p_version, 0) < 1 then
    raise exception using errcode = '22023', message = 'invalid-review-action';
  end if;
  select b.status into old_status from public.businesses b where b.id = p_business_id for update;
  if not found then return 'missing'; end if;
  select coalesce(
    (select r.version from public.business_reviews r where r.business_id = p_business_id), 1
  ) into old_version;
  if old_version <> p_version then return 'stale'; end if;

  if p_action = 'pause' and old_status = 'approved' then
    new_status := 'rejected';
    notice := coalesce(left(nullif(btrim(p_rejection_reason), ''), 600),
      'نمایش کسب‌وکارت فعلاً متوقف شده. اطلاعات رو در حساب من بررسی و بعد از اصلاح دوباره بفرست.');
  elsif p_action = 'requeue' and old_status = 'rejected' then
    new_status := 'pending';
  else
    return 'not_applicable';
  end if;

  insert into public.business_reviews as r (business_id, version, rejection_reason, submitted_at)
  values (p_business_id, old_version + 1, notice, now())
  on conflict (business_id) do update set
    version = excluded.version,
    rejection_reason = excluded.rejection_reason,
    reviewed_at = null,
    submitted_at = case when new_status = 'pending' then now() else r.submitted_at end;
  update public.businesses set status = new_status where id = p_business_id;
  return new_status;
end;
$$;

revoke all on function public.manage_business_review(uuid, integer, text, text) from public, anon, authenticated;
grant execute on function public.manage_business_review(uuid, integer, text, text) to service_role;

-- GoTrue soft-deletes a member before revoking sessions. Remove that member's
-- directory entries and Telegram identity in the same database transaction.
create or replace function public.remove_soft_deleted_account_data()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  removed_listings integer;
begin
  delete from public.businesses b using public.business_reviews r
    where b.id = r.business_id and r.owner_id = new.id;
  get diagnostics removed_listings = row_count;

  delete from public.telegram_auth_challenges c using public.telegram_auth_identities i
    where c.chat_id = i.chat_id and i.user_id = new.id;
  delete from public.telegram_auth_identities where user_id = new.id;
  delete from public.telegram_account_links where user_id = new.id;
  delete from public.telegram_link_codes where user_id = new.id;

  insert into public.deleted_auth_accounts(account_id, created_at, deleted_at, listing_count)
  values (new.id, new.created_at, new.deleted_at, removed_listings)
  on conflict (account_id) do nothing;

  return new;
end;
$$;

revoke all on function public.remove_soft_deleted_account_data() from public, anon, authenticated;
drop trigger if exists remove_soft_deleted_account_data on auth.users;
create trigger remove_soft_deleted_account_data
  after update of deleted_at on auth.users
  for each row when (old.deleted_at is null and new.deleted_at is not null)
  execute function public.remove_soft_deleted_account_data();
