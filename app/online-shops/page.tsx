import Link from "next/link";
import BusinessCard from "@/components/BusinessCard";
import { DirectoryEmpty, DirectoryModes, DirectoryPagination, directoryPage, locationParams } from "@/components/DirectoryControls";
import EmitSearchEvents from "@/components/EmitSearchEvents";
import { newUuid } from "@/lib/analytics";
import { DEFAULT_CITY_SLUG } from "@/lib/cities";
import { getBusinesses, getCities, getSubcategories } from "@/lib/data";
import { extractInstallmentSearch, installmentLabels, isInstallmentMethod } from "@/lib/installments";
import { onlineShopDetails, onlineShopProductCategory, onlineShopsHref, onlineShopsParams, ONLINE_SHOPS_PATH, ONLINE_SHOPS_SLUG } from "@/lib/online-shop-directory";

export const metadata = {
  title: "فروشگاه‌های آنلاین | بیرون",
  description: "فروشگاه‌های آنلاین را بر اساس شهر و نوع محصول پیدا کن و راه سفارش را ببین.",
};

type SearchParams = Record<string, string | string[] | undefined>;

export default async function OnlineShopsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [params, cities, categories] = await Promise.all([searchParams, getCities(), getSubcategories(ONLINE_SHOPS_SLUG)]);
  const city = cities.find(({ slug }) => slug === params.city) ?? cities.find(({ slug }) => slug === DEFAULT_CITY_SLUG) ?? cities[0];
  const selected = categories.find(({ slug }) => slug === params.category);
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 120) : "";
  const search = extractInstallmentSearch(query);
  const installment = params.installment === "any" || isInstallmentMethod(params.installment) ? params.installment : search.filter;
  const businesses = await getBusinesses({
    businessType: "online_shop",
    citySlug: city.slug,
    categorySlug: selected ? ONLINE_SHOPS_SLUG : undefined,
    subcategorySlug: selected?.slug,
    query: search.term,
    filters: { installment },
    promotePins: true,
  });
  const searchId = newUuid();
  const paginated = directoryPage(businesses, typeof params.page === "string" ? params.page : undefined);
  const listingParams = onlineShopsParams(city.slug, selected?.slug, search.term, installment);
  const physicalParams = locationParams(city.slug);
  if (search.term) physicalParams.set("q", search.term);
  if (installment) physicalParams.set("installment", installment);
  const registerHref = "/register-online-shop?" + locationParams(city.slug);
  const paymentChoice = installment && installment !== "any" ? installmentLabels([installment])[0] : "خرید قسطی";

  return (
    <div className="directory-wrap">
      <EmitSearchEvents searchId={searchId} query={query || undefined} city={city.slug} resultsCount={businesses.length} />
      <DirectoryModes active="online" physicalHref={"/search?" + physicalParams} onlineHref={ONLINE_SHOPS_PATH + "?" + listingParams} />
      <section className="directory-hero directory-search-hero directory-online-hero">
        <p className="directory-kicker"><span aria-hidden="true">●</span> {city.name}</p>
        <h1>فروشگاه‌های آنلاین</h1>
        <p>شهر و نوع محصول رو انتخاب کن و راه سفارش هر فروشگاه رو ببین.</p>
        <form key={listingParams.toString()} className="directory-search directory-online-search" action={ONLINE_SHOPS_PATH} method="get" role="search">
          <label className="directory-search-term">
            <span>نام فروشگاه یا محصول</span>
            <input name="q" type="search" defaultValue={query} maxLength={120} placeholder="مثلاً لباس کودک یا شمع دست‌ساز" />
          </label>
          <label>
            <span>شهر فروشگاه</span>
            <select name="city" defaultValue={city.slug}>
              {cities.map((choice) => <option value={choice.slug} key={choice.id}>{choice.name}</option>)}
            </select>
          </label>
          <label>
            <span>نوع محصول</span>
            <select name="category" defaultValue={selected?.slug ?? ""}>
              <option value="">همهٔ محصولات</option>
              {categories.map((category) => <option value={category.slug} key={category.id}>{category.name}</option>)}
            </select>
          </label>
          {installment && <input type="hidden" name="installment" value={installment} />}
          <button type="submit" className="directory-button directory-primary">جست‌وجو <span aria-hidden="true">←</span></button>
        </form>
        <div className="directory-chips">
          <Link className="directory-chip" aria-current={installment ? "true" : undefined}
            aria-label={installment ? "برداشتن فیلتر خرید قسطی" : undefined}
            href={onlineShopsHref(city.slug, selected?.slug, search.term, installment ? undefined : "any")}>
            {paymentChoice}{installment && <span aria-hidden="true"> ×</span>}
          </Link>
          <Link className="directory-chip" href={registerHref}>ثبت فروشگاه آنلاین</Link>
        </div>
      </section>

      <div className="directory-section-head">
        <h2>{selected?.name ?? (search.term ? <>نتیجهٔ «<bdi>{search.term}</bdi>»</> : <>فروشگاه‌های {city.name}</>)}</h2>
        <span>{businesses.length.toLocaleString("fa-IR")} نتیجه</span>
      </div>
      {businesses.length > 0 ? (
        <>
          <div className="directory-grid">
            {paginated.items.map((business) => (
              <BusinessCard key={business.id} b={business}
                categoryName={onlineShopProductCategory(business, categories)?.name ?? onlineShopDetails(business)?.specialty_category}
                searchId={searchId} city={city.slug} query={search.term || undefined} installment={installment} onlineDirectory={{ category: selected?.slug }} />
            ))}
          </div>
          <DirectoryPagination path={ONLINE_SHOPS_PATH} params={listingParams} page={paginated.page} pageCount={paginated.pageCount} />
        </>
      ) : (
        <DirectoryEmpty
          title={selected || query || installment ? "فروشگاهی با این انتخاب‌ها پیدا نشد" : `در ${city.name} هنوز فروشگاه آنلاینی ثبت نشده`}
          description={selected || query || installment ? "اسم کوتاه‌تری بنویس یا همهٔ محصولات این شهر رو ببین." : "می‌تونی شهر دیگه‌ای رو بگردی یا فروشگاه خودت رو ثبت کنی."}
        >
          {(selected || query || installment) && <Link className="directory-button directory-primary" href={onlineShopsHref(city.slug)}>همهٔ فروشگاه‌های این شهر</Link>}
          <Link className="directory-button" href={registerHref}>ثبت فروشگاه آنلاین</Link>
        </DirectoryEmpty>
      )}
    </div>
  );
}
