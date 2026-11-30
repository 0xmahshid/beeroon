import { normalizePersian } from "./persian";

export type BusinessPinStatus = "awaiting_payment" | "pending_review" | "approved" | "rejected" | "expired";

export type BusinessPinOrder = {
  id: string;
  business_id: string | null;
  owner_id: string | null;
  business_name: string;
  amount_toman: number;
  recipient_card: string | null;
  recipient_name: string | null;
  status: BusinessPinStatus;
  transaction_reference: string | null;
  created_at: string;
  payable_until: string;
  submitted_at: string | null;
  reviewed_at: string | null;
  active_from: string | null;
  active_until: string | null;
  rejection_reason: string | null;
};

function latinDigits(value: string) {
  return normalizePersian(value.replace(/[٠-٩]/gu, (digit) => String(digit.charCodeAt(0) - 0x0660)), { digits: "en" });
}

export function normalizeBusinessPinReference(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 100) return null;
  const reference = latinDigits(value).replace(/[\s-]/g, "");
  return /^[A-Za-z0-9]{6,40}$/.test(reference) ? reference.toUpperCase() : null;
}

export function normalizeBusinessPinCard(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 60) return null;
  const card = latinDigits(value).replace(/[\s-]/g, "");
  return /^\d{16}$/.test(card) ? card : null;
}
