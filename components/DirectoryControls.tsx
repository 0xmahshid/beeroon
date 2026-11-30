import Link from "next/link";
import type { ReactNode } from "react";
import "@/app/discovery.css";

export function locationParams(city: string, neighborhood?: string) {
  const params = new URLSearchParams({ city });
  if (neighborhood) params.set("neighborhood", neighborhood);
  return params;
}

export function DirectoryModes({ active, physicalHref, onlineHref }: { active: "physical" | "online"; physicalHref: string; onlineHref: string }) {
  return (
    <nav className="directory-modes" aria-label="نوع کسب‌وکار">
      <Link href={physicalHref} aria-current={active === "physical" ? "page" : undefined}>کسب‌وکارهای حضوری</Link>
      <Link href={onlineHref} aria-current={active === "online" ? "page" : undefined}>فروشگاه‌های آنلاین</Link>
    </nav>
  );
}

export function DirectoryEmpty({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return (
    <section className="directory-empty">
      <div className="directory-empty-icon" aria-hidden="true">⌕</div>
      <h2>{title}</h2>
      <p>{description}</p>
      {children && <div className="directory-actions">{children}</div>}
    </section>
  );
}

export function DirectoryPagination({ path, params, page, pageCount }: { path: string; params: URLSearchParams; page: number; pageCount: number }) {
  if (pageCount < 2) return null;
  function pageLink(next: number) {
    const target = new URLSearchParams(params);
    if (next > 1) target.set("page", String(next));
    else target.delete("page");
    return path + "?" + target;
  }
  return (
    <nav className="directory-pagination" aria-label="صفحه‌های نتایج">
      {page > 1 && <Link href={pageLink(page - 1)} className="directory-button">صفحهٔ قبل</Link>}
      <span>صفحهٔ {page.toLocaleString("fa-IR")} از {pageCount.toLocaleString("fa-IR")}</span>
      {page < pageCount && <Link href={pageLink(page + 1)} className="directory-button directory-primary">صفحهٔ بعد <span aria-hidden="true">←</span></Link>}
    </nav>
  );
}

export function directoryPage<T>(results: T[], requested?: string) {
  const pageSize = 18;
  const pageCount = Math.max(1, Math.ceil(results.length / pageSize));
  const page = requested && /^\d+$/.test(requested) ? Math.min(Math.max(Number(requested), 1), pageCount) : 1;
  return { page, pageCount, items: results.slice((page - 1) * pageSize, page * pageSize) };
}
