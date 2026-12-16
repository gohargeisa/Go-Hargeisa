/**
 * LOCAL VISUAL PREVIEW ONLY — the real restaurant menus of the two approved restaurant partners
 * (The Village Hargeisa, Excellence Café) without any database connection, so the menu UI, options,
 * add-ons and cart can be exercised locally. Nothing is published, written or fetched.
 *
 * Gate (ALL must hold; otherwise the normal data path runs, unchanged):
 *   - the homepage preview gate (development + GO_HARGEISA_USE_HOMEPAGE_PREVIEW_FIXTURE=true + not Vercel)
 *   - Supabase is NOT configured (a configured environment always reads its real data)
 *
 * Data sources — all already in the repository, nothing invented:
 *  - The Village: lib/data/village-menu-seed.ts (owner-supplied menu: names, categories, prices,
 *    options) + its five "Side Dishes" add-ons and the ten dishes they attach to, exactly as in
 *    supabase/migrations/20260907000017_addon_groups_and_village_side_dishes.sql (the standalone
 *    "Side Dishes" products were retired there, so they are not listed as dishes here either).
 *  - Excellence Café: lib/data/excellence-cafe-menu-seed.ts (transcribed from its printed menu).
 *  - Restaurant shells: the existing mock Village record (lib/mock-data.ts) with menu-relevant flags;
 *    Excellence Café uses its listing facts from migration 20260910000001 and blanks every
 *    descriptive field rather than borrow another restaurant's text.
 * Dish `image` values are carried over as the seed stores them, so image handling can be verified.
 */
import { isHomepagePreviewEnabled } from "@/lib/data/homepage-preview-fixture";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { restaurants as mockRestaurants } from "@/lib/mock-data";
import { VILLAGE_MENU, VILLAGE_MENU_OPTION_DEFS } from "@/lib/data/village-menu-seed";
import { EXCELLENCE_CAFE_MENU } from "@/lib/data/excellence-cafe-menu-seed";
import type { Product, ProductAddon, ProductOption, Restaurant } from "@/types";

const VILLAGE_SLUG = "the-village-hargeisa";
const EXCELLENCE_SLUG = "excellence-cafe";
const VILLAGE_ID = "preview-restaurant-the-village-hargeisa";
const EXCELLENCE_ID = "preview-restaurant-excellence-cafe";
const STAMP = "2026-12-02T00:00:00.000Z";

/** Migration 20260907000017: the "Side Dishes" add-on group and the dishes it is attached to. */
const VILLAGE_SIDE_DISHES: readonly { name: string; price: number }[] = [
  { name: "Honey", price: 0.5 },
  { name: "Yogurt", price: 0.5 },
  { name: "Olives", price: 0.5 },
  { name: "Zait & Za'atar", price: 1.0 },
  { name: "Mukhalal (Pickled Vegetables)", price: 0.5 },
];
const VILLAGE_SIDE_DISH_TARGETS = new Set([
  "Eggs", "French Toast", "Pan Cakes", "Porridge", "Fresh Fruit Salad", "Fluffy Loxoox",
  "Arabic Breakfast", "Beans", "Sauteed Liver", "Beef Stir Fry (Suqaar)",
]);
const RETIRED_VILLAGE_CATEGORY = "Side Dishes";

export function isRestaurantMenuPreviewEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return isHomepagePreviewEnabled(env) && !isSupabaseConfigured();
}

function slugify(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

function baseProduct(listingId: string, id: string, name: string, category: string, price: number, sortOrder: number): Product {
  return {
    id, listingType: "restaurant", listingId, name, category, price, currency: "USD",
    gallery: [], isAvailable: true, isFeatured: false, isHidden: false, sortOrder, createdAt: STAMP, updatedAt: STAMP,
  };
}

function toOption(productId: string, def: { key: string; label: string; choices: { value: string; label: string; priceDelta?: number }[] }, i: number): ProductOption {
  return { id: `${productId}-opt-${def.key}`, productId, key: def.key, label: def.label, type: "select", required: true, priceDelta: 0, choices: def.choices, sortOrder: i };
}

function villageProducts(): Product[] {
  const out: Product[] = [];
  for (const cat of VILLAGE_MENU) {
    if (cat.category === RETIRED_VILLAGE_CATEGORY) continue;
    cat.items.forEach((item, i) => {
      const id = `pv-village-${slugify(item.name)}`;
      const p = baseProduct(VILLAGE_ID, id, item.name, cat.category, item.price, i);
      if (item.description) p.description = item.description;
      if (item.image) p.image = item.image;
      if (item.option) p.options = [toOption(id, VILLAGE_MENU_OPTION_DEFS[item.option], 0)];
      if (VILLAGE_SIDE_DISH_TARGETS.has(item.name)) {
        p.addons = VILLAGE_SIDE_DISHES.map((a, k): ProductAddon => ({ id: `${id}-addon-${k}`, name: a.name, price: a.price, productId: id, isTaxable: true }));
      }
      out.push(p);
    });
  }
  return out;
}

function excellenceProducts(): Product[] {
  const out: Product[] = [];
  for (const cat of EXCELLENCE_CAFE_MENU) {
    cat.items.forEach((item, i) => {
      // Same name can appear in two categories (see the seed header) — keep ids unique per category.
      const id = `pv-excellence-${slugify(cat.category)}-${slugify(item.name)}-${i}`;
      const p = baseProduct(EXCELLENCE_ID, id, item.name, cat.category, item.price, i);
      if (item.options?.length) p.options = item.options.map((o, k) => toOption(id, o, k));
      out.push(p);
    });
  }
  return out;
}

export function getPreviewRestaurant(slug: string): Restaurant | null {
  if (!isRestaurantMenuPreviewEnabled()) return null;
  const village = mockRestaurants.find((r) => r.slug === VILLAGE_SLUG);
  if (!village) return null;
  if (slug === VILLAGE_SLUG) {
    // The mock record has no logo and a placehold.co cover ("The Village Hargeisa" text on blue), which
    // rendered as a clipped blue box in the welcome section. Use the business's own assets already in
    // the repo instead: its verified logo (same file as /preview/the-village and the homepage card) and
    // the owner-approved listing photo (lib/config/homepage-card-images.ts source). No new images.
    return {
      ...village,
      id: VILLAGE_ID,
      logo: "/images/partners/the-village/logo.jpg",
      coverImage: "/images/partners/the-village/atmosphere/dining-terrace-wide.jpg",
      gallery: [],
      catalogOrderingEnabled: true,
    };
  }
  if (slug === EXCELLENCE_SLUG) {
    return {
      ...village,
      id: EXCELLENCE_ID,
      slug: EXCELLENCE_SLUG,
      name: "Excellence Café",
      // Listing facts from migration 20260910000001; descriptive fields intentionally blank.
      address: "Gooladda hoose Jigjiga Yar, opposite Qaalib Business Center, Hargeisa, Somaliland",
      // Without this the spread above gave Excellence The Village's coordinates. Same values as
      // migration 20260910000001, where they are marked as a city-centre PLACEHOLDER (no real GPS yet).
      location: { lat: 9.5624, lng: 44.077 },
      phone: "+252636299996",
      // Contact/social/hours facts from the same migration (owner-supplied), not new data.
      whatsapp: "+252636299996",
      socialTiktok: "https://www.tiktok.com/@excellencesl",
      socialInstagram: "https://www.instagram.com/excellencecafesl",
      socialFacebook: "https://www.facebook.com/p/Excellence-CAF%C3%89-100054214479233/",
      openingHours: "Daily, 7:00 AM – 12:00 AM",
      priceRange: "$$",
      reservable: true,
      coverImage: "/images/partners/excellence-cafe/atmosphere/terrace-dining-wide.jpg",
      logo: "/images/partners/excellence-cafe/logo.png",
      description: "",
      shortDescription: "",
      cuisine: [],
      gallery: [],
      menuHighlights: [],
      reviews: [],
      rating: 0,
      reviewCount: 0,
      menuDisplayStyle: "text_first",
      catalogOrderingEnabled: true,
    };
  }
  return null;
}

/**
 * /api/products stand-in for the preview listings ("Load More", category/search filters, and the
 * dev-mode Strict Mode re-query). Same order and slicing as the server's first page.
 */
export function getPreviewProductsPage(
  listingId: string,
  opts: { limit: number; offset: number; category?: string[]; nameQuery?: string }
): { items: Product[]; total: number } | null {
  if (!isRestaurantMenuPreviewEnabled()) return null;
  const all = listingId === VILLAGE_ID ? villageProducts() : listingId === EXCELLENCE_ID ? excellenceProducts() : null;
  if (!all) return null;
  const q = opts.nameQuery?.trim().toLowerCase();
  const filtered = all.filter((p) => (!opts.category?.length || (p.category && opts.category.includes(p.category))) && (!q || p.name.toLowerCase().includes(q)));
  return { items: filtered.slice(opts.offset, opts.offset + opts.limit), total: filtered.length };
}

export function getPreviewMenuProducts(slug: string): Product[] | null {
  if (!isRestaurantMenuPreviewEnabled()) return null;
  if (slug === VILLAGE_SLUG) return villageProducts();
  if (slug === EXCELLENCE_SLUG) return excellenceProducts();
  return null;
}
