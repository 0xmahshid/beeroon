"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { BeeroonIcon } from "@/components/BeeroonIcon";
import CityPicker from "@/components/CityPicker";
import NeighborhoodPicker from "@/components/NeighborhoodPicker";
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
  const fromDirectory = pathname === "/search" || pathname.startsWith("/category");

  return (
    <header className="b-header">
      <div className="b-wrap b-nav">
        <Link href={"/" + query} className="b-brand" aria-label="صفحهٔ اصلی بیرون">
          <Image className="b-brand-icon" src="/icons/beeroon-192.png" alt="" width={42} height={42} unoptimized />
          <span>بیرون<span className="b-brand-dot" aria-hidden="true">.</span></span>
        </Link>
        <nav className="b-nav-links" aria-label="منوی اصلی">
          <Link href={`/${query}#directory`} aria-current={fromDirectory ? "true" : undefined}>دسته‌ها</Link>
          <Link href={"/register-business" + query} aria-current={pathname === "/register-business" ? "page" : undefined}>
            <BeeroonIcon name="store" /><span>ثبت کسب‌وکار</span>
          </Link>
        </nav>
        <Link href="/account" className="b-account-link" aria-current={pathname.startsWith("/account") ? "page" : undefined}>
          <BeeroonIcon name="user" /> <span>حساب من</span>
        </Link>
      </div>
      {showLocation && (
        <div className="b-wrap b-header-place" aria-label="محدودهٔ جست‌وجو">
          {isCategory && <CityPicker cities={cities} />}
          <NeighborhoodPicker initial={neighborhoods} />
        </div>
      )}
    </header>
  );
}
