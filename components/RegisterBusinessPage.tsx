import type { Metadata } from "next";
import { DEFAULT_CITY_SLUG } from "@/lib/cities";
import { getCities, getDirectory } from "@/lib/data";
import { mergeSocialLinks } from "@/lib/social";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { getOwnedBusinessDraft, getOwnedBusinessEdit } from "@/lib/owned-business.server";
import { businessTelegramLinked } from "@/lib/telegram-account-link.server";
import { accountUrl, telegramConnectionPath } from "@/lib/account-routing";
import { ONLINE_LISTING_FEE_TOMAN } from "@/lib/online-listing-payments";
import { emptyRegistrationState, registrationFormUrl } from "@/lib/registration-action";
import { isValidUuid } from "@/lib/rate-limit";
import { readRegistrationFormState } from "@/app/register-business/actions";
import { BeeroonIcon } from "./BeeroonIcon";
import RegistrationWizard from "./RegistrationWizard";
import { registrationClasses as styles, registrationStyles } from "./registration-styles";

export type RegistrationMode = "physical" | "online_shop";
export type RegistrationQuery = { city?: string; retry?: string; edit?: string; draft_error?: string; edit_stale?: string; edit_error?: string };

const onlineFee = new Intl.NumberFormat("fa-IR").format(ONLINE_LISTING_FEE_TOMAN);

const copy = {
  physical: {
    title: "ثبت کسب‌وکار",
    intro: "آدرس و راه تماس رو وارد کن تا مردم شهرت راحت پیدات کنن.",
    other: "/register-online-shop",
    switchText: "آنلاین‌شاپ دارم",
  },
  online_shop: {
    title: "ثبت آنلاین‌شاپ",
    intro: `بگو چی می‌فروشی تا مردم شهرت راحت پیدات کنن. انتشار دائمی با یک‌بار پرداخت حدود ${onlineFee} تومان و تأیید پشتیبانی انجام می‌شه.`,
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
  const { title, intro, other, switchText } = copy[mode];
  const citySlug = typeof query.city === "string" && /^[a-z0-9-]{1,50}$/.test(query.city) ? query.city : DEFAULT_CITY_SLUG;
  const retryId = isValidUuid(query.retry) ? query.retry : undefined;
  const editId = isValidUuid(query.edit) ? query.edit : undefined;
  const existing = Boolean(query.retry || query.edit);
  const invalidTarget = Boolean((query.retry && !retryId) || (query.edit && !editId) || (retryId && editId));
  const thisPage = registrationFormUrl(mode, citySlug, retryId, editId);
  const signIn = accountUrl("login", thisPage);
  const connectionPage = telegramConnectionPath(thisPage);
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const supabase = await createSupabaseServerClient();
  const user = configured ? (await supabase.auth.getUser()).data.user : null;
  const linked = user && !invalidTarget ? await businessTelegramLinked(user.id) : null;
  let loadFailed = false;
  function couldNotLoad() {
    loadFailed = true;
    return null;
  }
  const [initialState, edit] = user && linked
    ? await Promise.all([
      readRegistrationFormState(mode, user.id, retryId, editId),
      editId ? getOwnedBusinessEdit(supabase, user.id, editId, mode).catch(couldNotLoad) : null,
    ])
    : [null, null];
  const retry = user && linked && retryId && !initialState?.done
    ? await getOwnedBusinessDraft(supabase, user.id, retryId, mode).catch(couldNotLoad)
    : null;
  const draft = edit ?? retry;
  const editPending = edit?.edit_review?.status === "pending";
  const staleDraft = Boolean(edit && initialState?.editPublishedAt !== undefined && initialState.editPublishedAt !== edit.published_at);
  const state = staleDraft ? emptyRegistrationState() : initialState;
  const directory = linked && !editPending && (!existing || draft) && !state?.done
    ? await Promise.all([getCities(), getDirectory()])
    : null;
  const categories = directory?.[1].categories.filter(category => isValidUuid(category.id)) ?? [];
  const subcategories = directory?.[1].subcategories.filter(category => isValidUuid(category.id)) ?? [];
  const onlineCategory = categories.find(category => category.slug === "online-shops");
  const formReady = mode === "online_shop"
    ? onlineCategory && subcategories.some(category => category.category_id === onlineCategory.id)
    : categories.some(category => category.slug !== "online-shops");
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
  const draftError = staleDraft || query.edit_stale === "1"
    ? "در این مدت صفحه به‌روز شده. تغییراتت رو از همین نسخهٔ تازه وارد کن."
    : query.edit_error === "1"
      ? "وضعیت درخواست بارگذاری نشد. دوباره امتحان کن."
      : query.draft_error === "1"
        ? "پیش‌نویس ذخیره نشد. موارد اختیاری رو کوتاه‌تر کن و دوباره بزن."
        : state?.error ?? null;

  return (
    <div className={styles.shell}>
      <style>{registrationStyles}</style>
      <div className={styles.body}>
        <div className={styles.navigation}>
          <a href={existing ? "/account#member-businesses" : "/"}>{existing ? "‹ حساب من" : "‹ صفحهٔ اصلی"}</a>
          {!existing && <a href={`${other}?city=${citySlug}`}>{switchText} ←</a>}
        </div>
        <header className={styles.intro}>
          <span className={styles.heroIcon} aria-hidden><BeeroonIcon name="store" /></span>
          <div>
            <h1>{query.edit ? "ویرایش پروفایل" : query.retry ? "اصلاح اطلاعات" : title}</h1>
            <p>{query.edit ? "تغییراتت رو برای بررسی بفرست. تا زمان تأیید پشتیبانی، صفحهٔ فعلی پابرجاست." : intro}</p>
          </div>
        </header>
        {invalidTarget ? (
          <section className={styles.entry}>
            <h2>این درخواست در دسترس نیست</h2>
            <a href="/account#member-businesses" className={styles.primary}>حساب من <BeeroonIcon name="left" /></a>
          </section>
        ) : !user ? (
          <section className={styles.entry}>
            <h2>با حساب خودت شروع کن</h2>
            <p>{editId ? "برای ویرایش پروفایل باید وارد حساب صاحب کسب‌وکار بشی."
              : mode === "physical" ? "ثبت رایگانه. وضعیت بررسی رو در «حساب من» می‌بینی."
                : "برای ثبت آنلاین‌شاپ وارد شو. وضعیت پرداخت و انتشار رو در «حساب من» می‌بینی."}</p>
            <a href={signIn} className={styles.primary}>ورود یا ساخت حساب <BeeroonIcon name="left" /></a>
          </section>
        ) : !linked ? (
          <section className={styles.entry}>
            <h2>{linked === null ? "اتصال ربات بررسی نشد" : "اول ربات تلگرام رو وصل کن"}</h2>
            <p>{linked === null ? "همین صفحه رو دوباره باز کن تا وضعیت اتصال بررسی بشه." : "برای ثبت و ویرایش کسب‌وکار، ربات رو به همین حساب وصل کن. پیام‌های بررسی و انتشار در گفت‌وگوی خصوصی با ربات میاد."}</p>
            <a href={linked === null ? thisPage : connectionPage} className={styles.primary}>
              {linked === null ? "تلاش دوباره" : "وصل کردن ربات تلگرام"} <BeeroonIcon name="left" />
            </a>
          </section>
        ) : editPending ? (
          <section className={styles.entry}>
            <h2>تغییرات در حال بررسیه</h2>
            <p>نتیجهٔ بررسی رو در «حساب من» می‌بینی.</p>
            <a href="/account#member-businesses" className={styles.primary}>دیدن وضعیت <BeeroonIcon name="left" /></a>
          </section>
        ) : state?.done && !editId ? (
          <RegistrationWizard mode={mode} citySlug={citySlug} cities={[]} categories={[]} subcategories={[]} state={state} />
        ) : existing && !draft ? (
          <section className={styles.entry}>
            <h2>{loadFailed ? "صفحه باز نشد" : editId ? "این پروفایل برای ویرایش در دسترس نیست" : "این درخواست آمادهٔ اصلاح نیست"}</h2>
            <p>{loadFailed ? "یک بار دیگه همین صفحه رو باز کن." : "وضعیت تازهٔ درخواست‌ها رو در حسابت ببین."}</p>
            <a href={loadFailed ? thisPage : "/account#member-businesses"} className={styles.primary}>{loadFailed ? "تلاش دوباره" : "حساب من"} <BeeroonIcon name="left" /></a>
          </section>
        ) : state && directory && formReady ? (
          <RegistrationWizard
            mode={mode}
            citySlug={citySlug}
            cities={directory[0]}
            categories={categories}
            subcategories={subcategories}
            state={{ ...state, values: { ...draftValues, ...state.values, ...(mode === "online_shop" && edit ? { city_id: edit.city_id } : {}) }, error: draftError, editPublishedAt: edit?.published_at }}
            previousImage={draft?.image_url}
            rejectionReason={edit ? edit.edit_review?.rejection_reason : retry?.rejection_reason}
            retryId={retryId}
            editId={editId}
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
