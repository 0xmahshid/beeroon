import { seedCities } from "./cities";
import type { createSupabaseServiceClient } from "./supabase-service";
import { type TelegramConfig, telegramCall, telegramMessage } from "./telegram";
import { showCommercialQueue } from "./telegram-commercial";
import { showOnlinePaymentQueue } from "./telegram-online-payment";

type Service = NonNullable<ReturnType<typeof createSupabaseServiceClient>>;
const labels = {
  menu: "منوی مدیریت",
  pending: "در انتظار بررسی",
  "pending-edits": "ویرایش‌های در انتظار بررسی",
  consultations: "گو تو وایرال",
  pins: "درخواست‌های پین",
  "online-payments": "فیش فروشگاه‌های آنلاین",
  published: "منتشرشده‌ها",
  rejected: "ردشده‌ها",
  "deleted-listings": "کسب‌وکارهای حذف‌شده",
  accounts: "حساب‌ها",
  "deleted-accounts": "حساب‌های حذف‌شده",
  summary: "آمار",
} as const;
type Section = keyof typeof labels;
export type PendingAdminSection = "pending" | "pending-edits";
type View = { section: Section; page: number };
export type AdminPage = { count: number; more: boolean; failed?: number };
type Callback =
  | ({ type: "view" } & View)
  | { type: "ask-pause" | "pause" | "requeue"; businessId: string; version: number }
  | { type: "account-ask" | "account-apply"; accountId: string; block: boolean }
  | { type: "cancel" };

type Review = { version: number };
type Business = { id: string; name: string; city_id: string | null; business_type: string; business_reviews?: Review | Review[] | null };
type DeletedBusiness = { business_id: string; name: string | null; prior_status: string; business_type: string; deleted_at: string };
type DeletedAccount = { account_id: string; created_at: string; deleted_at: string; listing_count: number };

export const ADMIN_LISTINGS_PAGE_SIZE = 3;
const ACCOUNTS_PAGE_SIZE = 6;
const MAX_PAGE = 500;
const COMMANDS: Record<string, Section> = {
  "/start": "menu",
  "/help": "menu",
  "/menu": "menu",
  "/pending": "pending",
  "/edits": "pending-edits",
  "/go2viral": "consultations",
  "/pins": "pins",
  "/onlinefees": "online-payments",
  "/published": "published",
  "/rejected": "rejected",
  "/deleted": "deleted-listings",
  "/accounts": "accounts",
  "/deletedaccounts": "deleted-accounts",
  "/summary": "summary",
};
const STATUS: Record<string, string> = { pending: "در انتظار بررسی", approved: "منتشرشده", rejected: "ردشده" };
const dateFormat = new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeZone: "Asia/Tehran" });
const numberFormat = new Intl.NumberFormat("fa-IR");

function isSection(value: string): value is Section {
  return Object.prototype.hasOwnProperty.call(labels, value);
}

export function adminSection(text: string): Section | undefined {
  if (Object.prototype.hasOwnProperty.call(COMMANDS, text)) return COMMANDS[text];
  return (Object.keys(labels) as Section[]).find((section) => labels[section] === text);
}

export function readAdminCallback(value: string): Callback | null {
  if (value === "mod:cancel") return { type: "cancel" };
  const view = /^menu:([a-z-]+):([1-9]\d{0,2})$/.exec(value);
  if (view && isSection(view[1]) && Number(view[2]) <= MAX_PAGE) return { type: "view", section: view[1], page: Number(view[2]) };
  const account = /^acct:(ask|do):(b|u):([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/.exec(value);
  if (account) return { type: account[1] === "ask" ? "account-ask" : "account-apply", accountId: account[3], block: account[2] === "b" };
  const action = /^mod:(ask|pause|redo):([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}):([1-9]\d{0,9})$/.exec(value);
  if (!action || Number(action[3]) > 2_147_483_647) return null;
  const [, verb, businessId, version] = action;
  return { type: verb === "ask" ? "ask-pause" : verb === "redo" ? "requeue" : "pause", businessId, version: Number(version) };
}

function safeText(value: string | null | undefined) {
  return value?.replace(/[\u202a-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim().slice(0, 180);
}

function date(value: string | null | undefined) {
  const millis = value ? Date.parse(value) : Number.NaN;
  return Number.isFinite(millis) ? dateFormat.format(millis) : "—";
}

function accountLabel(email: string | undefined, telegramLogin: boolean) {
  if (telegramLogin) return "ورود با تلگرام";
  const first = email?.[0];
  if (!first || !/[a-z\d]/i.test(first)) return "حساب کاربری";
  return `\u2066${first}•••@•••\u2069`;
}

function loginBlocked(bannedUntil?: string) {
  return Boolean(bannedUntil && Date.parse(bannedUntil) > Date.now());
}

function loginAction(block: boolean) {
  return block ? "مسدود کردن ورود" : "آزاد کردن ورود";
}

function adminMessage(config: TelegramConfig, text: string, options: Record<string, unknown> = {}) {
  return telegramMessage(config, config.adminId, text, { protect_content: true, ...options });
}

function showMenu(config: TelegramConfig) {
  return adminMessage(config, "یکی از گزینه‌ها را از منوی پایین انتخاب کن.", {
    reply_markup: {
      keyboard: [
        [labels.pending, labels["pending-edits"]],
        [labels.consultations, labels.pins],
        [labels["online-payments"]],
        [labels.published, labels.rejected],
        [labels["deleted-listings"]],
        [labels.accounts, labels["deleted-accounts"]],
        [labels.summary, labels.menu],
      ].map((row) => row.map((text) => ({ text }))),
      resize_keyboard: true,
      is_persistent: true,
      input_field_placeholder: "مدیریت بیرون",
    },
  });
}

function finishPage(config: TelegramConfig, section: Section, page: number, results: AdminPage) {
  const buttons = [];
  if (page > 1) buttons.push({ text: "صفحهٔ قبل", callback_data: `menu:${section}:${page - 1}` });
  if (results.more && page < MAX_PAGE) buttons.push({ text: "صفحهٔ بعد", callback_data: `menu:${section}:${page + 1}` });
  const heading = `${labels[section]} · صفحهٔ ${numberFormat.format(page)}`;
  const message = results.failed
    ? `${heading}\nارسال کارت ${numberFormat.format(results.failed)} ${section === "pins" ? "درخواست پین" : "درخواست پرداخت"} انجام نشد. این درخواست‌ها در صف بررسی می‌مانند.`
    : results.count ? heading : `${heading}\nموردی در این صفحه وجود ندارد.`;
  const keyboard = buttons.length ? [buttons] : [];
  if (section === "pending" || section === "pending-edits") {
    const otherQueue = section === "pending" ? "pending-edits" : "pending";
    keyboard.push([{ text: labels[otherQueue], callback_data: `menu:${otherQueue}:1` }]);
  }
  return adminMessage(config, message, keyboard.length ? { reply_markup: { inline_keyboard: keyboard } } : {});
}

async function showListings(supabase: Service, config: TelegramConfig, section: "published" | "rejected", offset: number) {
  const { data, error } = await supabase.from("businesses").select("id,name,city_id,business_type,business_reviews(version)")
    .eq("status", section === "published" ? "approved" : "rejected")
    .order("updated_at", { ascending: false }).order("id").range(offset, offset + ADMIN_LISTINGS_PAGE_SIZE);
  if (error || !data) return null;
  const listings = (data as Business[]).slice(0, ADMIN_LISTINGS_PAGE_SIZE);
  for (const business of listings) {
    const review = Array.isArray(business.business_reviews) ? business.business_reviews[0] : business.business_reviews;
    const city = seedCities.find((item) => item.id === business.city_id)?.name;
    const type = business.business_type === "online_shop" ? "فروشگاه آنلاین" : "کسب‌وکار حضوری";
    const label = [safeText(business.name) || "کسب‌وکار", type, city, business.id].filter(Boolean).join("\n");
    const action = section === "published"
      ? { text: "توقف نمایش عمومی", callback_data: `mod:ask:${business.id}:${review?.version ?? 1}` }
      : { text: "بازگشت به صف بررسی", callback_data: `mod:redo:${business.id}:${review?.version ?? 1}` };
    await adminMessage(config, label, { reply_markup: { inline_keyboard: [[action]] } });
  }
  return { count: listings.length, more: data.length > ADMIN_LISTINGS_PAGE_SIZE };
}

async function showDeletedListings(supabase: Service, config: TelegramConfig, offset: number) {
  const { data, error } = await supabase.from("deleted_business_listings").select("business_id,name,business_type,prior_status,deleted_at")
    .order("deleted_at", { ascending: false }).order("business_id").range(offset, offset + ACCOUNTS_PAGE_SIZE);
  if (error || !data) return null;
  const listings = (data as DeletedBusiness[]).slice(0, ACCOUNTS_PAGE_SIZE);
  if (listings.length) {
    await adminMessage(config, listings.map((item) => [
      safeText(item.name) || "درخواست کسب‌وکار",
      item.business_type === "online_shop" ? "فروشگاه آنلاین" : "کسب‌وکار حضوری",
      STATUS[item.prior_status] || "—",
      date(item.deleted_at),
      item.business_id,
    ].join(" · ")).join("\n\n"));
  }
  return { count: listings.length, more: data.length > ACCOUNTS_PAGE_SIZE };
}

async function showAccounts(supabase: Service, config: TelegramConfig, page: number) {
  const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: ACCOUNTS_PAGE_SIZE });
  if (error || !data?.users) return null;
  if (data.users.length) {
    const actions = data.users.filter((user) => user.app_metadata.role !== "admin").map((user) => {
      const block = !loginBlocked(user.banned_until);
      return [{
        text: `${loginAction(block)} · ${user.id.slice(0, 8)}`,
        callback_data: `acct:ask:${block ? "b" : "u"}:${user.id}`,
      }];
    });
    await adminMessage(config, data.users.map((user) => [
      accountLabel(user.email, user.app_metadata.beeroon_login === "telegram"),
      user.id.slice(0, 8),
      `عضویت ${date(user.created_at)}`,
      loginBlocked(user.banned_until) ? "ورود مسدود است" : null,
    ].filter(Boolean).join(" · ")).join("\n\n"), actions.length ? { reply_markup: { inline_keyboard: actions } } : {});
  }
  return { count: data.users.length, more: data.nextPage != null || page < data.lastPage };
}

async function showDeletedAccounts(supabase: Service, config: TelegramConfig, offset: number) {
  const { data, error } = await supabase.from("deleted_auth_accounts").select("account_id,created_at,deleted_at,listing_count")
    .order("deleted_at", { ascending: false }).order("account_id").range(offset, offset + ACCOUNTS_PAGE_SIZE);
  if (error || !data) return null;
  const accounts = (data as DeletedAccount[]).slice(0, ACCOUNTS_PAGE_SIZE);
  if (accounts.length) {
    await adminMessage(config, accounts.map((entry) => [
      entry.account_id.slice(0, 8),
      `عضویت ${date(entry.created_at)}`,
      `حذف ${date(entry.deleted_at)}`,
      `${numberFormat.format(entry.listing_count)} درخواست یا صفحهٔ حذف‌شده`,
    ].join(" · ")).join("\n\n"));
  }
  return { count: accounts.length, more: data.length > ACCOUNTS_PAGE_SIZE };
}

async function showSummary(supabase: Service, config: TelegramConfig) {
  const [pending, pendingEdits, published, rejected, deletedListings, accounts, deletedAccounts] = await Promise.all([
    supabase.from("businesses").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("business_edit_reviews").select("business_id,businesses!inner(status)", { count: "exact", head: true })
      .eq("status", "pending").eq("businesses.status", "approved"),
    supabase.from("businesses").select("id", { count: "exact", head: true }).eq("status", "approved"),
    supabase.from("businesses").select("id", { count: "exact", head: true }).eq("status", "rejected"),
    supabase.from("deleted_business_listings").select("business_id", { count: "exact", head: true }),
    supabase.auth.admin.listUsers({ page: 1, perPage: 1 }),
    supabase.from("deleted_auth_accounts").select("account_id", { count: "exact", head: true }),
  ]);
  const accountCount = accounts.error ? undefined : accounts.data.total;
  const values = [
    [labels.pending, pending.count], [labels["pending-edits"], pendingEdits.count],
    [labels.published, published.count], [labels.rejected, rejected.count],
    [labels["deleted-listings"], deletedListings.count], [labels.accounts, accountCount],
    [labels["deleted-accounts"], deletedAccounts.count],
  ] as const;
  return adminMessage(config, ["آمار بیرون", "", ...values.map(([label, total]) =>
    `${label} · ${typeof total === "number" ? numberFormat.format(total) : "در دسترس نیست"}`)].join("\n"));
}

export async function showAdminView(
  supabase: Service, config: TelegramConfig, { section, page }: View,
  showPending: (offset: number, queue: PendingAdminSection) => Promise<AdminPage | null>,
) {
  if (section === "menu") return showMenu(config);
  if (section === "summary") return showSummary(supabase, config);
  const accountOffset = (page - 1) * ACCOUNTS_PAGE_SIZE;
  const listingOffset = (page - 1) * ADMIN_LISTINGS_PAGE_SIZE;
  let results;
  switch (section) {
    case "pending":
    case "pending-edits": results = await showPending(listingOffset, section); break;
    case "consultations":
    case "pins": results = await showCommercialQueue(supabase, config, section, listingOffset, ADMIN_LISTINGS_PAGE_SIZE); break;
    case "online-payments": results = await showOnlinePaymentQueue(supabase, config, listingOffset, ADMIN_LISTINGS_PAGE_SIZE); break;
    case "published":
    case "rejected": results = await showListings(supabase, config, section, listingOffset); break;
    case "deleted-listings": results = await showDeletedListings(supabase, config, accountOffset); break;
    case "accounts": results = await showAccounts(supabase, config, page); break;
    case "deleted-accounts": results = await showDeletedAccounts(supabase, config, accountOffset); break;
  }
  return results
    ? finishPage(config, section, page, results)
    : adminMessage(config, "فهرست در دسترس نیست. دوباره تلاش کن.");
}

export function confirmPause(config: TelegramConfig, businessId: string, version: number) {
  return adminMessage(config, "با توقف نمایش، صفحه از بیرون برداشته می‌شود و راهنمای اصلاح در حساب صاحب کسب‌وکار قرار می‌گیرد. توقف را تأیید می‌کنی؟", {
    reply_markup: { inline_keyboard: [[
      { text: "بله، توقف نمایش", callback_data: `mod:pause:${businessId}:${version}` },
      { text: "انصراف", callback_data: "mod:cancel" },
    ]] },
  });
}

export async function manageAccountLogin(
  supabase: Service,
  config: TelegramConfig,
  { type, accountId, block }: Extract<Callback, { accountId: string }>,
) {
  const [target, adminIdentity, adminLink] = await Promise.all([
    supabase.auth.admin.getUserById(accountId),
    supabase.from("telegram_auth_identities").select("user_id")
      .eq("chat_id", config.adminId).eq("user_id", accountId).maybeSingle(),
    supabase.from("telegram_account_links").select("user_id")
      .eq("chat_id", config.adminId).eq("user_id", accountId).maybeSingle(),
  ]);
  const user = target.data?.user;
  if (target.error || adminIdentity.error || adminLink.error || !user) return "اطلاعات حساب در دسترس نیست.";
  if (user.app_metadata.role === "admin" || adminIdentity.data || adminLink.data) return "تغییر ورود حساب مدیر مجاز نیست.";
  if (loginBlocked(user.banned_until) === block) return "وضعیت ورود حساب قبلاً تغییر کرده است. فهرست تازه را باز کن.";
  if (type === "account-ask") {
    const effect = block ? "ورودهای بعدی مسدود می‌شوند. نشست‌های قبلی ممکن است تا پایان اعتبارشان فعال بمانند." : "ورود به حساب دوباره فعال می‌شود.";
    const sent = await adminMessage(config, `${loginAction(block)} · ${user.id.slice(0, 8)}\n${effect}`, {
      reply_markup: { inline_keyboard: [[
        { text: loginAction(block), callback_data: `acct:do:${block ? "b" : "u"}:${accountId}` },
        { text: "بازگشت", callback_data: "mod:cancel" },
      ]] },
    });
    return sent ? "تأیید را در پیام تازه بزن." : "پیام تأیید ارسال نشد.";
  }
  const { error } = await supabase.auth.admin.updateUserById(accountId, { ban_duration: block ? "87600h" : "none" });
  return error ? "تغییر وضعیت ورود ثبت نشد." : block ? "ورود حساب مسدود شد." : "ورود آزاد شد.";
}

export function closeAdminButtons(config: TelegramConfig, messageId: number) {
  return telegramCall(config, "editMessageReplyMarkup", {
    chat_id: config.adminId,
    message_id: messageId,
    reply_markup: { inline_keyboard: [] },
  });
}
