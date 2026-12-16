import { APPROVED_PARTNERS, type ApprovedPartner } from "@/lib/config/approved-partners";
import { getHomepageCardImage } from "@/lib/config/homepage-card-images";
import type { Locale } from "@/lib/i18n/config";

/**
 * Presentation facts for the Partners page (app/[locale]/partners). The list itself is ALWAYS
 * APPROVED_PARTNERS (lib/config/approved-partners.ts), so no other business can appear here; a
 * partner without an entry below is simply not shown.
 *
 * Every value is an asset or text that already exists in the repo — nothing new:
 *   - logos/covers: the partners' own files under public/images (the restaurant covers are the
 *     owner-approved homepage card photos, lib/config/homepage-card-images.ts; Flormar's is its
 *     storefront hero, FLORMAR_THEME.heroImage);
 *   - descriptions: existing translated messages (all three languages present);
 *   - category: the nav label for restaurants; for Flormar, its real category row's names
 *     (categories "cosmetics-beauty", migration 20260810000005).
 */
export interface PartnersPageEntry {
  partner: ApprovedPartner;
  /** Full business name as shown on its own page. */
  name: string;
  /** Existing individual partner page, without the locale prefix. */
  path: string;
  logo: string;
  cover: string;
  /** object-position for the cover (keeps the subject in frame on narrow cards). */
  coverPosition: string;
  /** next-intl namespace + key of an existing translated description. */
  description: { namespace: string; key: string };
  category: { navKey: string } | { names: Record<Locale, string> };
}

const ENTRIES: Record<string, Omit<PartnersPageEntry, "partner">> = {
  "restaurants:excellence-cafe": {
    name: "Excellence Café",
    path: "/restaurants/excellence-cafe",
    logo: "/images/partners/excellence-cafe/logo-240.webp",
    cover: getHomepageCardImage("restaurants", "excellence-cafe") ?? "/images/partners/excellence-cafe/atmosphere/terrace-dining-wide.jpg",
    coverPosition: "object-center",
    description: { namespace: "excellenceCafe", key: "heroTagline" },
    category: { navKey: "restaurants" },
  },
  "restaurants:the-village-hargeisa": {
    name: "The Village Hargeisa",
    path: "/restaurants/the-village-hargeisa",
    logo: "/images/partners/the-village/logo.jpg",
    cover: getHomepageCardImage("restaurants", "the-village-hargeisa") ?? "/images/partners/the-village/atmosphere/dining-terrace-wide.jpg",
    coverPosition: "object-center",
    description: { namespace: "theVillage", key: "metaDescription" },
    category: { navKey: "restaurants" },
  },
  "city_services:flormar-hargeisa": {
    name: "Flormar Hargeisa",
    path: "/city-services/flormar-hargeisa",
    logo: "/images/partners/flormar/logo-v2-240.webp",
    cover: "/images/partners/flormar/hero-card.webp",
    coverPosition: "object-[72%_60%]",
    description: { namespace: "flormarPreview", key: "storeInfoTagline" },
    category: {
      names: {
        en: "Cosmetics & Women's Beauty",
        ar: "مستحضرات التجميل والعناية النسائية",
        so: "Alaabta Qurxinta iyo Daryeelka Dumarka",
      },
    },
  },
};

/** Approved partners, in allowlist order, that have Partners-page presentation facts. */
export function getPartnersPageEntries(): PartnersPageEntry[] {
  return APPROVED_PARTNERS.flatMap((partner) => {
    const entry = ENTRIES[`${partner.table}:${partner.slug}`];
    return entry ? [{ partner, ...entry }] : [];
  });
}
