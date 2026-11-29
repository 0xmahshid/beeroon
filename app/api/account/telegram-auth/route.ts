import { type NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { sameOriginMutation } from "@/lib/request-origin";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import {
  createTelegramSignIn, finishTelegramSignIn, TELEGRAM_AUTH_COOKIE, TELEGRAM_AUTH_TTL,
} from "@/lib/telegram-sign-in.server";

function json(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  if (!sameOriginMutation(request)) {
    return json({ status: "forbidden" }, 403);
  }
  const action = request.nextUrl.searchParams.get("action");
  if (action === "start") {
    const connection = request.headers.get("x-vercel-forwarded-for")?.split(",")[0] || "local";
    if (!checkRateLimit("telegram-login-start", connection, 60_000, 15).ok) return json({ status: "too-many" }, 429);
    const challenge = await createTelegramSignIn();
    if (!challenge) return json({ status: "unavailable" }, 503);
    const response = json({ pin: challenge.pin, botUrl: challenge.botUrl, expiresIn: TELEGRAM_AUTH_TTL });
    response.cookies.set(TELEGRAM_AUTH_COOKIE, challenge.browserSecret, {
      httpOnly: true,
      sameSite: "strict",
      secure: (request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol.slice(0, -1)) === "https",
      maxAge: TELEGRAM_AUTH_TTL,
      path: "/api/account/telegram-auth",
    });
    return response;
  }

  if (action !== "poll") return json({ status: "invalid" }, 400);
  const session = await createSupabaseServerClient();
  const result = await finishTelegramSignIn(session, request.cookies.get(TELEGRAM_AUTH_COOKIE)?.value,
    request.nextUrl.searchParams.get("next"));
  const response = json(result, result.status === "unavailable" ? 503 : 200);
  if (result.status !== "pending") {
    response.cookies.set(TELEGRAM_AUTH_COOKIE, "", { maxAge: 0, path: "/api/account/telegram-auth" });
  }
  return response;
}
