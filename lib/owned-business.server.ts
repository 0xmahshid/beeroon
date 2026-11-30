import type { SupabaseClient } from "@supabase/supabase-js";
import { getBusinessImageUrl } from "@/lib/business-images";
import { createSupabaseServiceClient } from "@/lib/supabase-service";
import {
  BUSINESS_ID_PATTERN,
  type BusinessSubmissionInput, type OwnedBusinessDraft, type OwnedBusinessEditDraft,
  type OwnedBusinessEditReview, type OwnedBusinessFields, type OwnedShopFields,
} from "@/lib/owned-business";
import { mergeSocialLinks } from "@/lib/social";
import type { Business, OnlineShopDetails } from "@/lib/types";

type OwnedBusinessErrorCode = "invalid-input" | "not-authenticated" | "retry-unavailable" | "unavailable"
  | "edit-unavailable" | "edit-pending" | "edit-stale" | "telegram-required" | "online-city-fixed"
  | "online-subcategory-required" | "storefront-in-use";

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
  edit_review: OwnedBusinessEditReview | null;
  businesses: RecordStatus;
};

type OwnedBusinessRecordRow = Omit<OwnedBusinessRecord, "edit_review">;

const editReviewColumns = "status,version,rejection_reason,submitted_at,decided_at";

export async function listOwnedBusinesses(supabase: SupabaseClient, ownerId: string) {
  const { data, error } = await supabase.from("business_reviews")
    .select("version,reviewed_at,rejection_reason,businesses!inner(id,name,status,business_type,city_id,installment_methods,offerings,created_at,updated_at)")
    .eq("owner_id", ownerId)
    .order("submitted_at", { ascending: false })
    .limit(100);
  if (error) throw new OwnedBusinessError("unavailable");
  const rows = (data ?? []) as unknown as OwnedBusinessRecordRow[];
  const approved = new Map(rows.filter(({ businesses }) => businesses.status === "approved")
    .map(({ businesses, version }) => [businesses.id, version]));
  const editReviews = new Map<string, OwnedBusinessEditReview>();
  if (approved.size) {
    const { data: edits, error: editError } = await supabase.from("business_edit_reviews")
      .select("business_id,base_listing_version," + editReviewColumns)
      .eq("owner_id", ownerId)
      .in("business_id", [...approved.keys()]);
    if (editError) throw new OwnedBusinessError("unavailable");
    for (const { business_id, base_listing_version, ...edit } of (edits ?? []) as unknown as
      (OwnedBusinessEditReview & { business_id: string; base_listing_version: number })[]) {
      if (base_listing_version === approved.get(business_id)) editReviews.set(business_id, edit);
    }
  }
  return rows.map(({ businesses: business, ...review }): OwnedBusinessRecord => ({
    ...review,
    businesses: { ...business, installment_methods: business.installment_methods ?? [] },
    edit_review: editReviews.get(business.id) ?? null,
  }));
}

type DraftRecord = {
  version: number;
  rejection_reason: string | null;
  verification_phone: string | null;
  businesses: Business;
};

async function getDraftRecord(
  supabase: SupabaseClient,
  ownerId: string,
  id: string,
  kind: Business["business_type"],
  status: "rejected" | "approved",
): Promise<DraftRecord | null> {
  if (!BUSINESS_ID_PATTERN.test(id)) return null;
  const { data, error } = await supabase.from("business_reviews")
    .select("version,rejection_reason,verification_phone,businesses!inner(*,online_shop_details(*))")
    .eq("owner_id", ownerId)
    .eq("business_id", id)
    .eq("businesses.status", status)
    .eq("businesses.business_type", kind)
    .maybeSingle();
  if (error) throw new OwnedBusinessError("unavailable");
  return data as unknown as DraftRecord | null;
}

function toDraft(record: DraftRecord): OwnedBusinessDraft {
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
    image_url: getBusinessImageUrl(business.image_url, business.social_links),
    social_links: mergeSocialLinks(business.social_links, business),
    business_type: business.business_type,
    rejection_reason: record.rejection_reason,
    shop: detail,
  };
}

export async function getOwnedBusinessDraft(
  supabase: SupabaseClient, ownerId: string, id: string, kind: Business["business_type"],
): Promise<OwnedBusinessDraft | null> {
  const record = await getDraftRecord(supabase, ownerId, id, kind, "rejected");
  return record ? toDraft(record) : null;
}

export async function getOwnedBusinessEdit(
  supabase: SupabaseClient, ownerId: string, id: string, kind: Business["business_type"],
): Promise<OwnedBusinessEditDraft | null> {
  const record = await getDraftRecord(supabase, ownerId, id, kind, "approved");
  if (!record) return null;
  const { data, error } = await supabase.from("business_edit_reviews")
    .select(editReviewColumns + ",draft_business,draft_online_shop")
    .eq("owner_id", ownerId)
    .eq("business_id", id)
    .eq("base_listing_version", record.version)
    .maybeSingle();
  if (error) throw new OwnedBusinessError("unavailable");
  const published = toDraft(record);
  const published_at = record.businesses.updated_at ?? record.businesses.created_at;
  if (!data) return { ...published, published_at, edit_review: null };
  const { draft_business, draft_online_shop, ...edit_review } = data as unknown as OwnedBusinessEditReview & {
    draft_business: OwnedBusinessFields | null;
    draft_online_shop: OwnedShopFields | null;
  };
  const draft = edit_review.status === "rejected" && draft_business
    ? { ...published, ...draft_business, shop: draft_online_shop }
    : published;
  return { ...draft, rejection_reason: edit_review.rejection_reason, published_at, edit_review };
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
  if (error?.message === "telegram-required" || error?.message === "online-city-fixed" ||
      error?.message === "online-subcategory-required" || error?.message === "storefront-in-use") {
    throw new OwnedBusinessError(error.message);
  }
  if (error?.code === "22023" || error?.code === "22P02") throw new OwnedBusinessError("invalid-input");
  throw new OwnedBusinessError("unavailable");
}

export async function submitOwnedBusinessEdit(
  session: SupabaseClient, input: BusinessSubmissionInput, id: string, publishedAt?: string | null,
) {
  if (!BUSINESS_ID_PATTERN.test(id) || !input.requestId || !BUSINESS_ID_PATTERN.test(input.requestId) || input.retryId ||
      (publishedAt != null && !Number.isFinite(Date.parse(publishedAt)))) {
    throw new OwnedBusinessError("invalid-input");
  }
  const { data: { user } } = await session.auth.getUser();
  if (!user) throw new OwnedBusinessError("not-authenticated");
  const service = createSupabaseServiceClient();
  if (!service) throw new OwnedBusinessError("unavailable");
  const { data, error } = await service.rpc("submit_owned_business_edit", {
    p_owner_id: user.id,
    p_business_id: id,
    p_business: input.business,
    p_shop: input.shop ?? null,
    p_request_id: input.requestId,
    p_published_at: publishedAt ?? null,
  }).single<{ business_id: string; version: number; is_new: boolean }>();

  if (data) return data;
  switch (error?.message) {
    case "edit-unavailable":
    case "edit-pending":
    case "edit-stale":
    case "not-authenticated":
    case "telegram-required":
    case "online-city-fixed":
    case "online-subcategory-required":
    case "storefront-in-use":
      throw new OwnedBusinessError(error.message);
  }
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
