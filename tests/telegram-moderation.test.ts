import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deliverTelegramOutbox, EDIT_REJECTION_NOTE, handleTelegramUpdate, REJECTION_NOTE, telegramCodeDigest } from "../lib/telegram-moderation";
import { readAdminCallback } from "../lib/telegram-admin";
import { type TelegramConfig, verifyTelegramSecret } from "../lib/telegram";

const { from, rpc, listUsers, getUserById, updateUserById, createSignedUrl, storageBucket, download } = vi.hoisted(() => ({
  from: vi.fn(), rpc: vi.fn(), listUsers: vi.fn(), getUserById: vi.fn(), updateUserById: vi.fn(), createSignedUrl: vi.fn(), storageBucket: vi.fn(), download: vi.fn(),
}));
vi.mock("../lib/supabase-service", () => ({
  createSupabaseServiceClient: () => ({
    from, rpc, auth: { admin: { listUsers, getUserById, updateUserById } },
    storage: { from: (name: string) => { storageBucket(name); return { createSignedUrl, download }; } },
  }),
}));

const config: TelegramConfig = { token: "123456:fictitious_test_token_only", secret: "a".repeat(32), adminId: "17542", username: "SampleBot" };
const administrator = Number(config.adminId);
const businessId = "12345678-1234-5678-9234-567812345678";
const ownerId = "45678901-4567-4567-8234-456789012345";
const reviewPhone = "09120000000";
const outbound = vi.fn();

function databaseRow(data: object | null) {
  return {
    select() { return this; },
    eq() { return this; },
    maybeSingle: async () => ({ data, error: null }),
  };
}

function press(action: "a" | "r", actorId = administrator, chatType = "private", version = 1, text = "review-card") {
  return button(`review:${action}:${businessId}:${version}`, actorId, chatType, text);
}

function button(data: string, actorId = administrator, chatType = "private", text = "review-card") {
  return { callback_query: {
    id: "telegram-test-callback", from: { id: actorId },
    message: { chat: { id: administrator, type: chatType }, message_id: 15, text },
    data,
  } };
}

function message(text: string, actorId = administrator, chatType = "private") {
  return { message: { chat: { id: actorId, type: chatType }, from: { id: actorId }, text } };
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

  it("posts the manual in-person checklist and private phone to the administrator's protected chat", async () => {
    from.mockReturnValue(databaseRow({
      id: businessId, name: "قهوه‌خانه", city_id: "mashhad", business_type: "physical", phone: "05120000000",
      offerings: ["قهوه ترک", "چای ایرانی"],
      business_reviews: { owner_id: ownerId, version: 3, verification_phone: reviewPhone },
    }));
    expect(await deliverTelegramOutbox({ kind: "registration-pending", entity_id: businessId, version: 3 })).toBe("sent");
    const [card] = methods("sendMessage");
    expect(card.chat_id).toBe(config.adminId);
    expect(card.text).toContain("مشهد");
    expect(card.text).toContain(`شمارهٔ خصوصی بررسی: ${reviewPhone}`);
    expect(card.text).toContain("شمارهٔ تماس عمومی: 05120000000");
    expect(card.text).toContain("نشانی را با موقعیت روی نقشه");
    expect(card.text).toContain("کالاها و خدمات: قهوه ترک، چای ایرانی");
    expect(card.protect_content).toBe(true);
    expect(card.reply_markup.inline_keyboard[0].map((button: { callback_data: string }) => button.callback_data))
      .toEqual([`review:a:${businessId}:3`, `review:r:${businessId}:3`]);
    expect(card.parse_mode).toBeUndefined();
  });

  it("checks the online store and ordering methods, using an official contact for old applications", async () => {
    from.mockImplementation((table: string) => databaseRow(table === "online_listing_publications" ? { business_id: businessId } : {
      id: businessId, name: "فروشگاه نمونه", city_id: "mashhad", business_type: "online_shop",
      business_reviews: [{ owner_id: ownerId, version: 2, verification_phone: null }],
      online_shop_details: [{ website_url: "https://example.com/shop", shipping_area: "مشهد" }],
    }));
    expect(await deliverTelegramOutbox({ kind: "registration-pending", entity_id: businessId, version: 2 })).toBe("sent");
    const [card] = methods("sendMessage");
    expect(card.text).toContain("از راه تماس رسمی کسب‌وکار");
    expect(card.text).toContain("روش سفارش و ارسال");
    expect(card.text).toContain("https://example.com/shop");
    expect(card.text).not.toContain("شمارهٔ خصوصی بررسی:");
  });

  it("keeps unpaid online shops off generic approval cards and handles an old approval button", async () => {
    from.mockImplementation((table: string) => databaseRow(table === "online_listing_publications" ? null : {
      id: businessId, name: "فروشگاه نمونه", business_type: "online_shop", business_reviews: { owner_id: ownerId, version: 1 },
    }));
    expect(await deliverTelegramOutbox({ kind: "registration-pending", entity_id: businessId, version: 1 })).toBe("skip");
    expect(outbound).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: "payment_required", error: null });
    await handleTelegramUpdate(config, press("a"));
    expect(methods("answerCallbackQuery")[0].text).toContain("صف فیش فروشگاه‌های آنلاین");
    expect(methods("editMessageText")[0].reply_markup.inline_keyboard).toEqual([]);
  });

  it("honors the mandatory owner connection rule when /stop is sent", async () => {
    const eq = vi.fn().mockResolvedValue({ error: { message: "telegram-required" } });
    from.mockReturnValue({ delete: () => ({ eq }) });
    await handleTelegramUpdate(config, message("/stop", 277));
    expect(eq).toHaveBeenCalledWith("chat_id", "277");
    expect(methods("sendMessage")[0].text).toContain("این اتصال تلگرام لازمه");
  });

  it("sends only a categorized, reviewed report outcome to the linked owner", async () => {
    const inQuery = vi.fn().mockReturnThis();
    from.mockImplementation((table: string) => table === "telegram_account_links" ? databaseRow({ chat_id: 1876543 }) : {
      ...databaseRow({
        reason: "wrong_phone", status: "resolved", note: "شناسه خصوصی گزارش‌دهنده", businesses: {
          name: "فروشگاه نمونه", business_reviews: { owner_id: ownerId },
        },
      }), in: inQuery,
    });
    expect(await deliverTelegramOutbox({ kind: "owner_business_report_reviewed", entity_id: businessId, version: 1 })).toBe("sent");
    expect(inQuery).toHaveBeenCalledWith("status", ["reviewed", "resolved"]);
    const [notice] = methods("sendMessage");
    expect(notice.chat_id).toBe("1876543");
    expect(notice.text).toContain("شماره تماس اشتباه است");
    expect(notice.text).toContain("بسته شد");
    expect(notice.text).not.toContain("شناسه خصوصی گزارش‌دهنده");
  });

  it("ignores decision requests from other users or group chats", async () => {
    await handleTelegramUpdate(config, press("a", 20));
    await handleTelegramUpdate(config, press("r", administrator, "group"));
    expect(rpc).not.toHaveBeenCalled();
    expect(methods("answerCallbackQuery")).toHaveLength(2);
  });

  it("publishes a pending request through the versioned review operation", async () => {
    rpc.mockResolvedValue({ data: "approved", error: null });
    await handleTelegramUpdate(config, press("a", administrator, "private", 4,
      `فروشگاه\nشمارهٔ خصوصی بررسی: ${reviewPhone}\nشمارهٔ تماس عمومی: 05120000000`));
    expect(rpc).toHaveBeenCalledWith("review_business", {
      p_business_id: businessId, p_version: 4, p_status: "approved", p_rejection_reason: null,
    });
    const [archived] = methods("editMessageText");
    expect(archived.reply_markup.inline_keyboard).toEqual([]);
    expect(archived.text).toContain("05120000000");
    expect(archived.text).not.toContain(reviewPhone);
    expect(methods("sendMessage")).toHaveLength(0);
  });

  it("saves feedback and sends it to the linked submitter through the outbox", async () => {
    rpc.mockResolvedValueOnce({ data: "rejected", error: null }).mockResolvedValueOnce({ data: "already_rejected", error: null });
    from.mockImplementation((table: string) => databaseRow(table === "telegram_account_links" ? { chat_id: 1876543 } : {
      name: "کسب‌وکار", business_reviews: { owner_id: ownerId, version: 1, rejection_reason: REJECTION_NOTE },
    }));
    await handleTelegramUpdate(config, press("r"));
    await handleTelegramUpdate(config, press("r"));
    expect(rpc).toHaveBeenCalledWith("review_business", {
      p_business_id: businessId, p_version: 1, p_status: "rejected", p_rejection_reason: REJECTION_NOTE,
    });
    expect(methods("sendMessage")).toHaveLength(0);
    expect(await deliverTelegramOutbox({ kind: "registration-rejected", entity_id: businessId, version: 1 })).toBe("sent");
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

  it("only offers rejection when a registration has no owner and retires its obsolete approve button", async () => {
    const listing = { id: businessId, name: "فروشگاه بدون مالک", business_reviews: null };
    const query = { ...databaseRow(listing), order: () => query, range: async () => ({ data: [listing], error: null }) };
    from.mockReturnValue(query);
    await handleTelegramUpdate(config, message("/pending"));
    const [card] = methods("sendMessage");
    expect(card.reply_markup.inline_keyboard[0].map((item: { callback_data: string }) => item.callback_data))
      .toEqual([`review:r:${businessId}:1`]);
    rpc.mockResolvedValue({ data: "owner_required", error: null });
    await handleTelegramUpdate(config, press("a"));
    expect(methods("answerCallbackQuery")[0].text).toContain("حساب صاحب کسب‌وکار مشخص نیست");
    expect(methods("editMessageText")[0].reply_markup.inline_keyboard).toEqual([]);
  });
});

describe("Telegram edit review", () => {
  const pendingEdit = {
    business_id: businessId, owner_id: ownerId, version: 7,
    businesses: { name: "نام منتشرشده", city_id: "mashhad" },
    draft_business: {
      name: "نام تازه", phone: reviewPhone, show_phone: false,
      address: "نشانی تازه", social_links: { instagram: "@fresh" }, installment_methods: ["digipay"],
    },
    draft_online_shop: null,
  };

  it("sends a protected edit-only card with a temporary preview for the owner's staged photo", async () => {
    const imagePath = `${ownerId}/${businessId}.png`;
    from.mockReturnValue(databaseRow({
      ...pendingEdit, draft_business: { ...pendingEdit.draft_business, image_url: `/api/business-image/${imagePath}` },
    }));
    createSignedUrl.mockResolvedValue({ data: { signedUrl: "https://example.com/temporary-image" }, error: null });
    expect(await deliverTelegramOutbox({ kind: "edit-pending", entity_id: businessId, version: 7 })).toBe("sent");
    expect(from).toHaveBeenCalledWith("business_edit_reviews");
    expect(createSignedUrl).toHaveBeenCalledWith(imagePath, 600);
    const [card] = methods("sendMessage");
    expect(card.chat_id).toBe(config.adminId);
    expect(card.protect_content).toBe(true);
    expect(card.text).toContain("صفحهٔ فعلی «نام منتشرشده» همچنان فعال است");
    expect(card.text).toContain("نام: نام تازه");
    expect(card.text).toContain("نمایش شمارهٔ عمومی: خیر");
    expect(card.text).toContain("فروش اقساطی: دیجی‌پی");
    expect(card.reply_markup.inline_keyboard[0].map((item: { callback_data: string }) => item.callback_data))
      .toEqual([`edit:a:${businessId}:7`, `edit:r:${businessId}:7`]);
    expect(card.reply_markup.inline_keyboard[1][0].url).toBe("https://example.com/temporary-image");
  });

  it("includes updated hours, social and online shop details and marks photo removal", async () => {
    const subcategoryId = "12345678-4321-5678-9234-567812345678";
    const edit = {
      ...pendingEdit,
      businesses: { ...pendingEdit.businesses, image_url: "https://example.com/existing.png" },
      draft_business: {
        ...pendingEdit.draft_business, image_url: null, hours: "۹ تا ۱۸",
        category_id: ownerId, subcategory_id: subcategoryId, social_links: { eitaa: "@fresh" },
      },
      draft_online_shop: { sales_type: "both", shipping_methods: ["post", "courier"], payment_methods: ["gateway"] },
    };
    from.mockImplementation((table: string) => {
      if (table === "categories") return databaseRow({ name: "فروشگاه آنلاین" });
      if (table === "subcategories") return databaseRow(null);
      return databaseRow(edit);
    });
    expect(await deliverTelegramOutbox({ kind: "edit-pending", entity_id: businessId, version: 7 })).toBe("sent");
    const [card] = methods("sendMessage");
    for (const detail of [
      "دسته: فروشگاه آنلاین", `زیرگروه: ${subcategoryId}`, "ساعت کار: ۹ تا ۱۸", "ایتا: @fresh",
      "روش فروش: عمده و خرده‌فروشی", "روش ارسال: پیک شهری، پست", "روش پرداخت: درگاه آنلاین", "حذف عکس فعلی درخواست شده است.",
    ]) expect(card.text).toContain(detail);
    expect(createSignedUrl).not.toHaveBeenCalled();
  });

  it("opens the pending-edit queue with a link back to registrations", async () => {
    const range = vi.fn().mockResolvedValue({ data: [pendingEdit], error: null });
    const query = { select: () => query, eq: () => query, order: () => query, range };
    from.mockReturnValue(query);
    await handleTelegramUpdate(config, message("/edits"));
    expect(range).toHaveBeenCalledWith(0, 3);
    const [card, navigation] = methods("sendMessage");
    expect(card.reply_markup.inline_keyboard[0][0].callback_data).toBe(`edit:a:${businessId}:7`);
    expect(navigation.reply_markup.inline_keyboard[0][0].callback_data).toBe("menu:pending:1");
  });

  it("routes edit approvals and rejects to the edit RPC with delivery through the outbox", async () => {
    rpc.mockResolvedValueOnce({ data: "approved", error: null })
      .mockResolvedValueOnce({ data: "rejected", error: null }).mockResolvedValueOnce({ data: "already_rejected", error: null });
    from.mockImplementation((table: string) => databaseRow(table === "telegram_account_links" ? { chat_id: 1876543 } : {
      owner_id: ownerId, businesses: { name: "کسب‌وکار" }, rejection_reason: EDIT_REJECTION_NOTE,
    }));
    await handleTelegramUpdate(config, button(`edit:a:${businessId}:7`, 20));
    expect(rpc).not.toHaveBeenCalled();
    await handleTelegramUpdate(config, button(`edit:a:${businessId}:7`, administrator, "private",
      `ویرایش\nشمارهٔ خصوصی بررسی: ${reviewPhone}`));
    expect(rpc).toHaveBeenNthCalledWith(1, "review_business_edit", {
      p_business_id: businessId, p_version: 7, p_status: "approved", p_rejection_reason: null,
    });
    expect(methods("editMessageText")[0].text).not.toContain(reviewPhone);
    await handleTelegramUpdate(config, button(`edit:r:${businessId}:8`));
    await handleTelegramUpdate(config, button(`edit:r:${businessId}:8`));
    expect(rpc).toHaveBeenNthCalledWith(2, "review_business_edit", {
      p_business_id: businessId, p_version: 8, p_status: "rejected", p_rejection_reason: EDIT_REJECTION_NOTE,
    });
    expect(methods("sendMessage")).toHaveLength(0);
    expect(await deliverTelegramOutbox({ kind: "edit-rejected", entity_id: businessId, version: 8 })).toBe("sent");
    const [notice] = methods("sendMessage");
    expect(methods("sendMessage")).toHaveLength(1);
    expect(notice.chat_id).toBe("1876543");
    expect(notice.text).toContain(EDIT_REJECTION_NOTE);
  });

  it("retires an old edit card when the request is no longer in the queue", async () => {
    rpc.mockResolvedValue({ data: "missing", error: null });
    await handleTelegramUpdate(config, button(`edit:a:${businessId}:7`));
    expect(methods("answerCallbackQuery")[0].text).toBe("این درخواست دیگر در صف بررسی نیست.");
    expect(methods("editMessageText")[0].reply_markup.inline_keyboard).toEqual([]);
    expect(methods("sendMessage")).toHaveLength(0);
  });
});

describe("Telegram commercial review and outbox", () => {
  const requestId = "56565656-5656-4565-8656-565656565656";
  const pin = {
    id: requestId, business_id: businessId, owner_id: ownerId, business_name: "فروشگاه آزمایشی",
    amount_toman: 350000, transaction_reference: "TEST12345678", recipient_card: "1111222233334444",
    recipient_name: "گیرندهٔ آزمایشی", active_until: new Date(Date.now() + 30 * 86400_000).toISOString(),
  };
  const image = new Uint8Array(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jX+UAAAAASUVORK5CYII=", "base64"));
  const receipt = {
    ...pin,
    transaction_reference: null,
    receipt_mime: "image/png", receipt_sha256: createHash("sha256").update(image).digest("hex"), receipt_bytes: image.length,
    receipt_path: `${ownerId}/${requestId}/7e56b451-055c-4c0c-ad62-9aa3cabca590.png`,
  };
  const pending = { kind: "pin-pending", entity_id: requestId, version: 1 };

  function multipart(method: string) {
    const options = outbound.mock.calls.find(([url]) => String(url).endsWith(`/${method}`))?.[1];
    expect(options?.headers).toBeUndefined();
    expect(options?.body).toBeInstanceOf(FormData);
    return options.body as FormData;
  }

  it("shows pin proof only in a protected admin card and activates only through the service decision", async () => {
    from.mockImplementation((table: string) => databaseRow(table === "telegram_account_links" ? { chat_id: 1854400 } : pin));
    rpc.mockResolvedValue({ data: "approved", error: null });
    expect(await deliverTelegramOutbox({ kind: "pin-pending", entity_id: requestId, version: 2 })).toBe("skip");
    expect(await deliverTelegramOutbox({ kind: "pin-pending", entity_id: requestId, version: 1 })).toBe("sent");
    const [card] = methods("sendMessage");
    expect(card.chat_id).toBe(config.adminId);
    expect(card.protect_content).toBe(true);
    expect(card.text).toContain(pin.transaction_reference);
    expect(card.text).toContain("گردش واقعی کارت مقصد");
    expect(card.text).not.toContain(pin.recipient_card);
    expect(card.reply_markup.inline_keyboard[0][0].callback_data).toBe(`pin:a:${requestId}`);
    await handleTelegramUpdate(config, button(`pin:a:${requestId}`, 20));
    await handleTelegramUpdate(config, button(`pin:r:${requestId}`, administrator, "group"));
    expect(rpc).not.toHaveBeenCalled();
    await handleTelegramUpdate(config, button(`pin:a:${requestId}`));
    expect(rpc).toHaveBeenCalledWith("review_business_pin", {
      p_order_id: requestId, p_status: "approved", p_rejection_reason: null,
    });
    expect(methods("editMessageText")[0].text).not.toContain(pin.transaction_reference);
    expect(methods("sendMessage")).toHaveLength(1);
    expect(await deliverTelegramOutbox({ kind: "pin-approved", entity_id: requestId, version: 1 })).toBe("sent");
    const [, notice] = methods("sendMessage");
    expect(notice.chat_id).toBe("1854400");
    expect(notice.text).toContain("پین تا");
    expect(notice.text).not.toContain(pin.transaction_reference);
  });

  it("uploads verified receipt bytes as a protected native Telegram photo and edits the caption on a decision", async () => {
    from.mockReturnValue(databaseRow(receipt));
    download.mockResolvedValue({ data: new Blob([image], { type: "image/png" }), error: null });
    expect(await deliverTelegramOutbox(pending)).toBe("sent");
    expect(storageBucket).toHaveBeenCalledWith("business-pin-receipts");
    expect(download).toHaveBeenCalledWith(receipt.receipt_path);
    expect(createSignedUrl).not.toHaveBeenCalled();
    const upload = multipart("sendPhoto");
    const photo = upload.get("photo");
    expect(photo).toBeInstanceOf(Blob);
    expect((photo as Blob).type).toBe("image/png");
    expect(new Uint8Array(await (photo as Blob).arrayBuffer())).toEqual(image);
    expect(upload.get("chat_id")).toBe(config.adminId);
    expect(upload.get("caption")).toContain(requestId);
    expect(upload.get("caption")).toContain(new Intl.NumberFormat("fa-IR").format(pin.amount_toman));
    expect(upload.get("caption")).not.toContain(receipt.receipt_path);
    expect(upload.get("protect_content")).toBe("true");
    expect(JSON.parse(String(upload.get("reply_markup"))).inline_keyboard[0].map((item: { callback_data: string }) => item.callback_data))
      .toEqual([`pin:a:${requestId}`, `pin:r:${requestId}`]);

    const callback = button(`pin:r:${requestId}`).callback_query;
    rpc.mockResolvedValue({ data: "already_rejected", error: null });
    await handleTelegramUpdate(config, { callback_query: { ...callback, message: { ...callback.message, photo: [{}] } } });
    expect(methods("editMessageText")).toHaveLength(0);
    const [closed] = methods("editMessageCaption");
    expect(closed.caption).toBe("این واریز قبلاً رد شده.");
    expect(closed.reply_markup.inline_keyboard).toEqual([]);
  });

  it("renders private online-shop proof and calls the atomic versioned approve or correct operation", async () => {
    const shop = { ...receipt, amount_toman: 180003, listing_version: 4, city_id: "mashhad", businesses: { instagram: "@shop" } };
    from.mockReturnValue(databaseRow(shop));
    download.mockResolvedValue({ data: new Blob([image], { type: "image/png" }), error: null });
    expect(await deliverTelegramOutbox({ kind: "online-payment-pending", entity_id: requestId, version: 4 })).toBe("sent");
    expect(storageBucket).toHaveBeenCalledWith("online-listing-receipts");
    expect(download).toHaveBeenCalledWith(shop.receipt_path);
    const upload = multipart("sendPhoto");
    expect(upload.get("chat_id")).toBe(config.adminId);
    expect(upload.get("protect_content")).toBe("true");
    expect(upload.get("caption")).toContain("مشهد");
    expect(upload.get("caption")).toContain("https://instagram.com/shop");
    expect(upload.get("caption")).toContain(`مبلغ دقیق: ${new Intl.NumberFormat("fa-IR").format(shop.amount_toman)}`);
    const keyboard = JSON.parse(String(upload.get("reply_markup"))).inline_keyboard;
    expect(keyboard.flat().map((item: { callback_data: string }) => item.callback_data))
      .toEqual([`shopfee:a:${requestId}:4`, `shopfee:r:${requestId}:4`, `shopfee:c:${requestId}:4`]);
    await handleTelegramUpdate(config, button(`shopfee:a:${requestId}:4`, 20));
    expect(rpc).not.toHaveBeenCalled();
    const approval = button(`shopfee:a:${requestId}:4`).callback_query;
    rpc.mockResolvedValueOnce({ data: "approved", error: null }).mockResolvedValueOnce({ data: "changes_requested", error: null });
    await handleTelegramUpdate(config, { callback_query: { ...approval, message: { ...approval.message, photo: [{}] } } });
    expect(rpc).toHaveBeenCalledWith("review_online_listing_payment", {
      p_order_id: requestId, p_version: 4, p_status: "approved", p_rejection_reason: null,
    });
    expect(methods("editMessageCaption")[0].caption).toContain("فروشگاه انتشار یافت");
    await handleTelegramUpdate(config, button(`shopfee:c:${requestId}:4`));
    expect(rpc).toHaveBeenLastCalledWith("review_online_listing_payment", {
      p_order_id: requestId, p_version: 4, p_status: "changes_requested", p_rejection_reason: expect.stringContaining("فیش تأییدشده"),
    });
    expect(await deliverTelegramOutbox({ kind: "online-payment-approved", entity_id: requestId, version: 4 })).toBe("skip");
    expect(methods("sendMessage")).toHaveLength(0);
  });

  it("notifies the linked owner to correct the shop without requesting a second transfer", async () => {
    from.mockImplementation((table: string) => databaseRow(table === "telegram_account_links" ? { chat_id: 1854400 } : receipt));
    expect(await deliverTelegramOutbox({ kind: "online-payment-changes_requested", entity_id: requestId, version: 4 })).toBe("sent");
    const [notice] = methods("sendMessage");
    expect(notice.chat_id).toBe("1854400");
    expect(notice.text).toContain("فیش تأییدشده");
    expect(notice.text).not.toContain(receipt.receipt_path);
  });

  it("retries missing or mismatched storage and prevents cross-order or oversize delivery", async () => {
    from.mockReturnValue(databaseRow({ ...receipt, receipt_bytes: 3 * 1024 * 1024 + 1 }));
    expect(await deliverTelegramOutbox(pending)).toBe("retry");
    from.mockReturnValue(databaseRow({ ...receipt, receipt_path: receipt.receipt_path.replace(requestId, businessId) }));
    expect(await deliverTelegramOutbox(pending)).toBe("retry");
    expect(download).not.toHaveBeenCalled();
    from.mockReturnValue(databaseRow(receipt));
    download.mockResolvedValueOnce({ data: null, error: { message: "unavailable" } });
    expect(await deliverTelegramOutbox(pending)).toBe("retry");
    const tampered = Uint8Array.from(image);
    tampered[tampered.length - 1] ^= 1;
    download.mockResolvedValueOnce({ data: new Blob([tampered], { type: "image/png" }), error: null });
    expect(await deliverTelegramOutbox(pending)).toBe("retry");
    expect(outbound).not.toHaveBeenCalled();
  });

  it("falls back to a protected receipt document only when Telegram rejects the photo", async () => {
    from.mockReturnValue(databaseRow(receipt));
    download.mockResolvedValue({ data: new Blob([image], { type: "image/png" }), error: null });
    outbound.mockResolvedValueOnce(Response.json({ ok: false }, { status: 400 }));
    expect(await deliverTelegramOutbox(pending)).toBe("sent");
    const original = multipart("sendPhoto");
    const fallback = multipart("sendDocument");
    expect(original.get("photo")).toBeInstanceOf(Blob);
    expect(fallback.get("document")).toBeInstanceOf(Blob);
    expect(fallback.get("protect_content")).toBe("true");
    expect(fallback.get("reply_markup")).toBe(original.get("reply_markup"));
    expect(methods("sendMessage")).toHaveLength(0);

    const callback = button(`pin:a:${requestId}`).callback_query;
    rpc.mockResolvedValue({ data: "approved", error: null });
    await handleTelegramUpdate(config, { callback_query: { ...callback, message: { ...callback.message, document: {} } } });
    expect(methods("editMessageCaption")[0].caption).toBe("واریز تأیید و پین فعال شد.");
  });

  it("reports failed receipt cards in the pin queue without exposing review buttons for them", async () => {
    const legacy = { ...pin, id: businessId };
    const page = [receipt, legacy];
    const query = { ...databaseRow(null), order: () => query, range: async () => ({ data: page, error: null }) };
    from.mockReturnValue(query);
    download.mockResolvedValue({ data: null, error: { message: "unavailable" } });
    await handleTelegramUpdate(config, message("/pins"));
    const [available, summary] = methods("sendMessage");
    expect(methods("sendMessage")).toHaveLength(2);
    expect(available.reply_markup.inline_keyboard[0][0].callback_data).toBe(`pin:a:${businessId}`);
    expect(summary.text).toContain("ارسال کارت ۱ درخواست پین انجام نشد");
    expect(summary.text).toContain("این درخواست‌ها در صف بررسی می‌مانند");
    expect(summary.reply_markup).toBeUndefined();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("queues consultation contacts in private and strips phone and notes from the result notices", async () => {
    const consultation = {
      id: requestId, owner_id: ownerId, business_name: "فروشگاه آزمایشی", contact_name: "آزمایشگر",
      contact_phone: reviewPhone, package_name: "پکیج آزمایشی", notes: "یادداشت خصوصی",
    };
    const range = vi.fn().mockResolvedValue({ data: [consultation], error: null });
    const query = { ...databaseRow(consultation), order: () => query, range };
    from.mockImplementation((table: string) => table === "telegram_account_links" ? databaseRow({ chat_id: 1854400 }) : query);
    await handleTelegramUpdate(config, message("/go2viral", 20));
    expect(from).not.toHaveBeenCalled();
    await handleTelegramUpdate(config, message("/go2viral"));
    expect(range).toHaveBeenCalledWith(0, 3);
    const [card] = methods("sendMessage");
    expect(card.chat_id).toBe(config.adminId);
    expect(card.text).toContain(reviewPhone);
    expect(card.protect_content).toBe(true);
    expect(card.reply_markup.inline_keyboard[0][0].callback_data).toBe(`viral:a:${requestId}`);
    rpc.mockResolvedValue({ data: true, error: null });
    await handleTelegramUpdate(config, button(`viral:a:${requestId}`));
    expect(rpc).toHaveBeenCalledWith("resolve_go2viral_consultation", { p_request_id: requestId, p_status: "contacted" });
    expect(methods("editMessageText")[0].text).not.toContain(reviewPhone);
    expect(await deliverTelegramOutbox({ kind: "go2viral-contacted", entity_id: requestId, version: 1 })).toBe("sent");
    const notice = methods("sendMessage").at(-1);
    expect(notice.chat_id).toBe("1854400");
    expect(notice.text).not.toMatch(/09120000000|یادداشت خصوصی/);
  });

  it("sends approval links and honors missing, blocked and temporarily unavailable Telegram contacts", async () => {
    const approved = { name: "فروشگاه نمونه", business_reviews: { owner_id: ownerId, version: 3 } };
    from.mockImplementation((table: string) => databaseRow(table === "telegram_account_links" ? null : approved));
    const event = { kind: "registration-approved", entity_id: businessId, version: 3 };
    expect(await deliverTelegramOutbox(event)).toBe("skip");
    expect(methods("sendMessage")).toHaveLength(0);
    from.mockImplementation((table: string) => databaseRow(table === "telegram_account_links" ? { chat_id: 1854400 } : approved));
    outbound.mockResolvedValueOnce(Response.json({ ok: false }, { status: 403 }));
    expect(await deliverTelegramOutbox(event)).toBe("skip");
    outbound.mockRejectedValueOnce(new Error("temporary"));
    expect(await deliverTelegramOutbox(event)).toBe("retry");
    expect(await deliverTelegramOutbox(event)).toBe("sent");
    expect(methods("sendMessage").at(-1).text).toContain(`/business/${businessId}`);
  });
});

describe("Telegram management keyboard", () => {
  it("opens only for the configured admin in a private chat", async () => {
    await handleTelegramUpdate(config, message("/start"));
    await handleTelegramUpdate(config, message("/start", 3001));
    await handleTelegramUpdate(config, message("/pending", administrator, "group"));
    const [adminReply, memberReply] = methods("sendMessage");
    expect(methods("sendMessage")).toHaveLength(2);
    expect(adminReply.protect_content).toBe(true);
    expect(adminReply.reply_markup.keyboard.flat().map((key: { text: string }) => key.text))
      .toEqual(["در انتظار بررسی", "ویرایش‌های در انتظار بررسی", "گو تو وایرال", "درخواست‌های پین", "فیش فروشگاه‌های آنلاین", "منتشرشده‌ها", "ردشده‌ها", "کسب‌وکارهای حذف‌شده", "حساب‌ها", "حساب‌های حذف‌شده", "آمار", "منوی مدیریت"]);
    expect(memberReply.reply_markup).toBeUndefined();
    expect(from).not.toHaveBeenCalled();
  });

  it("shows a bounded public-listing page without pulling private contact data", async () => {
    const data = Array.from({ length: 4 }, (_, i) => ({
      id: businessId, name: `listing-${i}`, business_type: "physical", city_id: "mashhad", business_reviews: { version: 4 },
    }));
    const range = vi.fn().mockResolvedValue({ data, error: null });
    const rows = { order: () => rows, range };
    const eq = vi.fn().mockReturnValue(rows);
    const select = vi.fn().mockReturnValue({ eq });
    from.mockReturnValue({ select });
    await handleTelegramUpdate(config, button("menu:published:2"));
    expect(range).toHaveBeenCalledWith(3, 6);
    expect(eq).toHaveBeenCalledWith("status", "approved");
    expect(select.mock.calls[0][0]).not.toContain("verification_phone");
    const cards = methods("sendMessage");
    expect(cards).toHaveLength(4);
    expect(cards[0].reply_markup.inline_keyboard[0][0].callback_data).toBe(`mod:ask:${businessId}:4`);
    expect(cards[3].reply_markup.inline_keyboard[0].map((button: { callback_data: string }) => button.callback_data))
      .toEqual(["menu:published:1", "menu:published:3"]);
    expect(readAdminCallback("menu:published:501")).toBeNull();
    expect(readAdminCallback("menu:__proto__:2")).toBeNull();
  });

  it("requires a second authorized confirmation to pause public visibility", async () => {
    await handleTelegramUpdate(config, button(`mod:ask:${businessId}:4`));
    const [confirmation] = methods("sendMessage");
    expect(confirmation.reply_markup.inline_keyboard[0][0].callback_data).toBe(`mod:pause:${businessId}:4`);
    expect(rpc).not.toHaveBeenCalled();
    await handleTelegramUpdate(config, button(`mod:pause:${businessId}:4`, 3001));
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: "stale", error: null });
    await handleTelegramUpdate(config, button(`mod:pause:${businessId}:4`));
    expect(rpc).toHaveBeenCalledWith("manage_business_review", {
      p_business_id: businessId, p_version: 4, p_action: "pause",
      p_rejection_reason: expect.stringContaining("نمایش عمومی"),
    });
    expect(from).not.toHaveBeenCalled();
  });

  it("requeues only the specified revision", async () => {
    rpc.mockResolvedValue({ data: "pending", error: null });
    from.mockReturnValue(databaseRow({
      id: businessId, name: "فروشگاه نمونه", business_type: "physical",
      business_reviews: { owner_id: ownerId, version: 6, verification_phone: reviewPhone },
    }));
    await handleTelegramUpdate(config, button(`mod:redo:${businessId}:5`));
    expect(rpc).toHaveBeenCalledWith("manage_business_review", {
      p_business_id: businessId, p_version: 5, p_action: "requeue", p_rejection_reason: null,
    });
    expect(methods("sendMessage")).toHaveLength(0);
    expect(await deliverTelegramOutbox({ kind: "registration-pending", entity_id: businessId, version: 5 })).toBe("skip");
    expect(await deliverTelegramOutbox({ kind: "registration-pending", entity_id: businessId, version: 6 })).toBe("sent");
    expect(methods("sendMessage")[0].reply_markup.inline_keyboard[0][0].callback_data)
      .toBe(`review:a:${businessId}:6`);
  });

  it("masks member email addresses and identifies Telegram sign-ins by app metadata", async () => {
    listUsers.mockResolvedValue({ data: { users: [
      { id: businessId, email: "person@example.com", created_at: "2026-11-20", app_metadata: {} },
      { id: businessId, email: "member-nonce@account.beeroon.invalid", created_at: "2026-11-21", app_metadata: { beeroon_login: "telegram" } },
    ], nextPage: null, lastPage: 1 }, error: null });
    await handleTelegramUpdate(config, message("/accounts"));
    const [accounts] = methods("sendMessage");
    expect(accounts.text).not.toMatch(/person|example\.com|member-nonce|account\.beeroon/);
    expect(accounts.text).toContain("p•••@•••");
    expect(accounts.text).toContain("ورود با تلگرام");
    expect(accounts.protect_content).toBe(true);
    expect(listUsers).toHaveBeenCalledTimes(1);
    expect(listUsers).toHaveBeenCalledWith({ page: 1, perPage: 6 });
  });

  it("asks for explicit confirmation before blocking or restoring later sign-ins", async () => {
    from.mockReturnValue(databaseRow(null));
    getUserById.mockResolvedValue({ data: { user: { id: businessId, app_metadata: {} } }, error: null });
    updateUserById.mockResolvedValue({ error: null });
    await handleTelegramUpdate(config, button(`acct:ask:b:${businessId}`));
    const [confirmation] = methods("sendMessage");
    expect(confirmation.reply_markup.inline_keyboard[0].map((item: { callback_data: string }) => item.callback_data))
      .toEqual([`acct:do:b:${businessId}`, "mod:cancel"]);
    expect(updateUserById).not.toHaveBeenCalled();
    await handleTelegramUpdate(config, button(`acct:do:b:${businessId}`));
    expect(updateUserById).toHaveBeenCalledWith(businessId, { ban_duration: "87600h" });
    getUserById.mockResolvedValue({ data: { user: {
      id: businessId, app_metadata: {}, banned_until: "2200-01-01T00:00:00Z",
    } }, error: null });
    await handleTelegramUpdate(config, button(`acct:do:u:${businessId}`));
    expect(updateUserById).toHaveBeenLastCalledWith(businessId, { ban_duration: "none" });
  });

  it("protects web admins and the configured bot owner's accounts", async () => {
    from.mockReturnValue(databaseRow(null));
    getUserById.mockResolvedValue({ data: { user: { id: businessId, app_metadata: { role: "admin" } } }, error: null });
    await handleTelegramUpdate(config, button(`acct:do:b:${businessId}`));
    getUserById.mockResolvedValue({ data: { user: { id: businessId, app_metadata: {} } }, error: null });
    from.mockImplementation((table) => databaseRow(table === "telegram_account_links" ? { user_id: businessId } : null));
    await handleTelegramUpdate(config, button(`acct:do:b:${businessId}`));
    expect(updateUserById).not.toHaveBeenCalled();
    expect(methods("answerCallbackQuery").map((response) => response.text))
      .toEqual(["تغییر ورود حساب مدیر مجاز نیست.", "تغییر ورود حساب مدیر مجاز نیست."]);
  });
});
