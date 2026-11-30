"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import type { Business } from "@/lib/types";
import styles from "../admin.module.css";

const statusLabel = { pending: "در انتظار بررسی", approved: "منتشرشده", rejected: "نیاز به اصلاح" } as const;
const businessTypeLabel = { physical: "حضوری", online_shop: "آنلاین‌شاپ" } as const;
const options = ["pending", "approved", "rejected", "all"] as const;
const pageSize = 30;
type DashboardBusiness = Pick<Business, "id" | "name" | "status" | "business_type" | "address" | "updated_at">;

export default function Dashboard() {
  const [businesses, setBusinesses] = useState<DashboardBusiness[]>([]);
  const [filter, setFilter] = useState<(typeof options)[number]>("pending");
  const [limit, setLimit] = useState(pageSize);
  const [hasMore, setHasMore] = useState(false);
  const [working, setWorking] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const router = useRouter();

  useEffect(() => {
    let current = true;
    async function load() {
      setLoading(true);
      let query = supabase.from("businesses").select("id,name,status,business_type,address,updated_at")
        .order("created_at", { ascending: false }).order("id").range(0, limit);
      if (filter !== "all") query = query.eq("status", filter);
      const { data, error: queryError } = await query;
      if (!current) return;
      setBusinesses((data ?? []).slice(0, limit) as DashboardBusiness[]);
      setHasMore(Boolean(data && data.length > limit));
      if (queryError) setError("اطلاعات دریافت نشد. دوباره تلاش کن.");
      setLoading(false);
    }
    void load();
    return () => { current = false; };
  }, [filter, limit, revision]);

  async function change(row: DashboardBusiness, status: Business["status"] | "remove") {
    if (working || (status === "remove" && !confirm("این کسب‌وکار برای همیشه حذف شود؟"))) return;
    setError("");
    setWorking(row.id);
    const action = status === "remove" ? supabase.from("businesses").delete() : supabase.from("businesses").update({ status });
    let target = action.eq("id", row.id);
    if (row.updated_at) target = target.eq("updated_at", row.updated_at);
    const result = await target.select("id").maybeSingle();
    if (result.error) setError("تغییر ذخیره نشد. دوباره تلاش کن.");
    else {
      if (!result.data) setError("این درخواست تغییر کرده. نسخهٔ تازه رو بررسی کن.");
      setRevision(value => value + 1);
    }
    setWorking(null);
  }

  async function logout() {
    await supabase.auth.signOut();
    router.replace("/admin");
    router.refresh();
  }

  return (
    <div className={styles.shell}>
      <header className={styles.banner}>
        <div><h1>مدیریت کسب‌وکارها</h1><p>درخواست‌ها رو بررسی کن و نتیجه رو ثبت کن.</p></div>
        <div className={styles.actions}>
          <Link href="/admin/dashboard/reports">گزارش‌های کاربران</Link>
          <Link href="/admin/dashboard/new" className={styles.primary}>افزودن کسب‌وکار</Link>
          <button type="button" onClick={logout}>خروج</button>
        </div>
      </header>
      <div className={styles.filters} role="group" aria-label="وضعیت درخواست">
        {options.map(value => <button key={value} aria-pressed={filter === value} onClick={() => {
          setError("");
          setLimit(pageSize);
          setFilter(value);
        }}>{value === "all" ? "همه" : statusLabel[value]}</button>)}
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {loading && <p className={styles.sheet} role="status">در حال دریافت درخواست‌ها…</p>}
      {!loading && businesses.length === 0 && <p className={styles.sheet}>در این بخش درخواستی وجود نداره.</p>}
      {!loading && <div className={styles.cards}>
        {businesses.map(business => (
          <article key={business.id} className={styles.card}>
            <div>
              <h2>{business.name}</h2>
              <p><span className={styles.state} data-status={business.status}>{statusLabel[business.status]}</span>{businessTypeLabel[business.business_type]}{business.address ? " · " + business.address : ""}</p>
            </div>
            <div className={styles.actions}>
              {business.status !== "approved" && <button className={styles.approve} disabled={working !== null} onClick={() => void change(business, "approved")}>تأیید و انتشار</button>}
              {business.status !== "rejected" && <button className={styles.reject} disabled={working !== null} onClick={() => void change(business, "rejected")}>رد درخواست</button>}
              <Link href={"/admin/dashboard/edit/" + business.id}>دیدن و ویرایش</Link>
              <button disabled={working !== null} onClick={() => void change(business, "remove")}>حذف</button>
            </div>
          </article>
        ))}
        {hasMore && <div className={styles.actions}><button onClick={() => setLimit(value => value + pageSize)}>دیدن درخواست‌های بیشتر</button></div>}
      </div>}
    </div>
  );
}
