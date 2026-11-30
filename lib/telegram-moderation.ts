import { createHash } from "node:crypto";
import { seedCities } from "./cities";
import { createSupabaseServiceClient } from "./supabase-service";
import { ADMIN_LISTINGS_PAGE_SIZE, adminSection, closeAdminButtons, confirmPause, manageAccountLogin, readAdminCallback, showAdminView } from "./telegram-admin";
import { handleTelegramSignInMessage } from "./telegram-sign-in.server";
import { type TelegramConfig, telegramCall, telegramConfig, telegramMessage } from "./telegram";

type Service = NonNullable<ReturnType<typeof createSupabaseServiceClient>>;
const BUSINESS_FIELDS = "id,name,city_id,business_type,address,phone,instagram,telegram,website_url,neshan,short_description,offerings,business_reviews(version,verification_phone),online_shop_details(website_url,specialty_category,shipping_area)";
const CALLBACK = /^review:(a|r):([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}):(\d{1,10})$/;
const LINK_START = /^\/start(?:@(?:[A-Za-z0-9_]{5,32}))? link_([A-Za-z0-9_-]{32})$/;
const PRIVATE_PHONE_LINE = "شمارهٔ خصوصی بررسی";

export const REJECTION_NOTE =
  "پشتیبانی نتوانست اطلاعات کسب‌وکارت را تأیید کند. در «حساب من» شمارهٔ بررسی، راه تماس عمومی و نشانی یا لینک رسمی را بررسی کن و اطلاعات درست را دوباره بفرست.";
const PAUSE_NOTE = "نمایش عمومی کسب‌وکارت متوقف شد. اطلاعات را در «حساب من» بررسی و درخواست را دوباره بفرست.";

type ReviewDetails = { version: number; verification_phone: string | null };
type OnlineShop = { website_url: string | null; specialty_category: string | null; shipping_area: string | null };
type PendingBusiness = {
  id: string;
  name: string;
  city_id: string | null;
  business_type: string;
  address: string | null;
  phone: string | null;
  instagram: string | null;
  telegram: string | null;
  website_url: string | null;
  neshan: string | null;
  short_description: string | null;
  offerings?: string[] | null;
  business_reviews?: ReviewDetails | ReviewDetails[] | null;
  online_shop_details?: OnlineShop | OnlineShop[] | null;
};

type TelegramActor = { id?: number; is_bot?: boolean };
type TelegramChat = { id?: number; type?: string };
type TelegramMessage = { message_id?: number; chat?: TelegramChat; from?: TelegramActor; text?: string };
type TelegramCallback = { id?: string; from?: TelegramActor; message?: TelegramMessage; data?: string };
type TelegramUpdate = { message?: TelegramMessage; callback_query?: TelegramCallback };

function field(value: string | null | undefined, limit = 180) {
  return value?.replace(/[\u202a-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim().slice(0, limit);
}

function pendingText(business: PendingBusiness, privatePhone: string | null | undefined) {
  const online = business.business_type === "online_shop";
  const shop = Array.isArray(business.online_shop_details) ? business.online_shop_details[0] : business.online_shop_details;
  const city = seedCities.find((record) => record.id === business.city_id)?.name || field(business.city_id);
  const publicPhone = field(business.phone);
  const reviewPhone = field(privatePhone, 30);
  const address = field(business.address);
  const instagram = field(business.instagram);
  const telegram = field(business.telegram);
  const website = field(business.website_url || shop?.website_url);
  const map = field(business.neshan);
  const specialty = field(shop?.specialty_category);
  const shipping = field(shop?.shipping_area);
  const description = field(business.short_description, 350);
  const offerings = business.offerings?.map((label) => field(label, 60)).filter(Boolean).join("، ");
  return [
    "کسب‌وکار در انتظار بررسی",
    "",
    `نام: ${field(business.name) || "—"}`,
    online ? "نوع: فروشگاه آنلاین" : "نوع: کسب‌وکار حضوری",
    city && `شهر: ${city}`,
    publicPhone && `شمارهٔ تماس عمومی: ${publicPhone}`,
    reviewPhone && `${PRIVATE_PHONE_LINE}: ${reviewPhone}`,
    address && `نشانی: ${address}`,
    map && `نقشه: ${map}`,
    website && `وب‌سایت: ${website}`,
    instagram && `اینستاگرام: ${instagram}`,
    telegram && `تلگرام: ${telegram}`,
    specialty && `نوع محصولات: ${specialty}`,
    shipping && `محدودهٔ ارسال: ${shipping}`,
    offerings && `کالاها و خدمات: ${offerings}`,
    description && `معرفی: ${description}`,
    "",
    "بررسی دستی پشتیبانی",
    reviewPhone
      ? "۱. با شمارهٔ خصوصی تماس بگیر و از راه تماس رسمی کسب‌وکار هم بررسی کن که پاسخ‌دهنده صاحب یا نمایندهٔ آن است."
      : "۱. از راه تماس رسمی کسب‌وکار بررسی کن که ثبت‌کننده صاحب یا نمایندهٔ آن است.",
    online
      ? "۲. فروشگاه یا کانال رسمی و روش سفارش و ارسال را بررسی کن."
      : "۲. نشانی را با موقعیت روی نقشه یا نشانی منتشرشده در صفحهٔ رسمی مقایسه کن.",
    offerings && "کالاها و خدمات ثبت‌شده را هم با اطلاعات فروشنده تطبیق بده.",
    "۳. بعد از تطبیق اطلاعات تأیید کن. اگر اطلاعات هنوز قابل تأیید نیست، درخواست را رد کن.",
    "",
    `شناسه: ${business.id}`,
  ].filter((line) => line !== undefined && line !== null).join("\n");
}

async function sendReviewCard(config: TelegramConfig, business: PendingBusiness) {
  const review = Array.isArray(business.business_reviews) ? business.business_reviews[0] : business.business_reviews;
  const callback = `${business.id}:${review?.version ?? 1}`;
  return telegramMessage(config, config.adminId, pendingText(business, review?.verification_phone), {
    protect_content: true,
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

async function sendPending(supabase: Service, config: TelegramConfig, offset: number) {
  const { data, error } = await supabase.from("businesses").select(BUSINESS_FIELDS)
    .eq("status", "pending").order("updated_at", { ascending: false }).order("id")
    .range(offset, offset + ADMIN_LISTINGS_PAGE_SIZE);
  if (error || !data) return null;
  const items = data.slice(0, ADMIN_LISTINGS_PAGE_SIZE);
  for (const business of items) await sendReviewCard(config, business as PendingBusiness);
  return { count: items.length, more: data.length > ADMIN_LISTINGS_PAGE_SIZE };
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
  const section = String(chatId) === config.adminId ? adminSection(text) : undefined;
  if (section) {
    await showAdminView(supabase, config, { section, page: 1 }, (offset) => sendPending(supabase, config, offset));
    return;
  }
  if (text === "/start" || text === "/help") {
    await telegramMessage(config, chatId, "برای دریافت نتیجهٔ درخواست کسب‌وکار، «وصل کردن تلگرام» را در حساب بیرون بزن. برای قطع اتصال، /stop را بفرست.");
  }
}

async function sendRejection(supabase: Service, config: TelegramConfig, businessId: string, note = REJECTION_NOTE) {
  const { data: review } = await supabase.from("business_reviews").select("owner_id")
    .eq("business_id", businessId).maybeSingle();
  if (!review?.owner_id) return;
  const { data: link } = await supabase.from("telegram_account_links").select("chat_id")
    .eq("user_id", review.owner_id).maybeSingle();
  if (!link?.chat_id) return;
  const { data: business } = await supabase.from("businesses").select("name").eq("id", businessId).maybeSingle();
  const name = field(business?.name);
  await telegramMessage(config, String(link.chat_id), name ? `درخواست «${name}» نیاز به بررسی دارد.\n\n${note}` : note);
}

async function handleAdminCallback(
  supabase: Service,
  config: TelegramConfig,
  action: NonNullable<ReturnType<typeof readAdminCallback>>,
  messageId: number,
  answer: (text: string) => Promise<boolean>,
) {
  if (action.type === "view") {
    await Promise.allSettled([answer("در حال دریافت…"), closeAdminButtons(config, messageId)]);
    await showAdminView(supabase, config, action, (offset) => sendPending(supabase, config, offset));
    return;
  }
  if (action.type === "cancel") {
    await Promise.allSettled([answer("لغو شد."), closeAdminButtons(config, messageId)]);
    return;
  }
  if ("accountId" in action) {
    await answer(await manageAccountLogin(supabase, config, action));
    if (action.type === "account-apply") await closeAdminButtons(config, messageId);
    return;
  }
  if (action.type === "ask-pause") {
    await Promise.allSettled([answer("تأیید را در پیام تازه بزن."), confirmPause(config, action.businessId, action.version)]);
    return;
  }
  const pause = action.type === "pause";
  const { data, error } = await supabase.rpc("manage_business_review", {
    p_business_id: action.businessId,
    p_version: action.version,
    p_action: action.type,
    p_rejection_reason: pause ? PAUSE_NOTE : null,
  });
  if (error || typeof data !== "string") {
    await answer("تغییر ثبت نشد. دوباره تلاش کن.");
    return;
  }
  const labels: Record<string, string> = {
    rejected: "نمایش عمومی متوقف شد و راهنمای اصلاح ثبت شد.",
    pending: "درخواست به صف بررسی برگشت.",
    stale: "این نسخه قدیمی است. فهرست تازه را باز کن.",
    missing: "این درخواست دیگر در دسترس نیست.",
    not_applicable: "وضعیت فعلی درخواست به‌روز شده است.",
  };
  await Promise.allSettled([
    answer(labels[data] || "وضعیت درخواست تغییر کرد."),
    closeAdminButtons(config, messageId),
    data === "rejected" && pause ? sendRejection(supabase, config, action.businessId, PAUSE_NOTE) : undefined,
    data === "pending" && !pause ? notifyAdminOfBusiness(action.businessId) : undefined,
  ]);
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
  const data = typeof callback.data === "string" ? callback.data : "";
  const messageId = message.message_id;
  if (!Number.isSafeInteger(messageId) || messageId === undefined) {
    await answer("این دکمه معتبر نیست.");
    return;
  }
  const adminAction = readAdminCallback(data);
  if (adminAction) {
    await handleAdminCallback(supabase, config, adminAction, messageId, answer);
    return;
  }
  const submitted = CALLBACK.exec(data);
  if (!submitted) {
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
  const reviewedText = message.text?.split("\n")
    .filter((line) => !line.startsWith(PRIVATE_PHONE_LINE)).join("\n");
  await Promise.allSettled([
    answer(label),
    telegramCall(config, "editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text: `${reviewedText || "نتیجهٔ بررسی کسب‌وکار"}\n\n${label}`,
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
