import { timingSafeEqual } from "node:crypto";

export type TelegramConfig = {
  token: string;
  secret: string;
  adminId: string;
  username: string;
};

export function telegramConfig(): TelegramConfig | null {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const adminId = process.env.TELEGRAM_ADMIN_ID;
  const username = process.env.TELEGRAM_BOT_USERNAME || "Beeroonbot";
  if (!token || !/^\d+:[A-Za-z0-9_-]{20,}$/.test(token) || !secret || !/^[A-Za-z0-9_-]{32,256}$/.test(secret) ||
      !adminId || !/^\d{1,16}$/.test(adminId) || !/^[A-Za-z0-9_]{5,32}$/.test(username)) return null;
  return { token, secret, adminId, username };
}

export function verifyTelegramSecret(provided: string | null, secret: string) {
  if (!provided || provided.length !== secret.length) return false;
  const supplied = Buffer.from(provided, "utf8");
  const expected = Buffer.from(secret, "utf8");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export async function telegramCallResult(config: TelegramConfig, method: string, fields: Record<string, unknown> | FormData) {
  const multipart = fields instanceof FormData;
  try {
    const response = await fetch(`https://api.telegram.org/bot${config.token}/${method}`, {
      method: "POST",
      headers: multipart ? undefined : { "Content-Type": "application/json" },
      body: multipart ? fields : JSON.stringify(fields),
      cache: "no-store",
      signal: AbortSignal.timeout(multipart ? 10000 : 6000),
    });
    const reply = await response.json().catch(() => null);
    return { ok: response.ok && reply?.ok === true, status: response.status };
  } catch {
    return { ok: false, status: null };
  }
}

export async function telegramCall(config: TelegramConfig, method: string, fields: Record<string, unknown> | FormData) {
  return (await telegramCallResult(config, method, fields)).ok;
}

export function telegramMessage(config: TelegramConfig, id: number | string, text: string, options: Record<string, unknown> = {}) {
  return telegramCall(config, "sendMessage", {
    chat_id: id,
    text,
    link_preview_options: { is_disabled: true },
    ...options,
  });
}
