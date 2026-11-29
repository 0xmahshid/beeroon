import { createHash, createHmac, randomBytes, randomInt } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { accountReturnPath } from "./account-routing";
import { createSupabaseServiceClient } from "./supabase-service";
import { telegramConfig, telegramMessage } from "./telegram";

export const TELEGRAM_AUTH_COOKIE = "beeroon_tg_auth";
export const TELEGRAM_AUTH_TTL = 300;
export const TELEGRAM_AUTH_EMAIL_DOMAIN = "account.beeroon.invalid";

const SECRET_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const START_PATTERN = /^\/start(?:@[a-zA-Z\d_]+)?\s+auth_([A-Za-z0-9_-]{43})$/;
const PIN_PATTERN = /^[0-9۰-۹٠-٩]{6}$/u;

function hash(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function hashPin(startHash: string, pin: string, secret: string) {
  return createHmac("sha256", secret).update(startHash + ":" + pin).digest("hex");
}

function latinDigits(input: string) {
  return input.replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660));
}

export async function createTelegramSignIn() {
  const config = telegramConfig();
  const service = createSupabaseServiceClient();
  if (!config || !service) return null;

  const browserSecret = randomBytes(32).toString("base64url");
  const startSecret = randomBytes(32).toString("base64url");
  const pin = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const startHash = hash(startSecret);

  const { error } = await service.rpc("create_telegram_auth_challenge", {
    p_browser_hash: hash(browserSecret),
    p_start_hash: startHash,
    p_pin_hash: hashPin(startHash, pin, config.secret),
  });
  if (error) return null;
  return {
    browserSecret,
    pin,
    botUrl: `https://t.me/${config.username}?start=auth_${startSecret}`,
  };
}

export async function handleTelegramSignInMessage({ chatId, text }: { chatId: number; text: string }) {
  const start = START_PATTERN.exec(text.trim());
  const pin = PIN_PATTERN.test(text.trim()) ? latinDigits(text.trim()) : null;
  if (!start && !pin) return false;

  const config = telegramConfig();
  const service = createSupabaseServiceClient();
  if (!config || !service) return false;

  if (start) {
    const { data } = await service.rpc("bind_telegram_auth_challenge", { p_start_hash: hash(start[1]), p_chat_id: chatId });
    await telegramMessage(config, chatId, data === true
      ? "برای ورود به بیرون، کد ۶ رقمی که در صفحهٔ ورود خودت می‌بینی را همین‌جا بفرست. اگر ورود را خودت شروع نکردی، این پیام را نادیده بگیر."
      : "این لینک ورود معتبر نیست. از صفحهٔ حساب بیرون دوباره شروع کن.");
    return true;
  }

  const { data: pending } = await service.from("telegram_auth_challenges").select("start_hash")
    .eq("chat_id", chatId).is("confirmed_at", null).gt("expires_at", new Date().toISOString()).lt("attempts", 5)
    .order("requested_at", { ascending: false }).limit(1).maybeSingle();
  if (!pending || !pin) return false;

  const { data } = await service.rpc("confirm_telegram_auth_challenge", {
    p_start_hash: pending.start_hash,
    p_chat_id: chatId,
    p_pin_hash: hashPin(pending.start_hash, pin, config.secret),
  });
  await telegramMessage(config, chatId, data === "confirmed"
    ? "ورود تأیید شد. به همان مرورگر و صفحهٔ بیرون برگرد."
    : data === "incorrect" ? "این کد درست نیست. دوباره کد صفحهٔ بیرون را نگاه کن."
      : "زمان ورود تمام شد. از صفحهٔ حساب بیرون دوباره شروع کن.");
  return true;
}

async function telegramIdentity(service: SupabaseClient, chatId: number) {
  const { data: identity, error } = await service.from("telegram_auth_identities")
    .select("user_id").eq("chat_id", chatId).maybeSingle();
  if (error) return null;
  if (identity) {
    const { data } = await service.auth.admin.getUserById(identity.user_id);
    return data.user;
  }

  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  const name = createHmac("sha256", key).update("beeroon-telegram-account:" + chatId).digest("hex").slice(0, 48);
  const email = "member-" + name + "@" + TELEGRAM_AUTH_EMAIL_DOMAIN;
  await service.auth.admin.createUser({
    email,
    email_confirm: true,
    app_metadata: { beeroon_login: "telegram" },
  });
  const { data: userId } = await service.rpc("ensure_telegram_identity", { p_chat_id: chatId, p_email: email });
  if (!userId) return null;
  const { data } = await service.auth.admin.getUserById(userId);
  return data.user;
}

export async function finishTelegramSignIn(session: SupabaseClient, browserSecret: string | undefined, next: unknown) {
  if (!browserSecret || !SECRET_PATTERN.test(browserSecret)) return { status: "expired" as const };
  const service = createSupabaseServiceClient();
  if (!service) return { status: "unavailable" as const };
  const browserHash = hash(browserSecret);
  const { data: chat, error } = await service.rpc("consume_telegram_auth_challenge", { p_browser_hash: browserHash });
  if (error) return { status: "unavailable" as const };
  if (!chat) {
    const { data: pending, error: checkError } = await service.from("telegram_auth_challenges").select("attempts")
      .eq("browser_hash", browserHash).gt("expires_at", new Date().toISOString()).maybeSingle();
    if (checkError) return { status: "unavailable" as const };
    return { status: pending && pending.attempts < 5 ? "pending" as const : "expired" as const };
  }

  const chatId = Number(chat);
  if (!Number.isSafeInteger(chatId) || chatId < 1) return { status: "unavailable" as const };
  const user = await telegramIdentity(service, chatId);
  if (!user?.email) return { status: "unavailable" as const };
  if (user.banned_until && Date.parse(user.banned_until) > Date.now()) return { status: "unavailable" as const };
  const { data } = await service.auth.admin.generateLink({ type: "magiclink", email: user.email });
  const tokenHash = data?.user?.id === user.id ? data.properties?.hashed_token : null;
  if (!tokenHash) return { status: "unavailable" as const };
  const { error: sessionError } = await session.auth.verifyOtp({ type: "magiclink", token_hash: tokenHash });
  if (sessionError) return { status: "unavailable" as const };
  return { status: "signed-in" as const, next: accountReturnPath(next) };
}
