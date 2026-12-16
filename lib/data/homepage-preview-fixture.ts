/**
 * LOCAL VISUAL PREVIEW ONLY — the unified homepage with the approved partners and the seven selected
 * (draft) hotels, without connecting the site to production. Nothing is published or made public.
 *
 * Gate (ALL must hold; otherwise the normal data path runs, unchanged):
 *   - NODE_ENV === "development"  (never `next build` / `next start` / Vercel)
 *   - GO_HARGEISA_USE_HOMEPAGE_PREVIEW_FIXTURE === "true"
 *   - not on Vercel (VERCEL unset)
 * Hotels additionally need GO_HARGEISA_HOTEL_PREVIEW_JSON = absolute path of the GENERATED
 * hotel-showcase-fixture.json (built from the hotel-draft migrations; read-only).
 *
 * Only verified facts are used — nothing is invented:
 *  - Excellence Café: name, cover image, logo, address, phone, price range, reservable — exactly as
 *    inserted by supabase/migrations/20260910000001_excellence_cafe_listing.sql.
 *  - The Village Hargeisa: name as stored in production (read-only export of 2026-12-02), and the
 *    hero image + logo its own page already uses. No address/rating/cuisine (none verified locally).
 *  - Flormar Hargeisa: name as stored in production (same export) and its existing designed card
 *    art (lib/config/featured-partner-card-media.ts); cosmetics template per migration
 *    20260907000016. Its category label is not available locally in all languages, so it is omitted.
 *  - Hotels: name, address and website from the fixture. No image (none exists), no price (the
 *    fixture's "$$" is only the column default), no rating, no amenities, no Arabic/Somali names.
 */
import { readFileSync } from "node:fs";
import { THE_VILLAGE_HERO } from "@/lib/config/the-village-photos";
import { isHomepageHotel, HOMEPAGE_HOTEL_SLUGS } from "@/lib/config/homepage-allowlist";
import type { Locale } from "@/lib/i18n/config";

export const HOMEPAGE_PREVIEW_FLAG_ENV = "GO_HARGEISA_USE_HOMEPAGE_PREVIEW_FIXTURE";
export const HOTEL_PREVIEW_JSON_ENV = "GO_HARGEISA_HOTEL_PREVIEW_JSON";

export function isHomepagePreviewEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === "development" && env[HOMEPAGE_PREVIEW_FLAG_ENV] === "true" && !env.VERCEL;
}

/** Verified partner facts for the preview (see the module comment for each source). */
export interface PreviewPartnerFacts {
  slug: string;
  table: "restaurants" | "city_services";
  name: string;
  image: string;
  logo: string | null;
  address: string;
  phone?: string;
  priceRange?: string;
  reservable: boolean;
}

export const PREVIEW_PARTNERS: readonly PreviewPartnerFacts[] = [
  {
    slug: "excellence-cafe",
    table: "restaurants",
    name: "Excellence Café",
    image: "/images/partners/excellence-cafe/hero/mezze-spread-wide.jpg",
    logo: "/images/partners/excellence-cafe/logo.png",
    address: "Gooladda hoose Jigjiga Yar, opposite Qaalib Business Center, Hargeisa, Somaliland",
    phone: "+252636299996",
    priceRange: "$$",
    reservable: true,
  },
  {
    slug: "flormar-hargeisa",
    table: "city_services",
    name: "Flormar Hargeisa",
    image: "/images/partners/flormar/featured-card.jpg",
    logo: null,
    address: "",
    reservable: false,
  },
  {
    slug: "the-village-hargeisa",
    table: "restaurants",
    name: "The Village Hargeisa",
    image: THE_VILLAGE_HERO.src,
    logo: "/images/partners/the-village/logo.jpg",
    address: "",
    reservable: false,
  },
];

export interface PreviewHotel {
  slug: string;
  name: string;
  address: string;
  website?: string;
}

interface FixtureHotelRow {
  slug?: string;
  name?: string;
  name_ar?: string | null;
  name_so?: string | null;
  address?: string | null;
  website?: string | null;
}

/** The seven selected hotels from the generated fixture (only allowlisted slugs, allowlist order). */
export function loadPreviewHotels(locale: Locale, env: NodeJS.ProcessEnv = process.env): PreviewHotel[] {
  if (!isHomepagePreviewEnabled(env)) return [];
  const path = env[HOTEL_PREVIEW_JSON_ENV]?.trim();
  if (!path) return [];
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as { hotels?: FixtureHotelRow[] };
    const rows = Array.isArray(parsed.hotels) ? parsed.hotels : [];
    const bySlug = new Map(rows.filter((h) => isHomepageHotel(h.slug)).map((h) => [h.slug!, h]));
    return HOMEPAGE_HOTEL_SLUGS.flatMap((slug) => {
      const h = bySlug.get(slug);
      if (!h?.name) return [];
      const localized = (locale === "ar" ? h.name_ar : locale === "so" ? h.name_so : null)?.trim();
      return [{ slug, name: localized || h.name, address: h.address?.trim() ?? "", website: h.website?.trim() || undefined }];
    });
  } catch (e) {
    console.warn(`[homepage preview fixture] hotels disabled: ${e instanceof Error ? e.message : "unreadable JSON"}`);
    return [];
  }
}
