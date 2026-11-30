import Link from "next/link";
import { redirect } from "next/navigation";
import TelegramAccountLink from "@/components/TelegramAccountLink";
import OfferingsFields from "@/components/OfferingsFields";
import BusinessProfileShare from "@/components/BusinessProfileShare";
import { businessProfilePath, businessProfileUrl } from "@/lib/business-profile-url";
import { INSTALLMENT_OPTIONS, installmentLabels } from "@/lib/installments";
import { accountReturnPath, accountUrl } from "@/lib/account-routing";
import { seedCities } from "@/lib/cities";
import { listOwnedBusinesses } from "@/lib/owned-business.server";
import { hasSupabaseConfiguration, createSupabaseServerClient } from "@/lib/supabase-server";
import { telegramConfig } from "@/lib/telegram";
import { hasPhoneSignInConfiguration } from "@/lib/phone-sign-in.server";
import type { Business } from "@/lib/types";
import { changeBusinessOfferings, changeInstallmentMethods, changePhoneVisibility, removeListing, removeMemberAccount, signOutMember, submitAccount } from "./actions";
import TelegramSignIn from "./TelegramSignIn";
import PhoneSignIn from "./PhoneSignIn";
import "./member.css";

export const metadata = { title: "حساب من | بیرون", robots: { index: false, follow: false } };

const messages: Record<string, { type: "error" | "success"; text: string }> = {
  "invalid": { type: "error", text: "ایمیل و رمز را دوباره بررسی کن." },
  "invalid-credentials": { type: "error", text: "ایمیل یا رمز درست نیست. یک‌بار دیگه امتحان کن." },
  "unavailable": { type: "error", text: "ورود در حال حاضر در دسترس نیست. بعداً دوباره امتحان کن." },
  "email-exists": { type: "success", text: "با این ایمیل قبلاً حساب ساختی. از همین‌جا وارد شو." },
  "confirm-sent": { type: "success", text: "ایمیلت را باز کن و لینک تأیید حساب را بزن." },
  "confirm-first": { type: "error", text: "اول لینک تأیید حساب را در ایمیلت بزن." },
  "signup-unavailable": { type: "error", text: "ساخت حساب کامل نشد. چند دقیقه دیگر دوباره امتحان کن." },
  "short-password": { type: "error", text: "رمزی بین ۸ تا ۱۲۸ کاراکتر انتخاب کن." },
  "send-unavailable": { type: "error", text: "ارسال لینک الان ممکن نیست. چند دقیقه دیگر امتحان کن." },
  "reset-sent": { type: "success", text: "اگر این ایمیل حساب فعالی دارد، لینک بازیابی برایش فرستاده شد." },
  "link-expired": { type: "error", text: "اعتبار این لینک تمام شده. دوباره برای ورود یا بازیابی رمز اقدام کن." },
  "password-changed": { type: "success", text: "رمز تازه ذخیره شد." },
  "listing-deleted": { type: "success", text: "کسب‌وکار حذف شد." },
  "phone-visibility-changed": { type: "success", text: "تنظیم نمایش شماره ذخیره شد." },
  "installments-changed": { type: "success", text: "روش‌های فروش اقساطی به‌روز شد." },
  "offerings-changed": { type: "success", text: "کالاها و خدمات به‌روز شدن." },
  "invalid-offerings": { type: "error", text: "تا ۱۲ کالا یا خدمت بنویس. هر مورد باید بین ۲ تا ۶۰ کاراکتر باشه." },
  "listing-change-failed": { type: "error", text: "تغییر ثبت نشد. درخواست رو دوباره باز کن و امتحان کن." },
  "account-confirm-needed": { type: "error", text: "برای حذف حساب، تیک تأیید رو بزن." },
  "account-delete-failed": { type: "error", text: "حذف حساب انجام نشد. دوباره امتحان کن." },
  "account-deleted": { type: "success", text: "حساب و کسب‌وکارهای مربوط بهش حذف شدن." },
};

const labels: Record<Business["status"], string> = {
  pending: "در حال بررسی",
  approved: "منتشر شده",
  rejected: "نیاز به اصلاح",
};

type Query = { view?: string; status?: string; next?: string };

function Feedback({ status }: { status?: string }) {
  const message = status && Object.hasOwn(messages, status) ? messages[status] : null;
  if (!message) return null;
  return <p className={`member-message member-message--${message.type}`} role={message.type === "error" ? "alert" : "status"}>{message.text}</p>;
}

function LoginPanel({ query, configured }: { query: Query; configured: boolean }) {
  const view = query.view === "signup" || query.view === "reset" ? query.view : "login";
  const next = accountReturnPath(query.next);
  const reset = view === "reset";
  const signup = view === "signup";
  const telegram = configured && Boolean(telegramConfig());
  const phone = configured && hasPhoneSignInConfiguration();
  const emailForm = (
    <>
      <form className="member-fields" action={submitAccount}>
        <input type="hidden" name="view" value={view} />
        <input type="hidden" name="next" value={next} />
        <label>ایمیل
          <input required name="email" autoComplete="email" type="email" maxLength={254} dir="ltr" placeholder="you@example.com" />
        </label>
        {!reset && <label>رمز عبور
          <input required name="password" type="password" autoComplete={signup ? "new-password" : "current-password"}
            minLength={signup ? 8 : undefined} maxLength={128} dir="ltr" aria-describedby={signup ? "password-hint" : undefined} />
        </label>}
        {signup && <p id="password-hint" className="member-hint">رمزت دست‌کم ۸ کاراکتر داشته باشه.</p>}
        <button className="member-primary" type="submit" disabled={!configured}>
          {reset ? "فرستادن لینک بازیابی" : signup ? "ساخت حساب رایگان" : "ورود"}
        </button>
      </form>
      {!reset && !signup && <Link className="member-reset-link" href={accountUrl("reset", next)}>رمز ایمیل یادم نیست</Link>}
    </>
  );
  return (
    <section className="member-auth">
      <div className="member-intro">
        <span className="member-intro-art" aria-hidden="true"><span>✦</span><i /><span>▪</span></span>
        <div>
          <h1>{reset ? "رمزت یادت رفته؟" : signup ? "حساب تازه بساز" : "وارد بیرون شو"}</h1>
          <p>{reset ? "ایمیلت را بنویس تا لینک ساخت رمز تازه را بگیری."
            : "کسب‌وکارت را ثبت کن و نتیجهٔ بررسی را همیشه از حساب خودت ببین."}</p>
        </div>
      </div>
      <div className="member-card">
        <Feedback status={query.status || (!configured ? "unavailable" : undefined)} />
        {reset ? emailForm : (
          <div className="member-methods" aria-label="روش ورود یا ثبت‌نام">
            <details className="member-method">
              <summary className="member-secondary">موبایل</summary>
              {phone ? <PhoneSignIn next={next} /> : <p className="member-hint" role="status">ارسال کد پیامکی فعلاً در دسترس نیست. می‌تونی از ربات تلگرام یا ایمیل استفاده کنی.</p>}
            </details>
            <div className="member-method member-method--telegram">
              <TelegramSignIn next={next} enabled={telegram} />
              <p className="member-hint member-telegram-privacy">ربات، ورود به بیرون رو با کد همین صفحه تأیید می‌کنه. چت‌ها و مخاطب‌های تلگرامت خصوصی می‌مونن. <Link href="/privacy#telegram">حریم خصوصی</Link></p>
            </div>
            <details className="member-email" open={Boolean(query.status && query.status !== "unavailable")}>
              <summary>{signup ? "ثبت‌نام با ایمیل" : "ورود با ایمیل"}</summary>
              {emailForm}
            </details>
          </div>
        )}
        <div className="member-switch">
          <Link href={accountUrl(view === "login" ? "signup" : "login", next)}>
            {view === "login" ? "حساب جدید می‌خوام" : "برگشت به ورود"}
          </Link>
        </div>
      </div>
    </section>
  );
}

export default async function AccountPage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const configured = hasSupabaseConfiguration();
  if (!configured) return <LoginPanel query={query} configured={false} />;

  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return <LoginPanel query={query} configured />;

  const next = accountReturnPath(query.next);
  if (next !== "/account" && !next.startsWith("/account?")) redirect(next);
  const records = await listOwnedBusinesses(supabase, user.id).catch(() => null);
  return (
    <section className="member-dashboard" aria-labelledby="member-title">
      <header className="member-dashboard-head">
        <div>
          <h1 id="member-title">حساب من</h1>
          <p>{user.app_metadata.beeroon_login === "telegram" ? "ربات تلگرام" : user.app_metadata.beeroon_login === "phone" ? "موبایل" : <bdi>{user.email}</bdi>}</p>
        </div>
        <form action={signOutMember}><button type="submit" className="member-secondary">خروج</button></form>
      </header>

      <Feedback status={query.status} />
      <div className="member-dashboard-actions">
        <Link href="/register-business" className="member-primary">ثبت کسب‌وکار حضوری</Link>
        <Link href="/register-online-shop" className="member-secondary">ثبت فروشگاه آنلاین</Link>
      </div>

      <section className="member-requests" aria-labelledby="member-businesses">
        <h2 id="member-businesses">کسب‌وکارهای من</h2>
        {!records && <p role="alert" className="member-message member-message--error">کسب‌وکارها بارگذاری نشدند. صفحه را دوباره باز کن.</p>}
        {records?.length === 0 && <div className="member-card member-empty">
          <strong>هنوز کسب‌وکاری ثبت نکردی.</strong>
          <p>بعد از ثبت، نتیجهٔ بررسی اینجا میاد.</p>
        </div>}
        {records?.map(({ businesses: business, rejection_reason: reason, show_phone: showPhone, can_show_phone: canShowPhone }) => {
          const city = seedCities.find((item) => item.id === business.city_id)?.name;
          const form = business.business_type === "online_shop" ? "/register-online-shop" : "/register-business";
          return (
            <article key={business.id} className="member-card member-request">
              <div>
                <h3>{business.name}</h3>
                <p>{[city, business.business_type === "online_shop" ? "فروشگاه آنلاین" : "کسب‌وکار حضوری"].filter(Boolean).join(" · ")}</p>
              </div>
              <span className={`member-badge member-badge--${business.status}`}>{labels[business.status]}</span>
              {business.status === "rejected" && <div className="member-review-note">
                <strong>پیام پشتیبانی</strong>
                <p>{reason || "اطلاعات را بررسی کن و بعد از اصلاح دوباره بفرست."}</p>
                <Link href={form + "?retry=" + business.id} className="member-secondary">اصلاح و ارسال دوباره</Link>
              </div>}
              {business.status === "approved" && <>
                <Link className="member-profile-link" href={businessProfilePath(business.id)}>دیدن صفحهٔ منتشرشده <span aria-hidden="true">←</span></Link>
                <div className="member-profile-share"><BusinessProfileShare url={businessProfileUrl(business.id)} label="لینک برای بیو" /></div>
                {business.business_type !== "online_shop" && <details className="member-installments">
                  <summary>کالاها و خدمات{business.offerings?.length ? " · " + business.offerings.join("، ") : ""}</summary>
                  <form action={changeBusinessOfferings.bind(null, business.id)}>
                    <OfferingsFields id={"offerings-" + business.id} selected={business.offerings ?? []} />
                    <button type="submit" className="member-secondary">ذخیرهٔ کالاها و خدمات</button>
                  </form>
                </details>}
                <details className="member-installments">
                  <summary>فروش اقساطی{installmentLabels(business.installment_methods).length > 0 && " · " + installmentLabels(business.installment_methods).join("، ")}</summary>
                  <form action={changeInstallmentMethods.bind(null, business.id)}>
                    <fieldset>
                      <legend>روش‌هایی که الان ارائه می‌کنی</legend>
                      {INSTALLMENT_OPTIONS.map(([key, label]) => <label key={key}>
                        <input type="checkbox" name="installment_methods" value={key} defaultChecked={business.installment_methods?.includes(key)} />{label}
                      </label>)}
                    </fieldset>
                    <button type="submit" className="member-secondary">ذخیرهٔ روش‌های اقساط</button>
                  </form>
                </details>
              </>}
              {canShowPhone && <div className="member-listing-privacy">
                <span>{showPhone ? "نمایش شماره عمومی است" : "شمارهٔ تماس خصوصی است"}</span>
                <form action={changePhoneVisibility.bind(null, business.id, !showPhone)}>
                  <button type="submit" className="member-secondary">{showPhone ? "خصوصی کردن شماره" : "نمایش عمومی شماره"}</button>
                </form>
              </div>}
              <details className="member-destructive">
                <summary>حذف کسب‌وکار</summary>
                <p>«{business.name}» و صفحهٔ عمومی و درخواست بررسی‌اش برای همیشه حذف می‌شن.</p>
                <form action={removeListing.bind(null, business.id)}>
                  <button type="submit" name="confirm" value="yes" className="member-danger">حذف قطعی کسب‌وکار</button>
                </form>
              </details>
            </article>
          );
        })}
      </section>
      <TelegramAccountLink />
      {user.app_metadata.role !== "admin" && <section id="account-settings" className="member-card member-account-settings" aria-label="تنظیمات حساب">
        <details className="member-destructive" open={query.status === "account-confirm-needed" || query.status === "account-delete-failed"}>
          <summary>حذف حساب بیرون</summary>
          <p>حذف دائمی حساب، همهٔ کسب‌وکارهای ثبت‌شدهٔ این حساب رو از بیرون برمی‌داره.</p>
          <form action={removeMemberAccount}>
            <label className="member-delete-confirm"><input type="checkbox" name="confirm" value="yes" required /> حذف حساب و کسب‌وکارها رو تأیید می‌کنم.</label>
            <button type="submit" className="member-danger">حذف قطعی حساب</button>
          </form>
        </details>
      </section>}
    </section>
  );
}
