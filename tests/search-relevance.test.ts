import { describe, expect, it } from "vitest";
import { matchBusinessSearch, prepareBusinessSearch, relatedSearchCategories } from "../lib/search-intent";
import { seedCategories, seedSubcategories } from "../lib/seed";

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

  it("ranks a single declared offering above a related category without combining separate products", () => {
    const search = prepareBusinessSearch("شلوار اسب‌سواری بچگانه");
    const sportShop = { name: "فروشگاه میدان", subcategory: { slug: "sports-store", name: "لوازم ورزشی" } };
    expect(matchBusinessSearch(search, sportShop)).toBeNull();
    expect(matchBusinessSearch(search, { ...sportShop, offerings: ["شلوار سوارکاری بزرگسال", "پیراهن بچه"] })).toBeNull();
    expect(matchBusinessSearch(search, { ...sportShop, offerings: ["بریچ کودک"] }))
      .toEqual({ tier: 6, offering: "بریچ کودک" });
    expect(matchBusinessSearch(search, { name: "باشگاه اسب‌سواری", subcategory: { slug: "equestrian", name: "سوارکاری" } })).toBeNull();
  });

  it("honors a numeric size in a product query and ignores the selected city as a product word", () => {
    const search = prepareBusinessSearch("لباس کودک سایز ۴ در مشهد");
    const wrongSize = { ...junior, locality: "مشهد", offerings: ["لباس بچگانه سایز ۲"] };
    expect(matchBusinessSearch(search, wrongSize)).toBeNull();
    expect(matchBusinessSearch(search, { ...wrongSize, offerings: ["لباس بچگانه سایز 4"] })?.offering).toBe("لباس بچگانه سایز 4");
  });

  it("does not substitute a boys' product or the entire clothing category for a girls' item", () => {
    const search = prepareBusinessSearch("پیراهن بچگانه دخترانه");
    expect(matchBusinessSearch(search, { ...junior, offerings: ["پیراهن بچگانه پسرانه"] })).toBeNull();
    expect(matchBusinessSearch(search, { ...junior, offerings: ["پیراهن کودک دخترانه"] })?.offering).toBe("پیراهن کودک دخترانه");
  });

  it("suggests sports equipment and clothing categories for breeches, not equestrian classes", () => {
    const fallback = relatedSearchCategories("شلوار اسب سواری", seedCategories, seedSubcategories);
    expect(fallback.map(({ specialty }) => specialty)).toContain("sports-store");
    expect(fallback.map(({ specialty }) => specialty)).toContain("sportswear");
    expect(fallback.map(({ specialty }) => specialty)).not.toContain("equestrian");
  });

  it("offers the actual children's clothing taxonomy for the Mashhad query and no guess for nonsense", () => {
    expect(relatedSearchCategories("لباس بچگونه در مشهد", seedCategories, seedSubcategories))
      .toEqual([{ name: "لباس کودک", category: "fashion", specialty: "kids-clothing" }]);
    expect(relatedSearchCategories("نخخسفث88", seedCategories, seedSubcategories)).toEqual([]);
  });
});
