import type { SocialLinks } from "@/lib/social";
import type { Business, InstallmentMethod, OnlineShopDetails } from "@/lib/types";

export type OwnedBusinessFields = {
  name: string;
  city_id: string;
  phone: string;
  show_phone?: boolean;
  installment_methods?: InstallmentMethod[];
  offerings?: string[];
  category_id?: string | null;
  subcategory_id?: string | null;
  address?: string | null;
  neshan?: string | null;
  hours?: string | null;
  website_url?: string | null;
  social_links?: SocialLinks;
  short_description?: string | null;
  description?: string | null;
  image_url?: string | null;
};

export type OwnedShopFields = Pick<OnlineShopDetails,
  "sales_type" | "shipping_area" | "shipping_methods" | "payment_methods" | "specialty_category">;

export type BusinessSubmissionInput = {
  business: OwnedBusinessFields;
  shop?: OwnedShopFields;
  retryId?: string;
  requestId?: string;
};

export type OwnedBusinessDraft = OwnedBusinessFields & {
  id: string;
  show_phone: boolean;
  installment_methods: InstallmentMethod[];
  business_type: Business["business_type"];
  rejection_reason: string | null;
  shop: OwnedShopFields | null;
};

export type OwnedBusinessEditReview = {
  status: "pending" | "rejected" | "approved";
  version: number;
  rejection_reason: string | null;
  submitted_at: string;
  decided_at: string | null;
};

export type OwnedBusinessEditDraft = OwnedBusinessDraft & {
  edit_review: OwnedBusinessEditReview | null;
  published_at: string | null;
};

export const BUSINESS_ID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
