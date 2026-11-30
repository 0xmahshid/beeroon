import Link from "next/link";
import BusinessCard from "@/components/BusinessCard";
import { DirectoryEmpty, DirectoryModes, DirectoryPagination, directoryPage, locationParams } from "@/components/DirectoryControls";
import DirectorySearchForm from "@/components/DirectorySearchForm";
import EmitSearchEvents from "@/components/EmitSearchEvents";
import SearchFilters from "@/components/SearchFilters";
import { newUuid } from "@/lib/analytics";
import { DEFAULT_CITY_SLUG } from "@/lib/cities";
import { getBusinesses, getCities, getDirectory } from "@/lib/data";
import { getNeighborhoodBySlug } from "@/lib/neighborhoods";
import { extractInstallmentSearch, installmentLabels } from "@/lib/installments";
import { onlineShopsHref, ONLINE_SHOPS_SLUG } from "@/lib/online-shop-directory";
import { parseFiltersFromUrl } from "@/lib/search-filters";
import { relatedSearchCategories } from "@/lib/search-intent";
import type { Business } from "@/lib/types";

export const metadata = { title: "جست‌وجو | بیرون", description: "کسب‌وکارهای نزدیکت را پیدا کن و نشانی، ساعت کاری و راه تماس را ببین." };

const suggestions = ["لباس بچگانه", "کافه", "گل‌فروشی", "تعمیر موبایل", "دندان‌پزشک"];

type SearchParams = Record<string, string | string[] | undefined>;

export default async function SearchPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 120) : "";
  const selectedCity = typeof params.city === "string" ? params.city : DEFAULT_CITY_SLUG;
  const selectedNeighborhood = typeof params.neighborhood === "string" ? params.neighborhood : undefined;
  const urlParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (typeof value === "string") urlParams.set(key, value);
  const filters = parseFiltersFromUrl(urlParams);
  const installmentSearch = extractInstallmentSearch(query);
  filters.installment ??= installmentSearch.filter;

  const [{ categories, subcategories }, cities] = await Promise.all([getDirectory(), getCities()]);
  const city = cities.find((entry) => entry.slug === selectedCity) ?? cities.find((entry) => entry.slug === DEFAULT_CITY_SLUG) ?? cities[0];
  const neighborhood = await getNeighborhoodBySlug(city.slug, selectedNeighborhood);
  const scope = { businessType: "physical" as const, citySlug: city.slug, neighborhoodSlug: neighborhood?.slug, sortMode: filters.sort, filters };
  const businesses = await getBusinesses({ ...scope, query: installmentSearch.term, promotePins: true });
  const page = directoryPage(businesses, urlParams.get("page") || undefined);
  const related = businesses.length ? [] : relatedSearchCategories(installmentSearch.term, categories, subcategories)
    .filter(({ category }) => category !== ONLINE_SHOPS_SLUG);
  const inquiryTopic = related.find(({ category, specialty }) => category === "sport" && specialty === "equestrian-supplies");
  const inquiries = inquiryTopic
    ? (await getBusinesses({ ...scope, categorySlug: inquiryTopic.category, subcategorySlug: inquiryTopic.specialty })).slice(0, 3)
    : [];
  const searchId = newUuid();
  const categoryNames = new Map(categories.map(({ id, name }) => [id, name]));
  const subcategoryNames = new Map(subcategories.map(({ id, name }) => [id, name]));
  const place = locationParams(city.slug, neighborhood?.slug);
  const filterReset = new URLSearchParams(place);
  if (installmentSearch.term) filterReset.set("q", installmentSearch.term);
  const installmentToggle = new URLSearchParams(urlParams);
  installmentToggle.set("city", city.slug);
  installmentToggle.delete("page");
  if (installmentSearch.term) installmentToggle.set("q", installmentSearch.term);
  else installmentToggle.delete("q");
  if (filters.installment) installmentToggle.delete("installment");
  else installmentToggle.set("installment", "any");
  const installmentProvider = filters.installment && filters.installment !== "any" ? installmentLabels([filters.installment])[0] : "";
  const browseHref = "/?" + place + "#directory";
  const onlineHref = onlineShopsHref(city.slug, undefined, installmentSearch.term, filters.installment);
  const isFiltered = filters.openNow || filters.verifiedOnly || filters.hasPhone || filters.hasDirections || filters.inPersonOnly || filters.onlineOnly || Boolean(filters.installment);

  function card(business: Business) {
    return (
      <BusinessCard key={business.id} b={business} categoryName={subcategoryNames.get(business.subcategory_id || "") || categoryNames.get(business.category_id)}
        searchId={searchId} query={query || undefined} city={city.slug} neighborhood={neighborhood?.slug} installment={filters.installment} returnToSearch />
    );
  }

  return (
    <div className="directory-wrap">
      <EmitSearchEvents key={searchId} searchId={searchId} query={query || undefined} city={city.slug} neighborhood={neighborhood?.slug} resultsCount={businesses.length} />
      <DirectoryModes active="physical" physicalHref={"/search?" + urlParams} onlineHref={onlineHref} />
      <section className="directory-hero directory-search-hero">
        <p className="directory-kicker"><span aria-hidden="true">●</span> {city.name}{neighborhood && "، " + neighborhood.name}</p>
        <h1>چی می‌خوای پیدا کنی؟</h1>
        <DirectorySearchForm key={urlParams.toString()} cities={cities} city={city} query={query} neighborhood={neighborhood?.slug} installment={filters.installment} />
        <div className="directory-chips" aria-label="جست‌وجوهای پیشنهادی">
          <Link href={"/search?" + installmentToggle} className="directory-chip" aria-current={filters.installment ? "true" : undefined}
            aria-label={filters.installment ? "برداشتن فیلتر خرید قسطی" : undefined}>
            خرید قسطی{installmentProvider && " · " + installmentProvider}{filters.installment && <span aria-hidden> ×</span>}
          </Link>
          {suggestions.map((term) => {
            const suggested = new URLSearchParams(place);
            suggested.set("q", term);
            if (filters.installment) suggested.set("installment", filters.installment);
            return <Link key={term} href={"/search?" + suggested} className="directory-chip">{term}</Link>;
          })}
        </div>
      </section>

      <div className="directory-section-head">
        <h2>{query ? <>نتیجهٔ حضوری برای «<bdi>{query}</bdi>»</> : <>کسب‌وکارهای حضوری {city.name}</>}</h2>
        <span>{businesses.length.toLocaleString("fa-IR")} نتیجه</span>
      </div>
      <SearchFilters key={urlParams.toString()} filters={filters} city={city.slug} neighborhood={neighborhood?.slug} query={installmentSearch.term} resetHref={"/search?" + filterReset} />

      {businesses.length ? (
        <>
          <div className="directory-grid">
            {page.items.map(card)}
          </div>
          <DirectoryPagination path="/search" params={urlParams} page={page.page} pageCount={page.pageCount} />
        </>
      ) : (
        <>
          <DirectoryEmpty
            title={isFiltered ? "با این فیلترها چیزی پیدا نشد" : related.length ? "مورد دقیق پیدا نشد" : query ? "نتیجه‌ای پیدا نشد" : neighborhood ? "این محله هنوز کسب‌وکاری نداره" : "اینجا هنوز کسب‌وکاری ثبت نشده"}
            description={isFiltered ? "فیلترها رو پاک کن و دوباره ببین." : related.length ? "می‌تونی اسم کوتاه‌تری بنویسی یا دسته‌های مرتبط رو ببینی." : query ? "با اسم کوتاه‌تر امتحان کن یا دسته‌ها رو ببین." : "می‌تونی جای دیگه‌ای رو بگردی یا یک کسب‌وکار ثبت کنی."}
          >
            {isFiltered && <Link href={"/search?" + filterReset} className="directory-button directory-primary">پاک کردن فیلترها</Link>}
            {neighborhood && !isFiltered && <Link href={"/search?" + new URLSearchParams({ city: city.slug, q: query })} className="directory-button directory-primary">جست‌وجو در کل شهر</Link>}
            {!related.length && <Link href={browseHref} className="directory-button">دیدن دسته‌ها</Link>}
            <Link href={onlineHref} className="directory-button">جست‌وجو در فروشگاه‌های آنلاین</Link>
            {!query && !isFiltered && <Link href={"/register-business?" + place} className="directory-button">ثبت کسب‌وکار</Link>}
          </DirectoryEmpty>
          {inquiries.length > 0 && (
            <section className="directory-inquiries" aria-labelledby="inquiry-heading">
              <div className="directory-section-head"><h2 id="inquiry-heading">برای پرس‌وجو</h2></div>
              <p>از این فروشگاه‌های لوازم سوارکاری می‌تونی دربارهٔ موردی که می‌خوای بپرسی.</p>
              <div className="directory-grid">{inquiries.map(card)}</div>
            </section>
          )}
          {related.length > 0 && (
            <nav className="directory-specialties" aria-labelledby="related-heading">
              <h2 id="related-heading">دسته‌های مرتبط در {city.name}</h2>
              <div className="directory-chips">
                {related.map(({ name, category, specialty }) => {
                  const path = "/category/" + encodeURIComponent(category) + (specialty ? "/" + encodeURIComponent(specialty) : "");
                  return <Link key={path} href={path + "?" + place} className="directory-chip">{name} <span aria-hidden>←</span></Link>;
                })}
              </div>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
