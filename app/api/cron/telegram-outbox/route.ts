import { timingSafeEqual } from "node:crypto";
import { drainTelegramOutbox } from "@/lib/telegram-outbox.server";
import { drainBusinessPinReceiptCleanup } from "@/lib/business-pins.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret ?? ""}`);
  if (!secret || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return new Response(null, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  const [delivery, cleanup] = await Promise.all([
    drainTelegramOutbox(2).catch(() => false),
    drainBusinessPinReceiptCleanup().catch(() => false),
  ]);
  const ok = delivery && cleanup;
  return new Response(null, { status: ok ? 204 : 503, headers: { "Cache-Control": "no-store" } });
}
