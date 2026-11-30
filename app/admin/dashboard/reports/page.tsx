import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { businessReportReasons, isBusinessReportReason } from "@/lib/business-reports";
import { seedCities } from "@/lib/cities";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { drainTelegramOutbox } from "@/lib/telegram-outbox.server";
import styles from "../../admin.module.css";

const path = "/admin/dashboard/reports";
const pageSize = 30;
const statuses = { received: "جدید", reviewed: "بررسی‌شده", resolved: "بسته‌شده" } as const;
const filters = ["received", "reviewed", "resolved", "all"] as const;
const dateFormat = new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tehran" });

type Status = keyof typeof statuses;
type Filter = (typeof filters)[number];
type UnmatchedSearch = { search_term: string; city_slug: string; searchers: number };

function isStatus(value: unknown): value is Status {
  return typeof value === "string" && Object.hasOwn(statuses, value);
}

function reportFilter(value: unknown): Filter {
  return value === "all" || isStatus(value) ? value : "received";
}

function reportPage(value: unknown) {
  const page = typeof value === "string" && /^[1-9]\d{0,7}$/.test(value) ? Number(value) : 1;
  return page;
}

function reportsUrl(filter: Filter, page = 1, result?: "done" | "stale" | "error") {
  const params = new URLSearchParams();
  if (filter !== "received") params.set("filter", filter);
  if (page > 1) params.set("page", String(page));
  if (result) params.set("result", result);
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

async function reportsClient() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/admin?next=${encodeURIComponent(path)}`);
  if (user.app_metadata.role !== "admin") redirect("/admin?error=not-authorized");
  return supabase;
}

async function updateReport(form: FormData) {
  "use server";

  const supabase = await reportsClient();
  const id = form.get("id");
  const previous = form.get("previous");
  const next = form.get("status");
  const filter = reportFilter(form.get("filter"));
  const page = reportPage(form.get("page"));
  if (typeof id !== "string" || !/^[1-9]\d{0,18}$/.test(id) || !isStatus(previous) || !isStatus(next) || previous === next) {
    redirect(reportsUrl(filter, page, "error"));
  }
  const { data, error } = await supabase.from("business_reports").update({ status: next })
    .eq("id", id).eq("status", previous).select("id").maybeSingle();
  if (!error && data && previous === "received" && next === "reviewed") {
    after(async () => { await drainTelegramOutbox(); });
  }
  redirect(reportsUrl(filter, page, error ? "error" : data ? "done" : "stale"));
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const filter = reportFilter(params.filter);
  const page = reportPage(params.page);
  const supabase = await reportsClient();
  const offset = (page - 1) * pageSize;
  let query = supabase.from("business_reports").select("id,business_id,reason,note,status,created_at,businesses(name)")
    .order("created_at", { ascending: false }).order("id", { ascending: false }).range(offset, offset + pageSize);
  if (filter !== "all") query = query.eq("status", filter);
  const [{ data, error }, unmatched] = await Promise.all([
    query,
    supabase.rpc("list_repeated_unmatched_searches"),
  ]);
  const reports = data?.slice(0, pageSize) ?? [];
  const unmatchedSearches = Array.isArray(unmatched.data) ? unmatched.data as UnmatchedSearch[] : [];
  const hasMore = (data?.length ?? 0) > pageSize;

  return (
    <div className={styles.shell}>
      <header className={styles.banner}>
        <div><h1>گزارش‌های کاربران</h1><p>اطلاعات گزارش‌شده را بررسی کن و نتیجه را ثبت کن.</p></div>
        <div className={styles.actions}><Link href="/admin/dashboard">مدیریت کسب‌وکارها</Link></div>
      </header>
      <details className={styles.sheet + " my-4"}>
        <summary className="cursor-pointer font-bold">جست‌وجوهای بی‌نتیجهٔ پرتکرار</summary>
        <p className="my-2">عبارت‌هایی که در ۳۰ روز اخیر از دست‌کم دو مرورگر جست‌وجو شدن.</p>
        {unmatched.error ? <p role="alert">آمار فعلاً در دسترس نیست.</p> : unmatchedSearches.length ? (
          <ul className="grid gap-2">
            {unmatchedSearches.map(row => <li key={row.city_slug + "|" + row.search_term} className="break-words">
              <bdi>{row.search_term}</bdi> · {seedCities.find(city => city.slug === row.city_slug)?.name ?? row.city_slug}
              {" · "}{Number(row.searchers).toLocaleString("fa-IR")}
            </li>)}
          </ul>
        ) : <p>هنوز جست‌وجوی پرتکراری ثبت نشده.</p>}
      </details>
      <nav className={styles.actions + " " + styles.filters} aria-label="وضعیت گزارش">
        {filters.map(value => (
          <Link key={value} href={reportsUrl(value)} aria-current={filter === value ? "page" : undefined}
            className={filter === value ? styles.primary : undefined}>
            {value === "all" ? "همه" : statuses[value]}
          </Link>
        ))}
      </nav>
      {params.result === "done" && <p className={styles.sheet} role="status">وضعیت گزارش به‌روز شد.</p>}
      {params.result === "stale" && <p className={styles.notice} role="status">وضعیت این گزارش تغییر کرده. نسخهٔ تازه را بررسی کن.</p>}
      {params.result === "error" && <p className={styles.error} role="alert">تغییر ثبت نشد. دوباره تلاش کن.</p>}
      {error && <p className={styles.error} role="alert">گزارش‌ها دریافت نشدند. دوباره تلاش کن.</p>}
      {!error && reports.length === 0 && <p className={styles.sheet}>در این بخش گزارشی وجود ندارد.</p>}
      <div className={styles.cards}>
        {reports.map(report => {
          const business = Array.isArray(report.businesses) ? report.businesses[0] : report.businesses;
          const status = isStatus(report.status) ? report.status : null;
          return (
            <article key={report.id} className={styles.card}>
              <div className="min-w-0 flex-1">
                <h2>{business?.name || "کسب‌وکار"}</h2>
                <p><span className={styles.state} data-status={status === "resolved" ? "approved" : undefined}>{status ? statuses[status] : "وضعیت نامشخص"}</span>
                  {isBusinessReportReason(report.reason) ? businessReportReasons[report.reason] : "دلیل دیگر"}
                </p>
                {report.note && <p className="whitespace-pre-wrap break-words">{report.note}</p>}
                <p><time dateTime={report.created_at}>{dateFormat.format(new Date(report.created_at))}</time></p>
              </div>
              <div className={styles.actions}>
                <Link href={`/admin/dashboard/edit/${report.business_id}`}>دیدن اطلاعات کسب‌وکار</Link>
                {status && <form action={updateReport} className={styles.actions}>
                  <input type="hidden" name="id" value={report.id} />
                  <input type="hidden" name="previous" value={status} />
                  <input type="hidden" name="filter" value={filter} />
                  <input type="hidden" name="page" value={page} />
                  {status === "received" && <button type="submit" name="status" value="reviewed">ثبت بررسی و خبر به صاحب کسب‌وکار</button>}
                  {status === "reviewed" && <button type="submit" name="status" value="resolved" className={styles.approve}>بستن گزارش</button>}
                  {status !== "received" && <button type="submit" name="status" value="received">بازگرداندن به جدید</button>}
                </form>}
              </div>
            </article>
          );
        })}
      </div>
      {!error && (page > 1 || hasMore) && <nav className={styles.actions + " mt-4"} aria-label="صفحه‌های گزارش‌ها">
        {page > 1 && <Link href={reportsUrl(filter, page - 1)}>صفحهٔ قبل</Link>}
        {hasMore && <Link href={reportsUrl(filter, page + 1)}>صفحهٔ بعد</Link>}
      </nav>}
    </div>
  );
}
