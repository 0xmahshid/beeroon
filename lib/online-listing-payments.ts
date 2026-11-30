export const ONLINE_LISTING_FEE_TOMAN = 180_000;
export const ONLINE_LISTING_RECEIPT_BUCKET = "online-listing-receipts";

export type OnlineListingPaymentStatus = "awaiting_payment" | "pending_review" | "approved" | "rejected" | "changes_requested";

export type OnlineListingPayment = {
  id: string;
  business_id: string | null;
  owner_id: string | null;
  business_name: string;
  city_id: string | null;
  listing_version: number;
  amount_toman: number;
  recipient_card: string | null;
  recipient_name: string | null;
  status: OnlineListingPaymentStatus;
  has_receipt: boolean;
  created_at: string;
  submitted_at: string | null;
  reviewed_at: string | null;
  rejection_reason: string | null;
};
