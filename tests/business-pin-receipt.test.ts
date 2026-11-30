import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { readPinReceipt } from "../lib/business-pin-receipt.server";
import { BUSINESS_PIN_RECEIPT_MAX_BYTES } from "../lib/business-pins";

const pixels = { width: 32, height: 24, channels: 3, background: "#224466" } as const;

function file(bytes: Buffer, name = "receipt.jpg") {
  return new File([Uint8Array.from(bytes)], name, { type: "image/jpeg" });
}

describe("Pin receipt image processing", () => {
  it.each(["jpeg", "png", "webp"] as const)("decodes the actual %s and makes a repeatable JPEG", async (format) => {
    const bytes = await sharp({ create: pixels }).toFormat(format).toBuffer();
    const upload = file(bytes);
    const first = await readPinReceipt(upload);
    const second = await readPinReceipt(upload);
    if ("error" in first || "error" in second) throw new Error("Valid receipt failed");
    expect(first.receipt.mimeType).toBe("image/jpeg");
    expect(first.receipt.bytes.equals(second.receipt.bytes)).toBe(true);
    await expect(sharp(first.receipt.bytes).metadata()).resolves.toMatchObject({ format: "jpeg", width: 32, height: 24 });
  });

  it("applies orientation and removes EXIF metadata", async () => {
    const input = await sharp({ create: pixels }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    expect((await sharp(input).metadata()).exif).toBeDefined();
    const result = await readPinReceipt(file(input));
    if ("error" in result) throw new Error("Valid receipt failed");
    const output = await sharp(result.receipt.bytes).metadata();
    expect(output).toMatchObject({ width: 24, height: 32 });
    expect(output.exif).toBeUndefined();
    expect(output.orientation).toBeUndefined();
  });

  it("rejects unsupported, falsely labeled, and truncated uploads", async () => {
    await expect(readPinReceipt(null)).resolves.toEqual({ error: "receipt-required" });
    await expect(readPinReceipt(file(Buffer.from("<svg/>")))).resolves.toEqual({ error: "receipt-format" });
    await expect(readPinReceipt(file(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]))))
      .resolves.toEqual({ error: "invalid-receipt" });
  });

  it("bounds upload bytes and the decoded dimensions", async () => {
    await expect(readPinReceipt(file(Buffer.alloc(BUSINESS_PIN_RECEIPT_MAX_BYTES + 1))))
      .resolves.toEqual({ error: "receipt-too-large" });
    const large = await sharp({ create: { ...pixels, width: 5050, height: 5050 } }).png().toBuffer();
    expect(large.length).toBeLessThan(BUSINESS_PIN_RECEIPT_MAX_BYTES);
    await expect(readPinReceipt(file(large))).resolves.toEqual({ error: "invalid-receipt" });
  });
});
