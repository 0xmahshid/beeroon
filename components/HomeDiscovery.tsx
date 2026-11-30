"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import CategoryIcon from "@/components/CategoryIcon";
import { BeeroonIcon } from "@/components/BeeroonIcon";
import { onlineShopsHref, ONLINE_SHOPS_LABEL } from "@/lib/online-shop-directory";
import type { City } from "@/lib/types";

const shortcuts = [
  { slug: "food", label: "کافه و غذا", tone: "peach" },
  { slug: "shopping", label: "خرید", tone: "lavender" },
  { slug: "health", label: "پزشک و سلامت", tone: "mint" },
  { slug: "beauty", label: "آرایشگاه", tone: "yellow" },
  { slug: "education", label: "کلاس و آموزش", tone: "lavender" },
  { slug: "technical", label: "تعمیرات", tone: "peach" },
  { slug: "automotive", label: "خدمات خودرو", tone: "yellow" },
  { slug: "family", label: "کودک و خانواده", tone: "mint" },
] as const;

const suggestions = ["لباس بچگانه", "شلوار سوارکاری", "کافه"];

export default function HomeDiscovery({ cities, city, neighborhood, categorySlugs }: {
  cities: City[]; city: City; neighborhood?: string; categorySlugs: string[];
}) {
  const router = useRouter();
  const [selectedCity, setSelectedCity] = useState(city.slug);

  useEffect(() => setSelectedCity(city.slug), [city.slug]);
  const activeNeighborhood = selectedCity === city.slug ? neighborhood : undefined;
  const place = new URLSearchParams({ city: selectedCity });
  if (activeNeighborhood) place.set("neighborhood", activeNeighborhood);
  const directory = new Set(categorySlugs);

  function changeCity(value: string) {
    setSelectedCity(value);
    try {
      localStorage.setItem("beeroon:lastCity", value);
      localStorage.removeItem("beeroon:lastNeighborhood");
    } catch {
      // The current selection works with storage disabled.
    }
    router.replace("/?city=" + encodeURIComponent(value), { scroll: false });
  }

  return (
    <>
      <section className="b-wrap b-intro" aria-labelledby="home-heading">
        <div className="b-hero">
          <div className="b-hero-content">
            <p className="b-welcome">
              <span className="b-welcome-pin" aria-hidden="true"><BeeroonIcon name="pin" /></span>
              سلام، به بیرون خوش اومدی!
            </p>
            <h1 id="home-heading">قبل از بیرون رفتن،{" "}<br /><span>بیرون رو چک کن</span></h1>
            <p className="b-hero-description">شهرت رو انتخاب کن و کافه، فروشگاه یا خدمتی که می‌خوای پیدا کن.</p>
            <form action="/search" method="get" role="search" className="b-hero-search">
              <div className="b-hero-field b-hero-city">
                <label htmlFor="home-city">شهر</label>
                <div className="b-hero-input">
                  <BeeroonIcon name="pin" />
                  <select id="home-city" name="city" value={selectedCity} onChange={(event) => changeCity(event.target.value)}>
                    {cities.map((option) => <option key={option.id} value={option.slug}>{option.name}</option>)}
                  </select>
                </div>
              </div>
              <div className="b-hero-field b-hero-query">
                <label htmlFor="home-query">دنبال چی می‌گردی؟</label>
                <input id="home-query" name="q" type="search" enterKeyHint="search" placeholder="مثلاً کافه یا تعمیرکار" autoComplete="off" maxLength={100} />
              </div>
              {activeNeighborhood && <input type="hidden" name="neighborhood" value={activeNeighborhood} />}
              <button type="submit" className="b-button b-button-coral"><BeeroonIcon name="search" /> جست‌وجو</button>
            </form>
            <div className="b-suggestions" aria-label="پیشنهاد جست‌وجو">
              <span>مثلاً</span>
              <Link href={"/search?" + new URLSearchParams({ ...Object.fromEntries(place), installment: "any" })}>خرید قسطی</Link>
              {suggestions.map((name) => {
                const params = new URLSearchParams(place);
                params.set("q", name);
                return <Link key={name} href={"/search?" + params}>{name}</Link>;
              })}
            </div>
          </div>
          <div className="b-hero-art" aria-hidden="true">
            <div className="b-hero-photo">
              <Image src="/city/cafe.webp" alt="" width={1120} height={701} sizes="(max-width: 800px) 92vw, 480px" priority />
            </div>
            <span className="b-photo-pin"><BeeroonIcon name="pin" /></span>
            <span className="b-photo-sparkle">✦</span>
          </div>
        </div>
      </section>

      <section id="directory" className="b-wrap b-home-section" aria-labelledby="directory-heading">
        <div className="b-section-head">
          <h2 id="directory-heading">از دسته‌ها شروع کن</h2>
          <Link href={"/search?" + place} className="b-section-link">
            همهٔ کسب‌وکارها <BeeroonIcon name="left" />
          </Link>
        </div>
        <ul className="b-shortcuts">
          {shortcuts.filter((shortcut) => directory.has(shortcut.slug)).map(({ slug, label, tone }) => (
            <li key={slug}>
              <Link href={`/category/${slug}?${place}`} className="b-shortcut" data-tone={tone}>
                <span className="b-shortcut-icon"><CategoryIcon slug={slug} /></span>
                <span>{label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="b-wrap b-home-section" aria-labelledby="online-heading">
        <Link className="b-online-entry" href={onlineShopsHref(selectedCity)}>
          <span className="b-online-entry-icon"><CategoryIcon slug="online-shops" /></span>
          <div>
            <h2 id="online-heading">{ONLINE_SHOPS_LABEL}</h2>
            <p>با انتخاب شهر و نوع محصول، فروشگاه آنلاین پیدا کن.</p>
          </div>
          <span className="b-online-entry-arrow" aria-hidden="true"><BeeroonIcon name="left" /></span>
        </Link>
      </section>
    </>
  );
}
