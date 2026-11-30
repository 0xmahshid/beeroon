import { normalizeSearch } from "./persian";

export const offeringLimit = 12;
export const offeringLength = 60;
export const clothingSuggestions = ["لباس دخترانه", "لباس پسرانه", "لباس نوزاد", "کفش بچگانه"] as const;
export const ridingSuggestions = ["لوازم سوارکاری", "شلوار سوارکاری", "کلاه سوارکاری", "چکمهٔ سوارکاری"] as const;

export function normalizeOfferings(values: unknown): string[] | null {
  if (!Array.isArray(values) || values.length > offeringLimit) return null;
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const value of values) {
    if (typeof value !== "string" || /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069<>]/u.test(value)) return null;
    const label = value.normalize("NFC").trim().replace(/\s+/gu, " ");
    const key = normalizeSearch(label);
    if (Array.from(label).length < 2 || Array.from(label).length > offeringLength || !/[\p{L}\p{N}]/u.test(key)) return null;
    if (!seen.has(key)) {
      seen.add(key);
      normalized.push(label);
    }
  }
  return normalized;
}

export function readOfferings(form: FormData) {
  const extra = form.get("offering_extra");
  if (extra !== null && (typeof extra !== "string" || extra.length > offeringLimit * (offeringLength + 1))) return null;
  const labels = typeof extra === "string" ? extra.split(/[\r\n،,]+/u).map(label => label.trim()).filter(Boolean) : [];
  return normalizeOfferings([...form.getAll("offerings"), ...labels]);
}
