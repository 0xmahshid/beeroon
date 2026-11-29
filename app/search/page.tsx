import Link from "next/link";
import BusinessCard from "@/components/BusinessCard";
import { DirectoryEmpty, DirectoryPagination, directoryPage, locationParams } from "@/components/DirectoryControls";
import DirectorySearchForm from "@/components/DirectorySearchForm";
import EmitSearchEvents from "@/components/EmitSearchEvents";
import SearchFilters from "@/components/SearchFilters";
import { newUuid } from "@/lib/analytics";
import { DEFAULT_CITY_SLUG } from "@/lib/cities";
import { getBusinesses, getCities, getDirectory } from "@/lib/data";
import { getNeighborhoodBySlug } from "@/lib/neighborhoods";
import { parseFiltersFromUrl } from "@/lib/search-filters";

export const metadata = { title: "جست‌وجو | بیرون", description: "کسب‌وکارهای نزدیکت را پیدا کن و نشانی، ساعت کاری و راه تماس را ببین." };

const suggestions = ["کافه", "گل‌فروشی", "تعمیر موبایل", "دندان‌پزشک", "کلاس زبان"];

type SearchParams = Record<string, string | string[] | undefined>;

export default async function SearchPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 120) : "";
  const selectedCity = typeof params.city === "string" ? params.city : DEFAULT_CITY_SLUG;
  const selectedNeighborhood = typeof params.neighborhood === "string" ? params.neighborhood : undefined;
  const urlParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (typeof value === "string") urlParams.set(key, value);
  const filters = parseFiltersFromUrl(urlParams);

  const [{ categories, subcategories }, cities] = await Promise.all([getDirectory(), getCities()]);
  const city = cities.find((entry) => entry.slug === selectedCity) ?? cities.find((entry) => entry.slug === DEFAULT_CITY_SLUG) ?? cities[0];
  const neighborhood = await getNeighborhoodBySlug(city.slug, selectedNeighborhood);
  const businesses = await getBusinesses({ citySlug: city.slug, neighborhoodSlug: neighborhood?.slug, query, sortMode: filters.sort, filters });
  const page = directoryPage(businesses, urlParams.get("page") || undefined);
  const searchId = newUuid();
  const categoryNames = new Map(categories.map(({ id, name }) => [id, name]));
  const subcategoryNames = new Map(subcategories.map(({ id, name }) => [id, name]));
  const place = locationParams(city.slug, neighborhood?.slug);
  const filterReset = new URLSearchParams(place);
  if (query) filterReset.set("q", query);
  const browseHref = "/?" + place + "#directory";
  const isFiltered = filters.openNow || filters.verifiedOnly || filters.hasPhone || filters.hasDirections || filters.inPersonOnly || filters.onlineOnly;

  return (
    <div className="directory-wrap">
      <EmitSearchEvents searchId={searchId} query={query || undefined} city={city.slug} neighborhood={neighborhood?.slug} resultsCount={businesses.length} />
      <section className="directory-hero directory-search-hero">
        <p className="directory-kicker"><span aria-hidden="true">●</span> {city.name}{neighborhood && "، " + neighborhood.name}</p>
        <h1>چی می‌خوای پیدا کنی؟</h1>
        <DirectorySearchForm key={filterReset.toString()} cities={cities} city={city} query={query} neighborhood={neighborhood?.slug} />
        <div className="directory-chips" aria-label="جست‌وجوهای پیشنهادی">
          {suggestions.map((term) => {
            const suggested = new URLSearchParams(place);
            suggested.set("q", term);
            return <Link key={term} href={"/search?" + suggested} className="directory-chip">{term}</Link>;
          })}
        </div>
      </section>

      <div className="directory-section-head">
        <h2>{query ? <>نتیجهٔ «<bdi>{query}</bdi>»</> : <>کسب‌وکارهای {city.name}</>}</h2>
        <span>{businesses.length.toLocaleString("fa-IR")} نتیجه</span>
      </div>
      <SearchFilters key={urlParams.toString()} filters={filters} city={city.slug} neighborhood={neighborhood?.slug} query={query} resetHref={"/search?" + filterReset} />

      {businesses.length ? (
        <>
          <div className="directory-grid">
            {page.items.map((business) => (
              <BusinessCard key={business.id} b={business} categoryName={subcategoryNames.get(business.subcategory_id || "") || categoryNames.get(business.category_id)} searchId={searchId} query={query || undefined} city={city.slug} neighborhood={neighborhood?.slug} returnToSearch />
            ))}
          </div>
          <DirectoryPagination path="/search" params={urlParams} page={page.page} pageCount={page.pageCount} />
        </>
      ) : (
        <DirectoryEmpty
          title={isFiltered ? "با این فیلترها چیزی پیدا نشد" : query ? "نتیجه‌ای پیدا نشد" : neighborhood ? "این محله هنوز کسب‌وکاری نداره" : "اینجا هنوز کسب‌وکاری ثبت نشده"}
          description={isFiltered ? "فیلترها رو پاک کن و دوباره ببین." : query ? "با اسم کوتاه‌تر امتحان کن یا دسته‌ها رو ببین." : "می‌تونی جای دیگه‌ای رو بگردی یا یک کسب‌وکار ثبت کنی."}
        >
          {isFiltered && <Link href={"/search?" + filterReset} className="directory-button directory-primary">پاک کردن فیلترها</Link>}
          {neighborhood && !isFiltered && <Link href={"/search?" + new URLSearchParams({ city: city.slug, q: query })} className="directory-button directory-primary">جست‌وجو در کل شهر</Link>}
          <Link href={browseHref} className="directory-button">دیدن دسته‌ها</Link>
          {!query && !isFiltered && <Link href={"/register-business?" + place} className="directory-button">ثبت کسب‌وکار</Link>}
        </DirectoryEmpty>
      )}
    </div>
  );
}
