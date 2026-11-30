-- Installment methods are part of the moderated business profile.
alter table public.businesses
  add column if not exists installment_methods text[] not null default '{}'::text[]
  check (installment_methods = array_remove(array[
    case when 'direct' = any(installment_methods) then 'direct' end,
    case when 'digipay' = any(installment_methods) then 'digipay' end,
    case when 'snapppay' = any(installment_methods) then 'snapppay' end
  ], null));

create index if not exists businesses_public_installment_methods_idx
  on public.businesses using gin (installment_methods)
  where status = 'approved';

create or replace function public.normalize_installment_methods(p_methods text[])
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_methods is null or cardinality(p_methods) > 3 or exists (
    select 1 from unnest(p_methods) as submitted(method)
    where method is null or method not in ('direct', 'digipay', 'snapppay')
  ) then
    raise exception using errcode = '22023', message = 'invalid-input';
  end if;

  return coalesce((select array_agg(method order by position)
    from unnest(array['direct', 'digipay', 'snapppay']) with ordinality as supported(method, position)
    where method = any(p_methods)), '{}'::text[]);
end;
$$;

revoke all on function public.normalize_installment_methods(text[]) from public, anon, authenticated;

-- Keep the existing RPC and make the new JSON field optional for older clients.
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
  selected_methods text[];
begin
  -- Keep submission serialized with account retirement.
  perform 1 from auth.users u where u.id = p_owner_id and u.deleted_at is null for share;
  if not found then
    raise exception using errcode = '42501', message = 'not-authenticated';
  end if;

  if show_phone is null and p_retry_id is not null then
    -- Existing clients retrying a private profile cannot expose its phone.
    perform pg_advisory_xact_lock(hashtextextended(p_owner_id::text, 0));
    select b.phone is not null into show_phone
      from public.businesses b join public.business_reviews r on r.business_id = b.id
      where b.id = p_retry_id and r.owner_id = p_owner_id
      for update of b;
  end if;
  show_phone := coalesce(show_phone, false);

  select * into submission
  from public.submit_owned_business(p_owner_id, p_business, p_shop, p_retry_id, p_request_id);

  if submission.is_new then
    if p_business ? 'installment_methods' then
      if jsonb_typeof(p_business->'installment_methods') <> 'array' then
        raise exception using errcode = '22023', message = 'invalid-input';
      end if;
      if jsonb_array_length(p_business->'installment_methods') > 3 then
        raise exception using errcode = '22023', message = 'invalid-input';
      end if;

      selected_methods := public.normalize_installment_methods(
        array(select jsonb_array_elements_text(p_business->'installment_methods')));
    end if;

    private_phone := nullif(btrim(p_business->>'phone'), '');
    update public.business_reviews r
      set verification_phone = private_phone
      where r.business_id = submission.business_id and r.owner_id = p_owner_id;
    if not show_phone or selected_methods is not null then
      update public.businesses b set
        phone = case when show_phone then b.phone end,
        installment_methods = coalesce(selected_methods, b.installment_methods)
        where b.id = submission.business_id;
    end if;
  end if;

  return query select submission.business_id, submission.version, submission.is_new;
end;
$$;

revoke all on function public.submit_owned_business_with_phone_visibility(uuid, jsonb, boolean, jsonb, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.submit_owned_business_with_phone_visibility(uuid, jsonb, boolean, jsonb, uuid, uuid)
  to service_role;

-- Payment declarations can be corrected by the owner of a published profile.
create or replace function public.set_owned_business_installments(p_business_id uuid, p_methods text[])
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_id uuid := auth.uid();
  current_methods text[];
  selected_methods text[];
begin
  perform 1 from auth.users u where u.id = v_owner_id and u.deleted_at is null for share;
  if not found then return false; end if;

  selected_methods := public.normalize_installment_methods(p_methods);
  select b.installment_methods into current_methods
    from public.businesses b join public.business_reviews r on r.business_id = b.id
    where b.id = p_business_id and b.status = 'approved' and r.owner_id = v_owner_id
    for update of b;
  if not found then return false; end if;

  if current_methods is distinct from selected_methods then
    update public.businesses b set installment_methods = selected_methods where b.id = p_business_id;
  end if;
  return true;
end;
$$;

revoke all on function public.set_owned_business_installments(uuid, text[]) from public, anon, authenticated;
grant execute on function public.set_owned_business_installments(uuid, text[]) to authenticated;

notify pgrst, 'reload schema';
