import { type NextRequest, NextResponse } from "next/server";
import { sameOriginMutation } from "@/lib/request-origin";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import {
  finishPhoneSignIn,
  hasPhoneSignInConfiguration,
  PHONE_AUTH_COOKIE,
  PHONE_AUTH_RESEND_SECONDS,
  PHONE_AUTH_TTL,
  startPhoneSignIn,
} from "@/lib/phone-sign-in.server";

const path = "/api/account/phone-auth";

function json(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function readInput(request: NextRequest) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(4096);
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        const parsed = JSON.parse(new TextDecoder().decode(bytes.subarray(0, length)));
        return parsed && typeof parsed === "object" && !Array.isArray(parsed)
          ? parsed as { mobile?: unknown; pin?: unknown; next?: unknown }
          : null;
      }
      if (length + value.length > bytes.length) {
        await reader.cancel();
        return null;
      }
      bytes.set(value, length);
      length += value.length;
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: NextRequest) {
  if (!sameOriginMutation(request)) return json({ status: "forbidden" }, 403);
  if (!hasPhoneSignInConfiguration()) return json({ status: "unavailable" }, 503);
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") || "")) {
    return json({ status: "invalid" }, 415);
  }
  const action = request.nextUrl.searchParams.get("action");
  if (action !== "start" && action !== "verify") return json({ status: "invalid" }, 400);
  const input = await readInput(request);
  if (!input) return json({ status: "invalid" }, 400);

  const previousSecret = request.cookies.get(PHONE_AUTH_COOKIE)?.value;
  const secure = (request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol.slice(0, -1)) === "https";
  const cookie = { httpOnly: true, sameSite: "strict" as const, secure, path };
  try {
    if (action === "start") {
      const forwarded = request.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim();
      const connection = forwarded && /^[a-f0-9:.]{1,64}$/i.test(forwarded) ? forwarded : "unknown";
      const result = await startPhoneSignIn(input.mobile, connection, previousSecret);
      if (result.status === "too-many") {
        const response = json(result, 429);
        response.headers.set("Retry-After", String(result.retryAfter));
        return response;
      }
      if (result.status !== "sent") return json(result, result.status === "unavailable" ? 503 : 400);
      const response = json({ status: "sent", expiresIn: PHONE_AUTH_TTL, retryAfter: PHONE_AUTH_RESEND_SECONDS });
      response.cookies.set(PHONE_AUTH_COOKIE, result.browserSecret, { ...cookie, maxAge: PHONE_AUTH_TTL });
      return response;
    }

    const session = await createSupabaseServerClient();
    const result = await finishPhoneSignIn(session, previousSecret, input);
    const status = result.status === "signed-in" ? 200 : result.status === "expired" ? 410
      : result.status === "unavailable" ? 503 : 400;
    const response = json(result, status);
    if (result.status === "signed-in" || result.status === "expired") {
      response.cookies.set(PHONE_AUTH_COOKIE, "", { ...cookie, maxAge: 0 });
    }
    return response;
  } catch {
    return json({ status: "unavailable" }, 503);
  }
}
