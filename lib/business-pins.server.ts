import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  BUSINESS_PIN_RECEIPT_BUCKET,
  BUSINESS_PIN_RECEIPT_MAX_BYTES,
  normalizeBusinessPinCard,
  type BusinessPinOrder,
  type BusinessPinReceiptMime,
} from "@/lib/business-pins";
import { isValidUuid } from "@/lib/rate-limit";
import { ONLINE_LISTING_RECEIPT_BUCKET } from "@/lib/online-listing-payments";
import { createSupabaseServiceClient } from "@/lib/supabase-service";
import type { Business } from "@/lib/types";

type BusinessPinErrorCode = "invalid-input" | "not-authenticated" | "pin-unavailable" | "pin-active"
  | "pin-capacity" | "pin-expired" | "pin-closed" | "receipt-in-use" | "receipt-attempt-limit" | "invalid-receipt" | "unavailable";

export class BusinessPinError extends Error {
  constructor(readonly code: BusinessPinErrorCode) {
    super(code);
    this.name = "BusinessPinError";
  }
}

type PinBusiness = Pick<Business, "id" | "name" | "status" | "business_type" | "city_id"> & {
  pinned_until: string | null;
};

const orderColumns = "id,business_id,owner_id,business_name,amount_toman,recipient_card,recipient_name,status,"
  + "transaction_reference,has_receipt,created_at,payable_until,submitted_at,reviewed_at,active_from,active_until,rejection_reason";

export async function getOwnedBusinessPins(supabase: SupabaseClient, ownerId: string, businessId: string) {
  if (!isValidUuid(businessId) || !isValidUuid(ownerId)) return null;
  const { data: association, error } = await supabase.from("business_reviews")
    .select("businesses!inner(id,name,status,business_type,city_id,pinned_until)")
    .eq("owner_id", ownerId).eq("business_id", businessId).maybeSingle<{ businesses: PinBusiness }>();
  if (error) throw new BusinessPinError("unavailable");
  if (!association?.businesses) return null;
  const { data: orders, error: orderError } = await supabase.from("business_pin_orders")
    .select(orderColumns).eq("owner_id", ownerId).eq("business_id", businessId)
    .order("created_at", { ascending: false }).order("id").limit(15).returns<BusinessPinOrder[]>();
  if (orderError) throw new BusinessPinError("unavailable");
  return { business: association.businesses, orders: orders ?? [] };
}

async function pinContext(session: SupabaseClient) {
  const { data: { user } } = await session.auth.getUser();
  if (!user) throw new BusinessPinError("not-authenticated");
  const service = createSupabaseServiceClient();
  if (!service) throw new BusinessPinError("unavailable");
  return { ownerId: user.id, service };
}

function pinError(error: { message?: string; code?: string } | null): never {
  switch (error?.message) {
    case "pin-unavailable":
    case "pin-active":
    case "pin-capacity":
    case "pin-expired":
    case "pin-closed":
    case "receipt-in-use":
    case "receipt-attempt-limit":
    case "invalid-receipt":
    case "not-authenticated":
      throw new BusinessPinError(error.message);
  }
  if (error?.code === "22023" || error?.code === "22P02") throw new BusinessPinError("invalid-input");
  throw new BusinessPinError("unavailable");
}

export async function createOwnedBusinessPin(
  session: SupabaseClient, businessId: string, recipient: { card: string; name: string },
): Promise<BusinessPinOrder> {
  const card = normalizeBusinessPinCard(recipient.card);
  const name = recipient.name.trim();
  if (!isValidUuid(businessId) || !card || name.length < 2 || name.length > 100 || /[\x00-\x1f\x7f]/u.test(name)) {
    throw new BusinessPinError("invalid-input");
  }
  const { ownerId, service } = await pinContext(session);
  const { data, error } = await service.rpc("create_business_pin_order", {
    p_owner_id: ownerId,
    p_business_id: businessId,
    p_recipient_card: card,
    p_recipient_name: name,
  }).select(orderColumns).single<BusinessPinOrder>();
  if (error || !data) return pinError(error);
  return data;
}

export async function submitOwnedBusinessPinReceipt(
  session: SupabaseClient, orderId: string, receipt: { bytes: Buffer; mimeType: BusinessPinReceiptMime },
): Promise<{ order_id: string; is_new: boolean }> {
  if (!isValidUuid(orderId)) throw new BusinessPinError("invalid-input");
  if (!Buffer.isBuffer(receipt.bytes) || receipt.bytes.length < 1 || receipt.bytes.length > BUSINESS_PIN_RECEIPT_MAX_BYTES ||
    !["image/jpeg", "image/png", "image/webp"].includes(receipt.mimeType)) throw new BusinessPinError("invalid-receipt");
  const { ownerId, service } = await pinContext(session);
  const sha256 = createHash("sha256").update(receipt.bytes).digest("hex");
  const args = { p_owner_id: ownerId, p_order_id: orderId, p_sha256: sha256 };
  const { data: reservation, error: reserveError } = await service.rpc("reserve_business_pin_receipt", {
    ...args,
    p_mime: receipt.mimeType,
    p_bytes: receipt.bytes.length,
  }).single<{ receipt_path: string | null; is_new: boolean }>();
  if (reserveError || !reservation) return pinError(reserveError);
  if (!reservation.is_new) return { order_id: orderId, is_new: false };
  if (!reservation.receipt_path) throw new BusinessPinError("unavailable");

  // A retry can find the complete object already uploaded by the first
  // request. The transaction verifies Storage metadata before accepting it.
  const uploaded = await service.storage.from(BUSINESS_PIN_RECEIPT_BUCKET).upload(reservation.receipt_path, receipt.bytes, {
    cacheControl: "0", contentType: receipt.mimeType, upsert: false,
  }).catch(() => null);
  const { data, error } = await service.rpc("submit_business_pin_receipt", args).single<{ order_id: string; is_new: boolean }>();
  if ((!uploaded || uploaded.error) && error?.message === "invalid-receipt") throw new BusinessPinError("unavailable");
  if (error || !data) return pinError(error);
  return data;
}

export async function drainBusinessPinReceiptCleanup(): Promise<boolean> {
  const service = createSupabaseServiceClient();
  if (!service) return false;
  try {
    const { error: sweepError } = await service.rpc("queue_stale_business_pin_receipts", { p_limit: 25 });
    if (sweepError) return false;
    const cutoff = new Date().toISOString();
    const { data, error } = await service.from("business_pin_receipt_cleanup").select("path,bucket_id")
      .lte("not_before", cutoff).order("not_before").limit(25);
    if (error) return false;
    if (!data?.length) return true;
    const results = await Promise.all([BUSINESS_PIN_RECEIPT_BUCKET, ONLINE_LISTING_RECEIPT_BUCKET].map(async (bucket) => {
      const paths = data.filter((item) => item.bucket_id === bucket).map(({ path }) => path as string);
      if (!paths.length) return true;
      const { error: removeError } = await service.storage.from(bucket).remove(paths);
      if (removeError) return false;
      const { error: queueError } = await service.rpc("complete_business_pin_receipt_cleanup", { p_paths: paths, p_cutoff: cutoff });
      return queueError === null;
    }));
    return results.every(Boolean);
  } catch {
    return false;
  }
}
