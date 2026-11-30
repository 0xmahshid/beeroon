import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeBusinessPinCard, normalizeBusinessPinReference, type BusinessPinOrder } from "@/lib/business-pins";
import { isValidUuid } from "@/lib/rate-limit";
import { createSupabaseServiceClient } from "@/lib/supabase-service";
import type { Business } from "@/lib/types";

type BusinessPinErrorCode = "invalid-input" | "not-authenticated" | "pin-unavailable" | "pin-active"
  | "pin-capacity" | "pin-expired" | "pin-closed" | "reference-in-use" | "unavailable";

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
  + "transaction_reference,created_at,payable_until,submitted_at,reviewed_at,active_from,active_until,rejection_reason";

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
    case "reference-in-use":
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

export async function submitOwnedBusinessPinReference(
  session: SupabaseClient, orderId: string, reference: string,
): Promise<{ order_id: string; is_new: boolean }> {
  const canonical = normalizeBusinessPinReference(reference);
  if (!isValidUuid(orderId) || !canonical) throw new BusinessPinError("invalid-input");
  const { ownerId, service } = await pinContext(session);
  const { data, error } = await service.rpc("submit_business_pin_reference", {
    p_owner_id: ownerId,
    p_order_id: orderId,
    p_reference: canonical,
  }).single<{ order_id: string; is_new: boolean }>();
  if (error || !data) return pinError(error);
  return data;
}
