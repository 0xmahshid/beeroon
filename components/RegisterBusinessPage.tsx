import type { Metadata } from "next";
import { DEFAULT_CITY_SLUG } from "@/lib/cities";
import { getCities, getDirectory } from "@/lib/data";
import { mergeSocialLinks } from "@/lib/social";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { getOwnedBusinessDraft } from "@/lib/owned-business.server";
import { isValidUuid } from "@/lib/rate-limit";
import { readRegistrationFormState } from "@/app/register-business/actions";
import { BeeroonIcon } from "./BeeroonIcon";
import RegistrationWizard from "./RegistrationWizard";
import { registrationClasses as styles, registrationStyles } from "./registration-styles";

export type RegistrationMode = "physical" | "online_shop";
export type RegistrationQuery = { city?: string; retry?: string; draft_error?: string };

const copy = {
  physical: {
    title: "ثبت کسب‌وکار",
    intro: "آدرس و راه تماس رو وارد کن تا مردم شهرت راحت پیدات کنن.",
    path: "/register-business",
    other: "/register-online-shop",
    switchText: "آنلاین‌شاپ دارم",
  },
  online_shop: {
    title: "ثبت آنلاین‌شاپ",
    intro: "بگو چی می‌فروشی و مشتری چطور می‌تونه سفارش بده.",
    path: "/register-online-shop",
    other: "/register-business",
    switchText: "کسب‌وکار حضوری دارم",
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
  const { title, intro, path, other, switchText } = copy[mode];
  const citySlug = typeof query.city === "string" && /^[a-z0-9-]{1,50}$/.test(query.city) ? query.city : DEFAULT_CITY_SLUG;
  const retryId = isValidUuid(query.retry) ? query.retry : undefined;
  const params = new URLSearchParams({ city: citySlug });
  if (retryId) params.set("retry", retryId);
  const thisPage = `${path}?${params}`;
  const signIn = "/account?" + new URLSearchParams({ next: thisPage });
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const supabase = await createSupabaseServerClient();
  const user = configured ? (await supabase.auth.getUser()).data.user : null;
  const state = user ? await readRegistrationFormState(mode, user.id, retryId ?? null) : null;
  let loadFailed = false;
  const draft = user && retryId && !state?.done ? await getOwnedBusinessDraft(supabase, user.id, retryId, mode).catch(() => {
    loadFailed = true;
    return null;
  }) : null;
  const directory = user && (!query.retry || draft) && !state?.done
    ? await Promise.all([getCities(), getDirectory()])
    : null;
  const categories = directory?.[1].categories.filter(category => isValidUuid(category.id)) ?? [];
  const formReady = categories.some(category => mode === "online_shop" ? category.slug === "online-shops" : category.slug !== "online-shops");
  const draftValues = draft ? {
    name: draft.name,
    city_id: draft.city_id,
    category_id: draft.category_id ?? "",
    subcategory_id: draft.subcategory_id ?? "",
    phone: draft.phone,
    show_phone: draft.show_phone ? "yes" : "no",
    installment_methods: draft.installment_methods ?? [],
    offerings: draft.offerings ?? [],
    address: draft.address ?? "",
    short_description: draft.short_description ?? "",
    hours: draft.hours ?? "",
    website_url: draft.website_url ?? "",
    neshan: draft.neshan ?? "",
    ...(draft.shop ?? {}),
    ...Object.fromEntries(Object.entries(mergeSocialLinks(draft.social_links)).map(([key, value]) => ["social_" + key, value])),
  } : {};

  return (
    <div className={styles.shell}>
      <style>{registrationStyles}</style>
      <div className={styles.body}>
        <div className={styles.navigation}>
          <a href={retryId ? "/account" : "/"}>{retryId ? "‹ حساب من" : "‹ صفحهٔ اصلی"}</a>
          {!retryId && <a href={`${other}?city=${citySlug}`}>{switchText} ←</a>}
        </div>
        <header className={styles.intro}>
          <span className={styles.heroIcon} aria-hidden><BeeroonIcon name="store" /></span>
          <div>
            <h1>{retryId ? "اصلاح اطلاعات" : title}</h1>
            <p>{intro}</p>
          </div>
        </header>
        {!user ? (
          <section className={styles.entry}>
            <h2>با حساب خودت شروع کن</h2>
            <p>ثبت رایگانه. وضعیت بررسی رو همیشه می‌تونی در «حساب من» ببینی.</p>
            <a href={signIn} className={styles.primary}>ورود یا ساخت حساب <BeeroonIcon name="left" /></a>
          </section>
        ) : state?.done ? (
          <RegistrationWizard mode={mode} citySlug={citySlug} cities={[]} categories={[]} subcategories={[]} state={state} />
        ) : query.retry && !draft ? (
          <section className={styles.entry}>
            <h2>{loadFailed ? "صفحه باز نشد" : "این درخواست آمادهٔ اصلاح نیست"}</h2>
            <p>{loadFailed ? "از حسابت دوباره برای باز کردن درخواست تلاش کن." : "وضعیت تازهٔ درخواست‌ها رو در حسابت ببین."}</p>
            <a href="/account" className={styles.primary}>حساب من <BeeroonIcon name="left" /></a>
          </section>
        ) : state && directory && formReady ? (
          <RegistrationWizard
            mode={mode}
            citySlug={citySlug}
            cities={directory[0]}
            categories={categories}
            subcategories={directory[1].subcategories.filter(category => isValidUuid(category.id))}
            state={{ ...state, values: { ...draftValues, ...state.values },
              error: query.draft_error === "1" ? "پیش‌نویس ذخیره نشد. موارد اختیاری رو کوتاه‌تر کن و دوباره بزن." : state.error }}
            previousImage={draft?.image_url}
            rejectionReason={draft?.rejection_reason}
            retryId={retryId}
          />
        ) : (
          <section className={styles.entry}>
            <h2>دسته‌بندی‌ها بارگذاری نشدن</h2>
            <p>یک بار دیگه همین صفحه رو باز کن.</p>
            <a href={thisPage} className={styles.primary}>تلاش دوباره</a>
          </section>
        )}
      </div>
    </div>
  );
}
