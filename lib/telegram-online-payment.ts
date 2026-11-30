import { seedCities } from "./cities";
import { mergeSocialLinks, socialUrl, SOCIAL_NETWORKS } from "./social";
import type { TelegramConfig } from "./telegram";
import { sendLinkedTelegramNotice, type TelegramDelivery, type TelegramOutboxEvent, type TelegramService } from "./telegram-delivery";
import { closeCommercialCard, sendProtectedReceipt, type StoredReceipt } from "./telegram-receipt";

type DecisionStatus = "approved" | "rejected" | "changes_requested";
type OnlinePaymentDecision = { id: string; version: number; status: DecisionStatus };
type Shop = {
  website_url?: string | null;
  instagram?: string | null;
  telegram?: string | null;
  social_links?: unknown;
  online_shop_details?: { website_url?: string | null }[] | { website_url?: string | null } | null;
};
type OnlinePayment = StoredReceipt & {
  business_id: string | null;
  business_name: string;
  city_id: string | null;
  listing_version: number;
  amount_toman: number;
  recipient_card: string | null;
  recipient_name: string | null;
  submitted_at: string | null;
  rejection_reason: string | null;
  businesses?: Shop | null;
};

const TABLE = "online_listing_payments";
const BUCKET = "online-listing-receipts";
const COLUMNS = "id,business_id,owner_id,business_name,city_id,listing_version,amount_toman,recipient_card,recipient_name,receipt_path,receipt_mime,receipt_bytes,receipt_sha256,submitted_at,rejection_reason,businesses!inner(website_url,instagram,telegram,social_links,online_shop_details(website_url))";
const CALLBACK = /^shopfee:(a|r|c):([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}):([1-9]\d{0,9})$/;
const ACTIONS = { a: "approved", r: "rejected", c: "changes_requested" } as const;
const REJECTION = "واریز هزینهٔ فروشگاه آنلاین تأیید نشد. در «حساب من» وضعیت درخواست را ببین و فیش خوانا و درست را بفرست.";
const CORRECTION = "واریز هزینهٔ فروشگاه آنلاین تأیید شد. برای انتشار، توضیحات، راه تماس یا لینک فروشگاه را در «حساب من» بررسی و اصلاح کن. فیش تأییدشده برای بررسی دوباره باقی می‌ماند.";
const amountFormat = new Intl.NumberFormat("fa-IR");
const dateFormat = new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tehran" });

/** An already-published store can be moderated without another initial payment. */
export async function onlineListingPreviouslyPublished(supabase: TelegramService, businessId: string) {
  const { data, error } = await supabase.from("online_listing_publications").select("business_id").eq("business_id", businessId).maybeSingle();
  return error ? null : Boolean(data);
}

function safeText(value: unknown, limit = 180) {
  return typeof value === "string" ? value.replace(/[\u202a-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim().slice(0, limit) : "";
}

function contactLink(shop: Shop | null | undefined) {
  if (!shop) return "";
  const detail = Array.isArray(shop.online_shop_details) ? shop.online_shop_details[0] : shop.online_shop_details;
  const website = shop.website_url || detail?.website_url;
  if (website) return safeText(website, 350);
  const links = mergeSocialLinks(shop.social_links, shop);
  for (const { key } of SOCIAL_NETWORKS) {
    const value = links[key];
    if (value) return safeText(socialUrl(key, value), 350);
  }
  return "";
}

export function readOnlinePaymentCallback(value: string): OnlinePaymentDecision | null {
  const match = CALLBACK.exec(value);
  if (!match || Number(match[3]) > 2_147_483_647) return null;
  return { id: match[2], version: Number(match[3]), status: ACTIONS[match[1] as keyof typeof ACTIONS] };
}

async function sendOnlinePaymentCard(supabase: TelegramService, config: TelegramConfig, order: OnlinePayment) {
  const key = `${order.id}:${order.listing_version}`;
  const city = seedCities.find((item) => item.id === order.city_id)?.name ?? safeText(order.city_id);
  const submitted = order.submitted_at ? Date.parse(order.submitted_at) : Number.NaN;
  const name = safeText(order.business_name, 120) || "—";
  const cardSuffix = order.recipient_card?.replace(/\D/g, "").slice(-4);
  const caption = [
    "بررسی پرداخت و ثبت فروشگاه آنلاین",
    `سفارش ${order.id}`,
    `فروشگاه: ${name}`,
    `شهر: ${city || "—"}`,
    `لینک فروشگاه: ${contactLink(order.businesses) || "—"}`,
    `مبلغ دقیق: ${amountFormat.format(order.amount_toman)} تومان`,
    Number.isFinite(submitted) && `ارسال فیش: ${dateFormat.format(submitted)}`,
    cardSuffix && `چهار رقم آخر کارت مقصد: ${cardSuffix}`,
    order.recipient_name && `صاحب کارت مقصد: ${safeText(order.recipient_name, 90)}`,
    "ابتدا فیش، مبلغ دقیق و زمان واریز را با گردش واقعی حساب مقصد تطبیق بده. بعد اطلاعات و لینک فروشگاه را بررسی کن.",
  ].filter(Boolean).join("\n").slice(0, 1000);
  return sendProtectedReceipt(supabase, config, BUCKET, order, caption, { inline_keyboard: [[
    { text: "تأیید پرداخت و انتشار", callback_data: `shopfee:a:${key}` },
    { text: "رد واریز", callback_data: `shopfee:r:${key}` },
  ], [
    { text: "تأیید واریز، درخواست اصلاح", callback_data: `shopfee:c:${key}` },
  ]] });
}

export async function showOnlinePaymentQueue(supabase: TelegramService, config: TelegramConfig, offset: number, limit: number) {
  const { data, error } = await supabase.from(TABLE).select(COLUMNS).eq("status", "pending_review")
    .eq("businesses.status", "pending").order("submitted_at", { ascending: false }).order("id").range(offset, offset + limit);
  if (error || !data) return null;
  const rows = data.slice(0, limit);
  const deliveries = await Promise.allSettled(rows.map((item) => sendOnlinePaymentCard(supabase, config, item as unknown as OnlinePayment)));
  const count = deliveries.filter((delivery) => delivery.status === "fulfilled" && delivery.value).length;
  return { count, failed: rows.length - count, more: data.length > limit };
}

export async function handleOnlinePaymentDecision(
  supabase: TelegramService, config: TelegramConfig, action: OnlinePaymentDecision, messageId: number,
  answer: (text: string) => Promise<boolean>, hasMedia: boolean,
) {
  const reason = action.status === "changes_requested" ? CORRECTION : action.status === "rejected" ? REJECTION : null;
  const { data, error } = await supabase.rpc("review_online_listing_payment", {
    p_order_id: action.id, p_version: action.version, p_status: action.status, p_rejection_reason: reason,
  });
  if (error || typeof data !== "string") return answer("نتیجه ذخیره نشد. دوباره تلاش کن.");
  if (data === "telegram_required") return answer("صاحب فروشگاه باید تلگرام را به حسابش وصل کند. بعد دوباره بررسی کن.");
  if (data === "not_eligible") return answer("این فروشگاه آمادهٔ انتشار نیست. وضعیت درخواست را بررسی کن.");
  const labels: Record<string, string> = {
    approved: "پرداخت تأیید شد و فروشگاه انتشار یافت.",
    rejected: "فیش برای پرداخت این درخواست رد شد.",
    changes_requested: "پرداخت تأیید شد و درخواست اصلاح برای صاحب فروشگاه ثبت شد.",
    already_approved: "پرداخت این درخواست قبلاً تأیید شده.",
    already_rejected: "فیش این درخواست قبلاً رد شده.",
    stale: "نسخهٔ تازه‌ای از این درخواست رسیده است.",
    missing: "این درخواست دیگر در صف بررسی نیست.",
    not_pending: "این درخواست دیگر در صف بررسی نیست.",
  };
  const text = Object.hasOwn(labels, data) ? labels[data] : undefined;
  if (!text) return answer("نتیجهٔ بررسی در دسترس نیست. دوباره تلاش کن.");
  await Promise.allSettled([answer(text), closeCommercialCard(config, messageId, text, hasMedia)]);
}

export async function deliverOnlinePaymentOutbox(
  supabase: TelegramService, config: TelegramConfig, event: TelegramOutboxEvent,
): Promise<TelegramDelivery> {
  const matched = /^online-payment-(pending|approved|rejected|changes_requested)$/.exec(event.kind);
  if (!matched) return "skip";
  const status = matched[1] === "pending" ? "pending_review" : matched[1];
  // Publication already queues the standard registration-approved owner notice.
  if (status === "approved") return "skip";
  if (status === "pending_review") {
    const { data, error } = await supabase.from(TABLE).select(COLUMNS).eq("id", event.entity_id)
      .eq("status", status).eq("listing_version", event.version).eq("businesses.status", "pending").maybeSingle();
    if (error) return "retry";
    if (!data) return "skip";
    return await sendOnlinePaymentCard(supabase, config, data as unknown as OnlinePayment) ? "sent" : "retry";
  }
  const { data, error } = await supabase.from(TABLE).select("business_id,owner_id,rejection_reason")
    .eq("id", event.entity_id).eq("status", status).eq("listing_version", event.version).maybeSingle();
  if (error) return "retry";
  if (!data?.owner_id || !data.business_id) return "skip";
  const note = safeText(data.rejection_reason, 600) || (status === "changes_requested" ? CORRECTION : REJECTION);
  return sendLinkedTelegramNotice(supabase, config, data.owner_id, note);
}
