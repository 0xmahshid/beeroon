import { isValidUuid } from "./rate-limit";
import { normalizePhone } from "./persian";
import { isInstallmentMethod, INSTALLMENT_OPTIONS } from "./installments";
import { normalizeOfferings } from "./offerings";
import { SOCIAL_NETWORKS, mergeSocialLinks } from "./social";

export const SHIPPING_OPTIONS = [
  ["courier", "پیک شهری"], ["post", "پست"], ["tipax", "تیپاکس"],
  ["pickup", "تحویل حضوری"], ["other", "روش دیگر"],
] as const;

export const PAYMENT_OPTIONS = [
  ["gateway", "درگاه آنلاین"], ["card", "کارت‌به‌کارت"],
  ["cod", "پرداخت در محل"], ["wallet", "کیف پول"],
] as const;

export function registrationPhone(value: string) {
  return normalizePhone(value.replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632))) ?? "";
}

export function websiteLink(value: string) {
  if (!value.trim()) return "";
  try {
    const candidate = value.trim();
    const url = new URL(candidate.includes("://") ? candidate : `https://${candidate}`);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
        !url.hostname.includes(".") || /\s/.test(candidate)) return null;
    return url.href;
  } catch {
    return null;
  }
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function field(obj: Record<string, unknown>, key: string) {
  return typeof obj[key] === "string" ? obj[key].trim() : "";
}

function allowedChoices(value: unknown, options: readonly (readonly [string, string])[]) {
  const items = Array.isArray(value) ? value : [];
  const allowed = new Set(options.map(([key]) => key));
  if (!items.length || items.length > options.length || items.some((key) => typeof key !== "string" || !allowed.has(key))) return null;
  return [...new Set(items)] as string[];
}

export function validateRegistration(value: unknown) {
  const payload = object(value);
  const data = object(payload.business);
  const retryId = payload.retryId ?? undefined;
  const requestId = payload.requestId;
  if ((!isValidUuid(retryId) && retryId !== undefined) || !isValidUuid(requestId)) return null;

  const city_id = field(data, "city_id");
  const category_id = field(data, "category_id");
  const subcategory_id = field(data, "subcategory_id");
  if (!/^[a-z0-9][a-z0-9-]{0,45}$/.test(city_id) || !isValidUuid(category_id) ||
      (subcategory_id && !isValidUuid(subcategory_id))) return null;

  const name = field(data, "name");
  const phone = registrationPhone(field(data, "phone"));
  const show_phone = data.show_phone;
  if (show_phone !== undefined && typeof show_phone !== "boolean") return null;
  const installmentMethods = data.installment_methods;
  if (installmentMethods !== undefined && (!Array.isArray(installmentMethods) ||
      installmentMethods.length > INSTALLMENT_OPTIONS.length || !installmentMethods.every(isInstallmentMethod))) return null;
  const offerings = data.offerings === undefined ? undefined : normalizeOfferings(data.offerings);
  if (offerings === null) return null;
  const address = field(data, "address");
  const short_description = field(data, "short_description");
  const hours = field(data, "hours");
  const image_url = field(data, "image_url");
  const neshan = websiteLink(field(data, "neshan"));
  const website_url = websiteLink(field(data, "website_url"));
  if (name.length < 2 || name.length > 120 || !/^\d{8,15}$/.test(phone) || address.length > 300 ||
      short_description.length > 240 || hours.length > 120 || image_url.length > 240 ||
      neshan === null || neshan.length > 350 || website_url === null || website_url.length > 350) return null;

  const social_links = mergeSocialLinks(data.social_links);
  for (const { key } of SOCIAL_NETWORKS) {
    const value = social_links[key]?.trim();
    if (!value) continue;
    if (value.length > 250 || !/^(?:https?:\/\/[^\s]+|[@+\w][\w./+-]{1,249})$/i.test(value)) return null;
    if (/^https?:/i.test(value) && !websiteLink(value)) return null;
    social_links[key] = value;
  }

  const online = payload.shop !== undefined && payload.shop !== null;
  const business = {
    name, city_id, category_id, subcategory_id: subcategory_id || null,
    phone, ...(typeof show_phone === "boolean" ? { show_phone } : {}),
    address: address || null, short_description: short_description || null,
    hours: hours || null, website_url: website_url || null, neshan: neshan || null,
    image_url: image_url || null, social_links,
    ...(offerings === undefined ? {} : { offerings }),
    ...(Array.isArray(installmentMethods) ? { installment_methods: INSTALLMENT_OPTIONS.map(([method]) => method).filter(method => installmentMethods.includes(method)) } : {}),
  };
  if (!online) {
    if (address.length < 4) return null;
    return { business, retryId: typeof retryId === "string" ? retryId : undefined, requestId };
  }

  const details = object(payload.shop);
  const shipping_methods = allowedChoices(details.shipping_methods, SHIPPING_OPTIONS);
  const payment_methods = allowedChoices(details.payment_methods, PAYMENT_OPTIONS);
  const sales_type = field(details, "sales_type");
  const shipping_area = field(details, "shipping_area");
  const specialty_category = field(details, "specialty_category");
  if ((!website_url && !Object.values(social_links).length) || !shipping_methods || !payment_methods ||
      !["retail", "wholesale", "both"].includes(sales_type) ||
      shipping_area.length < 2 || shipping_area.length > 180 ||
      specialty_category.length < 2 || specialty_category.length > 120) return null;
  return {
    business,
    shop: {
      sales_type: sales_type as "retail" | "wholesale" | "both",
      shipping_area, shipping_methods, payment_methods, specialty_category,
    },
    retryId: typeof retryId === "string" ? retryId : undefined,
    requestId,
  };
}
