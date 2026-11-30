import { describe, expect, it } from "vitest";
import { matchBusinessSearch, prepareBusinessSearch } from "../lib/search-intent";

const clothes = { name: "مد و پوشاک", slug: "fashion" };
const junior = {
  name: "خانهٔ رنگین",
  category: clothes,
  subcategory: { name: "لباس کودک", slug: "kids-clothing" },
};
const adult = {
  name: "پوشاک مهتاب",
  category: clothes,
  subcategory: { name: "پوشاک زنانه", slug: "womens-clothing" },
};

describe("Persian search relevance", () => {
  it.each([
    "لباس بچگانه",
    "لباس بچگونه",
    "پوشاك بچّه‌گانه",
    "لباس بچگنه",
    "یه مغازه لباس بچگونه",
    "لباس نوزاد",
  ])("matches the children's clothing specialty for %s", (query) => {
    const search = prepareBusinessSearch(query);
    expect(matchBusinessSearch(search, junior)?.intent?.name).toBe("لباس بچگانه");
    expect(matchBusinessSearch(search, adult)).toBeNull();
    expect(matchBusinessSearch(search, { name: "مهد کودک" })).toBeNull();
  });

  it("uses listing terms to recognize a relevant shop with a generic category", () => {
    const search = prepareBusinessSearch("لباس بچگانه");
    expect(matchBusinessSearch(search, { name: "ارغوان", summary: "فروش پوشاک بچگانه و نوزاد" })?.tier).toBe(3);
    expect(matchBusinessSearch(search, { name: "ارغوان", summary: "تعمیر لباسشویی" })).toBeNull();
  });

  it("honors qualifiers after a recognized category and ranks exact business names first", () => {
    const search = prepareBusinessSearch("کافه نِمور");
    const cafe = { name: "کافه", slug: "cafe" };
    expect(matchBusinessSearch(search, { name: "کافه نمور", subcategory: cafe })?.tier).toBe(5);
    expect(matchBusinessSearch(search, { name: "کافه دیدار", subcategory: cafe })).toBeNull();
    expect(matchBusinessSearch(prepareBusinessSearch("لباس بچگانه نارنجی"), junior)).toBeNull();
  });

  it("accepts joined, half-space and spoken forms without mapping a specialty to its whole category", () => {
    const food = { name: "غذا و نوشیدنی", slug: "food" };
    const fastFood = { name: "نارنج", category: food, subcategory: { name: "فست‌فود", slug: "fast-food" } };
    expect(matchBusinessSearch(prepareBusinessSearch("فستفود"), fastFood)?.tier).toBe(4);
    expect(matchBusinessSearch(prepareBusinessSearch("کافه"), fastFood)).toBeNull();
    const clinic = { name: "تابان", subcategory: { name: "دندان‌پزشکی", slug: "dentistry" } };
    expect(matchBusinessSearch(prepareBusinessSearch("دندون پزشک"), clinic)?.tier).toBe(4);
  });

  it("only considers a one-edit typo in fallback and rejects a fuzzy guess for a short lone word", () => {
    const flowerShop = { name: "رز", subcategory: { name: "گل‌فروشی", slug: "flower-shop" } };
    const typo = prepareBusinessSearch("گلفرشوی");
    expect(matchBusinessSearch(typo, flowerShop)).toBeNull();
    expect(matchBusinessSearch(typo, flowerShop, true)?.tier).toBe(1);
    expect(matchBusinessSearch(prepareBusinessSearch("سفر"), { name: "صفر" }, true)).toBeNull();
  });

  it("treats abbreviations and digit variants as equivalent without matching substrings", () => {
    expect(matchBusinessSearch(prepareBusinessSearch("عكاسی ١٢"), { name: "عکاسی ۱۲" })?.tier).toBe(5);
    expect(matchBusinessSearch(prepareBusinessSearch("لباس"), { name: "لباسشویی" })).toBeNull();
  });
});
