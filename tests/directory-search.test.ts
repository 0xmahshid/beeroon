import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
});
afterEach(() => { vi.unstubAllEnvs(); });

describe("local directory search", () => {
  it("keeps matched intent phrases out of unrelated business records", async () => {
    const { getBusinesses } = await import("../lib/data");
    const results = await getBusinesses({ citySlug: "mashhad", query: "کافه" });
    expect(results.map(({ id }) => id)).toEqual(["b2"]);
  });

  it("keeps specialties scoped to their parent category", async () => {
    const { getBusinesses } = await import("../lib/data");
    const invalidCombination = await getBusinesses({ citySlug: "mashhad", categorySlug: "sport", subcategorySlug: "cafe" });
    const matchingCombination = await getBusinesses({ citySlug: "mashhad", categorySlug: "food", subcategorySlug: "cafe" });
    expect(invalidCombination).toEqual([]);
    expect(matchingCombination.map(({ id }) => id)).toEqual(["b2"]);
  });
});

describe("location and quality ranking", () => {
  it("orders equally relevant children's shops by distance and preserves the chosen city", async () => {
    vi.doMock("../lib/seed", async (load) => {
      const original = await load<typeof import("../lib/seed")>();
      const fashion = original.seedCategories.find((category) => category.slug === "fashion")!;
      const kids = original.seedSubcategories.find((category) => category.slug === "kids-clothing")!;
      const adults = original.seedSubcategories.find((category) => category.slug === "womens-clothing")!;
      const sample = {
        ...original.seedBusinesses[0],
        category_id: fashion.id,
        subcategory_id: kids.id,
        neighborhood_slug: "ahmadabad",
      };
      return {
        ...original,
        seedBusinesses: [
          { ...sample, id: "far", name: "مغازه ارغوان", lat: 36.312, lng: 59.6042, hours: "۲۴ ساعته" },
          { ...sample, id: "closest-adults", name: "پوشاک مهتاب", subcategory_id: adults.id, lat: 36.2975, lng: 59.6042 },
          { ...sample, id: "near", name: "کوچولو", lat: 36.298, lng: 59.6042, hours: "تعطیل" },
          { ...sample, id: "other-city", name: "آبی", offerings: ["لباس کودک"], city_id: "tehran", lat: 35.7577, lng: 51.4101 },
        ],
      };
    });
    try {
      const { getBusinesses } = await import("../lib/data");
      const options = { citySlug: "mashhad", neighborhoodSlug: "ahmadabad", query: "لباس بچگونه" };
      const results = await getBusinesses(options);
      expect(results.map(({ id }) => id)).toEqual(["near", "far"]);
      expect(results[0].distanceKm).toBeLessThan(results[1].distanceKm!);
      const onlyOpen = await getBusinesses({ ...options, filters: { openNow: true }, sortMode: "distance" });
      expect(onlyOpen.map(({ id }) => id)).toEqual(["far"]);
      const otherCity = await getBusinesses({ citySlug: "tehran", query: "لباس بچگونه" });
      expect(otherCity.map(({ id, matchedOffering }) => ({ id, matchedOffering })))
        .toEqual([{ id: "other-city", matchedOffering: "لباس کودک" }]);
    } finally {
      vi.doUnmock("../lib/seed");
    }
  });
});

describe("online shop directory", () => {
  it("keeps listings in their chosen city and mode, and pins only matching products", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-30T12:00Z"));
    vi.doMock("../lib/seed", async (load) => {
      const original = await load<typeof import("../lib/seed")>();
      const online = original.seedCategories.find(({ slug }) => slug === "online-shops")!;
      const clothing = original.seedSubcategories.find(({ slug }) => slug === "online-fashion")!;
      const makeup = original.seedSubcategories.find(({ slug }) => slug === "online-cosmetics")!;
      const base = {
        ...original.seedBusinesses[0],
        category_id: online.id,
        subcategory_id: clothing.id,
        business_type: "online_shop",
        city_id: "mashhad",
        name: "بوتیک",
      } as const;
      const futurePin = { pinned_until: "2026-12-01T12:00Z" };
      const legacy = {
        business_id: "legacy", specialty_category: "لباس بچه", sales_type: "retail", shipping_area: "مشهد",
        website_url: null, shipping_methods: [], payment_methods: [], created_at: "", updated_at: "",
      } as const;
      return {
        ...original,
        seedBusinesses: [
          { ...base, id: "structured", offerings: ["لباس زنانه"] },
          { ...base, id: "legacy", subcategory_id: null, online_shop_details: { ...legacy, specialty_category: "پوشاک زنانه" } },
          { ...base, id: "legacy-kids", subcategory_id: null, online_shop_details: legacy },
          { ...base, id: "active-pin", ...futurePin },
          { ...base, id: "incorrect-category", subcategory_id: makeup.id, offerings: ["لباس زنانه"], ...futurePin },
          { ...base, id: "wrong-city", city_id: "tehran", ...futurePin },
          { ...base, id: "pending", status: "pending", ...futurePin },
          { ...base, id: "physical", business_type: "physical", offerings: ["لباس زنانه"], website_url: "https://example.test/" },
        ],
      };
    });

    try {
      const { getBusinesses } = await import("../lib/data");
      const online = { citySlug: "mashhad", businessType: "online_shop", promotePins: true } as const;
      const clothing = { ...online, categorySlug: "online-shops", subcategorySlug: "online-fashion" };
      const browse = await getBusinesses(online);
      expect(browse.map(({ id }) => id).sort()).toEqual(["active-pin", "incorrect-category", "legacy", "legacy-kids", "structured"]);
      expect(browse.some(({ promoted }) => promoted)).toBe(false);

      const filtered = await getBusinesses(clothing);
      expect(filtered[0]).toMatchObject({ id: "active-pin", promoted: true });
      expect(filtered.slice(1).map(({ id }) => id).sort()).toEqual(["legacy", "structured"]);
      const search = await getBusinesses({ ...clothing, query: "لباس زنانه" });
      expect(search.map(({ id }) => id)).toEqual(["structured", "legacy"]);
      expect(search.some(({ promoted }) => promoted)).toBe(false);

      const kids = await getBusinesses({ ...online, query: "لباس بچگانه" });
      expect(kids.map(({ id }) => id)).toEqual(["legacy-kids"]);
      const physical = await getBusinesses({ citySlug: "mashhad", businessType: "physical", query: "لباس زنانه", filters: { onlineOnly: true } });
      expect(physical.map(({ id }) => id)).toEqual(["physical"]);
    } finally {
      vi.useRealTimers();
      vi.doUnmock("../lib/seed");
    }
  });
});
