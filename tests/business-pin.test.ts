import { describe, expect, it } from "vitest";
import { normalizeBusinessPinCard, normalizeBusinessPinReference } from "../lib/business-pins";

describe("business pin checkout references", () => {
  it("uses the same reference for formatted, Persian, Arabic and Latin copies", () => {
    expect(normalizeBusinessPinReference(" a-bC ۱۲۳۴۵ ")).toBe("ABC12345");
    expect(normalizeBusinessPinReference("abc١٢٣٤٥")).toBe("ABC12345");
    expect(normalizeBusinessPinReference("٠٠٠١٢٣")).toBe("000123");
    expect(normalizeBusinessPinReference("ABC!123")).toBeNull();
    expect(normalizeBusinessPinReference("1".repeat(41))).toBeNull();
  });

  it("validates the frozen transfer card as an exact 16-digit string", () => {
    expect(normalizeBusinessPinCard("۰۱۲۳-۴۵۶۷ ۸۹۰۱ ۲۳۴۵")).toBe("0123456789012345");
    expect(normalizeBusinessPinCard("1234.5678.9012.3456")).toBeNull();
    expect(normalizeBusinessPinCard("0".repeat(17))).toBeNull();
  });
});
