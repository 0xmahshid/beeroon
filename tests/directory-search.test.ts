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
