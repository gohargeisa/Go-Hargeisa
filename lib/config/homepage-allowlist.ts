/**
 * What the unified homepage may show (owner decision 2026-12-02). Applies in every environment:
 *  - restaurants / cafés: ONLY the approved partners (lib/config/approved-partners.ts);
 *  - hotels: ONLY these seven, and still only when they are publicly visible (published, and
 *    allowed by hotel presentation mode). They are drafts today, so production shows no hotel.
 * Every other business keeps its own page; it just isn't listed on the homepage.
 *
 * Hotel slugs are the real ones from the hotel-draft migrations (20261128000002/3) and the generated
 * lib/data/hotel-showcase-fixture.json — not the older mock-data slugs.
 */
import { APPROVED_PARTNERS } from "@/lib/config/approved-partners";

export const HOMEPAGE_HOTEL_SLUGS: readonly string[] = [
  "serene-sarovar-premiere-hargeisa",
  "jees-hotel-hargeisa",
  "hamdaan-hotel-hargeisa",
  "beder-hotel-hargeisa",
  "ambassador-hotel-hargeisa",
  "baraar-hotel-hargeisa",
  "carro-edeg-hotel-hargeisa",
];

/**
 * Owner decision 2026-12-02: all seven hotels are HIDDEN from the homepage (cards, the "Stay" section
 * and its chip). Display only — hotel records, images, pages, rooms and bookings are untouched, and
 * their database status is not changed. Remove a slug from this set to show that hotel again.
 */
export const HOMEPAGE_HIDDEN_HOTEL_SLUGS: ReadonlySet<string> = new Set([
  "serene-sarovar-premiere-hargeisa",
  "jees-hotel-hargeisa",
  "hamdaan-hotel-hargeisa",
  "beder-hotel-hargeisa",
  "ambassador-hotel-hargeisa",
  "baraar-hotel-hargeisa",
  "carro-edeg-hotel-hargeisa",
]);

/** True when a hotel may appear on the homepage: in the allowlist and not hidden. */
export function isHomepageHotel(slug: string | null | undefined): boolean {
  return !!slug && HOMEPAGE_HOTEL_SLUGS.includes(slug) && !HOMEPAGE_HIDDEN_HOTEL_SLUGS.has(slug);
}

/** False while every allowlisted hotel is hidden — the homepage then does not even fetch hotels. */
export const HOMEPAGE_HAS_VISIBLE_HOTELS: boolean = HOMEPAGE_HOTEL_SLUGS.some((s) => isHomepageHotel(s));

/** Approved partner restaurants (homepage order). */
export const HOMEPAGE_RESTAURANT_SLUGS: readonly string[] = APPROVED_PARTNERS.filter((p) => p.table === "restaurants").map((p) => p.slug);

/** Approved partner cafés (none today). */
export const HOMEPAGE_CAFE_SLUGS: readonly string[] = APPROVED_PARTNERS.filter((p) => p.table === "cafes").map((p) => p.slug);
