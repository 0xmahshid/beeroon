import type { Business } from "@/lib/types";
import { normalizePhone } from "@/lib/persian";

export function safeWebUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function phoneHref(value: string | null | undefined): string | null {
  const number = normalizePhone(value);
  if (!number) return null;
  return "tel:" + (value?.trim().startsWith("+") ? "+" : "") + number;
}

export function businessMapUrl(business: Pick<Business, "neshan" | "lat" | "lng">): string | null {
  const place = business.neshan?.trim();
  if (place) return safeWebUrl(place) || "https://neshan.org/maps/search/" + encodeURIComponent(place);
  if (business.lat != null && business.lng != null) return "https://neshan.org/maps/@" + business.lat + "," + business.lng + ",16z";
  return null;
}
