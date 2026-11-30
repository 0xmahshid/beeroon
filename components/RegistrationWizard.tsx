import type { InputHTMLAttributes, ReactNode } from "react";
import { PAYMENT_OPTIONS, SHIPPING_OPTIONS } from "@/lib/registration";
import { INSTALLMENT_OPTIONS, installmentLabels } from "@/lib/installments";
import { clothingSuggestions, ridingSuggestions } from "@/lib/offerings";
import OfferingsFields from "@/components/OfferingsFields";
import { SOCIAL_NETWORKS, type SocialNetworkKey } from "@/lib/social";
import type { Category, City, Subcategory } from "@/lib/types";
import { submitRegistrationForm } from "@/app/register-business/actions";
import type { RegistrationFormState } from "@/lib/registration-action";
import type { RegistrationMode } from "./RegisterBusinessPage";
import { registrationClasses as styles } from "./registration-styles";
import { BeeroonIcon } from "./BeeroonIcon";

type Props = {
  mode: RegistrationMode;
  citySlug: string;
  cities: City[];
  categories: Category[];
  subcategories: Subcategory[];
  state: RegistrationFormState;
  rejectionReason?: string | null;
  previousImage?: string | null;
  retryId?: string;
  editId?: string;
};

const stages = ["معرفی", "راه ارتباط", "ارسال"];
const numbers = ["۱", "۲", "۳"];
const commonNetworks: SocialNetworkKey[] = ["instagram", "telegram", "whatsapp", "bale", "eitaa", "rubika"];

function fieldName(name: string) {
  return "registration-" + name;
}

function Field({ name, label, optional, wide, error, children }: {
  name: string;
  label: string;
  optional?: boolean;
  wide?: boolean;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className={wide ? styles.wide : undefined}>
      <label htmlFor={fieldName(name)}>{label}{optional && <small>اختیاری</small>}</label>
      {children}
      {error && <p className="reg-field-error" id={fieldName(name) + "-error"}>{error}</p>}
    </div>
  );
}

function Choices({ name, legend, items, selected, error }: {
  name: string;
  legend: string;
  items: readonly (readonly [string, string])[];
  selected: string[];
  error?: string;
}) {
  return (
    <fieldset className={styles.choices} aria-describedby={error ? fieldName(name) + "-error" : undefined}>
      <legend>{legend}</legend>
      <input type="hidden" name={name + "_present"} value="yes" />
      <div>{items.map(([key, title]) => (
        <label key={key}><input type="checkbox" name={name} value={key} defaultChecked={selected.includes(key)} />{title}</label>
      ))}</div>
      {error && <p className="reg-field-error" id={fieldName(name) + "-error"}>{error}</p>}
    </fieldset>
  );
}

export default function RegistrationWizard({
  mode, citySlug, cities, categories, subcategories, state, rejectionReason, previousImage, retryId, editId,
}: Props) {
  const { step, values, fieldErrors, error, done, requestId } = state;
  const online = mode === "online_shop";
  const action = submitRegistrationForm.bind(null, mode, citySlug, retryId ?? null, editId ?? null);
  const data = values as Record<string, string | string[] | undefined>;
  const errors = fieldErrors as Record<string, string | undefined>;
  const text = (key: string) => typeof data[key] === "string" ? data[key] as string : "";
  const list = (key: string) => Array.isArray(data[key]) ? data[key] as string[] : [];
  const city = cities.find(item => item.id === text("city_id")) ??
    cities.find(item => item.slug === citySlug) ?? cities[0];
  const cityLocked = online && Boolean(editId);
  const onlineCategory = categories.find(item => item.slug === "online-shops");
  const category = categories.find(item => item.id === text("category_id")) ?? (online ? onlineCategory : undefined);
  const specialties = subcategories.filter(item => item.category_id === category?.id);
  const registeredSpecialty = specialties.find(item => item.id === text("subcategory_id"));
  const hasErrors = Boolean(error || Object.values(errors).some(Boolean));
  const publicPhone = text("show_phone") === "yes";
  const installmentMethods = list("installment_methods");
  const offerings = list("offerings");
  const suggestions = category?.slug === "fashion" || category?.slug === "family" ? clothingSuggestions
    : category?.slug === "sport" || registeredSpecialty?.slug === "sports-store" ? ridingSuggestions : [];
  const accessibility = (name: string) => ({
    id: fieldName(name),
    name,
    "aria-invalid": errors[name] ? true as const : undefined,
    "aria-describedby": errors[name] ? fieldName(name) + "-error" : undefined,
  });

  function input(name: string, label: string, options: InputHTMLAttributes<HTMLInputElement> & { optional?: boolean; wide?: boolean } = {}) {
    const { optional, wide, ...attributes } = options;
    return (
      <Field name={name} label={label} optional={optional} wide={wide} error={errors[name]}>
        <input {...accessibility(name)} defaultValue={text(name)} {...attributes} />
      </Field>
    );
  }

  function network(key: SocialNetworkKey) {
    const network = SOCIAL_NETWORKS.find(item => item.key === key);
    return network ? (
      <div key={key}>
        {input(`social_${key}`, network.label, { dir: "ltr", maxLength: 250, placeholder: network.placeholder })}
      </div>
    ) : null;
  }

  if (done) return (
    <section className={styles.entry}>
      <span className={styles.successIcon} aria-hidden>✓</span>
      <h2>درخواستت ثبت شد</h2>
      <p>{online ? "وضعیت پرداخت و انتشار رو توی «حساب من» ببین." : "پشتیبانی اطلاعات رو بررسی می‌کنه. نتیجه توی ربات و «حساب من» میاد."}</p>
      <a href={online && state.completedBusinessId ? `/account/online-shop-payment?business=${state.completedBusinessId}` : "/account"} className={styles.primary}>
        {online && state.completedBusinessId ? "وضعیت پرداخت و انتشار" : "دیدن وضعیت درخواست"} <BeeroonIcon name="left" />
      </a>
      <form action={action}>
        <button type="submit" name="intent" value="new" className={styles.textButton}>ثبت کسب‌وکار دیگه</button>
      </form>
    </section>
  );

  return (
    <div className="reg-wizard">
      <ol className={styles.progress} aria-label={editId ? "مرحله‌های ویرایش پروفایل" : "مرحله‌های ثبت کسب‌وکار"}>
        {stages.map((title, index) => (
          <li key={title} aria-current={index === step ? "step" : undefined} data-done={index < step}>
            <span aria-hidden>{index < step ? "✓" : numbers[index]}</span>{title}
          </li>
        ))}
      </ol>
      {rejectionReason && <p className={styles.rejection}><strong>نظر پشتیبانی</strong>{rejectionReason}</p>}
      <form className={styles.form} action={action} noValidate>
        <input type="hidden" name="request_id" value={requestId} />
        <input type="hidden" name="form_step" value={step} />
        {editId && <input type="hidden" name="edit_baseline" value={state.editPublishedAt ?? ""} />}
        {hasErrors && <p className={styles.error} role="alert">{error || "موارد مشخص‌شده رو بررسی کن و دوباره بزن."}</p>}
        {step === 0 && (
          <section>
            <h2>کسب‌وکارت چیه؟</h2>
            <div className={styles.fields}>
              {input("name", "نام کسب‌وکار", { required: true, autoComplete: "organization", maxLength: 100, placeholder: online ? "مثلاً فروشگاه ترنج" : "مثلاً کافه نارنج", wide: true })}
              <Field name="city_id" label={online ? "شهر فعالیت آنلاین‌شاپ" : "شهر"} error={errors.city_id}>
                {cityLocked ? (
                  <>
                    <input type="hidden" name="city_id" value={city?.id ?? ""} />
                    <input {...accessibility("city_id")} name={undefined} value={city?.name ?? ""} readOnly />
                  </>
                ) : (
                  <select {...accessibility("city_id")} defaultValue={city?.id ?? ""} required>
                    <option value="" disabled>شهر رو انتخاب کن</option>
                    {cities.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                )}
                {online && <p className="reg-photo-hint">آنلاین‌شاپ فقط در دایرکتوری شهر فعالیتش نمایش داده می‌شه.</p>}
              </Field>
              {online ? (
                <>
                  <input type="hidden" name="category_id" value={onlineCategory?.id ?? ""} />
                  <Field name="subcategory_id" label="دستهٔ محصولات" error={errors.subcategory_id}>
                    <select {...accessibility("subcategory_id")} defaultValue={registeredSpecialty?.id ?? ""} required>
                      <option value="" disabled>دستهٔ محصولات رو انتخاب کن</option>
                      {specialties.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                  </Field>
                </>
              ) : (
                <Field name="category_id" label="دستهٔ کسب‌وکار" error={errors.category_id}>
                  <select {...accessibility("category_id")} defaultValue={category?.id ?? ""} required>
                    <option value="" disabled>دسته رو انتخاب کن</option>
                    {categories.filter(item => item.slug !== "online-shops").map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </Field>
              )}
              {online && input("specialty_category", "چی می‌فروشی؟", { required: true, maxLength: 120, placeholder: "مثلاً لباس بچه یا شمع دست‌ساز", wide: true })}
              <Field name="short_description" label="معرفی کوتاه" optional wide error={errors.short_description}>
                <textarea {...accessibility("short_description")} defaultValue={text("short_description")} rows={2} maxLength={180} placeholder="یک جمله دربارهٔ کسب‌وکارت" />
              </Field>
            </div>
            <details className={styles.details}>
              <summary>چه اطلاعاتی منتشر می‌شه؟</summary>
              <p>بعد از تأیید، نام، شهر، نشانی، توضیح، عکس، کالاها و خدمات و راه‌های ارتباطی که وارد می‌کنی روی صفحهٔ عمومی میاد. نمایش شمارهٔ تماس رو در مرحلهٔ بعد خودت انتخاب می‌کنی.</p>
              <a className={styles.textButton} href="/privacy#verification">روش بررسی پشتیبانی</a>
            </details>
          </section>
        )}
        {step === 1 && (
          <section>
            <h2>{online ? "چطور ازت سفارش بدن؟" : "چطور پیدات کنن؟"}</h2>
            <div className={styles.fields}>
              {input("phone", "شماره تماس", { required: true, type: "tel", autoComplete: "tel", dir: "ltr", maxLength: 26, placeholder: "۰۹۱۲ ۰۰۰ ۰۰۰۰" })}
              {online ? (
                input("website_url", "سایت سفارش", { optional: true, inputMode: "url", dir: "ltr", maxLength: 350, placeholder: "example.ir" })
              ) : (
                <>
                  {input("hours", "ساعت کاری", { optional: true, maxLength: 120, placeholder: "مثلاً ۱۰ تا ۲۰" })}
                  {input("address", "نشانی", { required: true, autoComplete: "street-address", maxLength: 300, placeholder: "خیابان، کوچه، پلاک", wide: true })}
                </>
              )}
              {!online && (specialties.length ? (
                <Field name="subcategory_id" label="زمینهٔ دقیق‌تر" error={errors.subcategory_id} optional wide>
                  <select {...accessibility("subcategory_id")} defaultValue={registeredSpecialty?.id ?? ""}>
                    <option value="">همین دسته کافیه</option>
                    {specialties.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </Field>
              ) : <input type="hidden" name="subcategory_id" value="" />)}
            </div>
            <div className="reg-phone-privacy">
              <p>پشتیبانی از این شماره برای بررسی درخواست استفاده می‌کنه. نمایش عمومی‌اش اختیاریه.</p>
              <input type="hidden" name="show_phone_present" value="yes" />
              <label className={styles.consent}><input type="checkbox" name="show_phone" value="yes" defaultChecked={publicPhone} /> شمارهٔ تماس در صفحهٔ عمومی نمایش داده بشه.</label>
            </div>
            <Choices name="installment_methods" legend="فروش اقساطی (اختیاری)" items={INSTALLMENT_OPTIONS} selected={installmentMethods} />
            <p className="reg-photo-hint">روش‌هایی که الان ارائه می‌کنی رو انتخاب کن تا در جست‌وجوی خرید قسطی و صفحهٔ کسب‌وکارت نمایش داده بشن.</p>
            <OfferingsFields id="registration-offerings" selected={offerings} suggestions={suggestions} error={errors.offerings} />
            <details className={styles.details} open={online || Boolean(errors.neshan || errors.website_url || Object.keys(errors).some(key => key.startsWith("social_")))}>
              <summary>{online ? "پیج یا کانال سفارش" : "سایت، نقشه و شبکه‌های اجتماعی"}</summary>
              {online && <p>برای سفارش، سایت یا دست‌کم یکی از راه‌های ارتباطی زیر رو وارد کن.</p>}
              <div className={styles.fields}>
                {!online && (
                  <>
                    {input("neshan", "لینک مسیریابی", { inputMode: "url", dir: "ltr", maxLength: 350, placeholder: "neshan.org/…" })}
                    {input("website_url", "سایت", { inputMode: "url", dir: "ltr", maxLength: 350, placeholder: "example.ir" })}
                  </>
                )}
                {commonNetworks.map(network)}
              </div>
              <details className={styles.details} open={SOCIAL_NETWORKS.some(item => !commonNetworks.includes(item.key) && Boolean(errors[`social_${item.key}`]))}>
                <summary>راه‌های ارتباطی بیشتر</summary>
                <div className={styles.fields}>{SOCIAL_NETWORKS.filter(item => !commonNetworks.includes(item.key)).map(item => network(item.key))}</div>
              </details>
            </details>
            {online && (
              <>
                <div className={styles.fields}>
                  {input("shipping_area", "کجا ارسال می‌کنی؟", { required: true, maxLength: 180, placeholder: "مثلاً سراسر ایران" })}
                  <Field name="sales_type" label="روش فروش" error={errors.sales_type}>
                    <select {...accessibility("sales_type")} defaultValue={text("sales_type") || "retail"}>
                      <option value="retail">خرده‌فروشی</option><option value="wholesale">عمده‌فروشی</option><option value="both">عمده و خرده</option>
                    </select>
                  </Field>
                </div>
                <Choices name="shipping_methods" legend="روش ارسال" items={SHIPPING_OPTIONS} selected={list("shipping_methods")} error={errors.shipping_methods} />
                <Choices name="payment_methods" legend="روش پرداخت" items={PAYMENT_OPTIONS} selected={list("payment_methods")} error={errors.payment_methods} />
              </>
            )}
          </section>
        )}
        {step === 2 && (
          <section>
            <h2>اطلاعات درسته؟</h2>
            <dl className={styles.review}>
              <div><dt>نام</dt><dd>{text("name")}</dd></div>
              <div><dt>شهر</dt><dd>{city?.name}</dd></div>
              <div><dt>دسته</dt><dd>{category?.name}{registeredSpecialty ? " / " + registeredSpecialty.name : ""}</dd></div>
              <div><dt>شماره تماس</dt><dd dir="ltr">{text("phone")}</dd></div>
              <div><dt>نمایش شماره</dt><dd>{publicPhone ? "عمومی بعد از تأیید" : "خصوصی، برای پشتیبانی"}</dd></div>
              <div><dt>فروش اقساطی</dt><dd>{installmentLabels(installmentMethods).join("، ") || "اعلام نشده"}</dd></div>
              {offerings.length > 0 && <div><dt>کالا و خدمات</dt><dd>{offerings.join("، ")}</dd></div>}
              <div><dt>{online ? "محدودهٔ ارسال" : "نشانی"}</dt><dd>{text(online ? "shipping_area" : "address")}</dd></div>
            </dl>
            <div className={styles.photo}>
              {previousImage && <img src={previousImage} alt="عکس ثبت‌شدهٔ کسب‌وکار" />}
              <Field name="photo" label="عکس کسب‌وکار" optional error={errors.photo}>
                <input {...accessibility("photo")} aria-describedby={errors.photo ? fieldName("photo") + "-error" : "photo-hint"} type="file" accept="image/jpeg,image/png,image/webp" />
                <p className="reg-photo-hint" id="photo-hint">JPG، PNG یا WebP تا ۳ مگابایت</p>
              </Field>
              {editId && previousImage && <label className={styles.consent}>
                <input type="checkbox" name="remove_photo" value="yes" /> حذف عکس فعلی
              </label>}
            </div>
            <p className={styles.hint}>{editId ? "تغییرات بعد از تأیید پشتیبانی روی صفحهٔ عمومی نمایش داده می‌شن."
              : online && !retryId ? "بعد از ثبت، مبلغ دقیق رو در صفحهٔ پرداخت ببین، یک‌بار واریز کن و عکس فیش رو بفرست. پس از تأیید پشتیبانی، پروفایل دائمی منتشر می‌شه."
                : "با تأیید پشتیبانی، اطلاعات کسب‌وکارت در بیرون نمایش داده می‌شه."}</p>
            <label className={styles.consent} htmlFor={fieldName("confirmation")}>
              <input {...accessibility("confirmation")} type="checkbox" value="yes" />
              {editId ? "تغییرات درسته و اجازهٔ انتشارش رو دارم." : "مالک یا مدیر این کسب‌وکارم و اجازهٔ انتشار این اطلاعات درست رو دارم."}
            </label>
            {errors.confirmation && <p className="reg-field-error" id={fieldName("confirmation") + "-error"}>{errors.confirmation}</p>}
          </section>
        )}
        <div className={styles.actions}>
          <button type="submit" className={styles.primary} name="intent" value={step === 2 ? "submit" : "next"}>
            {step === 2 ? editId ? "ارسال تغییرات برای بررسی" : online && !retryId ? "ثبت و ادامه به پرداخت" : "ارسال برای بررسی" : "مرحلهٔ بعد"} <BeeroonIcon name="left" />
          </button>
          {step > 0 && <button type="submit" className={styles.secondary} name="intent" value="back">قبلی</button>}
        </div>
      </form>
    </div>
  );
}
