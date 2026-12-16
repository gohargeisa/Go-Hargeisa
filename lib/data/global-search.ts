import { createPublicClient } from "@/lib/supabase/public";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getHotels } from "./hotels";
import { getRestaurants } from "./restaurants";
import { getCafes } from "./cafes";
import { getAttractions } from "./attractions";
import { searchCityServices } from "./city-services";
import { searchProductListingMatches } from "./products";
import { getCategories } from "./categories";
import { mapCafe, mapRestaurant } from "./mappers";
import { categoryDisplayName } from "@/lib/utils/category-href";
import { filterHotelsForPresentation, RESTAURANTS_PUBLIC_ENABLED, CAFES_PUBLIC_ENABLED, CITY_SERVICES_PUBLIC_ENABLED } from "@/lib/config/features";
import { isApprovedPartner } from "@/lib/config/approved-partners";
import type { Category } from "@/types";
import type { Locale } from "@/lib/i18n/config";

export type SearchResultType = "hotel" | "restaurant" | "cafe" | "attraction" | "city_service";

export interface SearchResultItem {
  type: SearchResultType;
  id: string;
  name: string;
  subtitle: string;
  image: string;
  href: string;
  rating: number;
  reviewCount: number;
}

export interface SearchResults {
  hotels: SearchResultItem[];
  restaurants: SearchResultItem[];
  cafes: SearchResultItem[];
  attractions: SearchResultItem[];
  /** Every publicly visible city_services row — the ONE table every
   * business/partner category not built as its own top-level vertical
   * (Perfumes, Supermarket, Healthcare, Education, Salons & Care, and any
   * category an admin creates tomorrow) actually lives in. See
   * matchCategoryIds and searchAllListings below for why this is fully
   * dynamic and never keyed on a specific partner or category name. */
  cityServices: SearchResultItem[];
  total: number;
}

const EMPTY: SearchResults = { hotels: [], restaurants: [], cafes: [], attractions: [], cityServices: [], total: 0 };

function mergeById<T extends { id: string }>(base: T[], extra: T[]): T[] {
  const seen = new Set(base.map((x) => x.id));
  return [...base, ...extra.filter((x) => !seen.has(x.id))];
}

/** Row-level fetch for city_service PRODUCT matches that hit `cafes`/
 * `restaurants` (their menu items) instead — folds a product-name match
 * back into the same table getCafes/getRestaurants already query, so it
 * merges into the ordinary result list rather than needing its own UI. */
async function fetchRowsByIds(table: "cafes" | "restaurants", ids: string[]): Promise<any[]> {
  if (ids.length === 0 || !isSupabaseConfigured()) return [];
  const supabase = createPublicClient();
  const { data, error } = await supabase.from(table).select("*").in("id", ids).eq("status", "published");
  if (error) return [];
  return data ?? [];
}

/** Resolves a free-text query to every ACTIVE category it names — a
 * business/subcategory name ("Perfumes", "Healthcare", "Salons & Care") or
 * one of its admin-defined search keywords — entirely from the `categories`
 * table, so a category an admin creates tomorrow is matchable the moment
 * it's saved, no code change required. Mirrors matchCategoryFromQuery's own
 * matching rules (lib/data/categories.ts), just collecting every match
 * instead of stopping at the first one. */
function matchCategoryIds(query: string, categories: Category[]): string[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];

  const ids = new Set<string>();
  for (const category of categories) {
    const localizedNames = [category.name, category.nameAr, category.nameSo].filter(Boolean).map((n) => n!.toLowerCase());
    // Bidirectional substring, same as the keyword check below — lets a
    // plural/loose query ("Hospitals", "Hotels") still resolve to a
    // singular-named category ("Hospital") without hardcoding every
    // grammatical variant of every current or future category name.
    if (localizedNames.some((n) => n === needle || n.includes(needle) || needle.includes(n))) {
      ids.add(category.id);
      continue;
    }
    for (const keyword of category.searchKeywords) {
      const kw = keyword.toLowerCase();
      if (kw === needle || needle.includes(kw) || kw.includes(needle)) {
        ids.add(category.id);
        break;
      }
    }
  }
  return Array.from(ids);
}

function toResults(
  hotelsRaw: Awaited<ReturnType<typeof getHotels>>,
  restaurantsRaw: Awaited<ReturnType<typeof getRestaurants>>,
  cafesRaw: Awaited<ReturnType<typeof getCafes>>,
  attractionsRaw: Awaited<ReturnType<typeof getAttractions>>,
  cityServicesRaw: Awaited<ReturnType<typeof searchCityServices>>,
  categoriesById: Map<string, Category>,
  locale: string,
  limitPerType: number
): SearchResults {
  const hotels = filterHotelsForPresentation(hotelsRaw)
    .slice(0, limitPerType)
    .map((h) => ({
      type: "hotel" as const, id: h.id, name: h.name, subtitle: h.address, image: h.coverImage,
      href: `/hotels/${h.slug}`, rating: h.rating, reviewCount: h.reviewCount,
    }));

  const restaurants = restaurantsRaw
    .slice(0, limitPerType)
    .map((r) => ({
      type: "restaurant" as const, id: r.id, name: r.name, subtitle: r.address, image: r.coverImage,
      href: `/restaurants/${r.slug}`, rating: r.rating, reviewCount: r.reviewCount,
    }));

  const cafes = cafesRaw
    .slice(0, limitPerType)
    .map((c) => ({
      type: "cafe" as const, id: c.id, name: c.name, subtitle: c.address, image: c.coverImage,
      href: `/cafes/${c.slug}`, rating: c.rating, reviewCount: c.reviewCount,
    }));

  const attractions = attractionsRaw
    .slice(0, limitPerType)
    .map((a) => ({
      type: "attraction" as const, id: a.id, name: a.name, subtitle: a.address, image: a.coverImage,
      href: `/attractions/${a.slug}`, rating: a.rating, reviewCount: a.reviewCount,
    }));

  // City Services is hidden from the public site (lib/config/features.ts): only approved partners
  // (Flormar Hargeisa) can still be found, never the rest of the directory.
  const cityServices = cityServicesRaw
    .filter((cs) => CITY_SERVICES_PUBLIC_ENABLED || isApprovedPartner("city_services", cs.slug))
    .slice(0, limitPerType)
    .map((cs) => {
      const category = categoriesById.get(cs.categoryId);
      return {
        type: "city_service" as const,
        id: cs.id,
        name: cs.name,
        subtitle: category ? categoryDisplayName(category, locale as Locale) : "",
        image: cs.image ?? cs.logoUrl ?? "",
        href: `/city-services/${cs.slug}`,
        rating: cs.rating,
        reviewCount: cs.reviewCount,
      };
    });

  return {
    hotels,
    restaurants,
    cafes,
    attractions,
    cityServices,
    total: hotels.length + restaurants.length + cafes.length + attractions.length + cityServices.length,
  };
}

/**
 * Cross-category search — hotels, restaurants, cafes, attractions, and
 * every eligible city_services partner (any category, current or future),
 * all queried server-side in parallel. Nothing here is specific to any one
 * partner or category: `city_services` is queried generically by
 * `status = 'published'`, matched against the business's own name/
 * description in all three locales, its dynamically-resolved category (via
 * matchCategoryIds), and its own product catalog's names (via
 * searchProductListingMatches) — so a brand-new partner created through the
 * existing admin/CMS flow becomes searchable the moment it's published,
 * with no code change. "Featured" is never a visibility requirement.
 *
 * Deliberately excludes the `services` table (SERVICES_PUBLIC_ENABLED is
 * false site-wide — see lib/config/features.ts, same rule every other
 * public surface follows). Respects HOTELS_PRESENTATION_MODE the same way
 * the /hotels listing page does, so search never surfaces a hotel the rest
 * of the site is hiding.
 */
export async function searchAllListings(q: string, locale: string, limitPerType = 6): Promise<SearchResults> {
  const trimmed = q.trim();
  if (!trimmed) return EMPTY;

  const [allCategories, productMatches] = await Promise.all([getCategories(), searchProductListingMatches(trimmed, 30)]);

  const categoryIds = matchCategoryIds(trimmed, allCategories);
  const categoriesById = new Map(allCategories.map((c) => [c.id, c]));

  const cityServiceIdsFromProducts = productMatches.filter((m) => m.listingType === "city_service").map((m) => m.listingId);
  const cafeIdsFromProducts = productMatches.filter((m) => m.listingType === "cafe").map((m) => m.listingId);
  const restaurantIdsFromProducts = productMatches.filter((m) => m.listingType === "restaurant").map((m) => m.listingId);

  const [hotelsRaw, restaurantsRaw, cafesRaw, attractionsRaw, cityServicesRaw, extraCafeRows, extraRestaurantRows] = await Promise.all([
    getHotels({ q: trimmed, limit: limitPerType + 10 }),
    RESTAURANTS_PUBLIC_ENABLED ? getRestaurants({ q: trimmed, limit: limitPerType }) : Promise.resolve([]),
    CAFES_PUBLIC_ENABLED ? getCafes({ q: trimmed, limit: limitPerType, locale }) : Promise.resolve([]),
    getAttractions({ q: trimmed }),
    searchCityServices({ q: trimmed, categoryIds, ids: cityServiceIdsFromProducts, limit: limitPerType + 10, locale }),
    CAFES_PUBLIC_ENABLED ? fetchRowsByIds("cafes", cafeIdsFromProducts) : Promise.resolve([]),
    RESTAURANTS_PUBLIC_ENABLED ? fetchRowsByIds("restaurants", restaurantIdsFromProducts) : Promise.resolve([]),
  ]);

  const mergedCafes = mergeById(cafesRaw, extraCafeRows.map((row) => mapCafe(row, [], locale)));
  const mergedRestaurants = mergeById(restaurantsRaw, extraRestaurantRows.map((row) => mapRestaurant(row)));

  return toResults(hotelsRaw, mergedRestaurants, mergedCafes, attractionsRaw, cityServicesRaw, categoriesById, locale, limitPerType);
}

/**
 * The empty-query state of the search takeover ("Popular Hotels/
 * Restaurants/Cafes/Attractions/City Services") — same shape/mapping as
 * searchAllListings, just without a `q` filter. Ordering comes from each
 * table's own default (is_pinned/featured first — see lib/data/hotels.ts
 * etc.), which is already this site's existing definition of "worth
 * surfacing first," not a new rating-sort concept invented for this section.
 */
export async function getPopularListings(locale: string, limitPerType = 4): Promise<SearchResults> {
  const [hotelsRaw, restaurantsRaw, cafesRaw, attractionsRaw, cityServicesRaw, allCategories] = await Promise.all([
    getHotels({ limit: limitPerType + 10 }),
    RESTAURANTS_PUBLIC_ENABLED ? getRestaurants({ limit: limitPerType }) : Promise.resolve([]),
    CAFES_PUBLIC_ENABLED ? getCafes({ limit: limitPerType, locale }) : Promise.resolve([]),
    getAttractions(),
    searchCityServices({ limit: limitPerType, locale }),
    getCategories(),
  ]);

  const categoriesById = new Map(allCategories.map((c) => [c.id, c]));
  return toResults(hotelsRaw, restaurantsRaw, cafesRaw, attractionsRaw, cityServicesRaw, categoriesById, locale, limitPerType);
}
