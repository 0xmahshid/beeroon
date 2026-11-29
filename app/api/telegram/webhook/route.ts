import { handleTelegramUpdate } from "@/lib/telegram-moderation";
import { telegramConfig, verifyTelegramSecret } from "@/lib/telegram";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(request: Request) {
  const config = telegramConfig();
  if (!config) return new Response(null, { status: 503 });
  if (!verifyTelegramSecret(request.headers.get("x-telegram-bot-api-secret-token"), config.secret)) {
    return new Response(null, { status: 403 });
  }
  const update = await request.json().catch(() => null);
  if (!update || typeof update !== "object" || Array.isArray(update)) {
    return new Response(null, { status: 400 });
  }
  const handled = await handleTelegramUpdate(config, update).catch(() => false);
  return new Response(null, { status: handled ? 200 : 503 });
}
