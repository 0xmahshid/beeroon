import { normalizeSearch } from "./persian";
import type { Business, Subcategory } from "./types";

export const ONLINE_SHOPS_PATH = "/online-shops";
export const ONLINE_SHOPS_SLUG = "online-shops";
export const ONLINE_SHOPS_LABEL = "آنلاین شاپ های شهرت";

const productAliases: Record<string, string[]> = {
  "online-fashion": ["پوشاک", "لباس", "مانتو", "کفش", "شال و روسری"],
  "online-cosmetics": ["لوازم آرایشی", "محصولات آرایشی", "مراقبت پوست", "لوازم بهداشتی"],
  "online-gold-jewelry": ["طلا", "جواهر", "زیورآلات"],
  "online-home-appliances": ["لوازم خانگی", "لوازم آشپزخانه", "یخچال"],
  "online-electronics": ["موبایل", "لپ تاپ", "لوازم دیجیتال", "لوازم جانبی گوشی"],
  "online-grocery": ["مواد غذایی", "عطاری", "خشکبار", "قهوه"],
  "online-handicraft": ["صنایع دستی", "دست ساز", "هنر دست"],
  "digital-products-store": ["محصولات دیجیتال", "فایل آموزشی", "قالب دیجیتال"],
  "online-baby-store": ["سیسمونی", "لوازم نوزاد", "لباس نوزاد", "پوشاک کودک", "لباس کودک", "لباس بچه", "لباس بچگانه"],
  "online-sports-store": ["لوازم ورزشی", "پوشاک ورزشی", "لباس ورزشی", "تجهیزات ورزشی"],
  "online-bookstore": ["کتاب", "کتاب فروشی", "کتابفروشی"],
  "online-gift-store": ["هدیه", "بسته هدیه", "کادو"],
};

const productTerms = Object.entries(productAliases).map(([slug, aliases]) => [
  slug, aliases.map((alias) => " " + normalizeSearch(alias) + " "),
] as const);

export function onlineShopDetails(business: Business) {
  const details = business.online_shop_details;
  return Array.isArray(details) ? details[0] : details;
}

export function legacyOnlineShopCategory(business: Business): string | undefined {
  const specialty = onlineShopDetails(business)?.specialty_category;
  if (business.business_type !== "online_shop" || business.subcategory_id || !specialty) return;
  const title = " " + normalizeSearch(specialty) + " ";
  const matches = productTerms.flatMap(([slug, terms]) => terms.some((term) => title.includes(term)) ? [slug] : []);
  // More specific children's and sporting goods take precedence over their parent clothing group.
  const distinct = matches.filter((slug) => slug !== "online-fashion" || !matches.some((match) =>
    match === "online-baby-store" || match === "online-sports-store"));
  return distinct.length === 1 ? distinct[0] : undefined;
}

export function onlineShopProductCategory(business: Business, categories: Subcategory[]) {
  if (business.subcategory_id) return categories.find(({ id }) => id === business.subcategory_id);
  const legacyCategory = legacyOnlineShopCategory(business);
  return legacyCategory ? categories.find(({ slug }) => slug === legacyCategory) : undefined;
}

export function onlineShopsParams(city?: string, category?: string, query?: string, installment?: string): URLSearchParams {
  const params = new URLSearchParams();
  if (city) params.set("city", city);
  if (category) params.set("category", category);
  if (query) params.set("q", query);
  if (installment) params.set("installment", installment);
  return params;
}

export function onlineShopsHref(city?: string, category?: string, query?: string, installment?: string): string {
  const params = onlineShopsParams(city, category, query, installment);
  return ONLINE_SHOPS_PATH + (params.size ? "?" + params : "");
}
