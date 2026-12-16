/**
 * The ONLY businesses presented as Go Hargeisa partners (owner decision 2026-11-30): the partner
 * badge, partner sections and the homepage "Our Partners" showcase are shown for these three only.
 *
 * Display-only. The database is not touched: `is_partner` stays exactly as it is on every listing,
 * admins still see and edit the real flag, and every other business keeps its page and all of its
 * features. A listing is presented as a partner only when BOTH its `is_partner` flag is set AND
 * it is in this list.
 *
 * Keyed by table + slug, the same key the live partner pages use (the database UUIDs are not in the
 * repository). Verified 2026-11-30:
 *  - excellence-cafe      restaurants    migrations 20260910000001 / 20260911000002
 *  - flormar-hargeisa     city_services  migrations 20260907000016 / 20260908000002
 *  - the-village-hargeisa restaurants    app/[locale]/restaurants/[slug]/page.tsx, live storage path,
 *                                        lib/data/village-preview.ts, scripts/seed-village-menu.ts
 */

export type PartnerListingTable = "hotels" | "restaurants" | "cafes" | "services" | "city_services";

export interface ApprovedPartner {
  table: PartnerListingTable;
  slug: string;
  name: string;
}

/** Display order on the homepage. */
export const APPROVED_PARTNERS: readonly ApprovedPartner[] = [
  { table: "restaurants", slug: "excellence-cafe", name: "Excellence" },
  { table: "city_services", slug: "flormar-hargeisa", name: "Flormar" },
  { table: "restaurants", slug: "the-village-hargeisa", name: "The Village" },
];

export function isApprovedPartner(table: PartnerListingTable, slug: string | null | undefined): boolean {
  return !!slug && APPROVED_PARTNERS.some((p) => p.table === table && p.slug === slug);
}

/** Position in APPROVED_PARTNERS (for ordering), or Infinity when not approved. */
export function approvedPartnerRank(table: PartnerListingTable, slug: string | null | undefined): number {
  const i = APPROVED_PARTNERS.findIndex((p) => p.table === table && p.slug === slug);
  return i < 0 ? Number.POSITIVE_INFINITY : i;
}
