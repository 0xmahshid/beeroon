import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { BeeroonIcon } from "@/components/BeeroonIcon";

export default function SiteNavigation({ query = "", active, children }: {
  query?: string;
  active?: "directory" | "register" | "account";
  children?: ReactNode;
}) {
  return (
    <header className="b-header">
      <div className="b-wrap b-nav">
        <Link href={"/" + query} className="b-brand" aria-label="صفحهٔ اصلی بیرون">
          <Image className="b-brand-icon" src="/icons/beeroon-192.png" alt="" width={42} height={42} unoptimized />
          <span>بیرون<span className="b-brand-dot" aria-hidden="true">.</span></span>
        </Link>
        <nav className="b-nav-links" aria-label="منوی اصلی">
          <Link href={"/" + query + "#directory"} aria-current={active === "directory" ? "true" : undefined}>دسته‌ها</Link>
          <Link href={"/register-business" + query} aria-current={active === "register" ? "page" : undefined}>
            <BeeroonIcon name="store" /><span>ثبت کسب‌وکار</span>
          </Link>
        </nav>
        <Link href="/account" className="b-account-link" aria-current={active === "account" ? "page" : undefined}>
          <BeeroonIcon name="user" /> <span>حساب من</span>
        </Link>
      </div>
      {children}
    </header>
  );
}
