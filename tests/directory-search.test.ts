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
