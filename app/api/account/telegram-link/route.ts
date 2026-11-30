import { createSupabaseServerClient } from "@/lib/supabase-server";
import { createSupabaseServiceClient } from "@/lib/supabase-service";
import { telegramConfig } from "@/lib/telegram";
import { businessTelegramLinked, createTelegramConnectionUrl } from "@/lib/telegram-account-link.server";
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
  return { service, userId: user.id };
}

export async function GET() {
  const current = await currentAccount();
  if (current instanceof Response) return current;
  const [linked, listing] = await Promise.all([
    businessTelegramLinked(current.userId),
    current.service.from("business_reviews").select("business_id").eq("owner_id", current.userId).limit(1).maybeSingle(),
  ]);
  return linked === null || listing.error ? json({ error: "unavailable" }, 503) : json({ linked, required: Boolean(listing.data) });
}

export async function POST(request: Request) {
  if (!sameOriginMutation(request)) return json({ error: "forbidden" }, 403);
  const current = await currentAccount();
  if (current instanceof Response) return current;
  const url = await createTelegramConnectionUrl(current.userId);
  return url ? json({ url, validForMinutes: 10 }) : json({ error: "unavailable" }, 503);
}

export async function DELETE(request: Request) {
  if (!sameOriginMutation(request)) return json({ error: "forbidden" }, 403);
  const current = await currentAccount();
  if (current instanceof Response) return current;
  const { error } = await current.service.rpc("drop_telegram_link", { p_user_id: current.userId });
  if (error?.message === "telegram-required") return json({ error: "telegram-required" }, 409);
  return error ? json({ error: "unavailable" }, 503) : json({ linked: false });
}
