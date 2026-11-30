import type { ReactNode } from "react";
import { BUSINESS_PIN_RECEIPT_MAX_BYTES } from "@/lib/business-pins";
import { ONLINE_LISTING_FEE_TOMAN, type OnlineListingPayment } from "@/lib/online-listing-payments";
import { getOwnedOnlineListingPayment } from "@/lib/online-listing-payments.server";
import { isValidUuid } from "@/lib/rate-limit";
import CopyValue from "../pin/CopyValue";
import ReceiptField from "../pin/ReceiptField";
import { pinRecipient } from "../pin/checkout";
import { pinStyles } from "../pin/styles";
import { startOnlineShopPayment, submitOnlineShopReceipt } from "./actions";
import { onlineShopPaymentSession, onlineShopPaymentUrl } from "./checkout";

export const metadata = { title: "هزینهٔ ثبت فروشگاه آنلاین | بیرون", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const amounts = new Intl.NumberFormat("fa-IR");
const dates = new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tehran" });

const notices = {
  "invalid-input": "درخواست کامل نبود. لطفاً از همین صفحه دوباره امتحان کن.",
  "online-subcategory-required": "دستهٔ محصول این درخواست قدیمی کامل نیست. بعد از برگشت درخواست برای اصلاح، دستهٔ محصولات رو انتخاب کن و دوباره بفرست.",
  "payment-unavailable": "سفارش پرداخت این فروشگاه فعلاً در دسترس نیست. وضعیت درخواست رو در حساب ببین.",
  "payment-closed": "این سفارش دیگه فیش نمی‌پذیره. وضعیت تازه رو در همین صفحه ببین.",
  "receipt-required": "عکس فیش واریز رو انتخاب کن و دوباره بفرست.",
  "receipt-format": "برای فیش یک عکس JPG، PNG یا WebP انتخاب کن.",
  "receipt-too-large": "عکس فیش باید حداکثر ۳ مگابایت باشه. عکس رو برش بده یا نسخهٔ کوچک‌تری انتخاب کن.",
  "invalid-receipt": "این عکس باز نشد. یک عکس واضح و ثابت از فیش انتخاب کن و دوباره بفرست.",
  "receipt-in-use": "این عکس قبلاً برای سفارشی ثبت شده. عکس فیش همون واریز این سفارش رو انتخاب کن.",
  "receipt-attempt-limit": "سقف ارسال عکس برای این سفارش پر شد. همون آخرین فایل رو دوباره امتحان کن یا همین واریز رو با پشتیبانی پیگیری کن.",
  "receipt-rate-limited": "تعداد ارسال‌ها زیاد شد. یک دقیقه صبر کن و دوباره عکس فیش رو بفرست.",
  unavailable: "ارتباط برقرار نشد. کمی دیگه دوباره امتحان کن.",
} as const;

const labels: Record<OnlineListingPayment["status"], string> = {
  awaiting_payment: "در انتظار پرداخت",
  pending_review: "در حال بررسی",
  approved: "پرداخت تأیید شد",
  rejected: "فیش تأیید نشد",
  changes_requested: "نیاز به اصلاح اطلاعات فروشگاه",
};

function date(value: string) {
  return <time dateTime={value}>{dates.format(new Date(value))}</time>;
}

function Badge({ status }: { status: OnlineListingPayment["status"] }) {
  const appearance = status === "changes_requested" ? "rejected" : status;
  return <span className={`pin-badge pin-badge--${appearance}`}>{labels[status]}</span>;
}

function PaymentPage({ name, children }: { name?: string; children: ReactNode }) {
  return (
    <section className="pin-page" aria-labelledby="online-payment-title">
      <style>{pinStyles}</style>
      <a className="pin-back" href="/account#member-businesses">برگشت به کسب‌وکارهای من <span aria-hidden="true">←</span></a>
      <header className="pin-intro">
        <h1 id="online-payment-title">هزینهٔ ثبت فروشگاه آنلاین</h1>
        {name && <p>{name}</p>}
      </header>
      {children}
    </section>
  );
}

function PaymentTransfer({ order, businessId }: { order: OnlineListingPayment; businessId: string }) {
  if (!order.recipient_card || !order.recipient_name) {
    return <p className="pin-message" role="alert">اطلاعات واریز فعلاً آماده نیست. برای پیگیری به حساب برگرد.</p>;
  }
  const card = order.recipient_card.replace(/(\d{4})(?=\d)/g, "$1 ");
  return (
    <div className="pin-columns">
      <section className="pin-box" aria-labelledby="online-transfer-title">
        <Badge status="awaiting_payment" />
        <h2 id="online-transfer-title">۱. هزینهٔ ثبت رو کارت‌به‌کارت کن</h2>
        <dl className="pin-transfer">
          <div className="pin-data pin-data--copy">
            <dt>مبلغ دقیق</dt>
            <dd>
              <span><bdi className="pin-numeric">{amounts.format(order.amount_toman)}</bdi> تومان</span>
              <CopyValue value={String(order.amount_toman)} label="مبلغ به تومان" />
            </dd>
          </div>
          <div className="pin-data pin-data--copy">
            <dt>کارت مقصد به نام {order.recipient_name}</dt>
            <dd>
              <bdi dir="ltr" className="pin-numeric pin-card-number">{card}</bdi>
              <CopyValue value={order.recipient_card} label="شمارهٔ کارت مقصد" />
            </dd>
          </div>
        </dl>
        <p className="pin-message">دقیقاً همین مبلغ رو واریز کن. مسئولیت واریز مبلغ اشتباه با پرداخت‌کننده‌ست.</p>
        <p className="pin-note">اگر برنامهٔ بانکی مبلغ رو به ریال می‌گیره، {amounts.format(order.amount_toman * 10)} ریال وارد کن.</p>
      </section>
      <section className="pin-box" aria-labelledby="online-upload-title">
        <h2 id="online-upload-title">۲. عکس فیش رو بفرست</h2>
        <p>عکس یا اسکرین‌شات فیش همین واریز رو بفرست. مبلغ و تاریخ واریز توی تصویر خوانا باشن.</p>
        <form action={submitOnlineShopReceipt.bind(null, businessId, order.id)}>
          <ReceiptField maxBytes={BUSINESS_PIN_RECEIPT_MAX_BYTES} />
          <button type="submit" className="pin-primary">ارسال برای بررسی</button>
        </form>
        <p className="pin-note">فیش برای بررسی خصوصی به پشتیبانی بیرون در تلگرام فرستاده می‌شه. قبل از ارسال، اطلاعات اضافی مثل موجودی و شمارهٔ کامل کارت خودت رو بپوشون.</p>
      </section>
    </div>
  );
}

function PaymentResult({ order, businessId, published, canFixListing }: {
  order: OnlineListingPayment;
  businessId: string;
  published: boolean;
  canFixListing: boolean;
}) {
  return (
    <section className="pin-box" aria-labelledby="online-result-title">
      <h2 id="online-result-title">وضعیت درخواست</h2>
      <Badge status={order.status} />
      <dl className="pin-transfer">
        <div className="pin-data"><dt>مبلغ این درخواست</dt><dd>{amounts.format(order.amount_toman)} تومان</dd></div>
      </dl>
      {order.status === "pending_review" && <>
        <p>عکس فیش ثبت شد. پشتیبانی واریز و اطلاعات فروشگاه رو بررسی می‌کنه و نتیجه رو در حساب و تلگرام می‌بینی.</p>
        <p><a className="pin-secondary" href={onlineShopPaymentUrl(businessId)}>به‌روزرسانی وضعیت</a></p>
      </>}
      {order.status === "approved" && <p>{published
        ? "هزینهٔ ثبت تأیید شد و فروشگاه منتشر شده. صفحهٔ فروشگاه رو از حساب باز کن."
        : "هزینهٔ ثبت تأیید شد. وضعیت انتشار فروشگاه رو در حساب ببین."}</p>}
      {order.status === "changes_requested" && <>
        <p>{order.rejection_reason || "پشتیبانی برای انتشار فروشگاه به اطلاعات کامل‌تری نیاز داره."}</p>
        <p>فیش همراه اطلاعات اصلاح‌شده دوباره بررسی می‌شه.</p>
        <p><a className="pin-secondary" href={canFixListing ? "/register-online-shop?retry=" + businessId : "/account#member-businesses"}>
          {canFixListing ? "اصلاح اطلاعات فروشگاه" : "دیدن درخواست در حساب"}
        </a></p>
      </>}
      {order.status === "rejected" && <>
        <p>{order.rejection_reason || "پشتیبانی نتونست واریز رو تأیید کنه. مبلغ و خوانایی فیش رو بررسی کن."}</p>
        <p className="pin-note">برای پیگیری مبلغی که قبلاً واریز کردی، فیش همون واریز رو آماده کن.</p>
      </>}
      {order.submitted_at && <p className="pin-note">ارسال فیش در {date(order.submitted_at)}</p>}
    </section>
  );
}

function StartPayment({ businessId, retry }: { businessId: string; retry: boolean }) {
  return (
    <section className="pin-box" aria-labelledby="online-start-title">
      <h2 id="online-start-title">هزینهٔ یک‌بارهٔ ثبت</h2>
      {retry ? <p>همون مبلغ قبلی برای این درخواست استفاده می‌شه.</p>
        : <p><strong>حدود {amounts.format(ONLINE_LISTING_FEE_TOMAN)} تومان</strong></p>}
      <p>فروشگاه بعد از تأیید پرداخت و بررسی اطلاعات منتشر می‌شه.</p>
      {pinRecipient() ? (
        <form action={startOnlineShopPayment.bind(null, businessId)}>
          <button type="submit" className="pin-primary">{retry ? "ادامهٔ پیگیری پرداخت" : "نمایش اطلاعات واریز"}</button>
        </form>
      ) : <p className="pin-message" role="status">اطلاعات واریز فعلاً آماده نیست. کمی دیگه دوباره امتحان کن.</p>}
    </section>
  );
}

export default async function OnlineShopPaymentPage({ searchParams }: {
  searchParams: Promise<{ business?: string | string[]; notice?: string | string[] }>;
}) {
  const query = await searchParams;
  const businessId = query.business;
  if (!isValidUuid(businessId)) return <PaymentPage><p className="pin-box">فروشگاه آنلاین رو از حساب خودت انتخاب کن.</p></PaymentPage>;

  const context = await onlineShopPaymentSession(businessId);
  if (!context) return <PaymentPage><p className="pin-box" role="status">ارتباط با حساب برقرار نشد. کمی دیگه دوباره امتحان کن.</p></PaymentPage>;
  const result = await getOwnedOnlineListingPayment(context.session, context.ownerId, businessId).catch(() => undefined);
  if (result === undefined) return <PaymentPage><p className="pin-box" role="status">وضعیت پرداخت بارگذاری نشد. صفحه رو دوباره باز کن.</p></PaymentPage>;
  if (!result || result.business.business_type !== "online_shop") {
    return <PaymentPage><p className="pin-box">این صفحه در حساب صاحب فروشگاه آنلاین در دسترسه.</p></PaymentPage>;
  }

  const { business, publication, orders } = result;
  const published = publication?.city_id === business.city_id || business.status === "approved";
  const order = orders.find((item) => item.city_id === business.city_id);
  const canStart = !published && business.status === "pending" && (!order || order.status === "rejected");
  const canPay = !published && business.status === "pending" && order?.status === "awaiting_payment";
  const history = orders.filter((item) => item.id !== order?.id).slice(0, 6);
  const feedback = typeof query.notice === "string" && Object.hasOwn(notices, query.notice)
    ? notices[query.notice as keyof typeof notices] : null;

  return (
    <PaymentPage name={business.name}>
      {feedback && <p className="pin-message" role="alert">{feedback}</p>}
      {canPay && order
        ? <PaymentTransfer order={order} businessId={businessId} />
        : order && <PaymentResult order={order} businessId={businessId} published={published} canFixListing={business.status === "rejected"} />}
      {canStart && <StartPayment businessId={businessId} retry={order?.status === "rejected"} />}
      {!order && !canStart && <p className="pin-box">{published
        ? "این فروشگاه قبلاً منتشر شده. صفحهٔ فروشگاه رو از حساب باز کن."
        : "وضعیت بررسی این فروشگاه در حساب خودت در دسترسه."}</p>}
      {history.length > 0 && <details className="pin-box pin-history">
        <summary>درخواست‌های قبلی</summary>
        <ul>{history.map((item) => <li key={item.id}>
          <span>{date(item.created_at)} · {amounts.format(item.amount_toman)} تومان</span>
          <Badge status={item.status} />
          {item.rejection_reason && (item.status === "rejected" || item.status === "changes_requested") && <p>{item.rejection_reason}</p>}
        </li>)}</ul>
      </details>}
    </PaymentPage>
  );
}
