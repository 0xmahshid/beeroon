"use client";

import Link from "next/link";
import type { Business } from "@/lib/types";
import { getBusinessImageUrl } from "@/lib/business-images";
import { installmentLabels, type InstallmentFilter } from "@/lib/installments";
import { businessMapUrl, phoneHref } from "@/lib/business-contact";
import { mergeSocialLinks, socialUrl } from "@/lib/social";
import { computeOpenStatus, formatOpenStatus } from "@/lib/business-hours";
import { isValidUuid, track, type TrackArgs } from "@/lib/analytics";
import "@/app/discovery.css";

const priceLabel = { 1: "اقتصادی", 2: "متوسط", 3: "ویژه" } as const;

export default function BusinessCard({ b, categoryName, searchId, query, city, neighborhood, installment, returnToSearch, onlineDirectory }: {
  b: Business;
  categoryName?: string;
  searchId?: string;
  query?: string;
  city?: string;
  neighborhood?: string;
  installment?: InstallmentFilter;
  returnToSearch?: boolean;
  onlineDirectory?: { category?: string };
}) {
  function record(eventName: TrackArgs["eventName"]) {
    if (!isValidUuid(b.id)) return;
    void track({ eventName, businessId: b.id, searchId, query, city, neighborhood });
  }

  const place = new URLSearchParams();
  if (city) place.set("city", city);
  if (neighborhood) place.set("neighborhood", neighborhood);
  if (returnToSearch) {
    place.set("from", "search");
    if (query) place.set("q", query);
    if (installment) place.set("installment", installment);
  }
  if (onlineDirectory) {
    place.set("from", "online-shops");
    if (onlineDirectory.category) place.set("online_category", onlineDirectory.category);
    if (query) place.set("q", query);
    if (installment) place.set("installment", installment);
  }
  const profileHref = "/business/" + encodeURIComponent(b.id) + (place.size ? "?" + place : "");
  const isShop = b.business_type === "online_shop";
  const mapUrl = isShop ? null : businessMapUrl(b);
  const phone = phoneHref(b.phone);
  const initials = b.name.trim().slice(0, 1) || "ب";
  const imageUrl = getBusinessImageUrl(b.image_url, b.social_links);
  const socials = mergeSocialLinks(b.social_links, b);
  const whatsapp = socials.whatsapp ? socialUrl("whatsapp", socials.whatsapp) : null;
  const openStatus = computeOpenStatus(b.hours);
  const openTone = openStatus.kind === "open_24" || openStatus.kind === "open_until" ? "open" : "closed";

  return (
    <article className={"directory-card" + (imageUrl ? " with-photo" : "")} data-promoted={b.promoted || undefined}>
      {imageUrl && (
        <Link href={profileHref} className="directory-card-photo" aria-hidden="true" tabIndex={-1}>
          <img src={imageUrl} alt="" loading="lazy" decoding="async" />
        </Link>
      )}
      <div className="directory-card-content">
        <div className="directory-card-heading">
          {!imageUrl && <div className="directory-card-initial" aria-hidden="true">{initials}</div>}
          <div>
            <h3><Link href={profileHref} onClick={() => record("profile_view")}>{b.name}</Link></h3>
            <p>{categoryName || (isShop ? "فروشگاه آنلاین" : "کسب‌وکار محلی")}</p>
          </div>
        </div>
        <div className="directory-card-badges">
          {b.promoted && <span className="is-sponsored">تبلیغ</span>}
          <span>{isShop ? "فروش آنلاین" : "مراجعهٔ حضوری"}</span>
          {b.is_verified && <span className="is-open">✓ تأییدشده</span>}
          {openStatus.kind !== "no_hours" && <span className={"is-" + openTone}>{formatOpenStatus(openStatus)}</span>}
          {b.price_tier && <span>{priceLabel[b.price_tier]}</span>}
          {installmentLabels(b.installment_methods).length > 0 && <span className="is-open">خرید قسطی</span>}
        </div>
        {b.matchedOffering && <p className="directory-card-offering"><span>ثبت‌شده در پروفایل</span><strong>{b.matchedOffering}</strong></p>}
        {!isShop && (b.address || b.distanceKm != null) && (
          <p className="directory-card-address">
            <span aria-hidden="true">⌖</span> {b.address}
            {b.address && b.distanceKm != null && " · "}
            {b.distanceKm != null && b.distanceKm.toLocaleString("fa-IR") + " کیلومتر"}
          </p>
        )}
        <div className="directory-card-actions">
          {phone && <a onClick={() => record("call")} href={phone} className="directory-button"><span aria-hidden="true">☎</span> تماس</a>}
          {!phone && whatsapp && <a onClick={() => record("whatsapp")} href={whatsapp} target="_blank" rel="noreferrer noopener" className="directory-button">واتساپ</a>}
          {mapUrl && <a onClick={() => record("directions")} href={mapUrl} target="_blank" rel="noreferrer noopener" className="directory-button"><span aria-hidden="true">⌖</span> مسیریابی</a>}
          <Link onClick={() => record("profile_view")} href={profileHref} className="directory-button directory-detail-link">جزئیات <span aria-hidden="true">←</span></Link>
        </div>
      </div>
    </article>
  );
}
