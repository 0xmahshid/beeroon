import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import BusinessProfileShare from "@/components/BusinessProfileShare";
import CategoryIcon from "@/components/CategoryIcon";
import EmitViewBusiness from "@/components/EmitViewBusiness";
import ReportForm from "@/components/ReportForm";
import { getBusinessById, getCities, getCityBySlug, getDirectory } from "@/lib/data";
import { isValidUuid } from "@/lib/analytics";
import { businessMapUrl, phoneHref, safeWebUrl } from "@/lib/business-contact";
import { getBusinessImageUrl } from "@/lib/business-images";
import { businessProfileUrl } from "@/lib/business-profile-url";
import { computeOpenStatus, formatOpenStatus } from "@/lib/business-hours";
import { locationParams } from "@/components/DirectoryControls";
import type { Business } from "@/lib/types";
import { getNeighborhoodBySlug } from "@/lib/neighborhoods";
import { installmentLabels, isInstallmentMethod } from "@/lib/installments";
import { onlineShopDetails, onlineShopsHref, ONLINE_SHOPS_LABEL, ONLINE_SHOPS_SLUG } from "@/lib/online-shop-directory";
import { mergeSocialLinks, SOCIAL_NETWORKS, socialUrl, type SocialNetworkKey } from "@/lib/social";
import { normalizeDisplay } from "@/lib/persian";
import { PAYMENT_OPTIONS, SHIPPING_OPTIONS } from "@/lib/registration";
import SocialIcon from "@/components/SocialIcon";
import "./profile-links.css";

type PageParams = Promise<{ id: string }>;
type PageSearchParams = Promise<Record<string, string | string[] | undefined>>;
type ContactType = SocialNetworkKey | "website" | "phone" | "map";
type Contact = { key: ContactType; label: string; href: string; detail?: string };
const salesLabels = { retail: "خرده‌فروشی", wholesale: "عمده‌فروشی", both: "خرده‌فروشی و عمده‌فروشی" };

function displayImage(business: Business) {
  const image = getBusinessImageUrl(business.image_url, business.social_links)?.trim();
  return image && /^\/(?!\/)/.test(image) && !/[\\\u0000-\u0020]/u.test(image) ? image : safeWebUrl(image);
}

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
  const ogImage = new URL(displayImage(business) || "/city/beeroon-social.jpg", canonical).href;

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

const profileIcons = {
  map: <><path d="M12 21s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12Z" /><circle cx="12" cy="9" r="2.4" /></>,
  phone: <path d="M4.6 4h3.2l2 4.7-2 1.6a13 13 0 0 0 5.9 5.9l1.6-2 4.7 2v3.2a1.6 1.6 0 0 1-1.6 1.6A15.4 15.4 0 0 1 3 5.6 1.6 1.6 0 0 1 4.6 4Z" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 3" /></>,
  website: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></>,
  external: <path d="M8 16 17 7M8 7h9v9" />,
  back: <path d="M4.5 12h15m-6-6 6 6-6 6" />,
  contact: <path d="M19 11a7 7 0 0 1-7 7H5l1.2-3.1A7 7 0 1 1 19 11ZM9 11h6" />,
  package: <><path d="m3 7 9-4 9 4v10l-9 4-9-4V7Z"/><path d="m3 7 9 4 9-4m-9 4v10m-4.5-16 9 4"/></>,
  wallet: <><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18m-14 4h3"/></>,
  share: <><path d="M8 11H5v9h14v-9h-3M12 15V4m-4 4 4-4 4 4" /></>,
  check: <path d="m5 12 4 4L19 6" />,
};

function ProfileIcon({ name }: { name: keyof typeof profileIcons }) {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{profileIcons[name]}</svg>;
}

function ContactMark({ type }: { type: ContactType }) {
  return (
    <span className="place-profile-contact-icon" data-contact={type}>
      {type === "website" || type === "phone" || type === "map" ? <ProfileIcon name={type} /> : <SocialIcon network={type} />}
    </span>
  );
}

function ContactAction({ item, primary = false, children }: { item: Contact; primary?: boolean; children?: ReactNode }) {
  const external = item.key !== "phone";
  return <a className={`place-profile-action${primary ? " is-primary" : ""}`} href={item.href}
    target={external ? "_blank" : undefined} rel={external ? "noopener noreferrer" : undefined}>
    <ContactMark type={item.key} />{children || item.label}
  </a>;
}

function methodNames(values: string[] | null | undefined, options: readonly (readonly [string, string])[]) {
  const names = (values ?? []).flatMap((value) => typeof value === "string" && value.trim()
    ? [options.find(([key]) => key === value)?.[1] ?? value.trim()] : []);
  return [...new Set(names)].join("، ");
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
  const phone = phoneHref(business.phone)?.slice("tel:".length);
  const openingHours = business.hours?.trim() || undefined;
  const source = displayImage(business);
  const image = source ? new URL(source, profileUrl).href : undefined;
  const sameAs = [...new Set(website ? [website, ...socialUrls] : socialUrls)];

  return {
    "@context": "https://schema.org",
    "@type": business.business_type === "online_shop" ? "OnlineStore" : "LocalBusiness",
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
  const shop = onlineShopDetails(business);
  const isShop = business.business_type === "online_shop";
  const website = safeWebUrl(shop?.website_url) || safeWebUrl(business.website_url);
  const telephone = phoneHref(business.phone);
  const map = businessMapUrl(business);
  const image = displayImage(business);
  const hours = computeOpenStatus(business.hours);
  const address = business.address?.trim();
  const currentHours = !isShop && hours.kind !== "no_hours" ? formatOpenStatus(hours) : null;
  const open = hours.kind === "open_24" || hours.kind === "open_until";

  const socials = mergeSocialLinks(business.social_links, business);
  const networks: Contact[] = SOCIAL_NETWORKS.flatMap((network) => {
    const value = socials[network.key]?.trim();
    const href = value && safeWebUrl(socialUrl(network.key, value));
    return href ? [{ key: network.key, label: network.label, href }] : [];
  });
  const websiteContact: Contact | null = website ? { key: "website", label: "وب‌سایت", href: website, detail: new URL(website).hostname } : null;
  const phoneContact: Contact | null = telephone ? { key: "phone", label: "تماس تلفنی", href: telephone, detail: business.phone?.trim() } : null;
  const mapContact: Contact | null = map ? { key: "map", label: "مسیریابی", href: map } : null;
  const onlineContacts = websiteContact ? [websiteContact, ...networks] : networks;
  const contacts = phoneContact ? [...onlineContacts, phoneContact] : onlineContacts;
  const primary = isShop ? (onlineContacts[0] || phoneContact || mapContact) : (phoneContact || mapContact || onlineContacts[0]);
  const secondary = primary?.key !== "map" && mapContact;
  const moreContacts = primary && contacts.some((item) => item.key !== primary.key);

  const place = locationParams(city.slug, neighborhood?.slug);
  let back = category ? "/category/" + category.slug + (subcategory ? "/" + subcategory.slug : "") + "?" + place : "/?" + place + "#directory";
  let backLabel = category ? "برگشت به دسته" : "دیدن کسب‌وکارهای شهر";
  if (qp.from === "search") {
    if (typeof qp.q === "string") place.set("q", qp.q.slice(0, 120));
    if (qp.installment === "any" || isInstallmentMethod(qp.installment)) place.set("installment", qp.installment);
    back = "/search?" + place;
    backLabel = "برگشت به نتیجه‌ها";
  } else if (isShop || qp.from === "online-shops") {
    const fromOnline = qp.from === "online-shops";
    const returnCity = fromOnline ? (await getCities()).find((item) => item.active && item.slug === qp.city) : null;
    const onlineCategory = directory.categories.find((item) => item.slug === ONLINE_SHOPS_SLUG);
    const onlineSubcategory = fromOnline && directory.subcategories.find((item) => item.category_id === onlineCategory?.id && item.slug === qp.online_category);
    const query = fromOnline && typeof qp.q === "string" ? qp.q.slice(0, 120) : undefined;
    const installment = fromOnline && (qp.installment === "any" || isInstallmentMethod(qp.installment)) ? qp.installment : undefined;
    back = onlineShopsHref(returnCity?.slug ?? city.slug, onlineSubcategory ? onlineSubcategory.slug : undefined, query, installment);
    backLabel = `برگشت به ${ONLINE_SHOPS_LABEL}`;
  }

  const isListed = isValidUuid(business.id);
  const intro = business.short_description?.trim();
  const description = business.description?.trim();
  const shipping = methodNames(shop?.shipping_methods, SHIPPING_OPTIONS);
  const payment = methodNames(shop?.payment_methods, PAYMENT_OPTIONS);
  const sales = shop && salesLabels[shop.sales_type];
  const installments = installmentLabels(business.installment_methods);
  const profileUrl = businessProfileUrl(business.id);
  const ldJson = JSON.stringify(buildLdJson(business, categoryName, city.name, profileUrl, website, networks.map((network) => network.href))).replace(/</g, "\\u003c");

  return (
    <article className="place-profile">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson }} />
      {isListed && <EmitViewBusiness businessId={business.id} city={city.slug} neighborhood={neighborhood?.slug} />}
      <nav className="place-profile-back directory-back" aria-label="مسیر برگشت">
        <Link href={back}><ProfileIcon name="back" />{backLabel}</Link>
      </nav>

      <header className={`place-profile-hero${isShop ? " is-online" : ""}`}>
        <div className="place-profile-heading">
          <div className="place-profile-overview">
            <div className="place-profile-title">
              <p className="place-profile-category">{isShop ? "فروشگاه آنلاین" : categoryName || "کسب‌وکار محلی"} <span aria-hidden="true">·</span> {city.name}</p>
              <h1>{business.name}</h1>
            </div>
            <div className={image ? "place-profile-photo" : "place-profile-mark"}>
              {image ? <img src={image} alt={`عکس ${business.name}`} width="480" height="360" fetchPriority="high" />
                : <CategoryIcon slug={category?.slug || "services"} className="place-profile-category-icon" />}
            </div>
            {intro && <p className="place-profile-intro">{intro}</p>}
            {(business.is_verified || installments.length > 0 || currentHours) && <ul className="place-profile-facts">
              {business.is_verified && <li><ProfileIcon name="check" />تأییدشده</li>}
              {currentHours && <li className={open ? "is-open" : "is-closed"}><ProfileIcon name="clock" />{currentHours}</li>}
              {installments.length > 0 && <li className="has-action"><a href="#installments"><ProfileIcon name="wallet" />خرید اقساطی دارد</a></li>}
            </ul>}
          </div>
          {primary && <div className="place-profile-quick-actions" aria-label="راه‌های دسترسی سریع">
            <ContactAction item={primary} primary>
              {primary.key === "website" && isShop ? "رفتن به سایت فروشگاه" : primary.key === "phone" ? "تماس بگیر" : primary.label}
            </ContactAction>
            {secondary && <ContactAction item={secondary} />}
            {moreContacts && <a className="place-profile-action" href="#contacts"><ProfileIcon name="contact" />{isShop ? "راه‌های سفارش" : "راه‌های ارتباط"}</a>}
          </div>}
        </div>
      </header>

      <div className="place-profile-content">
        <section className={`place-profile-panel place-profile-contact-panel${isShop ? " is-online" : ""}`} id="contacts" aria-labelledby="profile-contacts-heading">
          <h2 id="profile-contacts-heading"><ProfileIcon name="contact" />{isShop ? "راه‌های ارتباط و سفارش" : "راه‌های ارتباط"}</h2>
          {contacts.length > 0 ? <ul className="profile-link-list">
            {contacts.map((item) => (
              <li key={item.key} data-contact={item.key}><a href={item.href} target={item.key !== "phone" ? "_blank" : undefined}
                rel={item.key !== "phone" ? "noopener noreferrer" : undefined}>
                <ContactMark type={item.key} />
                <span className="place-profile-contact-text">
                  <strong>{item.label}</strong>
                  {item.detail && <bdi dir="ltr">{item.detail}</bdi>}
                </span>
                {item.key !== "phone" && <ProfileIcon name="external" />}
              </a></li>
            ))}
          </ul> : <p className="place-profile-muted">راه ارتباطی برای این صفحه ثبت نشده.</p>}
        </section>

        <div className="place-profile-listings">
          {isShop && shop && (shop.specialty_category || shop.shipping_area || shipping || payment || sales) && (
            <section className="place-profile-panel" aria-labelledby="shop-order-heading">
              <h2 id="shop-order-heading"><ProfileIcon name="package" />خرید و ارسال</h2>
              <dl className="place-profile-info">
                {shop.specialty_category && <div><dt>محصولات فروشگاه</dt><dd>{shop.specialty_category}</dd></div>}
                {shop.shipping_area && <div><dt>ارسال به</dt><dd>{shop.shipping_area}</dd></div>}
                {shipping && <div><dt>روش‌های ارسال</dt><dd>{shipping}</dd></div>}
                {payment && <div><dt>روش‌های پرداخت</dt><dd>{payment}</dd></div>}
                {sales && <div><dt>نوع فروش</dt><dd>{sales}</dd></div>}
              </dl>
            </section>
          )}
          {(address || business.hours || mapContact) && (
            <section className="place-profile-panel" aria-labelledby="visit-heading">
              <h2 id="visit-heading"><ProfileIcon name="map" />{isShop ? "نشانی و ساعت کاری" : "مراجعهٔ حضوری"}</h2>
              <dl className="place-profile-info">
                {address && <div><dt>نشانی</dt><dd>{address}</dd></div>}
                {business.hours && <div><dt>ساعت کاری</dt><dd>{business.hours}</dd></div>}
              </dl>
              {mapContact && <ContactAction item={mapContact}>مسیریابی روی نقشه</ContactAction>}
            </section>
          )}
          <section className="place-profile-panel" id="installments" aria-labelledby="installment-heading">
            <h2 id="installment-heading"><ProfileIcon name="wallet" />خرید اقساطی</h2>
            {installments.length > 0 ? (
              <ul className="profile-installment-list">
                {installments.map((method) => <li key={method}><ProfileIcon name="check" />{method}</li>)}
              </ul>
            ) : <p className="place-profile-muted">شرایط خرید اقساطی اعلام نشده.</p>}
          </section>
        </div>

        {Boolean(business.offerings?.length) && (
          <section className="place-profile-panel" aria-labelledby="profile-offerings">
            <h2 id="profile-offerings"><ProfileIcon name="package" />کالاها و خدمات</h2>
            <ul className="place-profile-offerings">
              {business.offerings?.map((label) => <li key={label}>{label}</li>)}
            </ul>
            {contacts.length > 0 && <p className="place-profile-stock"><a href={telephone || "#contacts"}>پرسیدن قیمت و موجودی</a></p>}
          </section>
        )}
        {description && description !== intro && (
          <section className="place-profile-panel" aria-labelledby="profile-about">
            <h2 id="profile-about">دربارهٔ {business.name}</h2>
            <p className="place-profile-description">{description}</p>
          </section>
        )}
      </div>

      {isListed && <footer className="place-profile-utilities">
        <details className="place-profile-panel public-profile-share">
          <summary><ProfileIcon name="share" />اشتراک‌گذاری صفحه</summary>
          <BusinessProfileShare url={profileUrl} />
        </details>
        <ReportForm businessId={business.id} />
      </footer>}
    </article>
  );
}
