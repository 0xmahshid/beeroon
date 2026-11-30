import { createSupabaseServiceClient } from "@/lib/supabase-service";
import { telegramConfig } from "@/lib/telegram";
import { deliverTelegramOutbox } from "@/lib/telegram-moderation";

type Delivery = {
  id: string;
  kind: string;
  entity_id: string;
  version: number;
  lease_token: string;
};

export async function drainTelegramOutbox(batchCount = 1) {
  const service = createSupabaseServiceClient();
  if (!service || !telegramConfig()) return false;

  for (let batch = 0; batch < batchCount; batch += 1) {
    const { data, error } = await service.rpc("claim_telegram_outbox", { p_limit: 6 });
    if (error || !Array.isArray(data)) return false;
    const deliveries = data as Delivery[];
    const outcomes = await Promise.all(deliveries.map(async (event) => {
      const outcome = await deliverTelegramOutbox(event).catch(() => "retry" as const);
      const result = await service.rpc("finish_telegram_outbox", {
        p_id: event.id, p_lease_token: event.lease_token, p_outcome: outcome,
      });
      return !result.error && result.data === true;
    }));
    if (outcomes.some(saved => !saved)) return false;
    if (deliveries.length < 6) break;
  }
  if (batchCount > 1) await service.rpc("prune_telegram_outbox");
  return true;
}
