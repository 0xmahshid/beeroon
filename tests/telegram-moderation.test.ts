import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleTelegramUpdate, notifyAdminOfBusiness, REJECTION_NOTE, telegramCodeDigest } from "../lib/telegram-moderation";
import { type TelegramConfig, verifyTelegramSecret } from "../lib/telegram";

const { from, rpc } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock("../lib/supabase-service", () => ({ createSupabaseServiceClient: () => ({ from, rpc }) }));

const config: TelegramConfig = { token: "123456:fictitious_test_token_only", secret: "a".repeat(32), adminId: "17542", username: "SampleBot" };
const administrator = Number(config.adminId);
const businessId = "12345678-1234-5678-9234-567812345678";
const outbound = vi.fn();

function databaseRow(data: object | null) {
  return {
    select() { return this; },
    eq() { return this; },
    maybeSingle: async () => ({ data, error: null }),
  };
}

function press(action: "a" | "r", actorId = administrator, chatType = "private", version = 1) {
  return { callback_query: {
    id: "telegram-test-callback", from: { id: actorId },
    message: { chat: { id: administrator, type: chatType }, message_id: 15, text: "review-card" },
    data: `review:${action}:${businessId}:${version}`,
  } };
}

function methods(method: string) {
  return outbound.mock.calls.filter(([url]) => String(url).endsWith(`/${method}`)).map(([, options]) => JSON.parse(options.body));
}

beforeEach(() => {
  // Each call gets its own response body.
  vi.stubGlobal("fetch", outbound.mockImplementation(async () => Response.json({ ok: true })));
  vi.stubEnv("TELEGRAM_BOT_TOKEN", config.token);
  vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", config.secret);
  vi.stubEnv("TELEGRAM_ADMIN_ID", config.adminId);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("Telegram moderation", () => {
  it("validates the webhook secret as received", () => {
    expect(verifyTelegramSecret(config.secret, config.secret)).toBe(true);
    expect(verifyTelegramSecret(null, config.secret)).toBe(false);
    expect(verifyTelegramSecret("x".repeat(32), config.secret)).toBe(false);
    expect(verifyTelegramSecret("á".repeat(32), config.secret)).toBe(false);
  });

  it("posts two revision-specific buttons to the administrator's chat", async () => {
    from.mockReturnValue(databaseRow({
      id: businessId, name: "قهوه‌خانه", city_id: "mashhad", business_type: "physical",
      business_reviews: { version: 3 },
    }));
    expect(await notifyAdminOfBusiness(businessId)).toBe(true);
    const [card] = methods("sendMessage");
    expect(card.chat_id).toBe(config.adminId);
    expect(card.text).toContain("مشهد");
    expect(card.reply_markup.inline_keyboard[0].map((button: { callback_data: string }) => button.callback_data))
      .toEqual([`review:a:${businessId}:3`, `review:r:${businessId}:3`]);
    expect(card.parse_mode).toBeUndefined();
  });

  it("ignores decision requests from other users or group chats", async () => {
    await handleTelegramUpdate(config, press("a", 20));
    await handleTelegramUpdate(config, press("r", administrator, "group"));
    expect(rpc).not.toHaveBeenCalled();
    expect(methods("answerCallbackQuery")).toHaveLength(2);
  });

  it("publishes a pending request through the versioned review operation", async () => {
    rpc.mockResolvedValue({ data: "approved", error: null });
    await handleTelegramUpdate(config, press("a", administrator, "private", 4));
    expect(rpc).toHaveBeenCalledWith("review_business", {
      p_business_id: businessId, p_version: 4, p_status: "approved", p_rejection_reason: null,
    });
    expect(methods("editMessageText")[0].reply_markup.inline_keyboard).toEqual([]);
    expect(methods("sendMessage")).toHaveLength(0);
  });

  it("saves feedback and pushes it only once to the linked submitter", async () => {
    rpc.mockResolvedValueOnce({ data: "rejected", error: null }).mockResolvedValueOnce({ data: "already_rejected", error: null });
    from.mockImplementation((table: string) => databaseRow(table === "business_reviews" ? { owner_id: "owner" } :
      table === "telegram_account_links" ? { chat_id: 1876543 } : { name: "کسب‌وکار" }));
    await handleTelegramUpdate(config, press("r"));
    await handleTelegramUpdate(config, press("r"));
    expect(rpc).toHaveBeenCalledWith("review_business", {
      p_business_id: businessId, p_version: 1, p_status: "rejected", p_rejection_reason: REJECTION_NOTE,
    });
    const [notification] = methods("sendMessage");
    expect(methods("sendMessage")).toHaveLength(1);
    expect(notification.chat_id).toBe("1876543");
    expect(notification.text).toContain(REJECTION_NOTE);
  });

  it("sends only the digest of a connection code to the one-use claim operation", async () => {
    const code = "z".repeat(32);
    rpc.mockResolvedValue({ data: true, error: null });
    await handleTelegramUpdate(config, { message: { chat: { id: 277, type: "private" }, from: { id: 277 }, text: `/start link_${code}` } });
    expect(rpc).toHaveBeenCalledWith("redeem_telegram_link", { p_code_hash: telegramCodeDigest(code), p_chat_id: "277" });
    expect(methods("sendMessage")[0].text).toContain("وصل شد");
  });

  it("removes the buttons for an old revision without contacting the submitter", async () => {
    rpc.mockResolvedValue({ data: "stale", error: null });
    await handleTelegramUpdate(config, press("r"));
    expect(methods("editMessageText")[0].reply_markup.inline_keyboard).toEqual([]);
    expect(methods("sendMessage")).toHaveLength(0);
    expect(from).not.toHaveBeenCalled();
  });
});
