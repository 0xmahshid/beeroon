import Link from "next/link";
import CategoryIcon from "@/components/CategoryIcon";
import BusinessCard from "@/components/BusinessCard";
import { DirectoryEmpty, DirectoryPagination, directoryPage, locationParams } from "@/components/DirectoryControls";
import { promotePinnedBusinesses } from "@/lib/ranking";
import type { Business, Category, City, Neighborhood, Subcategory } from "@/lib/types";

type Props = {
  category: Category;
  selected?: Subcategory;
  subcategories: Subcategory[];
  businesses: Business[];
  city: City;
  neighborhood: Neighborhood | null;
  query: { type?: string; price?: string; sort?: string; page?: string };
};

const typeChoices = [
  { value: "physical", name: "حضوری" },
  { value: "online_shop", name: "آنلاین‌شاپ" },
] as const;
const priceChoices = [
  { value: 1, name: "اقتصادی" },
  { value: 2, name: "متوسط" },
  { value: 3, name: "ویژه" },
] as const;

export default function CategoryResults({ category, selected, subcategories, businesses, city, neighborhood, query }: Props) {
  const types = typeChoices.filter(({ value }) => query.type?.split(",").includes(value)).map(({ value }) => value);
  const prices = priceChoices.filter(({ value }) => query.price?.split(",").includes(String(value))).map(({ value }) => value);
  const sort = query.sort === "newest" || query.sort === "name" ? query.sort : "relevant";
  const filtered = businesses.filter((business) => (
    (!types.length || types.includes(business.business_type)) &&
    (!prices.length || (business.price_tier != null && prices.includes(business.price_tier)))
  ));
  if (sort === "newest") filtered.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  if (sort === "name") filtered.sort((a, b) => a.name.localeCompare(b.name, "fa"));

  const hasFilters = types.length > 0 || prices.length > 0;
  const place = locationParams(city.slug, neighborhood?.slug);
  const categoryPath = "/category/" + category.slug;
  const path = categoryPath + (selected ? "/" + selected.slug : "");
  const origin = path + "?" + place;
  const paginated = directoryPage(promotePinnedBusinesses(filtered), query.page);
  const filterParams = new URLSearchParams(place);
  if (types.length) filterParams.set("type", types.join(","));
  if (prices.length) filterParams.set("price", prices.join(","));
  if (sort !== "relevant") filterParams.set("sort", sort);

  const quick = subcategories.slice(0, 8);
  if (selected && !quick.some(({ id }) => id === selected.id)) quick[quick.length - 1] = selected;
  const remaining = subcategories.filter((subcategory) => !quick.some(({ id }) => id === subcategory.id));
  const subcategoryNames = new Map(subcategories.map(({ id, name }) => [id, name]));
  const browseHref = "/?" + place + "#directory";

  function specialtyLink(option: Subcategory) {
    return <Link key={option.id} href={categoryPath + "/" + option.slug + "?" + place} className="directory-chip" aria-current={selected?.id === option.id ? "page" : undefined}>{option.name}</Link>;
  }

  return (
    <div className="directory-wrap">
      <div className="directory-back"><Link href={selected ? categoryPath + "?" + place : browseHref}>→ {selected ? category.name : "همهٔ دسته‌ها"}</Link></div>
      <section className="directory-hero category-hero">
        <div>
          <p className="directory-kicker"><span aria-hidden="true">●</span> {city.name}{neighborhood && "، " + neighborhood.name}</p>
          <h1>{selected?.name ?? category.name}</h1>
          <p>جاها و کسب‌وکارهای این دسته در {city.name}</p>
        </div>
        <div className="directory-category-mark"><CategoryIcon slug={category.slug} className="h-12 w-12" /></div>
      </section>

      {subcategories.length > 0 && (
        <nav className="directory-specialties" aria-label="زیر‌دسته‌ها">
          <h2>دنبال چی هستی؟</h2>
          <div className="directory-chips">
            <Link href={categoryPath + "?" + place} className="directory-chip" aria-current={!selected ? "page" : undefined}>همه</Link>
            {quick.map(specialtyLink)}
          </div>
          {remaining.length > 0 && (
            <details><summary>دسته‌های بیشتر</summary><div className="directory-chips">{remaining.map(specialtyLink)}</div></details>
          )}
        </nav>
      )}

      <div className="directory-section-head"><h2>کسب‌وکارها</h2><span>{filtered.length.toLocaleString("fa-IR")} نتیجه</span></div>
      <CategoryFilters key={filterParams.toString()} type={types} price={prices} sort={sort} path={path} city={city.slug} neighborhood={neighborhood?.slug} resetHref={origin} />

      {filtered.length ? (
        <>
          <div className="directory-grid">
            {paginated.items.map((business) => <BusinessCard key={business.id} b={business} categoryName={subcategoryNames.get(business.subcategory_id || "") || category.name} city={city.slug} neighborhood={neighborhood?.slug} />)}
          </div>
          <DirectoryPagination path={path} params={filterParams} page={paginated.page} pageCount={paginated.pageCount} />
        </>
      ) : (
        <DirectoryEmpty
          title={hasFilters ? "با این فیلترها چیزی پیدا نشد" : "اینجا هنوز کسب‌وکاری ثبت نشده"}
          description={hasFilters ? "فیلترها رو پاک کن و دوباره ببین." : "می‌تونی دستهٔ دیگری رو ببینی یا کسب‌وکار خودت رو ثبت کنی."}
        >
          {hasFilters && <Link href={origin} className="directory-button directory-primary">پاک کردن فیلترها</Link>}
          {neighborhood && <Link href={path + "?" + locationParams(city.slug)} className="directory-button">دیدن کل شهر</Link>}
          <Link href={selected ? categoryPath + "?" + place : browseHref} className="directory-button">دیدن دسته‌ها</Link>
          <Link href={(category.slug === "online-shops" ? "/register-online-shop?" : "/register-business?") + place} className="directory-button">ثبت کسب‌وکار</Link>
        </DirectoryEmpty>
      )}
    </div>
  );
}

function CategoryFilters({ type, price, sort, path, city, neighborhood, resetHref }: {
  type: readonly string[]; price: readonly number[]; sort: string; path: string; city: string; neighborhood?: string; resetHref: string;
}) {
  const active = type.length > 0 || price.length > 0 || sort !== "relevant";
  const filterCount = type.length + price.length;
  return (
    <details className="directory-filters" open={active || undefined}>
      <summary>فیلتر و ترتیب نتایج {filterCount > 0 && <span>{filterCount.toLocaleString("fa-IR")} فیلتر</span>}</summary>
      <form action={path} method="get">
        <input type="hidden" name="city" value={city} />
        {neighborhood && <input type="hidden" name="neighborhood" value={neighborhood} />}
        <fieldset>
          <legend>نوع کسب‌وکار</legend>
          <div className="directory-checks">
            {typeChoices.map(({ value, name }) => <label key={value}><input type="checkbox" name="type" value={value} defaultChecked={type.includes(value)} />{name}</label>)}
          </div>
        </fieldset>
        <fieldset>
          <legend>محدودهٔ قیمت</legend>
          <div className="directory-checks">
            {priceChoices.map(({ value, name }) => <label key={value}><input type="checkbox" name="price" value={value} defaultChecked={price.includes(value)} />{name}</label>)}
          </div>
        </fieldset>
        <label className="directory-sort">
          <span>مرتب‌سازی</span>
          <select name="sort" defaultValue={sort}>
            <option value="relevant">مرتبط‌ترین</option>
            <option value="newest">جدیدترین</option>
            <option value="name">الفبایی</option>
          </select>
        </label>
        <div className="directory-actions">
          <button className="directory-button directory-primary">اعمال فیلترها</button>
          {active && <Link className="directory-button" href={resetHref}>پاک کردن فیلترها</Link>}
        </div>
      </form>
    </details>
  );
}
