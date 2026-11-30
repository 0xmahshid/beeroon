import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import Header from "@/components/Header";
import SiteNavigation from "@/components/SiteNavigation";
import HydrateLocationFromStorage from "@/components/HydrateLocationFromStorage";
import { getCities } from "@/lib/data";
import { getNeighborhoods } from "@/lib/neighborhoods";
import { ONLINE_SHOPS_LABEL, ONLINE_SHOPS_PATH } from "@/lib/online-shop-directory";
import PwaRegistration from "./pwa";
import { shellStyles } from "./shell-styles";
import "./globals.css";

const title = "بیرون | قبل از بیرون رفتن، بیرون رو چک کن";
const description = "کافه، فروشگاه یا خدمات شهرت را پیدا کن و نشانی، ساعت کاری و راه تماس را ببین.";
const publicSite = process.env.BEEROON_PUBLIC_PROFILE_ORIGIN || process.env.NEXT_PUBLIC_SITE_URL;

export const metadata: Metadata = {
  metadataBase: publicSite ? new URL(publicSite) : undefined,
  title,
  description,
  icons: { icon: "/icons/beeroon-192.png", apple: "/icons/beeroon-180.png" },
  appleWebApp: { capable: true, title: "بیرون", statusBarStyle: "default" },
  openGraph: {
    title,
    description,
    type: "website",
    locale: "fa_IR",
    siteName: "بیرون",
    images: [{ url: "/city/beeroon-social.jpg", width: 1200, height: 630, alt: "کافه‌ای در شهر" }],
  },
  twitter: { card: "summary_large_image", images: ["/city/beeroon-social.jpg"] },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = { themeColor: "#fffbf4" };

async function SiteHeader() {
  const [cities, neighborhoods] = await Promise.all([getCities(), getNeighborhoods()]);
  return <Header cities={cities} neighborhoods={neighborhoods} />;
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl">
      <head>
        <style id="beeroon-shell">{shellStyles}</style>
        <link rel="manifest" href="/manifest.webmanifest" />
      </head>
      <body>
        <a className="b-skip" href="#main-content">رفتن به محتوای صفحه</a>
        <Suspense fallback={<SiteNavigation />}>
          <SiteHeader />
        </Suspense>
        <Suspense fallback={null}>
          <HydrateLocationFromStorage />
        </Suspense>
        <main id="main-content" tabIndex={-1}>{children}</main>
        <footer className="b-footer">
          <div className="b-wrap b-footer-inner">
            <Link href="/" className="b-brand b-footer-brand">بیرون<span className="b-brand-dot" aria-hidden="true">.</span></Link>
            <div className="b-footer-links">
              <Link href="/#directory">دسته‌ها</Link>
              <Link href={ONLINE_SHOPS_PATH}>{ONLINE_SHOPS_LABEL}</Link>
              <Link href="/register-business">ثبت کسب‌وکار</Link>
              <Link href="/register-online-shop">ثبت فروشگاه آنلاین</Link>
              <Link href="/privacy">حریم خصوصی</Link>
              <a href="/downloads/beeroon-android.apk" download>دانلود اندروید</a>
              <a href="https://t.me/Beeroonbot" rel="noopener noreferrer">ربات پیگیری</a>
              <PwaRegistration />
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
