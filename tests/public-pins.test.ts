import { afterEach, describe, expect, it, vi } from "vitest";
import { promotePinnedBusinesses } from "../lib/ranking";
import { seedBusinesses } from "../lib/seed";
import type { Business } from "../lib/types";

const now = new Date("2026-11-30T12:00:00Z");
const future = "2026-11-30T13:00:00Z";
const expired = "2026-11-30T11:00:00Z";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.doUnmock("../lib/seed");
  vi.resetModules();
});

describe("public advertisement ordering", () => {
  it("only groups active approved pins first without disturbing either order", () => {
    const row = (id: string, fields: Partial<Business> = {}) => ({ ...seedBusinesses[0], id, ...fields });
    const listings = [
      row("organic"),
      row("pin-a", { pinned_until: future }),
      row("expired", { pinned_until: expired, promoted: true }),
      row("pending", { status: "pending", pinned_until: future }),
      row("pin-b", { pinned_until: future }),
      row("boundary", { pinned_until: now.toISOString() }),
      row("rejected", { status: "rejected", pinned_until: future }),
      row("invalid-date", { pinned_until: "next week" }),
    ];
    const order = promotePinnedBusinesses(listings, now.getTime());
    expect(order.map(({ id }) => id)).toEqual([
      "pin-a", "pin-b", "organic", "expired", "pending", "boundary", "rejected", "invalid-date",
    ]);
    expect(order.filter(({ promoted }) => promoted).map(({ id }) => id)).toEqual(["pin-a", "pin-b"]);
    expect(listings[1].promoted).toBeUndefined();
  });

  it("promotes only exact, local, approved and filtered search matches, expiring on the next request", async () => {
    vi.resetModules();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(now);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    vi.doMock("../lib/seed", async (load) => {
      const original = await load<typeof import("../lib/seed")>();
      const fashion = original.seedCategories.find((category) => category.slug === "fashion")!;
      const kids = original.seedSubcategories.find((category) => category.slug === "kids-clothing")!;
      const adults = original.seedSubcategories.find((category) => category.slug === "womens-clothing")!;
      const base = {
        ...original.seedBusinesses[0], category_id: fashion.id, subcategory_id: kids.id,
        neighborhood_slug: "ahmadabad", lat: 36.298, lng: 59.6042,
      };
      return {
        ...original,
        seedBusinesses: [
          { ...base, id: "ordinary", name: "کوچولو", offerings: ["لباس کودک"] },
          { ...base, id: "farther-pin", name: "ارغوان", lat: 36.32, pinned_until: future },
          { ...base, id: "near-pin", name: "برای بچه‌ها", lat: 36.31, pinned_until: future },
          { ...base, id: "expired", name: "مهتاب", pinned_until: expired },
          { ...base, id: "other-city", name: "بیرون شهر", city_id: "tehran", pinned_until: future },
          { ...base, id: "other-neighborhood", name: "محلهٔ دیگر", neighborhood_slug: "sajjad", pinned_until: future },
          { ...base, id: "wrong-specialty", name: "پوشاک زنانه", subcategory_id: adults.id, pinned_until: future },
          { ...base, id: "filtered", name: "بدون تماس", phone: null, pinned_until: future },
          { ...base, id: "not-approved", name: "منتشر نشده", status: "pending", pinned_until: future },
        ],
      };
    });

    const { getBusinesses } = await import("../lib/data");
    const scope = {
      citySlug: "mashhad", neighborhoodSlug: "ahmadabad", query: "لباس بچگونه",
      filters: { hasPhone: true }, promotePins: true,
    };
    const exact = await getBusinesses(scope);
    expect(exact.map(({ id }) => id)).toEqual(["near-pin", "farther-pin", "ordinary", "expired"]);
    expect(exact.filter(({ promoted }) => promoted).map(({ id }) => id)).toEqual(["near-pin", "farther-pin"]);

    const typo = await getBusinesses({ ...scope, query: "لباس بچگنانه" });
    expect(typo.map(({ id }) => id)).toContain("near-pin");
    expect(typo.some(({ promoted }) => promoted)).toBe(false);
    const browse = await getBusinesses({ ...scope, query: "" });
    expect(browse.some(({ promoted }) => promoted)).toBe(false);
    const inquiry = await getBusinesses({ ...scope, query: undefined, promotePins: undefined, categorySlug: "fashion" });
    expect(inquiry.some(({ promoted }) => promoted)).toBe(false);

    vi.setSystemTime(new Date(future));
    const afterExpiry = await getBusinesses(scope);
    expect(afterExpiry[0].id).toBe("ordinary");
    expect(afterExpiry.some(({ promoted }) => promoted)).toBe(false);
  });
});
