import { randomBytes } from "node:crypto";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { createSupabaseServiceClient } from "@/lib/supabase-service";
import { telegramConfig } from "@/lib/telegram";
import { telegramCodeDigest } from "@/lib/telegram-moderation";
import { sameOriginMutation } from "@/lib/request-origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(data: Record<string, unknown>, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
  });
}

async function currentAccount() {
  const config = telegramConfig();
  const service = createSupabaseServiceClient();
  if (!config || !service) return json({ error: "unavailable" }, 503);
  const auth = await createSupabaseServerClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return json({ error: "login-required" }, 401);
  return { config, service, userId: user.id };
}

export async function GET() {
  const current = await currentAccount();
  if (current instanceof Response) return current;
  const { data, error } = await current.service.from("telegram_account_links").select("user_id")
    .eq("user_id", current.userId).maybeSingle();
  return error ? json({ error: "unavailable" }, 503) : json({ linked: Boolean(data) });
}

export async function POST(request: Request) {
  if (!sameOriginMutation(request)) return json({ error: "forbidden" }, 403);
  const current = await currentAccount();
  if (current instanceof Response) return current;
  const code = randomBytes(24).toString("base64url");
  const { error } = await current.service.from("telegram_link_codes").upsert({
    user_id: current.userId,
    code_hash: telegramCodeDigest(code),
    expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
  }, { onConflict: "user_id" });
  if (error) return json({ error: "unavailable" }, 503);
  return json({ url: `https://t.me/${current.config.username}?start=link_${code}`, validForMinutes: 10 });
}

export async function DELETE(request: Request) {
  if (!sameOriginMutation(request)) return json({ error: "forbidden" }, 403);
  const current = await currentAccount();
  if (current instanceof Response) return current;
  const { error } = await current.service.rpc("drop_telegram_link", { p_user_id: current.userId });
  return error ? json({ error: "unavailable" }, 503) : json({ linked: false });
}
