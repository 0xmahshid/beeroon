alter table public.business_reports
  add column if not exists owner_notice_id uuid not null default gen_random_uuid();
create unique index if not exists business_reports_owner_notice_id_idx on public.business_reports (owner_notice_id);

create or replace function public.queue_owner_business_report_notice()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if exists (
    select 1 from public.businesses b
    join public.business_reviews r on r.business_id = b.id
    join public.telegram_account_links t on t.user_id = r.owner_id
    where b.id = new.business_id and b.status = 'approved'
  ) then
    insert into public.telegram_outbox (kind, entity_id, version)
    values ('owner_business_report_reviewed', new.owner_notice_id, 1)
    on conflict (kind, entity_id, version) do nothing;
  end if;
  return new;
end;
$$;

revoke all on function public.queue_owner_business_report_notice() from public, anon, authenticated, service_role;

drop trigger if exists telegram_owner_business_report_notice on public.business_reports;
create trigger telegram_owner_business_report_notice after update of status on public.business_reports
  for each row when (old.status = 'received' and new.status = 'reviewed')
  execute function public.queue_owner_business_report_notice();

notify pgrst, 'reload schema';
