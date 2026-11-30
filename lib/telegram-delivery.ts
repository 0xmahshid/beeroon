import type { createSupabaseServiceClient } from "./supabase-service";
import { type TelegramConfig, telegramCallResult } from "./telegram";

export type TelegramService = NonNullable<ReturnType<typeof createSupabaseServiceClient>>;
export type TelegramOutboxEvent = { kind: string; entity_id: string; version: number };
export type TelegramDelivery = "sent" | "skip" | "retry";

export async function sendLinkedTelegramNotice(
  supabase: TelegramService, config: TelegramConfig, ownerId: string | null | undefined, text: string,
): Promise<TelegramDelivery> {
  if (!ownerId) return "skip";
  const { data: link, error } = await supabase.from("telegram_account_links").select("chat_id").eq("user_id", ownerId).maybeSingle();
  if (error) return "retry";
  const chatId = String(link?.chat_id ?? "");
  if (!/^[1-9]\d{0,15}$/.test(chatId)) return "skip";
  const result = await telegramCallResult(config, "sendMessage", {
    chat_id: chatId, text, link_preview_options: { is_disabled: true },
  });
  if (result.ok) return "sent";
  // Telegram returns forbidden when the member has blocked the bot or their account is unavailable.
  return result.status === 403 ? "skip" : "retry";
}
