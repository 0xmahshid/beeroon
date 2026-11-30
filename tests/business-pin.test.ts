import { describe, expect, it } from "vitest";
import { normalizeBusinessPinCard } from "../lib/business-pins";

describe("business pin checkout card", () => {
  it("validates the frozen transfer card as an exact 16-digit string", () => {
    expect(normalizeBusinessPinCard("۰۱۲۳-۴۵۶۷ ۸۹۰۱ ۲۳۴۵")).toBe("0123456789012345");
    expect(normalizeBusinessPinCard("1234.5678.9012.3456")).toBeNull();
    expect(normalizeBusinessPinCard("0".repeat(17))).toBeNull();
  });
});
