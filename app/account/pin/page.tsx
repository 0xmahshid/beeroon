import { redirect } from "next/navigation";
import TelegramAccountLink from "@/components/TelegramAccountLink";
import { accountUrl } from "@/lib/account-routing";
import { BUSINESS_PIN_RECEIPT_MAX_BYTES, type BusinessPinOrder } from "@/lib/business-pins";
import { getOwnedBusinessPins } from "@/lib/business-pins.server";
import { isValidUuid } from "@/lib/rate-limit";
import { createSupabaseServerClient, hasSupabaseConfiguration } from "@/lib/supabase-server";
import { createPinOrder, submitPinPayment } from "./actions";
import { pinRecipient, pinUrl } from "./checkout";
import CopyValue from "./CopyValue";
import ReceiptField from "./ReceiptField";
import { pinStyles } from "./styles";

export const metadata = { title: "پین کردن کسب‌وکار | بیرون", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const amountFormat = new Intl.NumberFormat("fa-IR");
const dateFormat = new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tehran" });

const notices = {
  "invalid-input": "درخواست کامل نبود. لطفاً از همین صفحه دوباره امتحان کن.",
  "receipt-required": "عکس فیش واریز رو انتخاب کن و دوباره بفرست.",
  "receipt-format": "برای فیش یک عکس JPG، PNG یا WebP انتخاب کن.",
  "receipt-too-large": "عکس فیش باید حداکثر ۳ مگابایت باشه. عکس رو برش بده یا نسخهٔ کوچک‌تری انتخاب کن.",
  "invalid-receipt": "این عکس باز نشد. یک عکس واضح و ثابت از فیش انتخاب کن و دوباره بفرست.",
  "receipt-in-use": "این عکس قبلاً برای سفارشی ثبت شده. عکس فیش همون واریز این سفارش رو انتخاب کن.",
  "receipt-rate-limited": "تعداد ارسال‌ها زیاد شد. یک دقیقه صبر کن و دوباره عکس فیش رو بفرست.",
  "receipt-attempt-limit": "سقف ارسال عکس برای این سفارش پر شد. همون آخرین فایل رو دوباره امتحان کن یا همین واریز رو با پشتیبانی پیگیری کن.",
  "pin-unavailable": "این کسب‌وکار در حال حاضر آمادهٔ پین شدن نیست.",
  "pin-active": "تبلیغ این کسب‌وکار هنوز فعاله. زمان پایان رو پایین ببین.",
  "pin-capacity": "فعلاً امکان دریافت مبلغ تازه نیست. کمی دیگه دوباره امتحان کن.",
  "pin-expired": "مهلت پرداخت این سفارش تموم شد. اگر پرداخت کردی، با پشتیبانی پیگیری کن.",
  "pin-closed": "این سفارش دیگه عکس فیش نمی‌پذیره. وضعیت تازه رو پایین ببین.",
  unavailable: "ارتباط برقرار نشد. کمی دیگه دوباره امتحان کن.",
} as const;

const labels = {
  awaiting_payment: "در انتظار پرداخت",
  pending_review: "در حال بررسی واریز",
  approved: "پین فعال است",
  rejected: "رد شده",
  expired: "مهلت پرداخت گذشته",
  ended: "تبلیغ پایان یافته",
} as const;

type PinState = keyof typeof labels;

function pinState(order: BusinessPinOrder, now: number): PinState {
  if (order.status === "awaiting_payment" && Date.parse(order.payable_until) <= now) return "expired";
  if (order.status === "approved" && (!order.active_until || Date.parse(order.active_until) <= now)) return "ended";
  return order.status;
}

function readableDate(value: string) {
  return <time dateTime={value}>{dateFormat.format(new Date(value))}</time>;
}

function Badge({ state }: { state: PinState }) {
  return <span className={`pin-badge pin-badge--${state}`}>{labels[state]}</span>;
}

function PaymentDetails({ order, businessId }: { order: BusinessPinOrder; businessId: string }) {
  if (!order.recipient_card || !order.recipient_name) {
    return <p className="pin-message" role="alert">اطلاعات واریز در دسترس نیست. قبل از پرداخت با پشتیبانی پیگیری کن.</p>;
  }
  const displayCard = order.recipient_card.replace(/(\d{4})(?=\d)/g, "$1 ");
  return (
    <div className="pin-columns">
      <section className="pin-box" aria-labelledby="pin-transfer-title">
        <Badge state="awaiting_payment" />
        <h2 id="pin-transfer-title">۱. مبلغ دقیق رو کارت‌به‌کارت کن</h2>
        <p>تا {readableDate(order.payable_until)} برای واریز و ارسال عکس فیش فرصت داری.</p>
        <dl className="pin-transfer">
          <div className="pin-data pin-data--copy">
            <dt>مبلغ دقیق</dt>
            <dd>
              <span><bdi className="pin-numeric">{amountFormat.format(order.amount_toman)}</bdi> تومان</span>
              <CopyValue value={String(order.amount_toman)} label="مبلغ به تومان" />
            </dd>
          </div>
          <div className="pin-data pin-data--copy">
            <dt>کارت مقصد به نام {order.recipient_name}</dt>
            <dd>
              <bdi dir="ltr" className="pin-numeric pin-card-number">{displayCard}</bdi>
              <CopyValue value={order.recipient_card} label="شمارهٔ کارت مقصد" />
            </dd>
          </div>
        </dl>
        <p className="pin-note">اگر برنامهٔ بانکی مبلغ رو به ریال می‌گیره، {amountFormat.format(order.amount_toman * 10)} ریال وارد کن.</p>
      </section>
      <section className="pin-box" aria-labelledby="pin-upload-title">
        <h2 id="pin-upload-title">۲. عکس فیش رو بفرست</h2>
        <p>بعد از کارت‌به‌کارت، عکس یا اسکرین‌شات فیش رو بفرست. مبلغ و تاریخ واریز توی تصویر خوانا باشن.</p>
        <form action={submitPinPayment.bind(null, businessId, order.id)}>
          <ReceiptField maxBytes={BUSINESS_PIN_RECEIPT_MAX_BYTES} />
          <button type="submit" className="pin-primary">ارسال برای بررسی</button>
        </form>
        <p className="pin-note">عکس فیش با پشتیبانی برای بررسی خصوصی به اشتراک گذاشته می‌شه. قبل از ارسال، اطلاعات اضافی مثل موجودی و شمارهٔ کامل کارت خودت رو بپوشون.</p>
      </section>
    </div>
  );
}

function OrderResult({ order, state, businessId }: { order: BusinessPinOrder; state: PinState; businessId: string }) {
  return (
    <section className="pin-box" aria-labelledby="pin-result-title">
      <h2 id="pin-result-title">وضعیت سفارش</h2>
      <Badge state={state} />
      {state === "pending_review" && <>
        <p>{order.has_receipt ? "عکس فیش برای بررسی ثبت شد." : "اطلاعات واریز برای بررسی ثبت شد."} بعد از تأیید پشتیبانی، تبلیغ ۳۰ روزه شروع می‌شه.</p>
        <dl className="pin-transfer">
          <div className="pin-data"><dt>مبلغ سفارش</dt><dd>{amountFormat.format(order.amount_toman)} تومان</dd></div>
        </dl>
        <p><a className="pin-secondary" href={pinUrl(businessId)}>به‌روزرسانی وضعیت</a></p>
      </>}
      {state === "approved" && order.active_until && <p>کسب‌وکارت تا {readableDate(order.active_until)} بالای نتایج مرتبط نمایش داده می‌شه.</p>}
      {state === "ended" && order.active_until && <p>تبلیغ در {readableDate(order.active_until)} پایان یافت. اگه خواستی، می‌تونی دوباره سفارش بدی.</p>}
      {state === "expired" && <p>مهلت ارسال عکس فیش تموم شده. اگر قبلاً واریز کردی، قبل از سفارش تازه با پشتیبانی پیگیری کن.</p>}
      {state === "rejected" && <p>{order.rejection_reason || "پشتیبانی نتونست واریز رو تأیید کنه. مبلغ و خوانایی عکس فیش رو بررسی کن."}</p>}
    </section>
  );
}

function CreateOrder({ businessId }: { businessId: string }) {
  return (
    <section className="pin-box" aria-labelledby="pin-plan-title">
      <h2 id="pin-plan-title">نمایش ویژه برای ۳۰ روز</h2>
      <p><strong>۵۰۰٬۰۰۰ تا ۵۰۰٬۰۹۹ تومان</strong></p>
      <p>مبلغ دقیق هر سفارش کمی متفاوته تا واریزت رو پیدا کنیم. بعد از گرفتن مبلغ، ۲۴ ساعت برای تکمیل پرداخت وقت داری.</p>
      {pinRecipient() ? (
        <form action={createPinOrder.bind(null, businessId)}>
          <button type="submit" className="pin-primary">گرفتن مبلغ دقیق سفارش</button>
        </form>
      ) : <p className="pin-message" role="status">سفارش تازه فعلاً در دسترس نیست. کمی دیگه دوباره امتحان کن.</p>}
    </section>
  );
}

function Unavailable({ text }: { text: string }) {
  return <div className="pin-page">
    <style>{pinStyles}</style>
    <a className="pin-back" href="/account#member-businesses">برگشت به کسب‌وکارهای من <span aria-hidden="true">←</span></a>
    <section className="pin-box"><h1>پین کردن کسب‌وکار</h1><p role="status">{text}</p></section>
  </div>;
}

export default async function BusinessPinPage({ searchParams }: { searchParams: Promise<{ business?: string | string[]; notice?: string | string[] }> }) {
  const query = await searchParams;
  const businessId = query.business;
  if (!isValidUuid(businessId)) return <Unavailable text="برای شروع، کسب‌وکار منتشرشده‌ات رو از صفحهٔ حساب انتخاب کن." />;
  if (!hasSupabaseConfiguration()) return <Unavailable text="ارتباط با حساب فعلاً برقرار نشد. کمی دیگه دوباره امتحان کن." />;

  const session = await createSupabaseServerClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) redirect(accountUrl("login", pinUrl(businessId)));

  const result = await getOwnedBusinessPins(session, user.id, businessId).catch(() => undefined);
  if (result === undefined) return <Unavailable text="سفارش‌ها بارگذاری نشدن. صفحه رو دوباره باز کن." />;
  if (!result || result.business.status !== "approved") {
    return <Unavailable text="این امکان برای مالک یک کسب‌وکار منتشرشده در دسترسه." />;
  }
  const { business, orders } = result;
  const now = Date.now();
  const activeUntil = business.pinned_until && Date.parse(business.pinned_until) > now ? business.pinned_until : null;
  const effective = orders.map((order) => ({ order, state: pinState(order, now) }));
  const current = effective.find(({ state }) => state === "awaiting_payment" || state === "pending_review" || state === "approved") ?? effective[0];
  const history = effective.filter(({ order }) => order.id !== current?.order.id).slice(0, 6);
  const canCreate = !activeUntil && (!current || current.state === "expired" || current.state === "rejected" || current.state === "ended");
  const feedback = typeof query.notice === "string" && Object.hasOwn(notices, query.notice)
    ? notices[query.notice as keyof typeof notices] : null;

  return (
    <section className="pin-page" aria-labelledby="pin-title">
      <style>{pinStyles}</style>
      <a className="pin-back" href="/account#member-businesses">برگشت به کسب‌وکارهای من <span aria-hidden="true">←</span></a>
      <header className="pin-intro"><h1 id="pin-title">پین کردن کسب‌وکار</h1><p>{business.name}</p></header>
      <p>کسب‌وکارت با برچسب «تبلیغ» بالای نتایج مرتبط دیده می‌شه. ۳۰ روز از زمان تأیید واریز شروع می‌شه.</p>
      {feedback && <p className="pin-message" role="alert">{feedback}</p>}
      {activeUntil && current?.state !== "approved" && <div className="pin-box">
        <Badge state="approved" />
        <p>کسب‌وکارت تا {readableDate(activeUntil)} بالای نتایج مرتبط نمایش داده می‌شه.</p>
      </div>}
      {current?.state === "awaiting_payment"
        ? <PaymentDetails order={current.order} businessId={businessId} />
        : current && <OrderResult order={current.order} state={current.state} businessId={businessId} />}
      {canCreate && <CreateOrder businessId={businessId} />}
      {current && <aside className="pin-box pin-notification" aria-label="خبر نتیجهٔ بررسی">
        <p>نتیجهٔ بررسی همیشه توی همین صفحه نمایش داده می‌شه.</p>
        <TelegramAccountLink context="pin" />
      </aside>}
      {history.length > 0 && <details className="pin-box pin-history">
        <summary>سفارش‌های قبلی</summary>
        <ul>{history.map(({ order, state }) => <li key={order.id}>
          <span>{readableDate(order.created_at)} · {amountFormat.format(order.amount_toman)} تومان</span>
          <Badge state={state} />
          {state === "rejected" && order.rejection_reason && <p>{order.rejection_reason}</p>}
        </li>)}</ul>
      </details>}
    </section>
  );
}
