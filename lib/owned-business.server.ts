import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServiceClient } from "@/lib/supabase-service";
import { BUSINESS_ID_PATTERN, type BusinessSubmissionInput, type OwnedBusinessDraft } from "@/lib/owned-business";
import { mergeSocialLinks } from "@/lib/social";
import type { Business, InstallmentMethod, OnlineShopDetails } from "@/lib/types";

type OwnedBusinessErrorCode = "invalid-input" | "not-authenticated" | "retry-unavailable" | "unavailable";

export class OwnedBusinessError extends Error {
  constructor(readonly code: OwnedBusinessErrorCode) {
    super(code);
    this.name = "OwnedBusinessError";
  }
}

type RecordStatus = Pick<Business, "id" | "name" | "status" | "business_type" | "city_id" | "installment_methods" | "offerings" | "updated_at" | "created_at">;

export type OwnedBusinessRecord = {
  version: number;
  reviewed_at: string | null;
  rejection_reason: string | null;
  show_phone: boolean;
  can_show_phone: boolean;
  businesses: RecordStatus;
};

type OwnedBusinessRecordRow = Omit<OwnedBusinessRecord, "show_phone" | "can_show_phone" | "businesses"> & {
  verification_phone: string | null;
  businesses: RecordStatus & { phone: string | null };
};

export async function listOwnedBusinesses(supabase: SupabaseClient, ownerId: string) {
  const { data, error } = await supabase.from("business_reviews")
    .select("version,reviewed_at,rejection_reason,verification_phone,businesses!inner(id,name,status,business_type,city_id,phone,installment_methods,offerings,created_at,updated_at)")
    .eq("owner_id", ownerId)
    .order("submitted_at", { ascending: false })
    .limit(100);
  if (error) throw new OwnedBusinessError("unavailable");
  const rows = (data ?? []) as unknown as OwnedBusinessRecordRow[];
  return rows.map(({ verification_phone, businesses: { phone, ...business }, ...review }): OwnedBusinessRecord => ({
    ...review,
    businesses: { ...business, installment_methods: business.installment_methods ?? [] },
    show_phone: Boolean(phone), can_show_phone: Boolean(verification_phone || phone),
  }));
}

export async function getOwnedBusinessDraft(
  supabase: SupabaseClient,
  ownerId: string,
  id: string,
  kind: Business["business_type"],
): Promise<OwnedBusinessDraft | null> {
  if (!BUSINESS_ID_PATTERN.test(id)) return null;
  const { data, error } = await supabase.from("business_reviews")
    .select("rejection_reason,verification_phone,businesses!inner(*,online_shop_details(*))")
    .eq("owner_id", ownerId)
    .eq("business_id", id)
    .eq("businesses.status", "rejected")
    .eq("businesses.business_type", kind)
    .maybeSingle();
  if (error) throw new OwnedBusinessError("unavailable");
  if (!data) return null;
  const record = data as unknown as {
    rejection_reason: string | null; verification_phone: string | null; businesses: Business;
  };
  const business = record.businesses;
  const shop = business.online_shop_details;
  const detail: OnlineShopDetails | null = Array.isArray(shop) ? shop[0] ?? null : shop ?? null;
  return {
    id: business.id,
    name: business.name,
    phone: record.verification_phone || business.phone || "",
    show_phone: Boolean(business.phone),
    installment_methods: business.installment_methods ?? [],
    offerings: business.offerings ?? [],
    city_id: business.city_id,
    category_id: business.category_id,
    subcategory_id: business.subcategory_id,
    address: business.address,
    neshan: business.neshan,
    hours: business.hours,
    website_url: detail?.website_url ?? business.website_url,
    short_description: business.short_description,
    description: business.description,
    image_url: business.image_url,
    social_links: mergeSocialLinks(business.social_links, business),
    business_type: kind,
    rejection_reason: record.rejection_reason,
    shop: detail,
  };
}

export async function submitOwnedBusiness(session: SupabaseClient, input: BusinessSubmissionInput) {
  const { data: { user } } = await session.auth.getUser();
  if (!user) throw new OwnedBusinessError("not-authenticated");
  const service = createSupabaseServiceClient();
  if (!service) throw new OwnedBusinessError("unavailable");

  const { show_phone: showPhone, ...business } = input.business;
  const args = {
    p_owner_id: user.id,
    p_business: business,
    p_shop: input.shop ?? null,
    p_retry_id: input.retryId ?? null,
    p_request_id: input.requestId ?? null,
  };
  const { data, error } = await service.rpc(business.offerings === undefined
    ? "submit_owned_business_with_phone_visibility"
    : "submit_owned_business_with_offerings", {
    ...args, p_show_phone: showPhone ?? null,
  }).single<{ business_id: string; version: number; is_new: boolean }>();

  if (data) return data;
  if (error?.message === "retry-unavailable") throw new OwnedBusinessError("retry-unavailable");
  if (error?.message === "not-authenticated") throw new OwnedBusinessError("not-authenticated");
  if (error?.code === "22023" || error?.code === "22P02") throw new OwnedBusinessError("invalid-input");
  throw new OwnedBusinessError("unavailable");
}

export async function deleteOwnedBusiness(session: SupabaseClient, id: string) {
  if (!BUSINESS_ID_PATTERN.test(id)) return false;
  const { data: { user } } = await session.auth.getUser();
  if (!user) throw new OwnedBusinessError("not-authenticated");
  const { data, error } = await session.rpc("delete_owned_business", { p_business_id: id });
  if (error) throw new OwnedBusinessError("unavailable");
  return data === true;
}

export async function setOwnedBusinessPhoneVisibility(session: SupabaseClient, id: string, showPhone: boolean) {
  if (!BUSINESS_ID_PATTERN.test(id)) return false;
  const { data: { user } } = await session.auth.getUser();
  if (!user) throw new OwnedBusinessError("not-authenticated");
  const { data, error } = await session.rpc("set_owned_business_phone_visibility", {
    p_business_id: id, p_show_phone: showPhone,
  });
  if (error) throw new OwnedBusinessError("unavailable");
  return data === true;
}

export async function setOwnedBusinessInstallments(session: SupabaseClient, id: string, methods: InstallmentMethod[]) {
  if (!BUSINESS_ID_PATTERN.test(id)) return false;
  const { data: { user } } = await session.auth.getUser();
  if (!user) throw new OwnedBusinessError("not-authenticated");
  const { data, error } = await session.rpc("set_owned_business_installments", {
    p_business_id: id, p_methods: methods,
  });
  if (error?.code === "22023") throw new OwnedBusinessError("invalid-input");
  if (error) throw new OwnedBusinessError("unavailable");
  return data === true;
}

export async function setOwnedBusinessOfferings(session: SupabaseClient, id: string, offerings: string[]) {
  if (!BUSINESS_ID_PATTERN.test(id)) return false;
  const { data: { user } } = await session.auth.getUser();
  if (!user) throw new OwnedBusinessError("not-authenticated");
  const { data, error } = await session.rpc("set_owned_business_offerings", { p_business_id: id, p_offerings: offerings });
  if (error?.code === "22023") throw new OwnedBusinessError("invalid-input");
  if (error) throw new OwnedBusinessError("unavailable");
  return data === true;
}
