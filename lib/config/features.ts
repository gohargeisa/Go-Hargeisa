import type { Hotel } from "@/types";
import { isApprovedPartner } from "@/lib/config/approved-partners";

/**
 * The generic `services` vertical (Travel Agencies, Apartments, Real
 * Estate, Electronics, Transportation, Flower Shops — target_table=
 * 'services' in the categories table) has been retired: its routes, data
 * layer, and /join conversion path were removed in favor of City Services
 * as the one public category system. This flag stays permanently `false`
 * — a handful of remaining consumers (lib/data/categories.ts's nav
 * visibility filter, lib/data/map-points.ts's city-map query,
 * lib/data/owner-dashboard.ts's platform-status list) key off it rather
 * than each hardcoding their own `false`. The `services` table and its
 * category rows are untouched — this only keeps them from surfacing
 * anywhere in the public app.
 */
export const SERVICES_PUBLIC_ENABLED = false;

/**
 * City Services as a public directory — shut down (owner decisions 2026-12-03). With this `false`:
 *  - no "Services" entry in the header (desktop + mobile drawer) or footer, no Services chip and no
 *    City Services section on the homepage, no "City Services" breadcrumb;
 *  - global search (overlay + /search) only returns City Services listings that are approved partners;
 *  - every public directory route answers a real HTTP 404 (middleware.ts + the pages' notFound()):
 *    /city-services, /services (and anything under it), /city-services/<slug> and its sub-pages,
 *    and /supermarkets/<slug> — EXCEPT approved partners (Flormar Hargeisa), whose page, store,
 *    products and cart keep working;
 *  - the sitemap lists no City Services URL except the approved partners' pages.
 * Nothing is deleted underneath: the `city_services` table, its rows, images, categories, offers and
 * the admin CRUD are untouched. Flip back to `true` to restore everything, no other change needed.
 */
export const CITY_SERVICES_PUBLIC_ENABLED = false;

/**
 * True when a City Services listing page (/city-services/<slug>, /supermarkets/<slug>) may be shown
 * publicly: always while the directory is public, otherwise only for approved partners.
 * Edge-safe (used by middleware.ts).
 */
export function isPublicCityServiceSlug(slug: string | null | undefined): boolean {
  return CITY_SERVICES_PUBLIC_ENABLED || isApprovedPartner("city_services", slug);
}

/**
 * Hotel presentation mode — restricts the public site to the hotels in
 * `PRESENTATION_HOTEL_SLUGS`; every other hotel is filtered out of every
 * public listing/search/carousel surface and its pages answer a genuine 404
 * (middleware.ts). Nothing is deleted: all hotels remain in the database and
 * visible in the admin dashboard (admin pages read hotels directly, not
 * through these helpers).
 *
 * The allowlist is EMPTY (owner decisions 2026-11-29 / 2026-12-03): no hotel
 * is public until the owner approves one. The seven selected hotels stay
 * hidden. Same rule as the main project's hotel work.
 */
export const HOTELS_PRESENTATION_MODE = true;
export const PRESENTATION_HOTEL_SLUGS: readonly string[] = [];

/**
 * Permanently excluded hotels (owner decision 2026-11-29): never shown or
 * used anywhere on the public platform, in ANY mode — even with presentation
 * mode off. Enforced in the shared hotel data functions (lib/data/hotels.ts),
 * here, in the middleware and in the booking server action.
 */
export const EXCLUDED_HOTEL_SLUGS: readonly string[] = ["grand-haadi-hotel"];

export function isHotelSlugExcluded(slug: string): boolean {
  return EXCLUDED_HOTEL_SLUGS.includes(slug);
}

/** Single-slug check for PUBLIC hotel routes, APIs and bookings: decides both
 *  the page AND its metadata, so a hidden hotel's name never reaches the
 *  404's <title> or Open Graph tags. */
export function isHotelSlugPublic(slug: string): boolean {
  if (isHotelSlugExcluded(slug)) return false;
  return !HOTELS_PRESENTATION_MODE || PRESENTATION_HOTEL_SLUGS.includes(slug);
}

/** Applied by every PUBLIC page/section/API that lists hotels — never by admin pages. */
export function filterHotelsForPresentation<T extends Pick<Hotel, "slug">>(hotels: T[]): T[] {
  return hotels.filter((h) => isHotelSlugPublic(h.slug));
}

/**
 * Restaurants were re-enabled on 2026-07-31 alongside the platform-wide
 * restructure to only showcase official partners: every restaurant row was
 * removed (none were real partners yet), and /restaurants now shows
 * components/shared/restaurants-empty-state.tsx — a "be our first partner"
 * invite, not the generic components/shared/coming-soon-section.tsx — for
 * as long as the table stays empty. The moment a real restaurant is added,
 * the page automatically switches to the normal listing/search UI.
 */
export const RESTAURANTS_PUBLIC_ENABLED = true;
export const CAFES_PUBLIC_ENABLED = true;

/**
 * Tourist Attractions — removed from the main nav/mega-menu, homepage
 * "Browse by Category" grid, and footer "Explore" links per explicit
 * request (2026-08-08). Nothing is deleted: the `attractions` table, its
 * rows, /[locale]/attractions routes, and the admin CRUD are all untouched
 * — this only gates the categories-table-driven nav surfaces (see
 * getVisibleCategories in lib/data/categories.ts), same mechanism as
 * SERVICES_PUBLIC_ENABLED above. Flip back to `true` to restore the nav
 * entry — no other change needed.
 */
export const ATTRACTIONS_PUBLIC_ENABLED = false;

/**
 * Supermarket — a deliberately independent module (own future routes/data
 * layer, never the `categories`/`services` system — see
 * docs/supermarket-architecture.md). Currently only gates the static nav
 * link in site-header.tsx and the /supermarket placeholder page; there is
 * no listing data to filter yet.
 */
export const SUPERMARKET_ENABLED = true;

/**
 * Official Go Hargeisa Google Play listing — live as of 2026-08-29 (Early
 * Access). The homepage app-promotion section
 * (components/home/app-promotion-section.tsx) links its "Download on Google
 * Play" CTA straight to this URL. Never set this to a placeholder/guessed
 * URL — an unpublished app must never claim to be downloadable.
 */
export const GOOGLE_PLAY_URL = "https://play.google.com/store/apps/details?id=com.gohargeisa.app";
