import { describe, expect, it } from "vitest";
import { validateRegistration, websiteLink } from "../lib/registration";

const ids = {
  category: "67f2b80f-e14c-4c8f-a656-a4c801961f81",
  request: "ed44a765-d043-4afd-bdb7-5562dd03bb0a",
};
const business = {
  name: "آزمون ثبت بیرون", city_id: "mashhad",
  category_id: ids.category, phone: "۰۵۱ ۳۸۴۰۰۰۰۰",
  address: "مشهد، احمدآباد",
};

describe("business registration", () => {
  it("normalizes local phone numbers and accepts physical businesses with a street address", () => {
    const input = validateRegistration({ business, requestId: ids.request });
    expect(input?.business.phone).toBe("05138400000");
    expect(validateRegistration({ business: { ...business, address: "" }, requestId: ids.request })).toBeNull();
  });

  it("preserves an explicit phone privacy choice and rejects ambiguous values", () => {
    const input = (show_phone: unknown) => validateRegistration({ business: { ...business, show_phone }, requestId: ids.request });
    expect(input(false)?.business.show_phone).toBe(false);
    expect(input(true)?.business.show_phone).toBe(true);
    expect(input("false")).toBeNull();
  });

  it("requires an order channel and valid shipping and payment selections for online shops", () => {
    const shop = {
      sales_type: "retail", shipping_area: "ایران", specialty_category: "شمع دست‌ساز",
      shipping_methods: ["post"], payment_methods: ["gateway", "gateway"],
    };
    expect(validateRegistration({ business, shop, requestId: ids.request })).toBeNull();
    const input = validateRegistration({
      business: { ...business, address: "", website_url: "example.ir" }, shop, requestId: ids.request,
    });
    expect(input?.business.website_url).toBe("https://example.ir/");
    expect(input?.shop?.payment_methods).toEqual(["gateway"]);
    expect(validateRegistration({
      business: { ...business, website_url: "example.ir" }, shop: { ...shop, shipping_methods: ["unknown"] }, requestId: ids.request,
    })).toBeNull();
  });

  it("rejects executable URLs and preserves only supported social fields", () => {
    expect(websiteLink("javascript:alert(1)")).toBeNull();
    expect(websiteLink("https://name:secret@example.ir")).toBeNull();
    const input = validateRegistration({
      business: { ...business, social_links: { telegram: "@beeroon", unsafe: "https://example.ir" } }, requestId: ids.request,
    });
    expect(input?.business.social_links).toEqual({ telegram: "@beeroon" });
  });
});
