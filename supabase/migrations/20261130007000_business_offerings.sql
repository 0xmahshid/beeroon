alter table public.businesses
  add column if not exists offerings text[] not null default '{}'::text[]
  check (cardinality(offerings) <= 12);

insert into public.subcategories (category_id, slug, name)
select c.id, 'equestrian-supplies', 'فروشگاه لوازم سوارکاری'
from public.categories c
where c.slug = 'sport' and not exists (
  select 1 from public.subcategories s where s.category_id = c.id and s.slug = 'equestrian-supplies'
);

create or replace function public.validate_business_offerings(p_offerings text[])
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_offerings is null or cardinality(p_offerings) > 12 or coalesce(array_ndims(p_offerings), 1) <> 1 or exists (
    select 1 from unnest(p_offerings) as submitted(label)
    where label is null or char_length(btrim(label)) not between 2 and 60 or label ~ '[[:cntrl:]<>]'
  ) then
    raise exception using errcode = '22023', message = 'invalid-input';
  end if;

  return coalesce((select array_agg(label order by position)
    from (select btrim(label) as label, min(position) as position
      from unnest(p_offerings) with ordinality as submitted(label, position)
      group by btrim(label)) as cleaned), '{}'::text[]);
end;
$$;

revoke all on function public.validate_business_offerings(text[]) from public, anon, authenticated;

-- Keep the older submission RPC compatible and take part in the same transaction.
create or replace function public.submit_owned_business_with_offerings(
  p_owner_id uuid, p_business jsonb, p_show_phone boolean default null,
  p_shop jsonb default null, p_retry_id uuid default null, p_request_id uuid default null
) returns table(business_id uuid, version integer, is_new boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  submission record;
  labels text[];
begin
  if p_business ? 'offerings' then
    if jsonb_typeof(p_business->'offerings') <> 'array' then
      raise exception using errcode = '22023', message = 'invalid-input';
    end if;
    if jsonb_array_length(p_business->'offerings') > 12 or exists (
      select 1 from jsonb_array_elements(p_business->'offerings') as entry(label)
      where jsonb_typeof(label) <> 'string'
    ) then
      raise exception using errcode = '22023', message = 'invalid-input';
    end if;
    labels := public.validate_business_offerings(array(select jsonb_array_elements_text(p_business->'offerings')));
  end if;

  select * into submission from public.submit_owned_business_with_phone_visibility(
    p_owner_id, p_business, p_show_phone, p_shop, p_retry_id, p_request_id);

  if submission.is_new and labels is not null then
    update public.businesses b set offerings = labels where b.id = submission.business_id;
  end if;
  return query select submission.business_id, submission.version, submission.is_new;
end;
$$;

revoke all on function public.submit_owned_business_with_offerings(uuid, jsonb, boolean, jsonb, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.submit_owned_business_with_offerings(uuid, jsonb, boolean, jsonb, uuid, uuid)
  to service_role;

create or replace function public.set_owned_business_offerings(p_business_id uuid, p_offerings text[])
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_id uuid := auth.uid();
  labels text[];
  current_labels text[];
begin
  perform 1 from auth.users u where u.id = v_owner_id and u.deleted_at is null for share;
  if not found then return false; end if;

  labels := public.validate_business_offerings(p_offerings);
  select b.offerings into current_labels
    from public.businesses b join public.business_reviews r on r.business_id = b.id
    where b.id = p_business_id and b.status = 'approved' and r.owner_id = v_owner_id
    for update of b;
  if not found then return false; end if;

  if current_labels is distinct from labels then
    update public.businesses b set offerings = labels where b.id = p_business_id;
  end if;
  return true;
end;
$$;

revoke all on function public.set_owned_business_offerings(uuid, text[]) from public, anon, authenticated;
grant execute on function public.set_owned_business_offerings(uuid, text[]) to authenticated;

alter table public.business_reports drop constraint if exists business_reports_reason_check;
alter table public.business_reports add constraint business_reports_reason_check
  check (reason in ('wrong_phone', 'wrong_address', 'closed', 'wrong_category', 'wrong_offering', 'other'));

create or replace function public.list_repeated_unmatched_searches()
returns table(search_term text, city_slug text, searchers bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select btrim(e.query), e.city, count(distinct e.anonymous_session_id) as searchers
  from public.analytics_events e
  where public.is_admin() and e.event_name = 'search_no_results'
    and e.created_at >= now() - interval '30 days'
    and char_length(btrim(e.query)) between 2 and 100
    and e.city is not null
  group by btrim(e.query), e.city
  having count(distinct e.anonymous_session_id) >= 2
  order by searchers desc, 2, 1
  limit 15;
$$;

revoke all on function public.list_repeated_unmatched_searches() from public, anon, authenticated;
grant execute on function public.list_repeated_unmatched_searches() to authenticated;

notify pgrst, 'reload schema';
