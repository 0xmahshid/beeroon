import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import BusinessProfileShare from "@/components/BusinessProfileShare";
import CategoryIcon from "@/components/CategoryIcon";
import EmitViewBusiness from "@/components/EmitViewBusiness";
import ReportForm from "@/components/ReportForm";
import { getBusinessById, getCityBySlug, getDirectory } from "@/lib/data";
import { isValidUuid } from "@/lib/analytics";
import { businessMapUrl, phoneHref, safeWebUrl } from "@/lib/business-contact";
import { getBusinessImageUrl } from "@/lib/business-images";
import { businessProfileUrl } from "@/lib/business-profile-url";
import { computeOpenStatus, formatOpenStatus } from "@/lib/business-hours";
import { locationParams } from "@/components/DirectoryControls";
import type { Business } from "@/lib/types";
import { getNeighborhoodBySlug } from "@/lib/neighborhoods";
import { installmentLabels, isInstallmentMethod } from "@/lib/installments";
import { mergeSocialLinks, SOCIAL_NETWORKS, socialUrl } from "@/lib/social";
import { normalizeDisplay } from "@/lib/persian";
import SocialIcon from "@/components/SocialIcon";
import "./profile-links.css";

type PageParams = Promise<{ id: string }>;
type PageSearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({
  params,
}: {
  params: PageParams;
}): Promise<Metadata> {
  const { id } = await params;
  const business = await getBusinessById(id);
  if (!business) {
    return {
      title: "کسب‌وکار پیدا نشد | بیرون",
      description: "این کسب‌وکار در بیرون پیدا نشد.",
      robots: { index: false, follow: false },
    };
  }
  const city = await getCityBySlug(business.city_id);
  const directory = await getDirectory();
  const category = directory.categories.find((c) => c.id === business.category_id);
  const subcategory = directory.subcategories.find((s) => s.id === business.subcategory_id);

  const titleParts = [business.name];
  if (subcategory) titleParts.push(subcategory.name);
  else if (category) titleParts.push(category.name);
  titleParts.push(city.name);
  titleParts.push("بیرون");
  const title = titleParts.join(" | ");

  const descParts: string[] = [];
  if (business.short_description?.trim()) descParts.push(normalizeDisplay(business.short_description));
  else if (business.description?.trim()) descParts.push(normalizeDisplay(business.description.slice(0, 140)));
  if (category || subcategory) descParts.push(`${subcategory?.name || category?.name} در ${city.name}`);
  if (business.address?.trim()) descParts.push(`نشانی: ${normalizeDisplay(business.address)}`);
  descParts.push("وب‌سایت، شبکه‌های اجتماعی و راه‌های تماس را ببین");
  const description = descParts.join(" · ").slice(0, 200);

  const canonical = businessProfileUrl(business.id);
  const photo = getBusinessImageUrl(business.image_url, business.social_links);
  const ogImage = safeWebUrl(photo) || new URL(photo && /^\/(?![/\\])/.test(photo) ? photo : "/city/beeroon-social.jpg", canonical).href;

  return {
    title,
    description,
    keywords: [business.name, category?.name, subcategory?.name, city.name, "کسب‌وکار محلی", "بیرون"]
      .filter(Boolean)
      .join(", "),
    alternates: { canonical },
    robots: business.is_verified
      ? { index: true, follow: true, googleBot: { index: true, follow: true } }
      : { index: true, follow: true },
    openGraph: {
      title,
      description,
      url: canonical,
      type: "website",
      locale: "fa_IR",
      siteName: "بیرون",
      images: [{ url: ogImage, width: 1200, height: 630, alt: `تصویر ${business.name}` }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImage],
    },
  };
}

function WebsiteIcon({ className = "h-4 w-4" }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 4h6v6"/><path d="m20 4-9 9"/><path d="M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5"/></svg>;
}

function InfoIcon({ type }: { type: "pin" | "phone" | "clock" }) {
  const content = type === "pin" ? <><path d="M12 21s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12Z" /><circle cx="12" cy="9" r="2.4" /></> : type === "phone" ? <path d="M4 4h4l2 5-2.5 1.5a12 12 0 0 0 6 6L15 14l5 2v4a2 2 0 0 1-2 2C9.5 22 2 14.5 2 6a2 2 0 0 1 2-2Z" /> : <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 3" /></>;
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{content}</svg>;
}

function buildLdJson(
  business: Business,
  categoryName: string | undefined,
  cityName: string,
  profileUrl: string,
  website: string | null,
  socialUrls: string[],
) {
  const address = business.address?.trim() ? normalizeDisplay(business.address) : undefined;
  const phone = business.phone?.trim() || undefined;
  const openingHours = business.hours?.trim() || undefined;
  const image = business.image_url || undefined;
  const sameAs = website ? [website, ...socialUrls] : socialUrls;

  return {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: business.name,
    image,
    url: profileUrl,
    telephone: phone,
    address: address
      ? {
          "@type": "PostalAddress",
          streetAddress: address,
          addressLocality: cityName,
          addressCountry: "IR",
        }
      : undefined,
    geo:
      business.lat != null && business.lng != null
        ? {
            "@type": "GeoCoordinates",
            latitude: business.lat,
            longitude: business.lng,
          }
        : undefined,
    priceRange: business.price_tier ? ["$", "$$", "$$$"][business.price_tier - 1] : undefined,
    openingHours,
    description: business.short_description?.trim() || business.description?.trim() || undefined,
    areaServed: cityName,
    category: categoryName,
    sameAs: sameAs.length ? sameAs : undefined,
  };
}

export default async function BusinessPage({ params, searchParams }: { params: PageParams; searchParams: PageSearchParams }) {
  const [{ id }, qp] = await Promise.all([params, searchParams]);
  const [business, directory] = await Promise.all([getBusinessById(id), getDirectory()]);
  if (!business) notFound();

  const city = await getCityBySlug(business.city_id);
  const neighborhood = typeof qp.neighborhood === "string" ? await getNeighborhoodBySlug(city.slug, qp.neighborhood) : null;
  const category = directory.categories.find((item) => item.id === business.category_id);
  const subcategory = directory.subcategories.find((item) => item.id === business.subcategory_id);
  const categoryName = subcategory?.name || category?.name;
  const shop = Array.isArray(business.online_shop_details) ? business.online_shop_details[0] : business.online_shop_details;
  const website = safeWebUrl(shop?.website_url) || safeWebUrl(business.website_url);
  const socials = mergeSocialLinks(business.social_links, business);
  const networks = SOCIAL_NETWORKS.flatMap((network) => {
    const value = socials[network.key];
    const href = value && safeWebUrl(socialUrl(network.key, value));
    return href ? [{ ...network, href }] : [];
  });
  const map = businessMapUrl(business);
  const telephone = phoneHref(business.phone);
  const image = getBusinessImageUrl(business.image_url, business.social_links);
  const hours = computeOpenStatus(business.hours);
  const isShop = business.business_type === "online_shop";
  const place = locationParams(city.slug, neighborhood?.slug);
  const defaultBack = category ? "/category/" + category.slug + (subcategory ? "/" + subcategory.slug : "") + "?" + place : "/?" + place + "#directory";
  const backToSearch = qp.from === "search";
  if (backToSearch) {
    if (typeof qp.q === "string") place.set("q", qp.q.slice(0, 120));
    if (qp.installment === "any" || isInstallmentMethod(qp.installment)) place.set("installment", qp.installment);
  }
  const back = backToSearch ? "/search?" + place : defaultBack;
  const hasDetails = Boolean(business.address || telephone || business.hours);
  const isListed = isValidUuid(business.id);
  const description = business.description?.trim() || business.short_description?.trim();
  const shipping = shop?.shipping_methods?.filter(Boolean).join("، ") || "";
  const payment = shop?.payment_methods?.filter(Boolean).join("، ") || "";
  const installments = installmentLabels(business.installment_methods);
  const profileUrl = businessProfileUrl(business.id);
  const hasLinks = Boolean(website || networks.length);
  const ldJson = JSON.stringify(buildLdJson(business, categoryName, city.name, profileUrl, website, networks.map((network) => network.href))).replace(/</g, "\\u003c");

  return (
    <div className="directory-wrap directory-profile">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson }} />
      {isListed && <EmitViewBusiness businessId={business.id} city={city.slug} neighborhood={neighborhood?.slug} />}
      <div className="directory-back"><Link href={back}>→ {backToSearch ? "برگشت به نتیجه‌ها" : "برگشت به دسته"}</Link></div>

      <section className={"directory-hero profile-hero" + (image ? " has-photo" : "")}>
        <div className="profile-hero-text">
          <p className="directory-kicker"><span aria-hidden="true">●</span> {categoryName || (isShop ? "آنلاین‌شاپ" : "کسب‌وکار محلی")} · {city.name}</p>
          <h1>{business.name}</h1>
          {business.is_verified && <p className="directory-verified">✓ تأییدشده</p>}
          {business.short_description && <p className="profile-intro">{business.short_description}</p>}
          {business.address && <p className="profile-address"><InfoIcon type="pin" /> {business.address}</p>}
          {installments.length > 0 && (
            <a href="#installments" className="profile-installment-jump">خرید اقساطی دارد <span aria-hidden="true">↓</span></a>
          )}
          {(telephone || map) && (
            <div className="directory-actions profile-primary-actions">
              {telephone && <a href={telephone} className="directory-button directory-primary"><InfoIcon type="phone" /> تماس بگیر</a>}
              {map && <a href={map} target="_blank" rel="noreferrer noopener" className={"directory-button" + (!telephone ? " directory-primary" : "")}><InfoIcon type="pin" /> مسیریابی</a>}
            </div>
          )}
        </div>
        {image ? <img src={image} alt={"عکس " + business.name} className="profile-photo" />
          : <div className="directory-category-mark"><CategoryIcon slug={category?.slug || "services"} className="h-12 w-12" /></div>}
      </section>

      <div className="profile-link-grid">
        {hasLinks && (
          <section className="profile-panel profile-link-panel">
            <h2>وب‌سایت و شبکه‌های اجتماعی</h2>
            <ul className="profile-link-list">
              {website && (
                <li><a href={website} target="_blank" rel="noreferrer noopener">
                  <span className="profile-link-icon"><WebsiteIcon /></span>
                  <span>وب‌سایت</span>
                  <span className="profile-link-arrow" aria-hidden="true">↗</span>
                </a></li>
              )}
              {networks.map((network) => (
                <li key={network.key}><a href={network.href} target="_blank" rel="noreferrer noopener">
                  <span className="profile-link-icon"><SocialIcon network={network.key} className="h-5 w-5" style={{ color: network.color }} /></span>
                  <span>{network.label}</span>
                  <span className="profile-link-arrow" aria-hidden="true">↗</span>
                </a></li>
              ))}
            </ul>
          </section>
        )}
        <section className="profile-panel profile-installment-panel" id="installments">
          <h2>خرید اقساطی</h2>
          {installments.length > 0 ? (
            <ul className="profile-installment-list">
              {installments.map((method) => <li key={method}><span aria-hidden="true">✓</span> {method}</li>)}
            </ul>
          ) : <p>شرایط خرید اقساطی اعلام نشده.</p>}
        </section>
      </div>

      <div className="profile-grid">
        {Boolean(business.offerings?.length) && (
          <section className="profile-panel" aria-labelledby="profile-offerings">
            <h2 id="profile-offerings">کالاها و خدمات</h2>
            <ul className="profile-offerings-list">
              {business.offerings?.map(label => <li key={label}>{label}</li>)}
            </ul>
            <p className="profile-offerings-hint">{telephone ? <a href={telephone}>برای پرسیدن سایز یا موجودی امروز تماس بگیر.</a>
              : "برای پرسیدن جزئیات و موجودی امروز، از راه‌های ارتباطی فروشگاه استفاده کن."}</p>
          </section>
        )}
        {hasDetails && (
          <section className="profile-panel">
            <h2>اطلاعات کسب‌وکار</h2>
            <dl className="profile-info">
              {business.address && <div><dt><InfoIcon type="pin" /> نشانی</dt><dd>{business.address}</dd></div>}
              {telephone && <div><dt><InfoIcon type="phone" /> شماره تماس</dt><dd><a href={telephone}><bdi>{business.phone}</bdi></a></dd></div>}
              {business.hours && <div><dt><InfoIcon type="clock" /> ساعت کاری</dt><dd>{business.hours}{hours.kind !== "no_hours" && <span className="profile-hours">{formatOpenStatus(hours)}</span>}</dd></div>}
            </dl>
          </section>
        )}
        {isShop && shop && (shop.specialty_category || shop.shipping_area || shipping || payment) && (
          <section className="profile-panel">
            <h2>خرید از این فروشگاه</h2>
            <dl className="profile-info">
              {shop.specialty_category && <div><dt>چه چیزی می‌فروشد؟</dt><dd>{shop.specialty_category}</dd></div>}
              {shop.shipping_area && <div><dt>ارسال به</dt><dd>{shop.shipping_area}</dd></div>}
              {shipping && <div><dt>روش‌های ارسال</dt><dd>{shipping}</dd></div>}
              {payment && <div><dt>روش‌های پرداخت</dt><dd>{payment}</dd></div>}
            </dl>
          </section>
        )}
        {description && description !== business.short_description?.trim() && (
          <section className="profile-panel">
            <h2>دربارهٔ {business.name}</h2>
            <p className="profile-about">{description}</p>
          </section>
        )}
      </div>

      {isListed && <>
        <details className="profile-panel public-profile-share">
          <summary>اشتراک‌گذاری صفحه</summary>
          <BusinessProfileShare url={profileUrl} />
        </details>
        <div className="profile-report"><ReportForm businessId={business.id} /></div>
      </>}
    </div>
  );
}
