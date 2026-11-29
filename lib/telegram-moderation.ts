import { createHash } from "node:crypto";
import { seedCities } from "./cities";
import { createSupabaseServiceClient } from "./supabase-service";
import { handleTelegramSignInMessage } from "./telegram-sign-in.server";
import { type TelegramConfig, telegramCall, telegramConfig, telegramMessage } from "./telegram";

type Service = NonNullable<ReturnType<typeof createSupabaseServiceClient>>;
const BUSINESS_FIELDS = "id,name,city_id,business_type,address,phone,instagram,short_description,business_reviews(version)";
const PENDING_LIMIT = 4;
const CALLBACK = /^review:(a|r):([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}):(\d{1,10})$/;
const LINK_START = /^\/start(?:@(?:[A-Za-z0-9_]{5,32}))? link_([A-Za-z0-9_-]{32})$/;

export const REJECTION_NOTE =
  "اطلاعات کسب‌وکارت کامل یا قابل تأیید نبود. در «حساب من» دوباره شماره تماس، نشانی و راه‌های ارتباطی را بررسی کن و اطلاعات درست را بفرست.";

type ReviewRelation = { version?: number } | { version?: number }[] | null;
type PendingBusiness = {
  id: string;
  name: string;
  city_id: string | null;
  business_type: string;
  address: string | null;
  phone: string | null;
  instagram: string | null;
  short_description: string | null;
  business_reviews?: ReviewRelation;
};

type TelegramActor = { id?: number; is_bot?: boolean };
type TelegramChat = { id?: number; type?: string };
type TelegramMessage = { message_id?: number; chat?: TelegramChat; from?: TelegramActor; text?: string };
type TelegramCallback = { id?: string; from?: TelegramActor; message?: TelegramMessage; data?: string };
type TelegramUpdate = { message?: TelegramMessage; callback_query?: TelegramCallback };

function versionOf(reviews?: ReviewRelation) {
  const relation = Array.isArray(reviews) ? reviews[0] : reviews;
  return relation?.version ?? 1;
}

function field(value: string | null | undefined, limit = 180) {
  return value?.replace(/[\u202a-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim().slice(0, limit);
}

function pendingText(business: PendingBusiness) {
  const city = seedCities.find((record) => record.id === business.city_id)?.name || field(business.city_id);
  const phone = field(business.phone);
  const address = field(business.address);
  const instagram = field(business.instagram);
  const description = field(business.short_description, 350);
  return [
    "کسب‌وکار در انتظار بررسی",
    "",
    `نام: ${field(business.name) || "—"}`,
    business.business_type === "online_shop" ? "نوع: فروشگاه آنلاین" : "نوع: کسب‌وکار حضوری",
    city && `شهر: ${city}`,
    phone && `تلفن: ${phone}`,
    address && `نشانی: ${address}`,
    instagram && `اینستاگرام: ${instagram}`,
    description && `معرفی: ${description}`,
    "",
    `شناسه: ${business.id}`,
  ].filter((line) => line !== undefined && line !== null).join("\n");
}

async function sendReviewCard(config: TelegramConfig, business: PendingBusiness) {
  const callback = `${business.id}:${versionOf(business.business_reviews)}`;
  return telegramMessage(config, config.adminId, pendingText(business), {
    reply_markup: { inline_keyboard: [[
      { text: "✅ تأیید و انتشار", callback_data: `review:a:${callback}` },
      { text: "❌ رد درخواست", callback_data: `review:r:${callback}` },
    ]] },
  });
}

export async function notifyAdminOfBusiness(businessId: string) {
  try {
    const config = telegramConfig();
    const supabase = createSupabaseServiceClient();
    if (!config || !supabase) return false;
    const { data, error } = await supabase.from("businesses").select(BUSINESS_FIELDS)
      .eq("id", businessId).eq("status", "pending").maybeSingle();
    return !error && data ? await sendReviewCard(config, data as PendingBusiness) : false;
  } catch {
    return false;
  }
}

function directChat(message: TelegramMessage) {
  const chat = message.chat;
  return chat?.type === "private" && Number.isSafeInteger(chat.id) && Number(chat.id) > 0 ? chat.id : undefined;
}

async function sendPending(supabase: Service, config: TelegramConfig) {
  const { data, error } = await supabase.from("businesses").select(BUSINESS_FIELDS)
    .eq("status", "pending").order("created_at", { ascending: false }).limit(PENDING_LIMIT);
  if (error) return telegramMessage(config, config.adminId, "فهرست درخواست‌ها در دسترس نیست. دوباره تلاش کن.");
  if (!data?.length) return telegramMessage(config, config.adminId, "درخواست تازه‌ای در انتظار بررسی نیست.");
  for (const business of data) await sendReviewCard(config, business as PendingBusiness);
  return true;
}

export function telegramCodeDigest(code: string) {
  return createHash("sha256").update(code).digest("hex");
}

async function incomingMessage(supabase: Service, config: TelegramConfig, message: TelegramMessage) {
  const chatId = directChat(message);
  if (!chatId || message.from?.id !== chatId || message.from.is_bot || typeof message.text !== "string") return;
  const text = message.text.trim();
  if (await handleTelegramSignInMessage({ chatId, text })) return;
  const claim = LINK_START.exec(text);
  if (claim) {
    const { data, error } = await supabase.rpc("redeem_telegram_link", {
      p_code_hash: telegramCodeDigest(claim[1]),
      p_chat_id: String(chatId),
    });
    await telegramMessage(config, chatId, !error && data
      ? "حساب بیرون به این گفت‌وگو وصل شد. اگر درخواست کسب‌وکارت نیاز به اصلاح داشته باشد، اینجا خبرت می‌کنیم."
      : "این لینک معتبر نیست یا استفاده شده است. از «حساب من» در بیرون لینک تازه بگیر.");
    return;
  }
  if (text === "/stop") {
    const { error } = await supabase.from("telegram_account_links").delete().eq("chat_id", String(chatId));
    await telegramMessage(config, chatId, error
      ? "قطع اتصال انجام نشد. دوباره تلاش کن."
      : "اعلان تلگرام برای حساب بیرون قطع شد.");
    return;
  }
  if (text === "/pending" && String(chatId) === config.adminId) {
    await sendPending(supabase, config);
    return;
  }
  if (text === "/start" || text === "/help") {
    await telegramMessage(config, chatId, String(chatId) === config.adminId
      ? "ربات بررسی درخواست‌های بیرون فعال است. تأیید و رد زیر هر درخواست می‌آید. برای دیدن درخواست‌های اخیر در انتظار، /pending را بفرست."
      : "برای دریافت نتیجهٔ درخواست کسب‌وکار، «وصل کردن تلگرام» را در حساب بیرون بزن. برای قطع اتصال، /stop را بفرست.");
  }
}

async function sendRejection(supabase: Service, config: TelegramConfig, businessId: string) {
  const { data: review } = await supabase.from("business_reviews").select("owner_id")
    .eq("business_id", businessId).maybeSingle();
  if (!review?.owner_id) return;
  const { data: link } = await supabase.from("telegram_account_links").select("chat_id")
    .eq("user_id", review.owner_id).maybeSingle();
  if (!link?.chat_id) return;
  const { data: business } = await supabase.from("businesses").select("name").eq("id", businessId).maybeSingle();
  const name = field(business?.name);
  await telegramMessage(config, String(link.chat_id), name ? `درخواست «${name}» نیاز به اصلاح دارد.\n\n${REJECTION_NOTE}` : REJECTION_NOTE);
}

async function handleCallback(supabase: Service, config: TelegramConfig, callback: TelegramCallback) {
  if (typeof callback.id !== "string" || !callback.id || callback.id.length > 128) return;
  const message = callback.message;
  const chatId = message && directChat(message);
  const answer = (text: string) => telegramCall(config, "answerCallbackQuery", { callback_query_id: callback.id, text });
  if (!message || !chatId || callback.from?.is_bot || String(callback.from?.id) !== config.adminId || String(chatId) !== config.adminId) {
    await answer("فقط مدیر بیرون می‌تواند درخواست‌ها را بررسی کند.");
    return;
  }
  const submitted = typeof callback.data === "string" ? CALLBACK.exec(callback.data) : null;
  const messageId = message.message_id;
  if (!submitted || !Number.isSafeInteger(messageId)) {
    await answer("این دکمه معتبر نیست.");
    return;
  }
  const [, action, businessId, rawVersion] = submitted;
  const version = Number(rawVersion);
  if (version < 1 || version > 2_147_483_647) {
    await answer("نسخهٔ درخواست معتبر نیست.");
    return;
  }
  const status = action === "a" ? "approved" : "rejected";
  const { data: result, error } = await supabase.rpc("review_business", {
    p_business_id: businessId,
    p_version: version,
    p_status: status,
    p_rejection_reason: status === "rejected" ? REJECTION_NOTE : null,
  });
  if (error) {
    await answer("ثبت تصمیم انجام نشد. دوباره بزن.");
    return;
  }
  const labels: Record<string, string> = {
    approved: "تأیید و منتشر شد.",
    rejected: "رد شد. راهنمای اصلاح در حساب کاربر ثبت شد.",
    already_approved: "این درخواست قبلاً منتشر شده.",
    already_rejected: "این درخواست قبلاً رد شده.",
    stale: "نسخهٔ تازه‌ای از این درخواست رسیده است.",
    missing: "این درخواست دیگر در دسترس نیست.",
  };
  const label = typeof result === "string" ? labels[result] : undefined;
  if (!label) {
    await answer("نتیجهٔ بررسی در دسترس نیست. دوباره تلاش کن.");
    return;
  }
  await Promise.allSettled([
    answer(label),
    telegramCall(config, "editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text: `${message.text || "نتیجهٔ بررسی کسب‌وکار"}\n\n${label}`,
      reply_markup: { inline_keyboard: [] },
      link_preview_options: { is_disabled: true },
    }),
    result === "rejected" ? sendRejection(supabase, config, businessId) : undefined,
  ]);
}

export async function handleTelegramUpdate(config: TelegramConfig, update: TelegramUpdate) {
  const supabase = createSupabaseServiceClient();
  if (!supabase) return false;
  if (update.callback_query) await handleCallback(supabase, config, update.callback_query);
  else if (update.message) await incomingMessage(supabase, config, update.message);
  return true;
}
