import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import BusinessCard from "@/components/BusinessCard";
import { BeeroonIcon } from "@/components/BeeroonIcon";
import { DEFAULT_CITY_SLUG } from "@/lib/cities";
import { getBusinesses, getCities, getDirectory } from "@/lib/data";
import { getNeighborhoodBySlug } from "@/lib/neighborhoods";
import type { Category, City } from "@/lib/types";
import HomeDiscovery from "@/components/HomeDiscovery";
import "./home.css";

function makeQuery(city: string, neighborhood?: string) {
  const place = new URLSearchParams({ city });
  if (neighborhood) place.set("neighborhood", neighborhood);
  return place;
}

async function LocalListings({ city, neighborhood, categories }: {
  city: City; neighborhood?: string; categories: Category[];
}) {
  const businesses = (await getBusinesses({ businessType: "physical", citySlug: city.slug, neighborhoodSlug: neighborhood })).slice(0, 3);
  if (!businesses.length) return null;

  const categoryNames = new Map(categories.map((category) => [category.id, category.name]));
  return (
    <section className="b-wrap b-home-section" aria-labelledby="local-heading">
      <div className="b-section-head">
        <h2 id="local-heading">کسب‌وکارهای حضوری {city.name}</h2>
        <Link href={"/search?" + makeQuery(city.slug, neighborhood)} className="b-section-link">
          نمایش همه <BeeroonIcon name="left" />
        </Link>
      </div>
      <div className="b-home-listings">
        {businesses.map((business) => (
          <BusinessCard key={business.id} b={business} categoryName={categoryNames.get(business.category_id)} />
        ))}
      </div>
    </section>
  );
}

type Params = Promise<{ city?: string | string[]; neighborhood?: string | string[] }>;

export default async function Home({ searchParams }: { searchParams: Params }) {
  const [query, cities, { categories }] = await Promise.all([searchParams, getCities(), getDirectory()]);
  const city = cities.find((item) => item.slug === query.city)
    ?? cities.find((item) => item.slug === DEFAULT_CITY_SLUG)
    ?? cities[0];
  const neighborhood = await getNeighborhoodBySlug(city.slug, typeof query.neighborhood === "string" ? query.neighborhood : undefined);
  const place = makeQuery(city.slug, neighborhood?.slug);

  return (
    <div className="b-home">
      <HomeDiscovery cities={cities} city={city} neighborhood={neighborhood?.slug} categorySlugs={categories.map((category) => category.slug)} />

      <Suspense fallback={null}>
        <LocalListings city={city} neighborhood={neighborhood?.slug} categories={categories} />
      </Suspense>

      <section className="b-wrap b-home-section b-owners-section" aria-labelledby="owners-heading">
        <div className="b-owners">
          <div className="b-owners-content">
            <span className="b-owners-icon"><BeeroonIcon name="store" /></span>
            <h2 id="owners-heading">کسب‌وکار داری؟</h2>
            <p>رایگان معرفی‌اش کن. بعد از بررسی، مشتری‌ها می‌تونن پیدات کنن.</p>
            <div className="b-owners-actions">
              <Link href={"/register-business?" + place} className="b-button b-button-dark">ثبت کسب‌وکار <BeeroonIcon name="left" /></Link>
              <Link href={"/register-online-shop?" + place} className="b-button b-button-outline">ثبت فروشگاه آنلاین</Link>
            </div>
          </div>
          <Image src="/city/florist.webp" alt="" width={900} height={600} sizes="(max-width: 720px) 91vw, 450px" />
        </div>
      </section>
    </div>
  );
}
