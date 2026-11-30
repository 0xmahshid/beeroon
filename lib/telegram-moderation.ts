import { createHash } from "node:crypto";
import { businessProfileUrl } from "./business-profile-url";
import { businessReportReasons, isBusinessReportReason } from "./business-reports";
import { seedCities } from "./cities";
import { installmentLabels } from "./installments";
import { PAYMENT_OPTIONS, SHIPPING_OPTIONS } from "./registration";
import { mergeSocialLinks, SOCIAL_NETWORKS } from "./social";
import { createSupabaseServiceClient } from "./supabase-service";
import { ADMIN_LISTINGS_PAGE_SIZE, adminSection, closeAdminButtons, confirmPause, manageAccountLogin, readAdminCallback, showAdminView, type PendingAdminSection } from "./telegram-admin";
import { deliverCommercialOutbox, handleCommercialDecision, readCommercialCallback } from "./telegram-commercial";
import { deliverOnlinePaymentOutbox, handleOnlinePaymentDecision, onlineListingPreviouslyPublished, readOnlinePaymentCallback } from "./telegram-online-payment";
import { sendLinkedTelegramNotice, type TelegramDelivery, type TelegramOutboxEvent } from "./telegram-delivery";
import { handleTelegramSignInMessage } from "./telegram-sign-in.server";
import { type TelegramConfig, telegramCall, telegramConfig, telegramMessage } from "./telegram";
import type { OnlineShopDetails } from "./types";

type Service = NonNullable<ReturnType<typeof createSupabaseServiceClient>>;
const BUSINESS_FIELDS = "id,name,city_id,business_type,subcategory_id,address,phone,instagram,telegram,website_url,neshan,short_description,offerings,business_reviews(owner_id,version,verification_phone),online_shop_details(website_url,specialty_category,shipping_area)";
const EDIT_FIELDS = "business_id,owner_id,version,draft_business,draft_online_shop,businesses!inner(name,city_id,image_url)";
const CALLBACK = /^(review|edit):(a|r):([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}):(\d{1,10})$/;
const LINK_START = /^\/start(?:@(?:[A-Za-z0-9_]{5,32}))? link_([A-Za-z0-9_-]{32})$/;
const PRIVATE_PHONE_LINE = "شمارهٔ خصوصی بررسی";

export const REJECTION_NOTE =
  "پشتیبانی نتوانست اطلاعات کسب‌وکارت را تأیید کند. در «حساب من» شمارهٔ بررسی، راه تماس عمومی و نشانی یا لینک رسمی را بررسی کن و اطلاعات درست را دوباره بفرست.";
export const EDIT_REJECTION_NOTE =
  "پشتیبانی نتوانست تغییرات کسب‌وکارت را تأیید کند. صفحهٔ فعلی‌ات در بیرون همچنان نمایش داده می‌شود. از «حساب من» اطلاعات را اصلاح و دوباره ارسال کن.";
const PAUSE_NOTE = "نمایش عمومی کسب‌وکارت متوقف شد. اطلاعات را در «حساب من» بررسی و درخواست را دوباره بفرست.";

type ReviewDetails = { owner_id: string | null; version: number; verification_phone: string | null; rejection_reason?: string | null };
type OnlineShop = { website_url: string | null; specialty_category: string | null; shipping_area: string | null };
type EditedShop = OnlineShop & Partial<Pick<OnlineShopDetails, "sales_type" | "shipping_methods" | "payment_methods">>;
const SALES_TYPES = { retail: "خرده‌فروشی", wholesale: "عمده‌فروشی", both: "عمده و خرده‌فروشی" };
type PendingBusiness = {
  id: string;
  name: string;
  city_id: string | null;
  business_type: string;
  subcategory_id?: string | null;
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

type PendingEdit = {
  business_id: string;
  owner_id: string;
  version: number;
  draft_business: Omit<PendingBusiness, "id" | "business_type" | "business_reviews" | "online_shop_details"> & {
    social_links?: unknown;
    show_phone: boolean;
    installment_methods?: string[];
    image_url?: string | null;
    hours?: string | null;
    category_id?: string | null;
    subcategory_id?: string | null;
  };
  draft_online_shop: EditedShop | null;
  businesses: Pick<PendingBusiness, "name" | "city_id"> & { image_url?: string | null };
};

type TelegramActor = { id?: number; is_bot?: boolean };
type TelegramChat = { id?: number; type?: string };
type TelegramMessage = { message_id?: number; chat?: TelegramChat; from?: TelegramActor; text?: string; photo?: unknown[]; document?: object };
type TelegramCallback = { id?: string; from?: TelegramActor; message?: TelegramMessage; data?: string };
type TelegramUpdate = { message?: TelegramMessage; callback_query?: TelegramCallback };

function field(value: unknown, limit = 180) {
  return typeof value === "string" ? value.replace(/[\u202a-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim().slice(0, limit) : "";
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

async function sendReviewCard(config: TelegramConfig, business: PendingBusiness, needsOnlineCategory = false) {
  const review = Array.isArray(business.business_reviews) ? business.business_reviews[0] : business.business_reviews;
  const callback = `${business.id}:${review?.version ?? 1}`;
  const approve = review?.owner_id && !needsOnlineCategory ? [{ text: "✅ تأیید و انتشار", callback_data: `review:a:${callback}` }] : [];
  const text = needsOnlineCategory
    ? `درخواست قدیمی آنلاین‌شاپ «${field(business.name)}» دستهٔ محصول ندارد. درخواست را برای اصلاح برگردان تا صاحب فروشگاه دسته را انتخاب کند و به پرداخت برود.`
    : pendingText(business, review?.verification_phone);
  return telegramMessage(config, config.adminId, review?.owner_id ? text : `${text}\n\nاین درخواست به حساب صاحب کسب‌وکار وصل نیست. ثبت‌کننده باید از حساب خودش دوباره درخواست بفرستد.`, {
    protect_content: true,
    reply_markup: { inline_keyboard: [[
      ...approve,
      { text: needsOnlineCategory ? "برگشت برای انتخاب دستهٔ محصول" : "❌ رد درخواست", callback_data: `review:r:${callback}` },
    ]] },
  });
}

async function editPhotoPreview(supabase: Service, edit: PendingEdit) {
  const image = edit.draft_business.image_url;
  if (!image || image === edit.businesses.image_url) return null;
  const prefix = `/api/business-image/${edit.owner_id}/`;
  if (!image.startsWith(prefix)) return null;
  const filename = image.slice(prefix.length);
  if (!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}\.(?:jpg|png|webp)$/.test(filename)) return null;
  const { data } = await supabase.storage.from("member-business-images").createSignedUrl(`${edit.owner_id}/${filename}`, 600);
  return data?.signedUrl ?? null;
}

async function categoryLabel(supabase: Service, table: "categories" | "subcategories", id?: string | null) {
  if (!id) return "";
  try {
    const { data } = await supabase.from(table).select("name").eq("id", id).maybeSingle();
    return field(data?.name, 100) || field(id, 50);
  } catch {
    return field(id, 50);
  }
}

function methodLabels(options: readonly (readonly [string, string])[], selected?: readonly string[]) {
  return options.filter(([key]) => selected?.includes(key)).map(([, label]) => label).join("، ");
}

async function sendEditCard(supabase: Service, config: TelegramConfig, edit: PendingEdit) {
  const draft = edit.draft_business;
  const links = mergeSocialLinks(draft.social_links, draft);
  const [category, subcategory, preview] = await Promise.all([
    categoryLabel(supabase, "categories", draft.category_id),
    categoryLabel(supabase, "subcategories", draft.subcategory_id),
    editPhotoPreview(supabase, edit).catch(() => null),
  ]);
  const cityId = draft.city_id ?? edit.businesses.city_id;
  const city = seedCities.find((record) => record.id === cityId)?.name || field(cityId);
  const shop = edit.draft_online_shop;
  const sales = shop?.sales_type && SALES_TYPES[shop.sales_type];
  const shipping = methodLabels(SHIPPING_OPTIONS, shop?.shipping_methods);
  const payment = methodLabels(PAYMENT_OPTIONS, shop?.payment_methods);
  const installment = installmentLabels(draft.installment_methods).join("، ");
  const offerings = draft.offerings?.map((label) => field(label, 60)).filter(Boolean).join("، ");
  const photoRemoved = Boolean(edit.businesses.image_url && draft.image_url === null);
  const text = [
    "ویرایش کسب‌وکار در انتظار بررسی",
    `صفحهٔ فعلی «${field(edit.businesses.name)}» همچنان فعال است.`,
    businessProfileUrl(edit.business_id),
    "",
    "اطلاعات پیشنهادی",
    `نام: ${field(draft.name) || "—"}`,
    city && `شهر: ${city}`,
    category && `دسته: ${category}`,
    subcategory && `زیرگروه: ${subcategory}`,
    field(draft.address) && `نشانی: ${field(draft.address)}`,
    field(draft.neshan) && `نقشه: ${field(draft.neshan)}`,
    field(draft.hours, 120) && `ساعت کار: ${field(draft.hours, 120)}`,
    field(draft.phone, 30) && `${PRIVATE_PHONE_LINE}: ${field(draft.phone, 30)}`,
    `نمایش شمارهٔ عمومی: ${draft.show_phone ? "بله" : "خیر"}`,
    field(draft.website_url || shop?.website_url) && `وب‌سایت: ${field(draft.website_url || shop?.website_url)}`,
    field(shop?.specialty_category) && `نوع محصولات: ${field(shop?.specialty_category)}`,
    field(shop?.shipping_area) && `محدودهٔ ارسال: ${field(shop?.shipping_area)}`,
    sales && `روش فروش: ${sales}`,
    shipping && `روش ارسال: ${shipping}`,
    payment && `روش پرداخت: ${payment}`,
    photoRemoved ? "حذف عکس فعلی درخواست شده است." : null,
    offerings && `کالاها و خدمات: ${offerings}`,
    `فروش اقساطی: ${installment || "اعلام نشده"}`,
    field(draft.short_description, 350) && `معرفی: ${field(draft.short_description, 350)}`,
    ...SOCIAL_NETWORKS.map(({ key, label }) => {
      const link = field(links[key], 100);
      return link && `${label}: ${link}`;
    }),
    "",
    "اطلاعات پیشنهادی را با راه تماس و نشانی رسمی کسب‌وکار تطبیق بده.",
  ].filter((line) => line !== undefined && line !== null).join("\n").slice(0, 3900);
  const reference = `${edit.business_id}:${edit.version}`;
  return telegramMessage(config, config.adminId, text, {
    protect_content: true,
    link_preview_options: { is_disabled: true },
    reply_markup: { inline_keyboard: [
      [
        { text: "✅ تأیید و انتشار تغییرات", callback_data: `edit:a:${reference}` },
        { text: "❌ رد تغییرات", callback_data: `edit:r:${reference}` },
      ],
      ...(preview ? [[{ text: "دیدن عکس پیشنهادی · ۱۰ دقیقه", url: preview }]] : []),
    ] },
  });
}

type ListingReviewStatus = "pending" | "approved" | "rejected";

function ownerReviewText(queue: "registration" | "edit", status: "approved" | "rejected", id: string, name: string | null, reason?: string | null) {
  const listing = field(name) || "کسب‌وکار";
  if (status === "approved") {
    const outcome = queue === "edit" ? `ویرایش «${listing}» تأیید و منتشر شد.` : `«${listing}» تأیید شد و صفحه‌اش در بیرون منتشر شد.`;
    return `${outcome}\n${businessProfileUrl(id)}`;
  }
  const note = field(reason, 600) || (queue === "edit" ? EDIT_REJECTION_NOTE : REJECTION_NOTE);
  return `درخواست «${listing}» نیاز به بررسی دارد.\n\n${note}`;
}

async function deliverRegistrationOutbox(
  supabase: Service, config: TelegramConfig, event: TelegramOutboxEvent, status: ListingReviewStatus,
): Promise<TelegramDelivery> {
  const selection = status === "pending" ? BUSINESS_FIELDS : "name,business_reviews(owner_id,version,rejection_reason)";
  const { data, error } = await supabase.from("businesses").select(selection).eq("id", event.entity_id).eq("status", status).maybeSingle();
  if (error) return "retry";
  if (!data) return "skip";
  const business = data as unknown as PendingBusiness;
  const review = Array.isArray(business.business_reviews) ? business.business_reviews[0] : business.business_reviews;
  if (!review?.owner_id || review.version !== event.version) return "skip";
  if (status === "pending") {
    if (business.business_type === "online_shop") {
      const previous = await onlineListingPreviouslyPublished(supabase, event.entity_id);
      if (previous === null) return "retry";
      if (!previous) return "skip";
    }
    return await sendReviewCard(config, business) ? "sent" : "retry";
  }
  return sendLinkedTelegramNotice(supabase, config, review.owner_id,
    ownerReviewText("registration", status, event.entity_id, business.name, review.rejection_reason));
}

async function deliverEditOutbox(
  supabase: Service, config: TelegramConfig, event: TelegramOutboxEvent, status: ListingReviewStatus,
): Promise<TelegramDelivery> {
  const selection = status === "pending" ? EDIT_FIELDS : "owner_id,rejection_reason,businesses!inner(name)";
  const { data, error } = await supabase.from("business_edit_reviews").select(selection)
    .eq("business_id", event.entity_id).eq("status", status).eq("version", event.version).eq("businesses.status", "approved").maybeSingle();
  if (error) return "retry";
  if (!data) return "skip";
  if (status === "pending") return await sendEditCard(supabase, config, data as unknown as PendingEdit) ? "sent" : "retry";
  const outcome = data as unknown as { owner_id: string; rejection_reason: string | null; businesses: { name: string } };
  return sendLinkedTelegramNotice(supabase, config, outcome.owner_id,
    ownerReviewText("edit", status, event.entity_id, outcome.businesses.name, outcome.rejection_reason));
}

async function deliverOwnerReport(
  supabase: Service, config: TelegramConfig, event: TelegramOutboxEvent,
): Promise<TelegramDelivery> {
  if (event.version !== 1) return "skip";
  const { data, error } = await supabase.from("business_reports").select("reason,status,businesses!inner(name,business_reviews(owner_id))")
    .eq("owner_notice_id", event.entity_id).in("status", ["reviewed", "resolved"]).maybeSingle();
  if (error) return "retry";
  if (!data || !isBusinessReportReason(data.reason)) return "skip";
  const business = data.businesses as unknown as { name: string | null; business_reviews: { owner_id: string | null } | { owner_id: string | null }[] | null };
  if (!business) return "skip";
  const review = Array.isArray(business.business_reviews) ? business.business_reviews[0] : business.business_reviews;
  const name = field(business.name) || "کسب‌وکارت";
  const status = data.status === "resolved" ? "بسته شد" : "بررسی شد";
  return sendLinkedTelegramNotice(supabase, config, review?.owner_id,
    `گزارش «${businessReportReasons[data.reason]}» دربارهٔ «${name}» ${status}. اطلاعات صفحه را در «حساب من» بررسی کن.`);
}

export async function deliverTelegramOutbox(event: TelegramOutboxEvent): Promise<TelegramDelivery> {
  try {
    const config = telegramConfig();
    const supabase = createSupabaseServiceClient();
    if (!config || !supabase) return "retry";
    if (event.kind === "owner_business_report_reviewed") return await deliverOwnerReport(supabase, config, event);
    if (event.kind.startsWith("online-payment-")) return await deliverOnlinePaymentOutbox(supabase, config, event);
    const listing = /^(registration|edit)-(pending|approved|rejected)$/.exec(event.kind);
    if (!listing) return await deliverCommercialOutbox(supabase, config, event);
    const status = listing[2] as ListingReviewStatus;
    return await (listing[1] === "registration"
      ? deliverRegistrationOutbox(supabase, config, event, status)
      : deliverEditOutbox(supabase, config, event, status));
  } catch {
    return "retry";
  }
}

function directChat(message: TelegramMessage) {
  const chat = message.chat;
  return chat?.type === "private" && Number.isSafeInteger(chat.id) && Number(chat.id) > 0 ? chat.id : undefined;
}

async function sendPending(supabase: Service, config: TelegramConfig, offset: number, section: PendingAdminSection) {
  if (section === "pending-edits") {
    const { data, error } = await supabase.from("business_edit_reviews").select(EDIT_FIELDS)
      .eq("status", "pending").eq("businesses.status", "approved").order("submitted_at", { ascending: false })
      .order("business_id").range(offset, offset + ADMIN_LISTINGS_PAGE_SIZE);
    if (error || !data) return null;
    const items = data.slice(0, ADMIN_LISTINGS_PAGE_SIZE);
    for (const edit of items) await sendEditCard(supabase, config, edit as unknown as PendingEdit);
    return { count: items.length, more: data.length > ADMIN_LISTINGS_PAGE_SIZE };
  }
  const { data, error } = await supabase.from("businesses").select(BUSINESS_FIELDS)
    .eq("status", "pending").order("updated_at", { ascending: false }).order("id")
    .range(offset, offset + ADMIN_LISTINGS_PAGE_SIZE);
  if (error || !data) return null;
  const items = data.slice(0, ADMIN_LISTINGS_PAGE_SIZE) as PendingBusiness[];
  const eligible = await Promise.all(items.map((item) => item.business_type === "online_shop"
    ? onlineListingPreviouslyPublished(supabase, item.id) : true));
  if (eligible.includes(null)) return null;
  let count = 0;
  for (const [index, business] of items.entries()) {
    const needsOnlineCategory = eligible[index] === false && !business.subcategory_id;
    if (!eligible[index] && !needsOnlineCategory) continue;
    await sendReviewCard(config, business, needsOnlineCategory);
    count++;
  }
  return { count, more: data.length > ADMIN_LISTINGS_PAGE_SIZE };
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
      ? "حساب بیرون به این گفت‌وگو وصل شد. نتیجهٔ بررسی درخواست‌ها را اینجا دریافت می‌کنی."
      : "این لینک معتبر نیست یا استفاده شده است. از «حساب من» در بیرون لینک تازه بگیر.");
    return;
  }
  if (text === "/stop") {
    const { error } = await supabase.from("telegram_account_links").delete().eq("chat_id", String(chatId));
    const outcome = error?.message.includes("telegram-required")
      ? "برای پیگیری درخواست و وضعیت کسب‌وکارت، این اتصال تلگرام لازمه. مدیریت کسب‌وکار در «حساب من» انجام می‌شه."
      : error ? "قطع اتصال انجام نشد. دوباره تلاش کن." : "اعلان تلگرام برای حساب بیرون قطع شد.";
    await telegramMessage(config, chatId, outcome);
    return;
  }
  const section = String(chatId) === config.adminId ? adminSection(text) : undefined;
  if (section) {
    await showAdminView(supabase, config, { section, page: 1 }, (offset, kind) => sendPending(supabase, config, offset, kind));
    return;
  }
  if (text === "/start" || text === "/help") {
    await telegramMessage(config, chatId, "برای دریافت نتیجهٔ درخواست و گزارش‌های کسب‌وکار، «وصل کردن تلگرام» را در حساب بیرون بزن. روی حساب‌های بدون کسب‌وکار فعال، /stop اتصال را قطع می‌کند.");
  }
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
    await showAdminView(supabase, config, action, (offset, kind) => sendPending(supabase, config, offset, kind));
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
  const commercialAction = readCommercialCallback(data);
  if (commercialAction) {
    await handleCommercialDecision(supabase, config, commercialAction, messageId, answer, Boolean(message.photo?.length || message.document));
    return;
  }
  const onlinePaymentAction = readOnlinePaymentCallback(data);
  if (onlinePaymentAction) {
    await handleOnlinePaymentDecision(supabase, config, onlinePaymentAction, messageId, answer, Boolean(message.photo?.length || message.document));
    return;
  }
  const submitted = CALLBACK.exec(data);
  if (!submitted) {
    await answer("این دکمه معتبر نیست.");
    return;
  }
  const [, queue, action, businessId, rawVersion] = submitted;
  const version = Number(rawVersion);
  if (version < 1 || version > 2_147_483_647) {
    await answer("نسخهٔ درخواست معتبر نیست.");
    return;
  }
  const status = action === "a" ? "approved" : "rejected";
  const edit = queue === "edit";
  const rejectionNote = edit ? EDIT_REJECTION_NOTE : REJECTION_NOTE;
  const { data: result, error } = await supabase.rpc(edit ? "review_business_edit" : "review_business", {
    p_business_id: businessId,
    p_version: version,
    p_status: status,
    p_rejection_reason: status === "rejected" ? rejectionNote : null,
  });
  if (error) {
    await answer("ثبت تصمیم انجام نشد. دوباره بزن.");
    return;
  }
  if (result === "telegram_required") {
    await answer("صاحب کسب‌وکار باید تلگرام را به حسابش وصل کند. بعد دوباره بررسی کن.");
    return;
  }
  const labels: Record<string, string> = {
    approved: edit ? "تغییرات تأیید و منتشر شد." : "تأیید و منتشر شد.",
    rejected: edit ? "تغییرات رد شد و صفحهٔ فعلی فعال ماند. راهنمای اصلاح در حساب کاربر ثبت شد." : "رد شد. راهنمای اصلاح در حساب کاربر ثبت شد.",
    already_approved: edit ? "این تغییرات قبلاً منتشر شده." : "این درخواست قبلاً منتشر شده.",
    already_rejected: "این درخواست قبلاً رد شده.",
    stale: "نسخهٔ تازه‌ای از این درخواست رسیده است.",
    missing: "این درخواست دیگر در صف بررسی نیست.",
    owner_required: "حساب صاحب کسب‌وکار مشخص نیست. برای انتشار، صاحب کسب‌وکار باید دوباره درخواست بفرستد.",
    payment_required: "تأیید پرداخت و انتشار آنلاین‌شاپ از صف فیش فروشگاه‌های آنلاین انجام می‌شود.",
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
  ]);
}

export async function handleTelegramUpdate(config: TelegramConfig, update: TelegramUpdate) {
  const supabase = createSupabaseServiceClient();
  if (!supabase) return false;
  if (update.callback_query) await handleCallback(supabase, config, update.callback_query);
  else if (update.message) await incomingMessage(supabase, config, update.message);
  return true;
}
