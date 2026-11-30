"use client";

import { usePathname, useSearchParams } from "next/navigation";
import SiteNavigation from "@/components/SiteNavigation";
import CityPicker from "@/components/CityPicker";
import NeighborhoodPicker from "@/components/NeighborhoodPicker";
import { ONLINE_SHOPS_PATH } from "@/lib/online-shop-directory";
import type { City, Neighborhood } from "@/lib/types";

export default function Header({ cities, neighborhoods }: { cities: City[]; neighborhoods: Neighborhood[] }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const place = new URLSearchParams();
  const city = searchParams.get("city");
  const neighborhood = searchParams.get("neighborhood");
  if (city) place.set("city", city);
  if (neighborhood) place.set("neighborhood", neighborhood);
  const query = place.size ? "?" + place.toString() : "";
  const isCategory = pathname.startsWith("/category/");
  const showLocation = isCategory || pathname === "/search";
  const active = pathname === ONLINE_SHOPS_PATH
    ? "online" : showLocation ? "directory"
    : pathname === "/register-business" || pathname === "/register-online-shop"
      ? "register"
      : pathname.startsWith("/account") ? "account" : undefined;

  return (
    <SiteNavigation query={query} city={city ?? undefined} active={active}>
      {showLocation && (
        <div className="b-wrap b-header-place" aria-label="محدودهٔ جست‌وجو">
          {isCategory && <CityPicker cities={cities} />}
          <NeighborhoodPicker initial={neighborhoods} />
        </div>
      )}
    </SiteNavigation>
  );
}
