import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { accountUrl } from "@/lib/account-routing";
import { seedCities } from "@/lib/cities";
import { GO2VIRAL_CONSULTATION_PATH, GO2VIRAL_CONSULTATION_TITLE, go2viralPackageGroups } from "@/lib/go2viral";
import { listGo2ViralConsultations, type ConsultationStatus } from "@/lib/go2viral.server";
import { listOwnedBusinesses } from "@/lib/owned-business.server";
import { BUSINESS_ID_PATTERN } from "@/lib/owned-business";
import { iranianMobile } from "@/lib/phone-auth";
import { createSupabaseServerClient, hasSupabaseConfiguration } from "@/lib/supabase-server";
import { submitGo2ViralConsultation } from "./actions";
import "../member.css";
import "./advertising.css";

export const metadata = { title: `${GO2VIRAL_CONSULTATION_TITLE} | بیرون`, robots: { index: false, follow: false } };

const statuses: Record<ConsultationStatus, string> = {
  pending: "در انتظار تماس",
  contacted: "تماس انجام شد",
  cancelled: "بسته شد",
};
const formErrors: Record<string, string> = {
  invalid: "نام، شمارهٔ موبایل، کسب‌وکار و تیک رضایت رو بررسی کن و دوباره بفرست.",
  "not-owned": "کسب‌وکار انتخاب‌شده در دسترس نیست. یکی از کسب‌وکارهای خودت رو انتخاب کن.",
  "rate-limited": "تعداد درخواست‌ها در این ساعت به سقف رسید. کمی بعد دوباره امتحان کن.",
  unavailable: "درخواست ذخیره نشد. چند دقیقهٔ دیگه دوباره امتحان کن.",
};
const requestDate = new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeZone: "Asia/Tehran" });

function PackageCards({ group }: { group: (typeof go2viralPackageGroups)[number] }) {
  return (
    <div className="consultation-package-group">
      <ul className="consultation-package-grid">
        {group.packages.map((plan) => (
          <li key={plan.id} className="consultation-package">
            <h3>{plan.name}</h3>
            <strong>{plan.price}</strong>
            <p>{plan.detail}</p>
          </li>
        ))}
      </ul>
      <a href={group.source} target="_blank" rel="noopener noreferrer" className="member-profile-link">
        جزئیات و شرایط در Go2Viral <span aria-hidden="true">↗</span>
      </a>
    </div>
  );
}

export default async function AdvertisingPage({ searchParams }: { searchParams: Promise<{ status?: string; business?: string }> }) {
  const query = await searchParams;
  const requestedBusiness = typeof query.business === "string" && BUSINESS_ID_PATTERN.test(query.business) ? query.business : "";
  const loginReturn = GO2VIRAL_CONSULTATION_PATH + (requestedBusiness ? `?business=${requestedBusiness}` : "");
  if (!hasSupabaseConfiguration()) redirect(accountUrl("login", loginReturn, "unavailable"));
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(accountUrl("login", loginReturn));

  const [records, history] = await Promise.all([
    listOwnedBusinesses(supabase, user.id).catch(() => null),
    listGo2ViralConsultations(supabase, user.id).catch(() => null),
  ]);
  const businesses = records?.map(({ businesses: business }) => business) ?? [];
  const selectedBusiness = businesses.find((business) => business.id === requestedBusiness)?.id
    ?? (businesses.length === 1 ? businesses[0].id : "");
  const formError = query.status && Object.hasOwn(formErrors, query.status) ? formErrors[query.status] : null;

  return (
    <section className="member-dashboard consultation-page" aria-labelledby="advertising-title">
      <Link href="/account" className="member-profile-link">← حساب من</Link>
      <header className="consultation-hero">
        <div>
          <p>با تیم Go2Viral</p>
          <h1 id="advertising-title">{GO2VIRAL_CONSULTATION_TITLE}</h1>
          <p>برای معرفی کسب‌وکارت، از فیلم‌برداری و مدیریت پیج تا ساخت سایت، رایگان با تیم Go2Viral مشورت کن.</p>
          {businesses.length > 0 && <a className="member-primary" href="#consultation">درخواست مشاورهٔ رایگان</a>}
        </div>
        <div className="consultation-hero-icon" aria-hidden="true">
          <svg width="60" height="60" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 13v-2a2 2 0 0 1 2-2h3l8-5v15l-8-4H6a2 2 0 0 1-2-2Z" />
            <path d="m7 15 1.5 5h3l-1.6-4.5M20 9l2-1M20 12h2M20 15l2 1" />
          </svg>
        </div>
      </header>

      <section className="consultation-plans" aria-labelledby="consultation-plans-title">
        <h2 id="consultation-plans-title">خدمات و قیمت‌های Go2Viral</h2>
        <p>فیلم‌برداری حضوری در مشهد با هماهنگی انجام می‌شه. برای شهرهای دیگه، شرایط و هزینهٔ سفر در مشاوره مشخص می‌شه.</p>
        {go2viralPackageGroups.map((group, index) => (
          <details className="consultation-plan-details" key={group.title} open={index === 0}>
            <summary>{group.title}</summary>
            <PackageCards group={group} />
          </details>
        ))}
      </section>

      <section id="consultation" className="member-card consultation-form" aria-labelledby="consultation-title">
        <h2 id="consultation-title">مشاورهٔ رایگان بگیر</h2>
        {formError && <p className="member-message member-message--error" role="alert">{formError}</p>}
        {!records ? <p className="member-message member-message--error" role="alert">فهرست کسب‌وکارها باز نشد. صفحه رو دوباره باز کن.</p>
          : businesses.length === 0 ? <>
            <p>اول کسب‌وکارت رو ثبت کن تا بتونی برای همون کسب‌وکار مشاوره بگیری.</p>
            <Link href="/account#member-businesses" className="member-profile-link">رفتن به کسب‌وکارهای من</Link>
          </> : <>
            <p>تیم Go2Viral دربارهٔ نیاز کسب‌وکارت باهات تماس می‌گیره. می‌تونی برای انتخاب پکیج هم از تیم کمک بگیری.</p>
            <form className="member-fields" action={submitGo2ViralConsultation}>
              <input type="hidden" name="request_id" value={randomUUID()} />
              <label>کسب‌وکار
                <select name="business" required defaultValue={selectedBusiness}>
                  <option value="" disabled>کسب‌وکار رو انتخاب کن</option>
                  {businesses.map((business) => (
                    <option key={business.id} value={business.id}>
                      {[business.name, seedCities.find((city) => city.id === business.city_id)?.name].filter(Boolean).join(" · ")}
                    </option>
                  ))}
                </select>
              </label>
              <div className="consultation-contact-fields">
                <label>نام و نام خانوادگی
                  <input autoComplete="name" name="contact_name" required minLength={2} maxLength={100} />
                </label>
                <label>شمارهٔ موبایل برای تماس
                  <input autoComplete="tel" name="contact_phone" type="tel" inputMode="tel" dir="ltr"
                    required maxLength={32} placeholder="09123456789" defaultValue={iranianMobile(user.phone) ?? ""} />
                </label>
              </div>
              <label>پکیج موردنظر
                <select name="package" defaultValue="">
                  <option value="">برای انتخاب پکیج کمک می‌خوام</option>
                  {go2viralPackageGroups.map((group) => (
                    <optgroup key={group.title} label={group.title}>
                      {group.packages.map((plan) => <option key={plan.id} value={plan.id}>{plan.name} · {plan.price}</option>)}
                    </optgroup>
                  ))}
                </select>
              </label>
              <label>دربارهٔ نیازت بنویس <span className="consultation-optional">(اختیاری)</span>
                <textarea name="notes" rows={3} maxLength={1000} placeholder="مثلاً برای معرفی فروشگاه و ضبط ریلز کمک می‌خوام." />
              </label>
              <label className="consultation-consent">
                <input type="checkbox" required name="consent" value="yes" />
                <span>موافقم اطلاعات درخواست برای بررسی و تماس ذخیره بشه و به گفت‌وگوی خصوصی تلگرام تیم مجاز پیگیری برسه.</span>
              </label>
              <Link className="consultation-privacy" href="/privacy">حریم خصوصی</Link>
              <button type="submit" className="member-primary">ثبت درخواست رایگان</button>
            </form>
          </>}
      </section>

      <section id="consultation-history" className="consultation-history" aria-labelledby="consultation-history-title">
        <h2 id="consultation-history-title">درخواست‌های من</h2>
        {query.status === "saved" && <p role="status" className="member-message member-message--success">درخواست مشاوره ثبت شد. وضعیتش رو همین‌جا ببین.</p>}
        {!history ? <p role="alert" className="member-message member-message--error">سابقهٔ درخواست‌ها باز نشد. صفحه رو دوباره باز کن.</p>
          : history.length === 0 ? <p className="member-card consultation-no-requests">هنوز درخواست مشاوره‌ای ثبت نکردی.</p>
          : <ul>
            {history.map((item) => (
              <li key={item.id} className="member-card consultation-request">
                <div>
                  <h3>{item.business_name}</h3>
                  <p>{item.package_name ?? "مشاوره برای انتخاب پکیج"} · <time dateTime={item.created_at}>{requestDate.format(new Date(item.created_at))}</time></p>
                </div>
                <span className={`consultation-status consultation-status--${item.status}`}>{statuses[item.status]}</span>
              </li>
            ))}
          </ul>}
      </section>
    </section>
  );
}
