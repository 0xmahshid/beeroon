import Link from "next/link";
import type { Filters } from "@/lib/search-filters";
import { INSTALLMENT_OPTIONS } from "@/lib/installments";

type Choice = { name: string; key: keyof Omit<Filters, "sort" | "installment">; label: string };

const choices: Choice[] = [
  { name: "open", key: "openNow", label: "همین حالا باز است" },
  { name: "verified", key: "verifiedOnly", label: "تأییدشده" },
  { name: "has_phone", key: "hasPhone", label: "شماره تماس دارد" },
  { name: "has_dir", key: "hasDirections", label: "مسیریابی دارد" },
  { name: "in_person", key: "inPersonOnly", label: "مراجعهٔ حضوری" },
  { name: "online", key: "onlineOnly", label: "راه ارتباطی آنلاین" },
];

export default function SearchFilters({ filters, city, neighborhood, query, resetHref }: { filters: Filters; city: string; neighborhood?: string; query: string; resetHref: string }) {
  const otherCount = choices.filter(({ key }) => filters[key]).length;
  const count = otherCount + Number(Boolean(filters.installment));
  const active = count > 0 || filters.sort !== "relevance";
  return (
    <details className="directory-filters" open={otherCount > 0 || filters.sort !== "relevance" || undefined}>
      <summary>فیلتر و ترتیب نتایج {count > 0 && <span>{count.toLocaleString("fa-IR")} فیلتر</span>}</summary>
      <form action="/search" method="get">
        <input type="hidden" name="city" value={city} />
        {query && <input type="hidden" name="q" value={query} />}
        {neighborhood && <input type="hidden" name="neighborhood" value={neighborhood} />}
        <fieldset>
          <legend>فقط این موارد رو ببینم</legend>
          <div className="directory-checks">
            {choices.map(({ name, key, label }) => <label key={name}><input type="checkbox" name={name} value="1" defaultChecked={filters[key]} />{label}</label>)}
          </div>
        </fieldset>
        <label className="directory-sort">
          <span>فروش اقساطی</span>
          <select name="installment" defaultValue={filters.installment ?? ""}>
            <option value="">همهٔ روش‌های پرداخت</option>
            <option value="any">فقط فروش قسطی</option>
            {INSTALLMENT_OPTIONS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className="directory-sort">
          <span>مرتب‌سازی</span>
          <select name="sort" defaultValue={filters.sort}>
            <option value="relevance">مرتبط‌ترین</option>
            {neighborhood && <option value="distance">نزدیک‌ترین به محله</option>}
            <option value="newest">جدیدترین</option>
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
