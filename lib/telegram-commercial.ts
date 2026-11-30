import { createHash } from "node:crypto";
import { businessProfileUrl } from "./business-profile-url";
import { type TelegramConfig, telegramCall, telegramCallResult, telegramMessage } from "./telegram";
import { sendLinkedTelegramNotice, type TelegramDelivery, type TelegramOutboxEvent, type TelegramService } from "./telegram-delivery";

type Consultation = {
  id: string;
  owner_id: string | null;
  business_name: string;
  contact_name: string;
  contact_phone: string;
  package_name: string | null;
  notes: string | null;
  status: string;
};

type PinOrder = {
  id: string;
  business_id: string | null;
  owner_id: string | null;
  business_name: string;
  amount_toman: number;
  recipient_card: string;
  recipient_name: string;
  transaction_reference: string | null;
  receipt_path?: string | null;
  receipt_mime?: string | null;
  receipt_bytes?: number | null;
  receipt_sha256?: string | null;
  status: string;
  created_at: string;
  payable_until: string;
  submitted_at: string | null;
  active_until: string | null;
  rejection_reason: string | null;
};

type CommercialDecision =
  | { kind: "consultation"; id: string; status: "contacted" | "cancelled" }
  | { kind: "pin"; id: string; status: "approved" | "rejected" };

const CONSULTATION_FIELDS = "id,owner_id,business_name,contact_name,contact_phone,package_name,notes,status";
const PIN_FIELDS = "id,business_id,owner_id,business_name,amount_toman,recipient_card,recipient_name,transaction_reference,receipt_path,receipt_mime,receipt_bytes,receipt_sha256,status,created_at,payable_until,submitted_at,active_until,rejection_reason";
const CALLBACK = /^(viral|pin):(a|r):([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/;
const ID = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/;
const RECEIPT_LIMIT = 3 * 1024 * 1024;
const RECEIPT_EXTENSIONS = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;
const PIN_REJECTION_NOTE = "واریز برای پین تأیید نشد. در «حساب من» وضعیت درخواست را ببین و پیش از اقدام دوباره، مبلغ و تصویر رسیدت را بررسی کن.";
const numberFormat = new Intl.NumberFormat("fa-IR");
const dateFormat = new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tehran" });

function value(text: string | null | undefined, limit = 180) {
  return text?.replace(/[\u202a-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim().slice(0, limit) || "";
}

function date(raw: string | null) {
  const timestamp = raw ? Date.parse(raw) : Number.NaN;
  return Number.isFinite(timestamp) ? dateFormat.format(timestamp) : "—";
}

export function readCommercialCallback(data: string): CommercialDecision | null {
  const match = CALLBACK.exec(data);
  if (!match) return null;
  const [, queue, action, id] = match;
  return queue === "pin"
    ? { kind: "pin", id, status: action === "a" ? "approved" : "rejected" }
    : { kind: "consultation", id, status: action === "a" ? "contacted" : "cancelled" };
}

function consultationCard(config: TelegramConfig, item: Consultation) {
  const details = [
    "درخواست مشاوره گو تو وایرال",
    `کسب‌وکار: ${value(item.business_name) || "—"}`,
    `نام تماس: ${value(item.contact_name) || "—"}`,
    `شماره تماس: ${value(item.contact_phone, 30) || "—"}`,
    item.package_name && `پکیج درخواستی: ${value(item.package_name)}`,
    item.notes && `توضیح: ${value(item.notes, 1000)}`,
  ].filter(Boolean).join("\n");
  return telegramMessage(config, config.adminId, details, {
    protect_content: true,
    reply_markup: { inline_keyboard: [[
      { text: "تماس انجام شد", callback_data: `viral:a:${item.id}` },
      { text: "بستن درخواست", callback_data: `viral:r:${item.id}` },
    ]] },
  });
}

function matchesReceiptImage(bytes: Buffer, format: string) {
  if (format === "jpg") return bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  if (format === "png") return bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"));
  return bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
}

async function downloadReceipt(supabase: TelegramService, item: PinOrder) {
  const { id, owner_id: ownerId, receipt_path: path, receipt_mime: mime, receipt_bytes: size, receipt_sha256: digest } = item;
  if (!ownerId || !ID.test(ownerId) || !ID.test(id) || !mime || !Object.hasOwn(RECEIPT_EXTENSIONS, mime) ||
      !size || !Number.isSafeInteger(size) || size < 1 || size > RECEIPT_LIMIT || !digest || !/^[a-f\d]{64}$/.test(digest)) return null;
  const ext = RECEIPT_EXTENSIONS[mime as keyof typeof RECEIPT_EXTENSIONS];
  const [storedOwner, storedOrder, name, ...extra] = path?.split("/") ?? [];
  const [uploadId, storedExt, ...suffix] = name?.split(".") ?? [];
  if (!path || storedOwner !== ownerId || storedOrder !== id || extra.length || suffix.length || !ID.test(uploadId) || storedExt !== ext) return null;
  const { data, error } = await supabase.storage.from("business-pin-receipts").download(path);
  if (error || !data || data.size !== size) return null;
  const fetchedMime = data.type.split(";", 1)[0].toLowerCase();
  if (fetchedMime && fetchedMime !== mime && fetchedMime !== "application/octet-stream") return null;
  const body = await data.arrayBuffer();
  const bytes = Buffer.from(body);
  if (!matchesReceiptImage(bytes, ext) || createHash("sha256").update(bytes).digest("hex") !== digest) return null;
  return { photo: new Blob([body], { type: mime }), filename: `receipt-${id.slice(0, 8)}.${ext}` };
}

async function pinCard(supabase: TelegramService, config: TelegramConfig, item: PinOrder) {
  const eligible = Boolean(item.owner_id && item.business_id);
  const cardSuffix = item.recipient_card?.replace(/\D/g, "").slice(-4);
  const receipt = Boolean(item.receipt_path);
  const proof = receipt ? "اطلاعات فیش" : "شمارهٔ پیگیری";
  const details = [
    "بررسی واریز برای پین",
    `سفارش ${item.id}`,
    `کسب‌وکار: ${value(item.business_name) || "—"}`,
    `مبلغ: ${numberFormat.format(item.amount_toman)} تومان`,
    !receipt && `کد پیگیری: ${value(item.transaction_reference, 40) || "—"}`,
    `بازهٔ واریز: ${date(item.created_at)} تا ${date(item.payable_until)}`,
    `زمان ارسال رسید: ${date(item.submitted_at)}`,
    cardSuffix && `چهار رقم آخر کارت مقصد: ${cardSuffix}`,
    `صاحب کارت مقصد: ${value(item.recipient_name) || "—"}`,
    eligible ? `پیش از تأیید، ${proof}، مبلغ و زمان واریز را با گردش واقعی کارت مقصد و بازهٔ این درخواست تطبیق بده.` : "مالک یا صفحهٔ این کسب‌وکار دیگر در دسترس نیست.",
  ].filter(Boolean).join("\n");
  const keyboard = { inline_keyboard: [[
    ...(eligible ? [{ text: "تأیید و فعال‌سازی پین", callback_data: `pin:a:${item.id}` }] : []),
    { text: "رد واریز", callback_data: `pin:r:${item.id}` },
  ]] };
  if (!receipt) return Boolean(item.transaction_reference) && telegramMessage(config, config.adminId, details, {
    protect_content: true,
    reply_markup: keyboard,
  });
  const image = await downloadReceipt(supabase, item).catch(() => null);
  if (!image) return false;
  const upload = (key: "photo" | "document") => {
    const form = new FormData();
    form.set("chat_id", config.adminId);
    form.set("caption", details);
    form.set("protect_content", "true");
    form.set("reply_markup", JSON.stringify(keyboard));
    form.set(key, image.photo, image.filename);
    return form;
  };
  const sent = await telegramCallResult(config, "sendPhoto", upload("photo"));
  if (sent.ok || sent.status !== 400) return sent.ok;
  // Telegram rejects photos with unusual dimensions even when the image file is valid.
  return telegramCall(config, "sendDocument", upload("document"));
}

export async function showCommercialQueue(
  supabase: TelegramService, config: TelegramConfig, queue: "consultations" | "pins", offset: number, limit: number,
) {
  if (queue === "consultations") {
    const { data, error } = await supabase.from("go2viral_consultations").select(CONSULTATION_FIELDS)
      .eq("status", "pending").order("created_at", { ascending: false }).order("id").range(offset, offset + limit);
    if (error || !data) return null;
    const rows = data.slice(0, limit);
    for (const row of rows) await consultationCard(config, row as Consultation);
    return { count: rows.length, more: data.length > limit };
  }
  const { data, error } = await supabase.from("business_pin_orders").select(PIN_FIELDS)
    .eq("status", "pending_review").order("submitted_at", { ascending: false }).order("id").range(offset, offset + limit);
  if (error || !data) return null;
  const rows = data.slice(0, limit);
  const deliveries = await Promise.allSettled(rows.map((row) => pinCard(supabase, config, row as PinOrder)));
  const sent = deliveries.filter((delivery) => delivery.status === "fulfilled" && delivery.value).length;
  return { count: sent, failed: rows.length - sent, more: data.length > limit };
}

async function closeCommercialCard(config: TelegramConfig, messageId: number, text: string, hasMedia: boolean) {
  const target = { chat_id: config.adminId, message_id: messageId, reply_markup: { inline_keyboard: [] } };
  if (await telegramCall(config, hasMedia ? "editMessageCaption" : "editMessageText", { ...target, [hasMedia ? "caption" : "text"]: text })) return;
  await telegramCall(config, "editMessageReplyMarkup", target);
}

export async function handleCommercialDecision(
  supabase: TelegramService, config: TelegramConfig, action: CommercialDecision, messageId: number,
  answer: (text: string) => Promise<boolean>, hasMedia = false,
) {
  let text;
  if (action.kind === "consultation") {
    const { data, error } = await supabase.rpc("resolve_go2viral_consultation", { p_request_id: action.id, p_status: action.status });
    if (error || typeof data !== "boolean") return answer("نتیجه ذخیره نشد. دوباره تلاش کن.");
    text = data ? (action.status === "contacted" ? "تماس و پیگیری ثبت شد." : "درخواست مشاوره بسته شد.") : "این درخواست دیگر در صف پیگیری نیست.";
  } else {
    const { data, error } = await supabase.rpc("review_business_pin", {
      p_order_id: action.id, p_status: action.status,
      p_rejection_reason: action.status === "rejected" ? PIN_REJECTION_NOTE : null,
    });
    if (error || typeof data !== "string") return answer("نتیجه ذخیره نشد. دوباره تلاش کن.");
    if (data === "not_eligible") return answer("پین این صفحه قابل فعال‌سازی نیست. وضعیت کسب‌وکار را بررسی کن یا واریز را رد کن.");
    const labels: Record<string, string> = {
      approved: "واریز تأیید و پین فعال شد.", rejected: "واریز رد شد.",
      already_approved: "این واریز قبلاً تأیید شده.", already_rejected: "این واریز قبلاً رد شده.",
      missing: "این درخواست دیگر در صف بررسی نیست.", not_pending: "این درخواست دیگر در صف بررسی نیست.",
    };
    text = Object.hasOwn(labels, data) ? labels[data] : undefined;
    if (!text) return answer("نتیجه بررسی در دسترس نیست. دوباره تلاش کن.");
  }
  await Promise.allSettled([answer(text), closeCommercialCard(config, messageId, text, hasMedia)]);
}

export async function deliverCommercialOutbox(
  supabase: TelegramService, config: TelegramConfig, event: TelegramOutboxEvent,
): Promise<TelegramDelivery> {
  // Both paid orders and consultation requests are immutable UUIDs representing a single submission.
  if (event.version !== 1) return "skip";
  const consultation = /^go2viral-(pending|contacted|cancelled)$/.exec(event.kind);
  if (consultation) {
    const status = consultation[1];
    const { data, error } = await supabase.from("go2viral_consultations").select(CONSULTATION_FIELDS)
      .eq("id", event.entity_id).eq("status", status).maybeSingle();
    if (error) return "retry";
    if (!data) return "skip";
    if (status === "pending") return await consultationCard(config, data as Consultation) ? "sent" : "retry";
    const message = status === "contacted"
      ? "تیم گو تو وایرال پیگیری درخواست مشاوره‌ات را ثبت کرد. وضعیت را در حسابت ببین."
      : "درخواست مشاوره گو تو وایرال بسته شد. می‌توانی از حسابت درخواست تازه‌ای ثبت کنی.";
    return sendLinkedTelegramNotice(supabase, config, data.owner_id, message);
  }
  const pin = /^pin-(pending|approved|rejected)$/.exec(event.kind);
  if (!pin) return "skip";
  const status = pin[1] === "pending" ? "pending_review" : pin[1];
  const { data, error } = await supabase.from("business_pin_orders").select(PIN_FIELDS)
    .eq("id", event.entity_id).eq("status", status).maybeSingle();
  if (error) return "retry";
  if (!data) return "skip";
  if (status === "pending_review") return await pinCard(supabase, config, data as PinOrder) ? "sent" : "retry";
  if (status === "approved" && (!data.active_until || Date.parse(data.active_until) <= Date.now())) return "skip";
  const name = value(data.business_name) || "کسب‌وکارت";
  const message = status === "approved"
    ? `واریز «${name}» تأیید شد و پین تا ${date(data.active_until)} فعاله.${data.business_id ? `\n${businessProfileUrl(data.business_id)}` : ""}`
    : `واریز پین «${name}» تأیید نشد. وضعیت درخواست را در حسابت ببین.`;
  return sendLinkedTelegramNotice(supabase, config, data.owner_id, message);
}
