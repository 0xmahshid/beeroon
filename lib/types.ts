export type City = {
  id: string;
  name: string;
  slug: string;
  active: boolean;
};

export type Neighborhood = {
  id: string;
  citySlug: string;
  name: string;
  slug: string;
  centerLat: number;
  centerLng: number;
};

export type Category = {
  id: string;
  name: string;
  slug: string;
  icon: string | null;
};

export type Subcategory = {
  id: string;
  category_id: string;
  name: string;
  slug: string;
};

export type OnlineShopDetails = {
  business_id: string;
  website_url: string | null;
  sales_type: "retail" | "wholesale" | "both";
  shipping_area: string;
  shipping_methods: string[];
  payment_methods: string[];
  specialty_category: string;
  created_at: string;
  updated_at: string;
};

import type { SocialLinks } from "./social";

export type InstallmentMethod = "direct" | "digipay" | "snapppay";

export type Business = {
  id: string;
  name: string;
  city_id: string;
  business_type: "physical" | "online_shop";
  category_id: string;
  subcategory_id: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  phone: string | null;
  installment_methods?: InstallmentMethod[];
  social_links: SocialLinks | null;
  image_url?: string | null;
  instagram: string | null;
  telegram: string | null;
  bale: string | null;
  whatsapp: string | null;
  neshan: string | null;
  hours: string | null;
  price_tier: 1 | 2 | 3 | null;
  is_supporter: boolean;
  pinned_until?: string | null;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  updated_at?: string | null;
  verified_at?: string | null;
  short_description?: string | null;
  description?: string | null;
  offerings?: string[];
  website_url?: string | null;
  online_shop_details?: OnlineShopDetails | OnlineShopDetails[] | null;
  search_terms?: string[] | null;
  neighborhood_slug?: string | null;
  is_verified?: boolean;
  distanceKm?: number;
  score?: number;
  matchReason?: string;
  matchedOffering?: string;
  promoted?: boolean;
};
