import type { Metadata } from "next";
import Link from "next/link";
import { registrationClasses as styles, registrationStyles } from "@/components/registration-styles";

export const metadata: Metadata = { title: "حریم خصوصی بیرون" };

export default function PrivacyPage() {
  return (
    <div className={styles.shell}>
      <style>{registrationStyles}</style>
      <article className={styles.body}>
        <Link className={styles.textButton} href="/">‹ صفحهٔ اصلی</Link>
        <header className={styles.intro}>
          <span className={styles.heroIcon} aria-hidden>🔒</span>
          <div>
            <h1>حریم خصوصی</h1>
            <p>بیرون چه اطلاعاتی ذخیره می‌کند و با آن چه کار می‌کند؟</p>
          </div>
        </header>
        <section className={styles.form}>
          <h2>حساب و شهر تو</h2>
          <p className="mb-6 leading-8">جست‌وجو بدون حساب ممکن است. شهر و محله‌ای که انتخاب می‌کنی ممکن است در مرورگر ذخیره شود. برای ورود و پیگیری درخواست‌ها، اطلاعات حساب در Supabase نگهداری می‌شود. ایمیل ورود در صفحهٔ کسب‌وکار نمایش داده نمی‌شود.</p>
          <h2>اطلاعات کسب‌وکار</h2>
          <p className="mb-6 leading-8">بیرون مشخصاتی را که در فرم ثبت می‌فرستی برای بررسی ذخیره می‌کند. نام، عکس، آدرس، شمارهٔ تماس و پیوندهایی که برای کسب‌وکار وارد می‌کنی بعد از تأیید برای همه قابل دیدن هستند. وضعیت درخواست و پیام اصلاح در حساب تو نمایش داده می‌شوند.</p>
          <h2>تلگرام</h2>
          <p className="mb-6 leading-8">ربات تلگرام بخشی از اطلاعات فرم را برای تأیید یا رد به مدیر بیرون می‌فرستد. با انتخاب «وصل کردن تلگرام» در حساب، شناسهٔ گفت‌وگو برای اطلاع‌رسانی به حسابت متصل می‌شود. برای قطع اعلان‌ها از حساب یا دستور <bdi>/stop</bdi> در ربات استفاده کن.</p>
          <h2>آمار استفاده</h2>
          <p className="leading-8">برای شناخت جست‌وجوهای بی‌نتیجه و بهتر کردن دایرکتوری، بیرون رویدادهایی مانند عبارت جست‌وجو، شهر و بازدید صفحه را با یک شناسهٔ مرورگر ثبت می‌کند. تماس، پیام و مسیریابی در سرویس‌هایی انجام می‌شود که با انتخاب تو باز می‌شوند.</p>
        </section>
      </article>
    </div>
  );
}
