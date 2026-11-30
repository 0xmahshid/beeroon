import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { iranianMobile, phoneAuthPin } from "../lib/phone-auth";
import { finishPhoneSignIn, hasPhoneSignInConfiguration, startPhoneSignIn } from "../lib/phone-sign-in.server";

const { service, fetchSms, verifyOtp } = vi.hoisted(() => ({
  service: {
    rpc: vi.fn(),
    from: vi.fn(() => ({ delete: () => ({ eq: () => Promise.resolve({ error: null }) }) })),
    auth: { admin: { createUser: vi.fn(), getUserById: vi.fn(), generateLink: vi.fn() } },
  },
  fetchSms: vi.fn(),
  verifyOtp: vi.fn(),
}));

vi.mock("../lib/supabase-service", () => ({ createSupabaseServiceClient: () => service }));

const session = { auth: { verifyOtp } } as unknown as SupabaseClient;
const user = {
  id: "owner",
  email: "mobile-test@phone.beeroon.invalid",
  phone: "989121234567",
  phone_confirmed_at: "2026-11-30T00:00:00Z",
  app_metadata: { beeroon_login: "phone" },
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-anon-key");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-key");
  vi.stubEnv("KAVENEGAR_API_KEY", "0000000000000000");
  vi.stubEnv("KAVENEGAR_AUTH_TEMPLATE", "testTemplate");
  vi.stubEnv("BEEROON_PHONE_AUTH_SECRET", "a".repeat(64));
  vi.stubEnv("BEEROON_PHONE_AUTH_MAX_SENDS_PER_DAY", "25");
  vi.stubGlobal("fetch", fetchSms);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("mobile sign-in", () => {
  it("accepts common Iranian and Persian or Arabic numeral formats", () => {
    expect(iranianMobile("۰۹۱۲-۱۲۳۴۵۶۷")).toBe("09121234567");
    expect(iranianMobile("+۹۸ ۹۱۲ ۱۲۳ ۴۵۶۷")).toBe("09121234567");
    expect(iranianMobile("٠٠٩٨٩١٢١٢٣٤٥٦٧")).toBe("09121234567");
    expect(iranianMobile("۰۲۱-۱۲۳۴۵۶۷۸")).toBeNull();
    expect(iranianMobile("0912ab1234567")).toBeNull();
    expect(phoneAuthPin("۰۰۳۵۶۷")).toBe("003567");
    expect(phoneAuthPin("٠٠٣٥٦٧")).toBe("003567");
    expect(phoneAuthPin("12345")).toBeNull();
  });

  it("makes no service or SMS request when delivery is unconfigured", async () => {
    vi.stubEnv("KAVENEGAR_AUTH_TEMPLATE", "");
    expect(hasPhoneSignInConfiguration()).toBe(false);
    expect(await startPhoneSignIn("09121234567", "127.0.0.1")).toEqual({ status: "unavailable" });
    expect(service.rpc).not.toHaveBeenCalled();
    expect(fetchSms).not.toHaveBeenCalled();
  });

  it("reserves shared capacity before sending and returns no phone or OTP", async () => {
    service.rpc.mockResolvedValueOnce({ data: 0 });
    fetchSms.mockResolvedValueOnce(Response.json({ return: { status: 200 }, entries: [{ status: 4 }] }));
    const result = await startPhoneSignIn("۰۹۱۲۱۲۳۴۵۶۷", "127.0.0.1");
    expect(result).toEqual({ status: "sent", browserSecret: expect.stringMatching(/^[\w-]{43}$/) });
    const [url, options] = fetchSms.mock.calls[0];
    expect(url).toBe("https://api.kavenegar.com/v1/0000000000000000/verify/lookup.json");
    expect(options.method).toBe("POST");
    expect(options.body.get("receptor")).toBe("09121234567");
    expect(options.body.get("template")).toBe("testTemplate");
    expect(options.body.get("token")).toMatch(/^\d{6}$/);
    expect(service.rpc.mock.invocationCallOrder[0]).toBeLessThan(fetchSms.mock.invocationCallOrder[0]);
    expect(service.rpc).toHaveBeenCalledWith("reserve_phone_auth_send", {
      p_browser_hash: expect.stringMatching(/^[a-f0-9]{64}$/),
      p_mobile_key: expect.stringMatching(/^[a-f0-9]{64}$/),
      p_connection_key: expect.stringMatching(/^[a-f0-9]{64}$/),
      p_pin_hash: expect.stringMatching(/^[a-f0-9]{64}$/),
      p_previous_browser_hash: null,
      p_daily_limit: 25,
    });

    service.rpc.mockResolvedValueOnce({ data: 60 });
    expect(await startPhoneSignIn("09121234567", "127.0.0.1")).toEqual({ status: "too-many", retryAfter: 60 });
    expect(fetchSms).toHaveBeenCalledTimes(1);
  });

  it("creates the phone identity only after verification and establishes a restricted session", async () => {
    service.rpc
      .mockResolvedValueOnce({ data: "verified" })
      .mockResolvedValueOnce({ data: null })
      .mockResolvedValueOnce({ data: user.id });
    service.auth.admin.getUserById.mockResolvedValueOnce({ data: { user } });
    service.auth.admin.generateLink.mockResolvedValueOnce({ data: { user, properties: { hashed_token: "magic-hash" } } });
    verifyOtp.mockResolvedValueOnce({ error: null });

    const result = await finishPhoneSignIn(session, "b".repeat(43), { mobile: "09121234567", pin: "۱۲۳۴۵۶", next: "//foreign.example/" });
    expect(result).toEqual({ status: "signed-in", next: "/account" });
    expect(service.auth.admin.createUser).toHaveBeenCalledWith({
      email: expect.stringMatching(/^mobile-[a-f0-9]{36}@phone\.beeroon\.invalid$/),
      email_confirm: true,
      phone: "+989121234567",
      phone_confirm: true,
      app_metadata: { beeroon_login: "phone" },
    });
    expect(verifyOtp).toHaveBeenCalledWith({ type: "magiclink", token_hash: "magic-hash" });
    expect(fetchSms).not.toHaveBeenCalled();
  });

  it("clears the verification challenge when SMS is rejected and preserves the send reservation", async () => {
    const drop = vi.fn().mockResolvedValue({ error: null });
    service.from.mockReturnValueOnce({ delete: () => ({ eq: drop }) });
    service.rpc.mockResolvedValueOnce({ data: 0 });
    fetchSms.mockResolvedValueOnce(Response.json({ return: { status: 400 }, entries: [] }, { status: 400 }));
    expect(await startPhoneSignIn("09121234567", "127.0.0.1")).toEqual({ status: "unavailable" });
    expect(service.from).toHaveBeenCalledWith("phone_auth_challenges");
    expect(drop).toHaveBeenCalledWith("browser_hash", service.rpc.mock.calls[0][1].p_browser_hash);
    expect(service.rpc).toHaveBeenCalledTimes(1);
  });

  it("does not look up a private account before a challenge is verified", async () => {
    service.rpc.mockResolvedValueOnce({ data: "incorrect" });
    const intent = { mobile: "09121234567", pin: "123456" };
    expect(await finishPhoneSignIn(session, undefined, intent)).toEqual({ status: "expired" });
    expect(await finishPhoneSignIn(session, "b".repeat(43), intent)).toEqual({ status: "incorrect" });
    expect(service.rpc).toHaveBeenCalledTimes(1);
    expect(service.auth.admin.getUserById).not.toHaveBeenCalled();
    expect(verifyOtp).not.toHaveBeenCalled();
  });
});
