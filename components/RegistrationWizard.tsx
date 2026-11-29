"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Category, City, Subcategory } from "@/lib/types";
import { SOCIAL_NETWORKS, mergeSocialLinks, type SocialLinks } from "@/lib/social";
import { PAYMENT_OPTIONS, SHIPPING_OPTIONS, registrationPhone, validateRegistration, websiteLink } from "@/lib/registration";
import { uploadOwnedBusinessImage } from "@/lib/member-business-images";
import type { RegistrationMode } from "./RegisterBusinessPage";
import styles from "./RegistrationWizard.module.css";

type Draft = {
  name?: string | null;
  city_id?: string | null;
  category_id?: string | null;
  subcategory_id?: string | null;
  address?: string | null;
  phone?: string | null;
  hours?: string | null;
  short_description?: string | null;
  website_url?: string | null;
  neshan?: string | null;
  social_links?: unknown;
  image_url?: string | null;
  rejection_reason?: string | null;
  shop?: {
    sales_type?: string | null;
    shipping_area?: string | null;
    shipping_methods?: string[] | null;
    payment_methods?: string[] | null;
    specialty_category?: string | null;
  } | null;
};

type Props = {
  mode: RegistrationMode;
  citySlug: string;
  cities: City[];
  categories: Category[];
  subcategories: Subcategory[];
  userId: string;
  draft: Draft | null;
  retryId?: string;
  signIn: string;
};

const STAGES = ["معرفی", "راه ارتباط", "بررسی نهایی"];
const STEP_LABELS = ["۱", "۲", "۳"];
const SELECTED_NETWORKS = ["instagram", "telegram", "whatsapp", "bale", "eitaa", "rubika"];

const errors: Record<string, string> = {
  "invalid-input": "چند مورد از اطلاعات کامل یا درست نیست. برگرد و یک‌بار بررسی‌شون کن.",
  "not-authenticated": "برای ادامه دوباره وارد حسابت شو.",
  "retry-unavailable": "این درخواست دیگه قابل ارسال نیست. وضعیت تازه رو در حسابت ببین.",
  "too-many": "تعداد درخواست‌ها زیاد شد. یک دقیقه صبر کن و دوباره تلاش کن.",
  unavailable: "ارتباط برقرار نشد. اطلاعاتت روی همین فرم هست و می‌تونی دوباره تلاش کنی.",
};

function Choices({ legend, items, selected, onChange }: {
  legend: string;
  items: readonly (readonly [string, string])[];
  selected: string[];
  onChange: (value: string[]) => void;
}) {
  return (
    <fieldset className={styles.choices}>
      <legend>{legend}</legend>
      <div>{items.map(([key, text]) => (
        <label key={key}>
          <input type="checkbox" checked={selected.includes(key)} onChange={(event) => {
            onChange(event.target.checked ? [...selected, key] : selected.filter(item => item !== key));
          }} />
          {text}
        </label>
      ))}</div>
    </fieldset>
  );
}

export default function RegistrationWizard({
  mode, citySlug, cities, categories, subcategories, userId, draft, retryId, signIn,
}: Props) {
  const online = mode === "online_shop";
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({
    name: draft?.name ?? "",
    city_id: draft?.city_id ?? cities.find(city => city.slug === citySlug)?.id ?? cities[0]?.id ?? "",
    category_id: draft?.category_id ?? (online ? categories.find(item => item.slug === "online-shops")?.id : undefined) ?? "",
    subcategory_id: draft?.subcategory_id ?? "",
    address: draft?.address ?? "",
    phone: draft?.phone ?? "",
    hours: draft?.hours ?? "",
    short_description: draft?.short_description ?? "",
    website_url: draft?.website_url ?? "",
    neshan: draft?.neshan ?? "",
  });
  const [shop, setShop] = useState({
    sales_type: draft?.shop?.sales_type ?? "retail",
    shipping_area: draft?.shop?.shipping_area ?? "",
    shipping_methods: draft?.shop?.shipping_methods ?? [],
    payment_methods: draft?.shop?.payment_methods ?? [],
    specialty_category: draft?.shop?.specialty_category ?? "",
  });
  const [socialLinks, setSocialLinks] = useState<SocialLinks>(() => mergeSocialLinks(draft?.social_links));
  const [extraNetworks, setExtraNetworks] = useState(false);
  const [image, setImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmation, setConfirmation] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [authExpired, setAuthExpired] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const mounted = useRef(false);
  const requestId = useRef("");
  const uploaded = useRef<{ file: File; url: string } | null>(null);
  const busy = useRef(false);
  const options = subcategories.filter(item => item.category_id === form.category_id);
  const categoryOptions = categories.filter(item => online ? item.slug === "online-shops" : item.slug !== "online-shops");

  useEffect(() => {
    if (!image) { setImagePreview(""); return; }
    const url = URL.createObjectURL(image);
    setImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  useEffect(() => {
    if (mounted.current) heading.current?.focus();
    mounted.current = true;
  }, [step, done]);

  function setField<Key extends keyof typeof form>(key: Key, value: (typeof form)[Key]) {
    setForm(current => ({ ...current, [key]: value, ...(key === "category_id" ? { subcategory_id: "" } : {}) }));
  }

  function setShopField<Key extends keyof typeof shop>(key: Key, value: (typeof shop)[Key]) {
    setShop(current => ({ ...current, [key]: value }));
  }

  function advance() {
    if (step === 0 && (!form.city_id || !form.category_id || form.name.trim().length < 2)) {
      setError("نام، شهر و دستهٔ کسب‌وکار رو بررسی کن.");
      return;
    }
    if (step === 0 && online && shop.specialty_category.trim().length < 2) {
      setError("بنویس چه چیزی می‌فروشی.");
      return;
    }
    if (step === 1) {
      const hasContact = Object.values(socialLinks).some(value => value?.trim());
      if (registrationPhone(form.phone).length < 8) {
        setError("شماره تماس رو با کد شهر یا شماره موبایل وارد کن.");
        return;
      }
      if (websiteLink(form.website_url) === null || websiteLink(form.neshan) === null) {
        setError("نشانی سایت یا لینک نقشه رو بررسی کن.");
        return;
      }
      if (online && ((!form.website_url.trim() && !hasContact) || !shop.shipping_methods.length ||
          !shop.payment_methods.length || shop.shipping_area.trim().length < 2)) {
        setError("راه سفارش، محدودهٔ ارسال، روش ارسال و روش پرداخت رو کامل کن.");
        return;
      }
      if (!online && form.address.trim().length < 4) {
        setError("نشانی کامل کسب‌وکار رو وارد کن.");
        return;
      }
    }
    setStep(current => current + 1);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    setError("");
    if (step < 2) {
      advance();
      return;
    }
    if (!confirmation) {
      setError("برای ارسال، یک‌بار اطلاعات رو بررسی و تیک تأیید رو بزن.");
      return;
    }

    requestId.current ||= crypto.randomUUID();
    const input = {
      business: { ...form, social_links: socialLinks, image_url: draft?.image_url },
      shop: online ? shop : undefined,
      retryId,
      requestId: requestId.current,
    };
    if (!validateRegistration(input)) {
      setError(errors["invalid-input"]);
      return;
    }

    busy.current = true;
    setSaving(true);
    try {
      if (image) {
        if (uploaded.current?.file !== image) {
          const result = await uploadOwnedBusinessImage(image, userId);
          if (!result.url || result.error) {
            setError("عکس بارگذاری نشد. برگرد و عکس دیگه‌ای انتخاب کن یا بدون عکس ادامه بده.");
            return;
          }
          uploaded.current = { file: image, url: result.url };
        }
        input.business.image_url = uploaded.current.url;
      }
      const response = await fetch("/api/submit-business", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const result = await response.json();
      if (!response.ok || result.status !== "pending") {
        if (result.error === "not-authenticated") setAuthExpired(true);
        setError(errors[result.error] ?? errors.unavailable);
        return;
      }
      setDone(true);
    } catch {
      setError(errors.unavailable);
    } finally {
      setSaving(false);
      busy.current = false;
    }
  }

  function chooseImage(file?: File) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError("عکس JPG، PNG یا WebP تا ۵ مگابایت انتخاب کن.");
      return;
    }
    setError("");
    setImage(file);
  }

  if (done) return (
    <section className={styles.entry}>
      <span className={styles.successIcon} aria-hidden>✓</span>
      <h2 tabIndex={-1} ref={heading}>درخواستت ثبت شد</h2>
      <p>پشتیبانی اطلاعات رو بررسی می‌کنه. نتیجه رو توی «حساب من» می‌بینی.</p>
      <Link href="/account" className={styles.primary}>دیدن وضعیت درخواست <span aria-hidden>←</span></Link>
    </section>
  );

  return (
    <div className={styles.stepsLayout}>
      <ol className={styles.progress} aria-label="مرحله‌های ثبت کسب‌وکار">
        {STAGES.map((title, index) => (
          <li key={title} aria-current={index === step ? "step" : undefined} data-done={index < step}>
            <span aria-hidden>{index < step ? "✓" : STEP_LABELS[index]}</span>{title}
          </li>
        ))}
      </ol>
      {draft?.rejection_reason && <p className={styles.rejection}><strong>نظر پشتیبانی</strong>{draft.rejection_reason}</p>}
      <form className={styles.form} onSubmit={submit}>
        {step === 0 && (
          <section>
            <h2 ref={heading} tabIndex={-1}>کسب‌وکارت چیه؟</h2>
            <div className={styles.fields}>
              <label>نام کسب‌وکار<input required autoComplete="organization" maxLength={120} value={form.name} onChange={event => setField("name", event.target.value)} placeholder="مثلاً کافه نارنج" /></label>
              <label>شهر<select required value={form.city_id} onChange={event => setField("city_id", event.target.value)}>
                <option value="" disabled>شهر رو انتخاب کن</option>
                {cities.map(city => <option key={city.id} value={city.id}>{city.name}</option>)}
              </select></label>
              {!online && <label>دستهٔ کسب‌وکار<select required value={form.category_id} onChange={event => setField("category_id", event.target.value)}>
                <option value="" disabled>دسته رو انتخاب کن</option>
                {categoryOptions.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select></label>}
              {options.length > 0 && <label>زمینهٔ دقیق‌تر <small>اختیاری</small><select value={form.subcategory_id} onChange={event => setField("subcategory_id", event.target.value)}>
                <option value="">همین دسته کافیه</option>
                {options.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select></label>}
              {online && <label className={styles.wide}>چی می‌فروشی؟<input required maxLength={120} value={shop.specialty_category} onChange={event => setShopField("specialty_category", event.target.value)} placeholder="مثلاً لباس بچه یا شمع دست‌ساز" /></label>}
              <label className={styles.wide}>معرفی کوتاه <small>اختیاری</small><textarea maxLength={240} rows={3} value={form.short_description} onChange={event => setField("short_description", event.target.value)} placeholder="یک جمله دربارهٔ کاری که انجام می‌دی" /></label>
            </div>
          </section>
        )}
        {step === 1 && (
          <section>
            <h2 ref={heading} tabIndex={-1}>{online ? "سفارش رو چطور می‌گیری؟" : "مشتری چطور پیدات کنه؟"}</h2>
            <div className={styles.fields}>
              <label>شماره تماس<input required type="tel" autoComplete="tel" dir="ltr" maxLength={26} value={form.phone} onChange={event => setField("phone", event.target.value)} placeholder="0912 000 0000" /></label>
              {online ? (
                <label>سایت سفارش <small>اگر داری</small><input inputMode="url" dir="ltr" maxLength={600} value={form.website_url} onChange={event => setField("website_url", event.target.value)} placeholder="example.ir" /></label>
              ) : (
                <>
                  <label>ساعت کاری <small>اختیاری</small><input maxLength={120} value={form.hours} onChange={event => setField("hours", event.target.value)} placeholder="مثلاً شنبه تا پنجشنبه، ۱۰ تا ۲۰" /></label>
                  <label className={styles.wide}>نشانی<input required autoComplete="street-address" maxLength={300} value={form.address} onChange={event => setField("address", event.target.value)} placeholder="خیابان، کوچه، پلاک" /></label>
                </>
              )}
            </div>
            <details className={styles.details} open={online || undefined}>
              <summary>{online ? "لینک پیج، کانال یا پیام‌رسان" : "سایت، نقشه و شبکه‌های اجتماعی (اختیاری)"}</summary>
              {online && <p>لینک سایت یا یکی از شبکه‌های اجتماعی رو وارد کن تا مشتری بدونه کجا سفارش بده.</p>}
              <div className={styles.fields}>
                {!online && <>
                  <label>لینک راه‌یابی<input inputMode="url" dir="ltr" maxLength={600} value={form.neshan} onChange={event => setField("neshan", event.target.value)} placeholder="neshan.org/…" /></label>
                  <label>سایت<input inputMode="url" dir="ltr" maxLength={600} value={form.website_url} onChange={event => setField("website_url", event.target.value)} placeholder="example.ir" /></label>
                </>}
                {SOCIAL_NETWORKS.filter(item => extraNetworks || SELECTED_NETWORKS.includes(item.key) || socialLinks[item.key]).map(item => (
                  <label key={item.key}>{item.label}<input dir="ltr" maxLength={250} placeholder={item.placeholder} value={socialLinks[item.key] ?? ""} onChange={event => setSocialLinks(current => ({ ...current, [item.key]: event.target.value }))} /></label>
                ))}
              </div>
              <button className={styles.textButton} type="button" onClick={() => setExtraNetworks(value => !value)}>{extraNetworks ? "شبکه‌های کمتر" : "دیدن شبکه‌های بیشتر"}</button>
            </details>
            {online && (
              <>
                <div className={styles.fields}>
                  <label>کجا ارسال می‌کنی؟<input required maxLength={180} value={shop.shipping_area} onChange={event => setShopField("shipping_area", event.target.value)} placeholder="مثلاً سراسر ایران" /></label>
                  <label>روش فروش<select value={shop.sales_type} onChange={event => setShopField("sales_type", event.target.value)}>
                    <option value="retail">خرده‌فروشی</option><option value="wholesale">عمده‌فروشی</option><option value="both">عمده و خرده</option>
                  </select></label>
                </div>
                <Choices legend="روش ارسال" items={SHIPPING_OPTIONS} selected={shop.shipping_methods} onChange={value => setShopField("shipping_methods", value)} />
                <Choices legend="روش پرداخت" items={PAYMENT_OPTIONS} selected={shop.payment_methods} onChange={value => setShopField("payment_methods", value)} />
              </>
            )}
            <div className={styles.photo}>
              {(imagePreview || draft?.image_url) && <img src={imagePreview || draft?.image_url || ""} alt="پیش‌نمایش عکس کسب‌وکار" />}
              <div>
                <label>عکس کسب‌وکار <small>اختیاری</small><input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => chooseImage(event.target.files?.[0])} /></label>
                {image && <button type="button" className={styles.textButton} onClick={() => setImage(null)}>برداشتن عکس انتخابی</button>}
              </div>
            </div>
          </section>
        )}
        {step === 2 && (
          <section>
            <h2 ref={heading} tabIndex={-1}>قبل از ارسال یه نگاه بنداز</h2>
            <dl className={styles.review}>
              <div><dt>نام</dt><dd>{form.name}</dd></div>
              <div><dt>شهر</dt><dd>{cities.find(city => city.id === form.city_id)?.name}</dd></div>
              <div><dt>دسته</dt><dd>{categories.find(item => item.id === form.category_id)?.name}</dd></div>
              <div><dt>شماره تماس</dt><dd dir="ltr">{form.phone}</dd></div>
              <div><dt>{online ? "محدودهٔ ارسال" : "نشانی"}</dt><dd>{online ? shop.shipping_area : form.address}</dd></div>
            </dl>
            <p className={styles.hint}>بعد از تأیید پشتیبانی، این اطلاعات برای همه در بیرون قابل دیدنه.</p>
            <label className={styles.consent}><input type="checkbox" checked={confirmation} onChange={event => setConfirmation(event.target.checked)} /> اطلاعات درسته و اجازهٔ انتشارش رو دارم.</label>
          </section>
        )}
        {error && <p className={styles.error} role="alert">{error}{authExpired && <> <Link href={signIn}>ورود دوباره</Link></>}</p>}
        <div className={styles.actions}>
          {step > 0 && <button type="button" className={styles.secondary} disabled={saving} onClick={() => {
            setConfirmation(false);
            setError("");
            setStep(value => value - 1);
          }}>مرحلهٔ قبل</button>}
          <button type="submit" className={styles.primary} disabled={saving} aria-busy={saving}>
            {saving ? "در حال ارسال…" : step === 2 ? "ارسال برای بررسی" : "مرحلهٔ بعد"}
            {!saving && <span aria-hidden>←</span>}
          </button>
        </div>
      </form>
    </div>
  );
}
