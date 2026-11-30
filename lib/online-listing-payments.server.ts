import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BUSINESS_PIN_RECEIPT_MAX_BYTES, normalizeBusinessPinCard, type BusinessPinReceiptMime } from "@/lib/business-pins";
import { ONLINE_LISTING_RECEIPT_BUCKET, type OnlineListingPayment } from "@/lib/online-listing-payments";
import { isValidUuid } from "@/lib/rate-limit";
import { createSupabaseServiceClient } from "@/lib/supabase-service";
import type { Business } from "@/lib/types";

type OnlineListingPaymentErrorCode = "invalid-input" | "not-authenticated" | "telegram-required" | "payment-unavailable"
  | "payment-closed" | "receipt-in-use" | "receipt-attempt-limit" | "invalid-receipt" | "online-subcategory-required" | "unavailable";

export class OnlineListingPaymentError extends Error {
  constructor(readonly code: OnlineListingPaymentErrorCode) {
    super(code);
    this.name = "OnlineListingPaymentError";
  }
}

type OnlinePaymentBusiness = Pick<Business, "id" | "name" | "status" | "business_type" | "city_id">;
type OnlinePublication = { city_id: string; published_at: string };
const columns = "id,business_id,owner_id,business_name,city_id,listing_version,amount_toman,recipient_card,recipient_name,status,"
  + "has_receipt,created_at,submitted_at,reviewed_at,rejection_reason";

export async function getOwnedOnlineListingPayment(session: SupabaseClient, ownerId: string, businessId: string) {
  if (!isValidUuid(businessId) || !isValidUuid(ownerId)) return null;
  const { data: association, error } = await session.from("business_reviews")
    .select("businesses!inner(id,name,status,business_type,city_id)").eq("owner_id", ownerId).eq("business_id", businessId)
    .eq("businesses.business_type", "online_shop").maybeSingle<{ businesses: OnlinePaymentBusiness }>();
  if (error) throw new OnlineListingPaymentError("unavailable");
  if (!association?.businesses) return null;
  const [publication, orders] = await Promise.all([
    session.from("online_listing_publications").select("city_id,published_at")
      .eq("business_id", businessId).maybeSingle<OnlinePublication>(),
    session.from("online_listing_payments").select(columns).eq("owner_id", ownerId).eq("business_id", businessId)
      .order("created_at", { ascending: false }).order("id").limit(15).returns<OnlineListingPayment[]>(),
  ]);
  if (publication.error || orders.error) throw new OnlineListingPaymentError("unavailable");
  return { business: association.businesses, publication: publication.data, orders: orders.data ?? [] };
}

async function paymentContext(session: SupabaseClient) {
  const { data: { user } } = await session.auth.getUser();
  if (!user) throw new OnlineListingPaymentError("not-authenticated");
  const service = createSupabaseServiceClient();
  if (!service) throw new OnlineListingPaymentError("unavailable");
  return { ownerId: user.id, service };
}

function paymentError(error: { message?: string; code?: string } | null): never {
  switch (error?.message) {
    case "telegram-required":
    case "payment-unavailable":
    case "payment-closed":
    case "receipt-in-use":
    case "receipt-attempt-limit":
    case "invalid-receipt":
    case "online-subcategory-required":
    case "not-authenticated":
      throw new OnlineListingPaymentError(error.message);
  }
  if (error?.code === "22023" || error?.code === "22P02") throw new OnlineListingPaymentError("invalid-input");
  throw new OnlineListingPaymentError("unavailable");
}

export async function createOwnedOnlineListingPayment(
  session: SupabaseClient, businessId: string, recipient: { card: string; name: string },
): Promise<OnlineListingPayment> {
  const card = normalizeBusinessPinCard(recipient.card);
  const name = recipient.name.trim();
  if (!isValidUuid(businessId) || !card || name.length < 2 || name.length > 100 || /[\x00-\x1f\x7f]/u.test(name)) {
    throw new OnlineListingPaymentError("invalid-input");
  }
  const { ownerId, service } = await paymentContext(session);
  const { data, error } = await service.rpc("create_online_listing_payment", {
    p_owner_id: ownerId, p_business_id: businessId, p_recipient_card: card, p_recipient_name: name,
  }).select(columns).single<OnlineListingPayment>();
  if (error || !data) return paymentError(error);
  return data;
}

export async function submitOwnedOnlineListingPaymentReceipt(
  session: SupabaseClient, orderId: string, receipt: { bytes: Buffer; mimeType: BusinessPinReceiptMime },
): Promise<{ order_id: string; is_new: boolean }> {
  if (!isValidUuid(orderId)) throw new OnlineListingPaymentError("invalid-input");
  if (!Buffer.isBuffer(receipt.bytes) || receipt.bytes.length < 1 || receipt.bytes.length > BUSINESS_PIN_RECEIPT_MAX_BYTES ||
    !["image/jpeg", "image/png", "image/webp"].includes(receipt.mimeType)) throw new OnlineListingPaymentError("invalid-receipt");
  const { ownerId, service } = await paymentContext(session);
  const args = { p_owner_id: ownerId, p_order_id: orderId, p_sha256: createHash("sha256").update(receipt.bytes).digest("hex") };
  const { data: reservation, error: reserveError } = await service.rpc("reserve_online_listing_receipt", {
    ...args, p_mime: receipt.mimeType, p_bytes: receipt.bytes.length,
  }).single<{ receipt_path: string | null; is_new: boolean }>();
  if (reserveError || !reservation) return paymentError(reserveError);
  if (!reservation.is_new) return { order_id: orderId, is_new: false };
  if (!reservation.receipt_path) throw new OnlineListingPaymentError("unavailable");
  const uploaded = await service.storage.from(ONLINE_LISTING_RECEIPT_BUCKET).upload(reservation.receipt_path, receipt.bytes, {
    cacheControl: "0", contentType: receipt.mimeType, upsert: false,
  }).catch(() => null);
  const { data, error } = await service.rpc("submit_online_listing_receipt", args).single<{ order_id: string; is_new: boolean }>();
  if ((!uploaded || uploaded.error) && error?.message === "invalid-receipt") throw new OnlineListingPaymentError("unavailable");
  if (error || !data) return paymentError(error);
  return data;
}
