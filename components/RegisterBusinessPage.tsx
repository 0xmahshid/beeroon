import Link from "next/link";
import type { Metadata } from "next";
import { DEFAULT_CITY_SLUG } from "@/lib/cities";
import { getCities, getDirectory } from "@/lib/data";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { getOwnedBusinessDraft } from "@/lib/owned-business.server";
import { isValidUuid } from "@/lib/rate-limit";
import RegistrationWizard from "./RegistrationWizard";
import styles from "./RegistrationWizard.module.css";

export type RegistrationMode = "physical" | "online_shop";
export type RegistrationQuery = { city?: string; retry?: string };

const copy = {
  physical: {
    title: "ثبت کسب‌وکار",
    intro: "آدرس و راه تماس رو وارد کن تا مردم شهرت راحت پیدات کنن.",
    path: "/register-business",
    other: "/register-online-shop",
    switchText: "آنلاین‌شاپ دارم",
    icon: "🏪",
  },
  online_shop: {
    title: "ثبت آنلاین‌شاپ",
    intro: "بگو چی می‌فروشی و مشتری چطور می‌تونه ازت سفارش بگیره.",
    path: "/register-online-shop",
    other: "/register-business",
    switchText: "کسب‌وکار حضوری دارم",
    icon: "📦",
  },
};

export function registrationMetadata(mode: RegistrationMode): Metadata {
  return { title: copy[mode].title, description: copy[mode].intro };
}

export default async function RegisterBusinessPage({
  mode,
  query,
}: {
  mode: RegistrationMode;
  query: RegistrationQuery;
}) {
  const { title, intro, path, other, switchText, icon } = copy[mode];
  const citySlug = /^[a-z0-9-]{1,50}$/.test(query.city || "") ? query.city! : DEFAULT_CITY_SLUG;
  const retryId = isValidUuid(query.retry) ? query.retry : undefined;
  const params = new URLSearchParams({ city: citySlug });
  if (retryId) params.set("retry", retryId);
  const signIn = "/account?" + new URLSearchParams({ next: `${path}?${params}` });
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const supabase = await createSupabaseServerClient();
  const user = configured ? (await supabase.auth.getUser()).data.user : null;
  let loadFailed = false;
  const draft = user && retryId ? await getOwnedBusinessDraft(supabase, user.id, retryId, mode).catch(() => {
    loadFailed = true;
    return null;
  }) : null;
  const directory = user && (!query.retry || draft)
    ? await Promise.all([getCities(), getDirectory()])
    : null;

  return (
    <div className={styles.shell}>
      <div className={styles.body}>
        <div className={styles.navigation}>
          <Link href={retryId ? "/account" : "/"}>{retryId ? "‹ حساب من" : "‹ صفحهٔ اصلی"}</Link>
          {!retryId && <Link href={`${other}?city=${citySlug}`}>{switchText} ←</Link>}
        </div>
        <header className={styles.intro}>
          <span className={styles.heroIcon} aria-hidden>{icon}</span>
          <div>
            <h1>{retryId ? "اصلاح اطلاعات" : title}</h1>
            <p>{intro}</p>
          </div>
        </header>
        {!user ? (
          <section className={styles.entry}>
            <h2>با حساب خودت شروع کن</h2>
            <p>ثبت رایگانه. وضعیت بررسی رو همیشه می‌تونی در «حساب من» ببینی.</p>
            <Link href={signIn} className={styles.primary}>ورود یا ساخت حساب <span aria-hidden>←</span></Link>
          </section>
        ) : query.retry && !draft ? (
          <section className={styles.entry}>
            <h2>{loadFailed ? "صفحه باز نشد" : "این درخواست آمادهٔ اصلاح نیست"}</h2>
            <p>{loadFailed ? "از حسابت دوباره برای باز کردن درخواست تلاش کن." : "وضعیت تازهٔ درخواست‌ها رو در حسابت ببین."}</p>
            <Link href="/account" className={styles.primary}>حساب من <span aria-hidden>←</span></Link>
          </section>
        ) : directory ? (
          <RegistrationWizard
            mode={mode}
            citySlug={citySlug}
            cities={directory[0]}
            categories={directory[1].categories.filter(category => isValidUuid(category.id))}
            subcategories={directory[1].subcategories.filter(category => isValidUuid(category.id))}
            userId={user.id}
            draft={draft}
            retryId={retryId}
            signIn={signIn}
          />
        ) : null}
      </div>
    </div>
  );
}
