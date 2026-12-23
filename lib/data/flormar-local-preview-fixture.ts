/**
 * LOCAL DEVELOPMENT PREVIEW ONLY — lets /{locale}/city-services/flormar-hargeisa render in the local
 * preview, which has no database connection (no Supabase env), instead of "not found".
 *
 * Gate (ALL must hold; anything else returns null and the normal database path runs unchanged):
 *   - NODE_ENV === "development", not on Vercel, homepage preview flag on (isHomepagePreviewEnabled)
 *   - the product preview CSV fixture is enabled (isProductPreviewFixtureEnabled)
 *   - Supabase is NOT configured (so it can never shadow real data, locally or in production)
 *
 * Sources — nothing invented:
 *   - Business: name/slug/partner flag and the brand logo already in the repo (FLORMAR_THEME,
 *     migration 20260907000016). No verified phone/WhatsApp/social values exist, so they stay empty.
 *     Coordinates are not displayed; the city-centre placeholder of migration 20260910000001 fills
 *     the required field.
 *   - Category: the real "cosmetics-beauty" row (migration 20260810000005).
 *   - Catalogue: the official flormar.com catalogue snapshot in .local-preview/ (names, categories,
 *     English descriptions, shade names/colours, official packshot URLs — referenced, not copied),
 *     see lib/data/flormar-local-preview-store.ts. Only the primary packshot (`<barcode>_1.*`) is used
 *     for a product or shade, never secondary/lifestyle images, so no other people appear.
 *   - Hargeisa retail data: the genuine rows of the read-only CSV export (real retail prices,
 *     availability, featured flag). A CSV row is linked to an official product ONLY by an exact
 *     identifier match (product-code family or barcode) — never by name similarity.
 *     Official products with no Hargeisa row have NO price and are shown as unavailable until the
 *     owner sets a price and enables them in the local manager (/preview/flormar-manage).
 *   - Local edits: .local-preview/flormar-overrides.json (prices, availability, visibility, shades).
 *   - Wholesale invoice prices (docs/flormar-product-catalog.json) are never used.
 *
 * SKU / product codes / product_id never leave the server: they are used here for matching,
 * campaign linking and name cleanup, then removed. Ids are opaque hashes.
 */
import { createHash } from "node:crypto";
import { mapCategory, mapCityService } from "@/lib/data/mappers";
import { isHomepagePreviewEnabled } from "@/lib/data/homepage-preview-fixture";
import { isProductPreviewFixtureEnabled, loadPreviewProductRows, previewRowToProduct, type PreviewProductRow } from "@/lib/data/partner-shop-preview-fixture";
import { readOfficialCatalogue, readOverrides, type OfficialProduct } from "@/lib/data/flormar-local-preview-store";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { computeFlormarBoundedViews, type FlormarBoundedViews } from "@/lib/utils/flormar-discovery";
import { enrichFlormarProduct } from "@/lib/utils/flormar-product-enrichment";
import { productStockLevel } from "@/lib/products/stock-level";
import type { Locale } from "@/lib/i18n/config";
import type { Category, CityService, Product, ProductCategory, ProductVariant } from "@/types";

const FLORMAR_SLUG = "flormar-hargeisa";
export const FLORMAR_PREVIEW_SERVICE_ID = "preview-flormar-hargeisa";
export const FLORMAR_PREVIEW_CATEGORY_ID = "preview-category-cosmetics-beauty";

export function isFlormarLocalPreviewEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return isHomepagePreviewEnabled(env) && isProductPreviewFixtureEnabled(env) && !isSupabaseConfigured();
}

export function getPreviewCityService(slug: string, locale?: string): CityService | null {
  if (slug !== FLORMAR_SLUG || !isFlormarLocalPreviewEnabled()) return null;
  return mapCityService(
    {
      id: FLORMAR_PREVIEW_SERVICE_ID,
      slug: FLORMAR_SLUG,
      category: "cosmetics_beauty",
      category_id: FLORMAR_PREVIEW_CATEGORY_ID,
      name: "Flormar Hargeisa",
      description: null,
      phone: null,
      whatsapp: null,
      email: null,
      opening_hours: null,
      maps_url: null,
      website: null,
      image: null,
      logo_url: "/images/partners/flormar/logo-v2.png",
      gallery: [],
      videos: [],
      lat: 9.5624,
      lng: 44.077,
      status: "published",
      featured: false,
      sort_order: 0,
      is_partner: true,
      rating: 0,
      review_count: 0,
      favorite_count: 0,
    } as unknown as Parameters<typeof mapCityService>[0],
    [],
    locale
  );
}

export function getPreviewCategory(id: string): Category | null {
  if (id !== FLORMAR_PREVIEW_CATEGORY_ID || !isFlormarLocalPreviewEnabled()) return null;
  return mapCategory({
    id: FLORMAR_PREVIEW_CATEGORY_ID,
    slug: "cosmetics-beauty",
    name: "Cosmetics & Women's Beauty",
    name_ar: "مستحضرات التجميل والعناية النسائية",
    name_so: "Alaabta Qurxinta iyo Daryeelka Dumarka",
    icon: "Sparkles",
    color: "#D946EF",
    target_table: "city_services",
    is_active: true,
    is_pinned: false,
    sort_order: 130,
    supports_gallery: true,
    supports_new_features: true,
    schema_org_type: "HealthAndBeautyBusiness",
    supports_products: true,
    supports_appointments: false,
    created_at: "",
    updated_at: "",
  } as unknown as Parameters<typeof mapCategory>[0]);
}

// ---------------------------------------------------------------------------------------------
// Catalogue assembly
// ---------------------------------------------------------------------------------------------

const opaque = (key: string) => createHash("sha256").update(`flormar-preview:${key}`).digest("hex").slice(0, 16);
const base8 = (code: string | null | undefined) => (code ?? "").split("-")[0].slice(0, 8);
const barcodeOf = (url: string | null | undefined) => (url ?? "").match(/\/(\d{8,14})_\d+\.[a-z]+$/i)?.[1] ?? null;
/** Primary packshot only (`<barcode>_1.jpg/png`) — secondary images can be lifestyle/model shots. */
const primaryImage = (images: string[]) => images.find((u) => /_1\.(jpe?g|png|webp)$/i.test(u)) ?? null;
const productKey = (url: string) => (new URL(url).pathname.split("/").filter(Boolean)[0] ?? url).split("--")[0];

/**
 * Official category slug → the storefront's category vocabulary (lib/config/flormar-categories.ts).
 * A category-name mapping, checked in this order (most specific first); collection/campaign tags
 * (spring-makeup, gift-ideas, …) are ignored. Unmapped → "other".
 */
const CATEGORY_RULES: [ProductCategory, string[]][] = [
  ["lips", ["lipstick", "lip-gloss", "lip-liner", "lip-balm", "lips"]],
  ["eyes", ["mascara", "eyeshadow", "eyeliner-dipliner", "eye-pencil", "eyebrow-pencil", "eyebrow-mascara-eyebrow-shadow", "eye-primer"]],
  ["face", ["foundation", "concealer", "powder", "blush", "bronzer", "contour", "highlighter", "primer", "bb-cc-cream", "makeup-fixer", "face"]],
  ["nail_care", ["nail-polish", "nail-care", "nail-polish-remover", "nail-accessory", "nail-polish-dryer", "nails"]],
  ["skincare_creams", ["face-care", "skin-care"]],
  ["body_care", ["hand-body-care"]],
  ["beauty_tools_accessories", ["accessories", "eye-accessory"]],
];
export function mapOfficialCategory(slugs: string[]): ProductCategory {
  for (const [category, keys] of CATEGORY_RULES) if (slugs.some((s) => keys.includes(s))) return category;
  return "other" as ProductCategory;
}

function splitShadeLabel(label: string): { code?: string; name: string } {
  const m = label.match(/^([0-9A-Z]{1,6})\s+(.+)$/);
  return m ? { code: m[1], name: m[2] } : { name: label };
}

function baseProduct(fields: Partial<Product> & Pick<Product, "id" | "name">): Product {
  return {
    listingType: "city_service",
    listingId: FLORMAR_PREVIEW_SERVICE_ID,
    currency: "USD",
    gallery: [],
    isAvailable: false,
    isFeatured: false,
    isHidden: false,
    sortOrder: 0,
    createdAt: "",
    updatedAt: "",
    ...fields,
  } as Product;
}

interface Assembled {
  products: Product[]; // full rows WITH internal sku (server-only)
  source: "official+csv" | "csv";
  officialCount: number;
  matchedCount: number;
}

function assemble(locale: Locale): Assembled {
  const csv = loadPreviewProductRows().filter((r) => r.partnerSlug === FLORMAR_SLUG);
  const overrides = readOverrides();
  const catalogue = readOfficialCatalogue();
  const used = new Set<PreviewProductRow>();
  const byBase = new Map<string, PreviewProductRow>();
  const byBarcode = new Map<string, PreviewProductRow>();
  for (const r of csv) {
    if (r.sku) byBase.set(base8(r.sku), r);
    const bc = barcodeOf(r.image);
    if (bc) byBarcode.set(bc, r);
  }
  const findCsv = (p: OfficialProduct): PreviewProductRow | undefined => {
    const bases = [base8(p.code), ...p.shades.map((s) => base8(s.code))].filter(Boolean);
    for (const b of bases) { const r = byBase.get(b); if (r) return r; }
    const barcodes = [p.barcode, ...p.shades.map((s) => s.barcode)].filter(Boolean) as string[];
    for (const b of barcodes) { const r = byBarcode.get(b); if (r) return r; }
    return undefined;
  };

  const products: Product[] = [];
  let matchedCount = 0;
  (catalogue?.products ?? []).forEach((p, i) => {
    const match = findCsv(p);
    if (match) { used.add(match); matchedCount++; }
    const id = opaque(`off:${productKey(p.url)}`);
    const volume = p.attributes?.Volume;
    const variants: ProductVariant[] = p.shades.map((s, j) => {
      const { code, name } = splitShadeLabel(s.label);
      const vid = opaque(`shade:${s.url}`);
      return {
        id: vid,
        productId: id,
        name: s.label,
        shadeName: name,
        shadeCode: code,
        hexColor: s.hex ?? undefined,
        image: primaryImage(s.images) ?? undefined,
        sku: s.code ?? undefined,
        isAvailable: overrides.shades[vid]?.isAvailable ?? true,
        sortOrder: j,
      };
    });
    const o = overrides.products[id] ?? {};
    products.push(
      baseProduct({
        id,
        name: p.name,
        brand: "Flormar",
        category: mapOfficialCategory(p.categories),
        description: locale === "en" ? (p.description ?? undefined) : undefined,
        image: primaryImage(p.images) ?? variants.find((v) => v.image)?.image,
        price: o.price !== undefined ? (o.price ?? undefined) : (match?.price ?? undefined),
        currency: match?.currency ?? "USD",
        isAvailable: o.isAvailable ?? (match ? match.isAvailable : false),
        isHidden: o.isHidden ?? false,
        isFeatured: match?.isFeatured ?? false,
        sortOrder: match ? match.rankInPartner : 1000 + i,
        stockLevel: productStockLevel(match?.stockQuantity),
        size: volume && !/^0\s/.test(volume) ? volume : undefined,
        sku: base8(p.code) || undefined,
        variants: variants.length > 0 ? variants : undefined,
      })
    );
  });

  // Hargeisa CSV rows with no official counterpart stay exactly as before (nothing dropped).
  for (const r of csv) {
    if (used.has(r)) continue;
    const id = opaque(`csv:${r.productId}`);
    const o = overrides.products[id] ?? {};
    const p = { ...previewRowToProduct(r), id, listingId: FLORMAR_PREVIEW_SERVICE_ID, sortOrder: r.rankInPartner };
    products.push({
      ...p,
      price: o.price !== undefined ? (o.price ?? undefined) : p.price,
      isAvailable: o.isAvailable ?? p.isAvailable,
      isHidden: o.isHidden ?? p.isHidden,
    });
  }

  products.sort((a, b) => a.sortOrder - b.sortOrder);
  return { products, source: catalogue ? "official+csv" : "csv", officialCount: catalogue?.products.length ?? 0, matchedCount };
}

/** No SKU on the product or its shades. Ids are already opaque. */
function stripIdentifiers(p: Product): Product {
  return { ...p, sku: undefined, ...(p.variants ? { variants: p.variants.map((v) => ({ ...v, sku: undefined })) } : null) };
}
const visible = (list: Product[]) => list.filter((p) => !p.isHidden);

function stripViews(v: FlormarBoundedViews): FlormarBoundedViews {
  const s = (list: Product[]) => list.map(stripIdentifiers);
  return {
    ...v,
    featuredProducts: s(v.featuredProducts),
    discoverPicksProducts: s(v.discoverPicksProducts),
    initialDiscoveryProducts: s(v.initialDiscoveryProducts),
    campaignProductsByCampaignId: Object.fromEntries(Object.entries(v.campaignProductsByCampaignId).map(([k, list]) => [k, s(list)])),
  };
}

/** Every view FlormarStorefront needs, computed from the full rows (SKU-based steps included). */
export function getPreviewFlormarViews(listingId: string, locale: Locale): FlormarBoundedViews | null {
  if (listingId !== FLORMAR_PREVIEW_SERVICE_ID || !isFlormarLocalPreviewEnabled()) return null;
  return stripViews(computeFlormarBoundedViews(visible(assemble(locale).products), locale));
}

/** The product list the page holds (for counts/flags), enriched, without identifiers. */
export function getPreviewFlormarProducts(listingId: string, locale: Locale): Product[] | null {
  if (listingId !== FLORMAR_PREVIEW_SERVICE_ID || !isFlormarLocalPreviewEnabled()) return null;
  return visible(assemble(locale).products).map((p) => stripIdentifiers(enrichFlormarProduct(p, locale)));
}

/**
 * /api/products stand-in for the Flormar "Shopping" grid (category/gender/search/sort changes and
 * "Load more"). Enriched server-side, returned without SKU; description stays as stored (the client
 * adds the verified English copy for English visitors only), same as the real endpoint.
 */
export function getPreviewFlormarProductsPage(
  listingId: string,
  opts: { limit: number; offset: number; category?: string[]; gender?: string; nameQuery?: string; sort?: string }
): { items: Product[]; total: number } | null {
  if (listingId !== FLORMAR_PREVIEW_SERVICE_ID || !isFlormarLocalPreviewEnabled()) return null;
  const q = opts.nameQuery?.trim().toLowerCase();
  const all = visible(assemble("en").products).map((p) => stripIdentifiers({ ...enrichFlormarProduct(p, "en"), description: undefined }));
  const filtered = all.filter(
    (p) =>
      (!opts.category?.length || (p.category && opts.category.includes(p.category))) &&
      (!opts.gender || p.gender === opts.gender) &&
      (!q || p.name.toLowerCase().includes(q))
  );
  const price = (p: Product) => p.price ?? Number.POSITIVE_INFINITY;
  if (opts.sort === "priceLow") filtered.sort((a, b) => price(a) - price(b));
  else if (opts.sort === "priceHigh") filtered.sort((a, b) => (b.price ?? -1) - (a.price ?? -1));
  else if (opts.sort === "name") filtered.sort((a, b) => a.name.localeCompare(b.name));
  else filtered.sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured) || a.sortOrder - b.sortOrder);
  return { items: filtered.slice(opts.offset, opts.offset + opts.limit), total: filtered.length };
}

/** Every product (hidden ones included) for the local manager, without identifiers. */
export function getPreviewFlormarManagerProducts(locale: Locale): { products: Product[]; source: Assembled["source"]; officialCount: number; matchedCount: number } | null {
  if (!isFlormarLocalPreviewEnabled()) return null;
  const a = assemble(locale);
  return { ...a, products: a.products.map(stripIdentifiers) };
}
