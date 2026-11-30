import { after, NextRequest, NextResponse } from "next/server";
import { checkRateLimit, isValidUuid } from "@/lib/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { OwnedBusinessError, submitOwnedBusiness } from "@/lib/owned-business.server";
import { drainTelegramOutbox } from "@/lib/telegram-outbox.server";
import { validateRegistration } from "@/lib/registration";
import { sameOriginMutation } from "@/lib/request-origin";

const MAX_REQUEST_BYTES = 28_000;

function json(data: object, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function readSmallJson(request: NextRequest): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(MAX_REQUEST_BYTES);
  let offset = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(new TextDecoder().decode(bytes.subarray(0, offset)));
      if (offset + value.length > MAX_REQUEST_BYTES) {
        await reader.cancel();
        return null;
      }
      bytes.set(value, offset);
      offset += value.length;
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: NextRequest) {
  if (!sameOriginMutation(request)) {
    return json({ error: "forbidden" }, 403);
  }
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return json({ error: "invalid-input" }, 400);
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return json({ error: "unavailable" }, 503);
  }

  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json({ error: "not-authenticated" }, 401);
  if (!checkRateLimit("submit-business", user.id, 60_000, 8).ok) {
    return json({ error: "too-many" }, 429);
  }
  const input = validateRegistration(await readSmallJson(request));
  if (!input) return json({ error: "invalid-input" }, 400);

  try {
    const result = await submitOwnedBusiness(supabase, input);
    if (isValidUuid(result.business_id) && result.is_new) {
      after(async () => { await drainTelegramOutbox(); });
    }
    const paymentPath = input.shop && isValidUuid(result.business_id)
      ? `/account/online-shop-payment?business=${result.business_id}` : undefined;
    return json({ id: result.business_id, status: "pending", paymentPath }, result.is_new ? 201 : 200);
  } catch (error) {
    if (error instanceof OwnedBusinessError) {
      const statuses: Partial<Record<OwnedBusinessError["code"], number>> = {
        "invalid-input": 400,
        "not-authenticated": 401,
        "retry-unavailable": 409,
        "telegram-required": 409,
        "online-city-fixed": 409,
        "online-subcategory-required": 400,
        "storefront-in-use": 409,
        "unavailable": 503,
      };
      return json({ error: error.code }, statuses[error.code] ?? 503);
    }
    return json({ error: "unavailable" }, 503);
  }
}
