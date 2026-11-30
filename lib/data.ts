import { supabase } from "./supabase";
import { seedBusinesses, seedCategories, seedSubcategories } from "./seed";
import { seedCities, DEFAULT_CITY_SLUG } from "./cities";
import { getNeighborhoodBySlug } from "./neighborhoods";
import { legacyOnlineShopCategory, onlineShopDetails, ONLINE_SHOPS_SLUG } from "./online-shop-directory";
import { matchBusinessSearch, prepareBusinessSearch, type SearchIntent } from "./search-intent";
import { computeScore, promotePinnedBusinesses, sortBusinesses, type SortMode } from "./ranking";
import { isOpenNow } from "./business-hours";
import { INSTALLMENT_OPTIONS, matchesInstallments, type InstallmentFilter } from "./installments";
import { computeProfileCompleteness, daysSince } from "./profile-completeness";
import { Business, Category, City, Neighborhood, Subcategory } from "./types";

const configured = !!process.env.NEXT_PUBLIC_SUPABASE_URL && !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const earthRadius = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return earthRadius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function buildMatchReason(
  intent: SearchIntent | undefined,
  category: Category | undefined,
  subcategory: Subcategory | undefined,
): string {
  if (intent) return `مرتبط با جست‌وجوی ${intent.name}`;
  if (subcategory) return `دسته: ${subcategory.name}`;
  if (category) return `دسته: ${category.name}`;
  return "";
}

function rankBusinesses(
  list: Business[],
  params: { citySlug?: string; subcategorySlug?: string; query?: string; sortMode?: SortMode; promotePins?: boolean },
  categories: Category[],
  subcategories: Subcategory[],
  neighborhood: Neighborhood | null,
): Business[] {
  const search = params.query?.trim() ? prepareBusinessSearch(params.query) : null;
  if (search && !search.words.length) return [];
  const byCategory = new Map(categories.map((entry) => [entry.id, entry]));
  const bySubcategory = new Map(subcategories.map((entry) => [entry.id, entry]));
  const onlineCategory = categories.find((entry) => entry.slug === ONLINE_SHOPS_SLUG);
  const onlineCategories = new Map(subcategories.filter((entry) => entry.category_id === onlineCategory?.id).map((entry) => [entry.slug, entry]));
  const cityName = seedCities.find((city) => city.slug === params.citySlug)?.name;
  const locality = [cityName, neighborhood?.name].filter(Boolean).join(" ");
  const canMeasureDistance = neighborhood && (neighborhood.centerLat !== 0 || neighborhood.centerLng !== 0);
  const datedNow = new Date();

  function rank(allowTypo: boolean) {
    return list.flatMap((business) => {
      const category = byCategory.get(business.category_id);
      const legacyCategory = legacyOnlineShopCategory(business);
      const subcategory = business.subcategory_id ? bySubcategory.get(business.subcategory_id) : legacyCategory ? onlineCategories.get(legacyCategory) : undefined;
      const shopProduct = business.business_type === "online_shop" ? onlineShopDetails(business)?.specialty_category : undefined;
      const terms = shopProduct ? [...(business.search_terms ?? []), shopProduct] : business.search_terms;
      const match = search && matchBusinessSearch(search, {
        name: business.name, category, subcategory, locality, terms, offerings: business.offerings,
        address: business.address, summary: business.short_description,
      }, allowTypo);
      if (search && !match) return [];

      const { lat, lng } = business;
      const dist = canMeasureDistance && lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng) &&
        (lat !== 0 || lng !== 0) ? distanceKm(neighborhood.centerLat, neighborhood.centerLng, lat, lng) : undefined;
      const updatedAt = business.updated_at || business.created_at;
      const tier = match?.tier ?? 0;
      const score = computeScore({
        relevance: tier / 6,
        distanceKm: dist,
        openNow: isOpenNow(business.hours, datedNow) ?? false,
        profileCompleteness: computeProfileCompleteness(business),
        verified: Boolean(business.is_verified),
        updatedDaysAgo: daysSince(updatedAt),
      });

      return [{
        ...business, distanceKm: dist, score, tier, updatedAt, matchedOffering: match?.offering,
        matchReason: buildMatchReason(match?.intent, category, subcategory),
      }];
    });
  }

  const exact = rank(false);
  const prepared = exact.length || !search ? exact : rank(true);
  const sortMode = params.sortMode || "relevance";
  const sorted = sortBusinesses(prepared, sortMode);
  if (search && sortMode === "relevance") {
    sorted.sort((a, b) => b.tier - a.tier || (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
  }
  const ordered = sorted.map(({ tier, updatedAt, distanceKm: distance, ...business }) => ({
    ...business, distanceKm: distance === undefined ? undefined : Number(distance.toFixed(1)),
  }));
  return params.promotePins && params.citySlug && (search ? exact.length > 0 : Boolean(params.subcategorySlug))
    ? promotePinnedBusinesses(ordered, datedNow.getTime())
    : ordered;
}

export async function getCities(): Promise<City[]> {
  if (!configured) return seedCities.filter((city) => city.active);
  const { data, error } = await supabase.from("cities").select("*").eq("active", true).order("name");
  if (error || !data?.length) return seedCities.filter((city) => city.active);
  const remote = data as City[];
  const remoteSlugs = new Set(remote.map((city) => city.slug));
  return [...remote, ...seedCities.filter((city) => city.active && !remoteSlugs.has(city.slug))];
}

export async function getCityBySlug(slug?: string): Promise<City> {
  const cities = await getCities();
  return cities.find((city) => city.slug === slug || city.id === slug) || cities.find((city) => city.slug === DEFAULT_CITY_SLUG) || seedCities[0];
}

export async function getCategories(): Promise<Category[]> {
  if (!configured) return seedCategories;
  const { data, error } = await supabase.from("categories").select("*").order("name");
  if (error || !data?.length) return seedCategories;
  const remote = data as Category[];
  const remoteSlugs = new Set(remote.map((category) => category.slug));
  return [...remote, ...seedCategories.filter((category) => !remoteSlugs.has(category.slug))];
}

export async function getDirectory(): Promise<{ categories: Category[]; subcategories: Subcategory[] }> {
  const categories = await getCategories();
  if (!configured) return { categories: seedCategories, subcategories: seedSubcategories };
  const { data, error } = await supabase.from("subcategories").select("*").order("name");
  const remote = (error ? [] : data ?? []) as Subcategory[];
  const remoteKeys = new Set(remote.map((item) => item.category_id + ":" + item.slug));
  const fallback = seedSubcategories.flatMap((item) => {
    const seedCategory = seedCategories.find((category) => category.id === item.category_id);
    const actualCategory = categories.find((category) => category.slug === seedCategory?.slug);
    if (!actualCategory) return [];
    const normalized = { ...item, category_id: actualCategory.id, id: actualCategory.id + "-" + item.slug };
    return remoteKeys.has(actualCategory.id + ":" + item.slug) ? [] : [normalized];
  });
  return { categories, subcategories: [...remote, ...fallback] };
}

export async function getSubcategories(categorySlug: string): Promise<Subcategory[]> {
  const seedCategory = seedCategories.find((category) => category.slug === categorySlug);
  const seedRows = seedSubcategories.filter((subcategory) => subcategory.category_id === seedCategory?.id);
  if (!configured) return seedRows;
  const { data: categoryRow, error: categoryError } = await supabase.from("categories").select("id").eq("slug", categorySlug).maybeSingle();
  if (categoryError || !categoryRow) return seedRows;
  const { data, error } = await supabase.from("subcategories").select("*").eq("category_id", (categoryRow as { id: string }).id).order("name");
  if (error) return seedRows;
  const remote = data as Subcategory[];
  const remoteSlugs = new Set(remote.map((subcategory) => subcategory.slug));
  return [...remote, ...seedRows.filter((subcategory) => !remoteSlugs.has(subcategory.slug))];
}

export type BusinessFilters = {
  openNow?: boolean;
  verifiedOnly?: boolean;
  hasPhone?: boolean;
  hasDirections?: boolean;
  inPersonOnly?: boolean;
  onlineOnly?: boolean;
  installment?: InstallmentFilter;
};

export async function getBusinesses(params: {
  businessType?: Business["business_type"];
  categorySlug?: string;
  subcategorySlug?: string;
  citySlug?: string;
  neighborhoodSlug?: string;
  query?: string;
  sortMode?: SortMode;
  promotePins?: boolean;
  filters?: BusinessFilters;
}): Promise<Business[]> {
  const directory = await getDirectory();
  const neighborhood = await getNeighborhoodBySlug(params.citySlug, params.neighborhoodSlug);
  const category = directory.categories.find((item) => item.slug === params.categorySlug);
  const subcategory = directory.subcategories.find((item) => item.category_id === category?.id && item.slug === params.subcategorySlug);
  if ((params.categorySlug && !category) || (params.subcategorySlug && !subcategory)) return [];
  const includeLegacyOnlineProducts = params.businessType === "online_shop" && category?.slug === ONLINE_SHOPS_SLUG;
  let list: Business[];

  if (!configured) {
    list = seedBusinesses.filter((business) => business.status === "approved");
  } else {
    const city = params.citySlug ? await getCityBySlug(params.citySlug) : undefined;
    const batchSize = 500;
    let afterId: string | undefined;
    list = [];
    for (;;) {
      let query = supabase.from("businesses").select("*, online_shop_details(*)").eq("status", "approved");
      // The supplemental taxonomy uses non-database IDs until a category is available on Supabase.
      if (category && seedCategories.some((seed) => seed.id === category.id)) break;
      const hasSupplementalSubcategory = subcategory?.id.startsWith(subcategory.category_id + "-");
      if (hasSupplementalSubcategory && !includeLegacyOnlineProducts) break;
      if (params.businessType) query = query.eq("business_type", params.businessType);
      if (category) query = query.eq("category_id", category.id);
      if (subcategory) {
        if (hasSupplementalSubcategory) query = query.is("subcategory_id", null);
        else if (includeLegacyOnlineProducts) query = query.or(`subcategory_id.eq.${subcategory.id},subcategory_id.is.null`);
        else query = query.eq("subcategory_id", subcategory.id);
      }
      if (city) query = query.eq("city_id", city.id);
      if (params.neighborhoodSlug) query = query.eq("neighborhood_slug", params.neighborhoodSlug);
      const installment = params.filters?.installment;
      if (installment === "any") query = query.overlaps("installment_methods", INSTALLMENT_OPTIONS.map(([key]) => key));
      else if (installment) query = query.contains("installment_methods", [installment]);
      if (afterId) query = query.gt("id", afterId);
      const result = await query.order("id").limit(batchSize);
      if (result.error) return [];
      const batch = result.data as Business[];
      list.push(...batch);
      if (batch.length < batchSize) break;
      afterId = batch[batch.length - 1].id;
    }

  }

  if (category) list = list.filter((business) => business.category_id === category.id);
  if (params.businessType) list = list.filter((business) => business.business_type === params.businessType);
  if (subcategory) list = list.filter((business) => business.subcategory_id === subcategory.id ||
    (includeLegacyOnlineProducts && legacyOnlineShopCategory(business) === subcategory.slug));
  if (params.citySlug && !configured) {
    list = list.filter((business) => business.city_id === params.citySlug);
  }
  if (params.neighborhoodSlug && !configured) {
    list = list.filter((business) => business.neighborhood_slug === params.neighborhoodSlug);
  }

  const f = params.filters || {};
  const filtered = list.filter((b) => {
    if (f.installment && !matchesInstallments(b.installment_methods, f.installment)) return false;
    if (f.openNow && !isOpenNow(b.hours)) return false;
    if (f.verifiedOnly && !b.is_verified) return false;
    if (f.hasPhone && !b.phone?.trim()) return false;
    if (f.hasDirections && !b.neshan?.trim() && (b.lat == null || b.lng == null)) return false;
    if (f.inPersonOnly && !b.address?.trim()) return false;
    if (f.onlineOnly) {
      const os = onlineShopDetails(b);
      const hasOnlineSignal =
        !!os?.website_url ||
        !!b.website_url ||
        !!b.instagram ||
        !!b.telegram ||
        !!b.bale ||
        !!b.whatsapp ||
        !!b.social_links?.instagram ||
        !!b.social_links?.telegram ||
        !!b.social_links?.bale ||
        !!b.social_links?.whatsapp;
      if (!hasOnlineSignal) return false;
    }
    return true;
  });
  return rankBusinesses(filtered, params, directory.categories, directory.subcategories, neighborhood);
}

export async function getBusinessById(id: string): Promise<Business | null> {
  if (!configured) return seedBusinesses.find(business => business.id === id && business.status === "approved") ?? null;
  const directory = await getDirectory();
  const { data, error } = await supabase
    .from("businesses")
    .select("*, online_shop_details(*)")
    .eq("id", id)
    .eq("status", "approved")
    .maybeSingle();
  if (error || !data) return null;
  const business = data as Business;
  const intents: SearchIntent[] = [];
  const category = directory.categories.find((c) => c.id === business.category_id);
  const subcategory = directory.subcategories.find((s) => s.id === business.subcategory_id);
  return {
    ...business,
    matchReason: buildMatchReason(undefined, category, subcategory),
  };
}
