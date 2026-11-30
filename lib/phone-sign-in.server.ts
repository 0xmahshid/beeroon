import { createHash, createHmac, randomBytes, randomInt } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { accountReturnPath } from "./account-routing";
import { iranianMobile, phoneAuthPin, PHONE_AUTH_EMAIL_DOMAIN } from "./phone-auth";
import { createSupabaseServiceClient } from "./supabase-service";

export const PHONE_AUTH_COOKIE = "beeroon_phone_auth";
export const PHONE_AUTH_TTL = 300;
export const PHONE_AUTH_RESEND_SECONDS = 60;

const BROWSER_SECRET = /^[A-Za-z0-9_-]{43}$/;

function configuration() {
  const apiKey = process.env.KAVENEGAR_API_KEY?.trim();
  const template = process.env.KAVENEGAR_AUTH_TEMPLATE?.trim();
  const secret = process.env.BEEROON_PHONE_AUTH_SECRET?.trim();
  const dailyLimit = Number(process.env.BEEROON_PHONE_AUTH_MAX_SENDS_PER_DAY || 100);
  if (!apiKey || !/^[A-Za-z0-9]{16,128}$/.test(apiKey) || !template || !/^[A-Za-z0-9_-]{1,64}$/.test(template) ||
      !secret || !/^[A-Za-z0-9_-]{43,128}$/.test(secret) || !Number.isInteger(dailyLimit) || dailyLimit < 1 || dailyLimit > 1000 ||
      !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return null;
  }
  return { apiKey, template, secret, dailyLimit };
}

export function hasPhoneSignInConfiguration() {
  return configuration() !== null;
}

function browserHash(secret?: string) {
  return secret && BROWSER_SECRET.test(secret) ? createHash("sha256").update(secret).digest("hex") : null;
}

function keyedHash(secret: string, scope: string, value: string) {
  return createHmac("sha256", secret).update(scope + ":" + value).digest("hex");
}

async function sendKavenegarCode(config: NonNullable<ReturnType<typeof configuration>>, mobile: string, pin: string) {
  try {
    const response = await fetch(`https://api.kavenegar.com/v1/${config.apiKey}/verify/lookup.json`, {
      method: "POST",
      body: new URLSearchParams({ receptor: mobile, token: pin, template: config.template, type: "sms" }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return false;
    const result = await response.json();
    return result?.return?.status === 200
      && Array.isArray(result.entries) && result.entries.length > 0;
  } catch {
    // Provider errors may include the endpoint credential or recipient. Keep them out of logs and responses.
    return false;
  }
}

export async function startPhoneSignIn(mobileInput: unknown, connection: string, previousSecret?: string) {
  const config = configuration();
  const service = config && createSupabaseServiceClient();
  if (!config || !service) return { status: "unavailable" as const };

  const mobile = iranianMobile(mobileInput);
  if (!mobile) return { status: "invalid-mobile" as const };
  const browserSecret = randomBytes(32).toString("base64url");
  const hash = browserHash(browserSecret)!;
  const pin = String(randomInt(1_000_000)).padStart(6, "0");

  const result = await service.rpc("reserve_phone_auth_send", {
    p_browser_hash: hash,
    p_mobile_key: keyedHash(config.secret, "mobile", mobile),
    p_connection_key: keyedHash(config.secret, "connection", connection),
    p_pin_hash: keyedHash(config.secret, "pin", hash + ":" + pin),
    p_previous_browser_hash: browserHash(previousSecret),
    p_daily_limit: config.dailyLimit,
  });
  if (result.error || typeof result.data !== "number") return { status: "unavailable" as const };
  if (result.data > 0) return { status: "too-many" as const, retryAfter: result.data };
  if (!await sendKavenegarCode(config, mobile, pin)) {
    await service.from("phone_auth_challenges").delete().eq("browser_hash", hash);
    return { status: "unavailable" as const };
  }
  return { status: "sent" as const, browserSecret };
}

async function phoneIdentity(service: SupabaseClient, mobile: string) {
  const phone = "98" + mobile.slice(1);
  let lookup = await service.rpc("phone_auth_user_id", { p_phone: phone });
  if (lookup.error) return null;
  if (!lookup.data) {
    await service.auth.admin.createUser({
      email: "mobile-" + randomBytes(18).toString("hex") + "@" + PHONE_AUTH_EMAIL_DOMAIN,
      email_confirm: true,
      phone: "+" + phone,
      phone_confirm: true,
      app_metadata: { beeroon_login: "phone" },
    });
    // Re-read by the unique verified phone so concurrent first logins resolve to the same account.
    lookup = await service.rpc("phone_auth_user_id", { p_phone: phone });
  }
  if (lookup.error || typeof lookup.data !== "string") return null;
  const { data: { user } } = await service.auth.admin.getUserById(lookup.data);
  if (!user?.email || user.app_metadata.beeroon_login !== "phone"
      || user.phone?.replace(/^\+/, "") !== phone
      || !user.phone_confirmed_at
      || (user.banned_until && Date.parse(user.banned_until) > Date.now())) return null;
  return user;
}

export async function finishPhoneSignIn(
  session: SupabaseClient,
  browserSecret: string | undefined,
  input: { mobile?: unknown; pin?: unknown; next?: unknown },
) {
  const config = configuration();
  const service = config && createSupabaseServiceClient();
  if (!config || !service) return { status: "unavailable" as const };
  const hash = browserHash(browserSecret);
  if (!hash) return { status: "expired" as const };
  const mobile = iranianMobile(input.mobile);
  const pin = phoneAuthPin(input.pin);
  if (!mobile || !pin) return { status: "invalid-code" as const };

  const { data, error } = await service.rpc("verify_phone_auth_challenge", {
    p_browser_hash: hash,
    p_mobile_key: keyedHash(config.secret, "mobile", mobile),
    p_pin_hash: keyedHash(config.secret, "pin", hash + ":" + pin),
  });
  if (error) return { status: "unavailable" as const };
  if (data === "incorrect") return { status: "incorrect" as const };
  if (data !== "verified") return { status: "expired" as const };

  const user = await phoneIdentity(service, mobile);
  if (!user?.email) return { status: "unavailable" as const };
  const { data: link } = await service.auth.admin.generateLink({ type: "magiclink", email: user.email });
  const tokenHash = link?.user?.id === user.id ? link.properties?.hashed_token : null;
  if (!tokenHash) return { status: "unavailable" as const };
  const { error: sessionError } = await session.auth.verifyOtp({ type: "magiclink", token_hash: tokenHash });
  if (sessionError) return { status: "unavailable" as const };
  return { status: "signed-in" as const, next: accountReturnPath(input.next) };
}
