/**
 * Homepage card images — code-level override of the card photo for the unified homepage only.
 * The database cover images and the partners' own pages are NOT changed by this file.
 *
 * Every entry must be a real photo of THAT business with recorded reuse rights.
 * Full source and licence ledger: docs/homepage-image-sources.md
 * Files are built (4:3, optimized) by scripts/build-homepage-card-images.mjs from the originals; the
 * served .webp copies (same crop, sized for the cards) by scripts/build-display-images.mjs.
 *
 * Hotels: none listed on purpose. No legally reusable, current photo of any of the seven homepage
 * hotels was found (2026-12-02 research), so their cards keep the placeholder until a licensed or
 * owner-permitted photo exists. Never add a photo of a different hotel or a generic city view.
 */
export interface HomepageCardImage {
  src: string;
  /** Where the photo came from and on what basis we may use it (see the ledger). */
  rights: string;
}

const HOMEPAGE_CARD_IMAGES: Record<string, HomepageCardImage> = {
  // Keyed by `${table}/${slug}` so a restaurant and a hotel can never collide.
  "restaurants/excellence-cafe": {
    src: "/images/homepage/cards/excellence-cafe-terrace.webp",
    rights: "Owner-supplied (Excellence Café camera library, owner watermark); source atmosphere/terrace-dining-wide.jpg",
  },
  "restaurants/the-village-hargeisa": {
    src: "/images/homepage/cards/the-village-dining-terrace.webp",
    rights: "Supplied by The Village Hargeisa for its Go Hargeisa listing; source atmosphere/dining-terrace-wide.jpg",
  },
};

export function getHomepageCardImage(table: "restaurants" | "cafes" | "hotels" | "city_services", slug: string | null | undefined): string | null {
  if (!slug) return null;
  return HOMEPAGE_CARD_IMAGES[`${table}/${slug}`]?.src ?? null;
}
