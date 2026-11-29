create index if not exists businesses_public_city_page_idx
  on public.businesses (city_id, id) where status = 'approved';

create index if not exists businesses_public_category_page_idx
  on public.businesses (city_id, category_id, id) where status = 'approved';

create index if not exists businesses_public_neighborhood_page_idx
  on public.businesses (city_id, neighborhood_slug, id) where status = 'approved';
