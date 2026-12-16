/**
 * Homepage "Shop Our Partners" (unified homepage, phase 3).
 *
 * Only REAL products from the `products` table of the approved partners that sell a product
 * catalogue (lib/config/approved-partners.ts) — today that is Flormar Hargeisa. Restaurant dishes are
 * NOT shown on the homepage at all (owner decision 2026-12-02): The Village and Excellence Café keep
 * their partner cards and their full menus on their own pages, but no dish name, price or photo
 * appears here, and no dish is fetched for the homepage. Nothing is invented: no mock/placeholder
 * rows, no fallback content; the section is hidden when nothing qualifies (including mock mode).
 *
 * A product is shown only when its partner page would show it too: the partner listing is visible
 * (anonymous RLS), still presented as a partner, and its category `supports_products` (as on the
 * city-services page); the product is not hidden, is available, has a real image, a positive price
 * and is not out of stock (stock_quantity = 0). Price is the product's own `price` + `currency`.
 *
 * "Shop the look": a product gets a model photo ONLY when lib/config/flormar-editorial-media.ts maps
 * its SKU family to one of the business's own campaign photos already in this project (a confirmed
 * match). Every other product shows its genuine pack shot only. The SKU is used here, server-side,
 * and never reaches the card model.
 *
 * There is no per-product URL on the site (products open in a dialog on the partner page), so each
 * card links to the partner page at its real catalogue anchor, where the existing product dialog,
 * cart and ordering take over.
 */
import { createHash } from "node:crypto";
import { createPublicClient } from "@/lib/supabase/public";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { isProductPreviewFixtureEnabled, loadPreviewProductRows, previewRowToProduct } from "@/lib/data/partner-shop-preview-fixture";
import { getCityServiceBySlug } from "@/lib/data/city-services";
import { getCategories } from "@/lib/data/categories";
import { mapProduct } from "@/lib/data/mappers";
import { APPROVED_PARTNERS, type ApprovedPartner } from "@/lib/config/approved-partners";
import { FLORMAR_PRODUCT_LOOKS, flormarLookForSku } from "@/lib/config/flormar-editorial-media";
import { enrichFlormarProduct } from "@/lib/utils/flormar-product-enrichment";
import { productHasImage } from "@/lib/utils/product-media";
import type { Locale } from "@/lib/i18n/config";
import type { Product } from "@/types";

/** "Shop the look" cards (only products with a confirmed local model photo). */
export const SHOP_LOOKS_LIMIT = 1;
/** Pack-shot product cards (never repeating a look's product). */
export const SHOP_CATALOG_LIMIT = 4;
/** Fetched per partner before filtering (a little headroom for out-of-stock rows). */
const PER_PARTNER_FETCH = 16;
const FLORMAR_SLUG = "flormar-hargeisa";

/** Real catalogue anchors on each partner page (verified in the storefront components). */
const PARTNER_CATALOG_ANCHOR: Readonly<Record<string, string>> = {
  "flormar-hargeisa": "shop-all", // components/flormar/flormar-storefront.tsx
};

/** Approved partners whose products appear in this section (those with a product catalogue). */
export const SHOP_PARTNERS: readonly ApprovedPartner[] = APPROVED_PARTNERS.filter((p) => p.table === "city_services");

/**
 * The homepage card model. Deliberately carries NO product id and NO SKU: `key` is an opaque
 * one-way hash of the id, only used for React keys and de-duplication.
 */
export interface PartnerShopProduct {
  key: string;
  name: string;
  image: string;
  price: number;
  currency: string;
  partnerName: string;
  partnerSlug: string;
  href: string;
  /** The business's own model photo for THIS product (confirmed match only). */
  look?: { src: string; alt: string; width: number; height: number };
}

export interface PartnerShopSections {
  looks: PartnerShopProduct[];
  catalog: PartnerShopProduct[];
}

export const EMPTY_SHOP_SECTIONS: PartnerShopSections = { looks: [], catalog: [] };

export function shopSectionsCount(s: PartnerShopSections): number {
  return s.looks.length + s.catalog.length;
}

/** True when a product may be shown on the homepage (see the module comment). */
export function isShowableProduct(p: Pick<Product, "isHidden" | "isAvailable" | "image" | "price" | "stockQuantity">): boolean {
  return (
    !p.isHidden &&
    p.isAvailable &&
    productHasImage(p) &&
    typeof p.price === "number" &&
    Number.isFinite(p.price) &&
    p.price > 0 &&
    p.stockQuantity !== 0
  );
}

/** Opaque, stable card key derived from the product id (the id itself never reaches the UI). */
export function opaqueProductKey(productId: string): string {
  return createHash("sha256").update(`partner-shop:${productId}`).digest("hex").slice(0, 16);
}

/** The product name for a locale, falling back to the base (English) name. */
export function localizedProductName(p: Pick<Product, "name" | "nameAr" | "nameSo">, locale: Locale): string {
  if (locale === "ar") return p.nameAr?.trim() || p.name;
  if (locale === "so") return p.nameSo?.trim() || p.name;
  return p.name;
}

/**
 * Balanced pick: one product per partner in turn (approved-partner order), skipping duplicates
 * (same product id, or the same name twice for one partner), until `limit`. A partner that runs
 * out simply stops contributing — nothing is padded.
 */
export function pickBalancedProducts(groups: PartnerShopProduct[][], limit: number): PartnerShopProduct[] {
  const picked: PartnerShopProduct[] = [];
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const cursors = groups.map(() => 0);
  let progressed = true;
  while (picked.length < limit && progressed) {
    progressed = false;
    for (let g = 0; g < groups.length && picked.length < limit; g++) {
      while (cursors[g] < groups[g].length) {
        const item = groups[g][cursors[g]++];
        const nameKey = `${item.partnerSlug}|${item.name.trim().toLowerCase()}`;
        if (seenIds.has(item.key) || seenNames.has(nameKey)) continue;
        seenIds.add(item.key);
        seenNames.add(nameKey);
        picked.push(item);
        progressed = true;
        break;
      }
    }
  }
  return picked;
}

/** Looks first (one per model photo), then the remaining products as pack-shot cards. */
export function buildShopSections(groups: PartnerShopProduct[][]): PartnerShopSections {
  const seenLook = new Set<string>();
  const looks = pickBalancedProducts(
    groups.map((g) => g.filter((p) => p.look && !seenLook.has(p.look.src) && (seenLook.add(p.look.src), true))),
    SHOP_LOOKS_LIMIT
  );
  const lookKeys = new Set(looks.map((p) => p.key));
  const catalog = pickBalancedProducts(groups.map((g) => g.filter((p) => !lookKeys.has(p.key))), SHOP_CATALOG_LIMIT);
  return { looks, catalog };
}

/** The listing behind one catalogue partner, if it is visible and may show products. */
async function resolvePartnerListing(
  partner: ApprovedPartner,
  locale: Locale
): Promise<{ listingId: string; listingType: Product["listingType"]; name: string } | null> {
  if (partner.table !== "city_services") return null;
  const [service, categories] = await Promise.all([getCityServiceBySlug(partner.slug, locale), getCategories()]);
  if (!service || !service.isPartner) return null;
  const category = categories.find((c) => c.id === service.categoryId);
  if (!category?.supportsProducts) return null;
  return { listingId: service.id, listingType: "city_service", name: service.name };
}

async function getPartnerProducts(partner: ApprovedPartner, locale: Locale): Promise<PartnerShopProduct[]> {
  const listing = await resolvePartnerListing(partner, locale);
  if (!listing) return [];
  return fetchPartnerListingProducts(partner, listing, locale);
}

/** Products of one already-verified partner listing, filtered and mapped for the homepage. */
export async function fetchPartnerListingProducts(
  partner: ApprovedPartner,
  listing: { listingId: string; listingType: Product["listingType"]; name: string },
  locale: Locale
): Promise<PartnerShopProduct[]> {
  const supabase = createPublicClient();
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .eq("listing_type", listing.listingType)
    .eq("listing_id", listing.listingId)
    .eq("is_hidden", false)
    .eq("is_available", true)
    .not("price", "is", null)
    .gt("price", 0)
    .not("image", "is", null)
    .neq("image", "")
    .order("is_featured", { ascending: false })
    .order("sort_order", { ascending: true })
    .limit(PER_PARTNER_FETCH);
  if (error || !data) return [];
  const rows = [...data];

  // The products that have a confirmed model photo may sit outside the first 16 — fetch them by their
  // SKU family too (same filters, read-only), so a matched look is not lost to catalogue order.
  if (partner.slug === FLORMAR_SLUG && FLORMAR_PRODUCT_LOOKS.length > 0) {
    const { data: lookRows } = await supabase
      .from("products")
      .select("*")
      .eq("listing_type", listing.listingType)
      .eq("listing_id", listing.listingId)
      .eq("is_hidden", false)
      .eq("is_available", true)
      .not("price", "is", null)
      .gt("price", 0)
      .not("image", "is", null)
      .neq("image", "")
      .or(FLORMAR_PRODUCT_LOOKS.map((l) => `sku.like.${l.skuFamily}*`).join(","))
      .order("is_featured", { ascending: false })
      .order("sort_order", { ascending: true })
      .limit(4);
    const have = new Set(rows.map((r) => r.id));
    for (const r of lookRows ?? []) if (!have.has(r.id)) rows.push(r);
  }

  return toPartnerShopProducts(
    rows.map((row) => mapProduct(row as Parameters<typeof mapProduct>[0])),
    partner,
    listing.name, // the listing's real name from the database
    locale
  );
}

/**
 * Shared by the database path and the local preview fixture: Flormar name cleaning (server-side,
 * the SKU never leaves this function), the showable filter, the confirmed look, and the card model
 * without id/SKU.
 */
export function toPartnerShopProducts(products: Product[], partner: ApprovedPartner, partnerName: string, locale: Locale): PartnerShopProduct[] {
  const anchor = PARTNER_CATALOG_ANCHOR[partner.slug];
  const base = `/${locale}/${partner.table === "city_services" ? "city-services" : partner.table}/${partner.slug}`;
  const href = anchor ? `${base}#${anchor}` : base;
  return products
    .map((p) => (partner.slug === FLORMAR_SLUG ? enrichFlormarProduct(p, locale) : p))
    .filter(isShowableProduct)
    .map((p): PartnerShopProduct => {
      const card: PartnerShopProduct = {
        key: opaqueProductKey(p.id),
        name: localizedProductName(p, locale),
        image: p.image!,
        price: p.price!,
        currency: p.currency,
        partnerName,
        partnerSlug: partner.slug,
        href,
      };
      const look = partner.slug === FLORMAR_SLUG ? flormarLookForSku(p.sku) : null;
      if (look) card.look = { src: look.src, alt: look.alt[locale] ?? look.alt.en, width: look.width, height: look.height };
      return card;
    });
}

/**
 * LOCAL PREVIEW ONLY (see lib/data/partner-shop-preview-fixture.ts): products from a read-only CSV
 * export instead of the database. Only reachable when the fixture gate is open (development +
 * explicit flag + CSV path, never on Vercel). Restaurant rows in the export are ignored, like the
 * real path ignores restaurants.
 */
function getPreviewShopSections(locale: Locale): PartnerShopSections {
  const rows = loadPreviewProductRows();
  const groups = SHOP_PARTNERS.map((partner) => {
    const own = rows
      .filter((r) => r.listingTable === partner.table && r.partnerSlug === partner.slug)
      .sort((a, b) => a.rankInPartner - b.rankInPartner);
    if (own.length === 0) return [];
    return toPartnerShopProducts(own.map(previewRowToProduct), partner, own[0].partnerName, locale);
  });
  return buildShopSections(groups);
}

/** The homepage shop blocks: real products of the approved catalogue partners only. */
export async function getPartnerShopProducts(locale: Locale): Promise<PartnerShopSections> {
  if (isProductPreviewFixtureEnabled()) return getPreviewShopSections(locale);
  if (!isSupabaseConfigured()) return EMPTY_SHOP_SECTIONS;
  const groups = await Promise.all(SHOP_PARTNERS.map((p) => getPartnerProducts(p, locale).catch(() => [])));
  return buildShopSections(groups);
}
