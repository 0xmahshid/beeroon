import { randomBytes } from "node:crypto";
import { createSupabaseServiceClient } from "@/lib/supabase-service";
import { telegramConfig } from "@/lib/telegram";
import { telegramCodeDigest } from "@/lib/telegram-moderation";

export async function businessTelegramLinked(userId: string): Promise<boolean | null> {
  const service = createSupabaseServiceClient();
  if (!service) return null;
  const { data, error } = await service.from("telegram_account_links").select("user_id")
    .eq("user_id", userId).maybeSingle();
  return error ? null : Boolean(data);
}

export async function createTelegramConnectionUrl(userId: string) {
  const config = telegramConfig();
  const service = createSupabaseServiceClient();
  if (!config || !service) return null;
  const code = randomBytes(24).toString("base64url");
  const { error } = await service.from("telegram_link_codes").upsert({
    user_id: userId,
    code_hash: telegramCodeDigest(code),
    expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
  }, { onConflict: "user_id" });
  return error ? null : `https://t.me/${config.username}?start=link_${code}`;
}
