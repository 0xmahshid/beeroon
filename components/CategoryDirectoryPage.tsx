import { notFound, redirect } from "next/navigation";
import CategoryResults from "@/components/CategoryResults";
import { DEFAULT_CITY_SLUG } from "@/lib/cities";
import { getBusinesses, getCityBySlug, getDirectory } from "@/lib/data";
import { getNeighborhoodBySlug } from "@/lib/neighborhoods";
import { onlineShopsHref, ONLINE_SHOPS_SLUG } from "@/lib/online-shop-directory";

type Selection = { slug: string; sub?: string };
type Query = Record<string, string | string[] | undefined>;

export default async function CategoryDirectoryPage({ params, searchParams }: { params: Promise<Selection>; searchParams: Promise<Query> }) {
  const [{ slug, sub }, query] = await Promise.all([params, searchParams]);
  const selectedCity = typeof query.city === "string" ? query.city : DEFAULT_CITY_SLUG;
  const selectedNeighborhood = typeof query.neighborhood === "string" ? query.neighborhood : undefined;
  const [directory, city] = await Promise.all([getDirectory(), getCityBySlug(selectedCity)]);
  const category = directory.categories.find((item) => item.slug === slug);
  if (!category) notFound();
  const subcategories = directory.subcategories.filter((item) => item.category_id === category.id);
  const selected = subcategories.find((item) => item.slug === sub);
  if (sub && !selected) notFound();
  if (slug === ONLINE_SHOPS_SLUG) redirect(onlineShopsHref(city.slug, selected?.slug));
  const neighborhood = await getNeighborhoodBySlug(city.slug, selectedNeighborhood);
  const businesses = await getBusinesses({ businessType: "physical", categorySlug: slug, subcategorySlug: sub, citySlug: city.slug, neighborhoodSlug: neighborhood?.slug });

  return (
    <CategoryResults category={category} selected={selected} subcategories={subcategories} businesses={businesses} city={city} neighborhood={neighborhood}
      query={{ price: Array.isArray(query.price) ? query.price.join(",") : query.price, sort: typeof query.sort === "string" ? query.sort : undefined, page: typeof query.page === "string" ? query.page : undefined }}
    />
  );
}
