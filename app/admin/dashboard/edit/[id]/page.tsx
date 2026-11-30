import Link from "next/link";
import { notFound } from "next/navigation";
import { safeWebUrl } from "@/lib/business-contact";
import { businessProfilePath } from "@/lib/business-profile-url";
import { getCategories, getCities } from "@/lib/data";
import { installmentLabels } from "@/lib/installments";
import { BUSINESS_ID_PATTERN } from "@/lib/owned-business";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import type { Business } from "@/lib/types";
import styles from "../../../admin.module.css";

const labels = { pending: "در انتظار بررسی", approved: "منتشرشده", rejected: "نیاز به اصلاح" };

export default async function BusinessDetails({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!BUSINESS_ID_PATTERN.test(id)) notFound();
  const supabase = await createSupabaseServerClient();
  const [cities, categories, { data: business, error }] = await Promise.all([
    getCities(), getCategories(), supabase.from("businesses").select("*").eq("id", id).maybeSingle<Business>(),
  ]);
  if (error) throw new Error("Business details could not be loaded");
  if (!business) notFound();

  const website = safeWebUrl(business.website_url);
  const details = [
    ["نوع", business.business_type === "physical" ? "حضوری" : "فروشگاه آنلاین"],
    ["شهر", cities.find(city => city.id === business.city_id)?.name],
    ["دسته", categories.find(category => category.id === business.category_id)?.name],
    ["نشانی", business.address],
    ["شمارهٔ عمومی", business.phone],
    ["ساعت کار", business.hours],
    ["کالاها و خدمات", business.offerings?.join("، ")],
    ["خرید اقساطی", installmentLabels(business.installment_methods).join("، ")],
    ["معرفی", business.short_description],
  ];

  return (
    <div className={styles.shell}>
      <header className={styles.banner}>
        <div><h1>{business.name}</h1><span className={styles.state} data-status={business.status}>{labels[business.status]}</span></div>
        <div className={styles.actions}>
          <Link href="/admin/dashboard">برگشت به کسب‌وکارها</Link>
          <a href="https://t.me/Beeroonbot" target="_blank" rel="noreferrer">باز کردن ربات بیرون</a>
          {business.status === "approved" && <Link href={businessProfilePath(id)}>دیدن پروفایل عمومی</Link>}
        </div>
      </header>
      <dl className={styles.sheet + " space-y-3"}>
        {details.map(([label, value]) => value && <div key={label}>
          <dt className="font-bold">{label}</dt><dd className="break-words">{value}</dd>
        </div>)}
        {website && <div><dt className="font-bold">وب‌سایت</dt><dd><a href={website} target="_blank" rel="noreferrer">باز کردن وب‌سایت</a></dd></div>}
      </dl>
    </div>
  );
}
