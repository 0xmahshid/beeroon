-- The phone used for review belongs to the private owner/staff record.
alter table public.business_reviews
  add column if not exists verification_phone text
  check (char_length(verification_phone) between 5 and 30);

create or replace function public.submit_owned_business_with_phone_visibility(
  p_owner_id uuid, p_business jsonb, p_show_phone boolean default null,
  p_shop jsonb default null, p_retry_id uuid default null, p_request_id uuid default null
) returns table(business_id uuid, version integer, is_new boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  submission record;
  private_phone text;
  show_phone boolean := p_show_phone;
begin
  -- Account retirement updates this auth row and removes existing listings
  -- before commit. Hold a shared lock so a stale session cannot add another.
  perform 1 from auth.users u where u.id = p_owner_id and u.deleted_at is null for share;
  if not found then
    raise exception using errcode = '42501', message = 'not-authenticated';
  end if;

  if show_phone is null and p_retry_id is not null and p_owner_id is not null then
    -- Use the same owner lock and row order as the original submit function.
    -- An older client retrying a private profile cannot turn its phone public.
    perform pg_advisory_xact_lock(hashtextextended(p_owner_id::text, 0));
    select r.verification_phone is null or b.phone is not null into show_phone
      from public.businesses b join public.business_reviews r on r.business_id = b.id
      where b.id = p_retry_id and r.owner_id = p_owner_id
      for update of b;
  end if;
  show_phone := coalesce(show_phone, true);

  select * into submission
  from public.submit_owned_business(p_owner_id, p_business, p_shop, p_retry_id, p_request_id);

  if submission.is_new then
    private_phone := nullif(btrim(p_business->>'phone'), '');
    update public.business_reviews r
      set verification_phone = private_phone
      where r.business_id = submission.business_id and r.owner_id = p_owner_id;
    if not show_phone then
      update public.businesses b set phone = null where b.id = submission.business_id;
    end if;
  end if;

  return query select submission.business_id, submission.version, submission.is_new;
end;
$$;

revoke all on function public.submit_owned_business_with_phone_visibility(uuid, jsonb, boolean, jsonb, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.submit_owned_business_with_phone_visibility(uuid, jsonb, boolean, jsonb, uuid, uuid)
  to service_role;

-- Ownership is decided by the signed Supabase session, never form input.
create or replace function public.delete_owned_business(p_business_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_id uuid := auth.uid();
begin
  if v_owner_id is null then return false; end if;

  delete from public.businesses b using public.business_reviews r
    where b.id = p_business_id and r.business_id = b.id and r.owner_id = v_owner_id;
  return found;
end;
$$;

revoke all on function public.delete_owned_business(uuid) from public, anon, authenticated;
grant execute on function public.delete_owned_business(uuid) to authenticated;

create or replace function public.set_owned_business_phone_visibility(p_business_id uuid, p_show_phone boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_id uuid := auth.uid();
  v_private_phone text;
  v_public_phone text;
  v_next_public_phone text;
begin
  if v_owner_id is null or p_show_phone is null then return false; end if;

  select b.phone, r.verification_phone into v_public_phone, v_private_phone
    from public.businesses b join public.business_reviews r on r.business_id = b.id
    where b.id = p_business_id and r.owner_id = v_owner_id
    for update of b;
  if not found then return false; end if;

  if v_private_phone is null and char_length(v_public_phone) between 5 and 30 then
    v_private_phone := v_public_phone;
    update public.business_reviews r set verification_phone = v_private_phone
      where r.business_id = p_business_id;
  end if;
  if p_show_phone and v_private_phone is null then return false; end if;

  v_next_public_phone := case when p_show_phone then v_private_phone end;
  if v_public_phone is distinct from v_next_public_phone then
    update public.businesses b set phone = v_next_public_phone where b.id = p_business_id;
  end if;
  return true;
end;
$$;

revoke all on function public.set_owned_business_phone_visibility(uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_owned_business_phone_visibility(uuid, boolean) to authenticated;
