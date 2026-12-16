import { cache } from "react";
import { createPublicClient } from "@/lib/supabase/public";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { mapHotel, mapReview, mapHotelRoom, mapRestaurant, mapCafe } from "./mappers";
import { getPublicDisplayNames } from "./profile-names";
import { hotels as mockHotels } from "@/lib/mock-data";
import { sanitizeSearchQuery } from "@/lib/utils/sanitize-search-query";
import {
  isHotelSlugPublic,
  isHotelSlugExcluded,
  EXCLUDED_HOTEL_SLUGS,
  HOTELS_PRESENTATION_MODE,
  PRESENTATION_HOTEL_SLUGS,
  filterHotelsForPresentation,
} from "@/lib/config/features";
import type { Hotel } from "@/types";

// Permanently excluded hotels (lib/config/features.ts) never leave this
// module through the public functions below — in any mode, mock or real.
// Slugs are [a-z0-9-] only, so the PostgREST list needs no quoting.
const EXCLUDED_LIST = `(${EXCLUDED_HOTEL_SLUGS.join(",")})`;

type HotelListOptions = { q?: string; featuredOnly?: boolean; limit?: number; partnerOnly?: boolean };

/**
 * PUBLIC hotel list: only hotels the public may see — published, not
 * permanently excluded, and (presentation mode) on the allowlist. The
 * visibility rule is enforced here, in the query, so a public caller that
 * forgets filterHotelsForPresentation() still cannot expose a hidden or
 * excluded hotel. Admin screens use getHotelsForAdmin() instead.
 */
export async function getHotels(options?: HotelListOptions): Promise<Hotel[]> {
  return listHotels(options, true);
}

/**
 * ADMIN/internal hotel list (owner dashboard counts, local admin preview):
 * every published hotel except the permanently excluded ones, regardless of
 * the presentation allowlist. Callers must already be behind an owner guard.
 */
export async function getHotelsForAdmin(options?: HotelListOptions): Promise<Hotel[]> {
  return listHotels(options, false);
}

async function listHotels(options: HotelListOptions | undefined, publicOnly: boolean): Promise<Hotel[]> {
  const { q, featuredOnly, limit, partnerOnly } = options ?? {};
  // Presentation mode with an empty allowlist: no hotel is public — skip the query entirely.
  const allowlist = PRESENTATION_HOTEL_SLUGS.filter((s) => /^[a-z0-9-]+$/.test(s) && !isHotelSlugExcluded(s));
  if (publicOnly && HOTELS_PRESENTATION_MODE && allowlist.length === 0) return [];

  if (!isSupabaseConfigured()) {
    let results = mockHotels.filter((h) => !isHotelSlugExcluded(h.slug));
    if (publicOnly) results = filterHotelsForPresentation(results);
    if (featuredOnly) results = results.filter((h) => h.featured);
    if (partnerOnly) results = results.filter((h) => h.isPartner);
    if (q) {
      const needle = q.toLowerCase();
      results = results.filter(
        (h) =>
          h.name.toLowerCase().includes(needle) ||
          h.shortDescription.toLowerCase().includes(needle)
      );
    }
    return limit ? results.slice(0, limit) : results;
  }

  const supabase = createPublicClient();
  let query = supabase
    .from("hotels")
    .select("*")
    .eq("status", "published")
    .order("is_pinned", { ascending: false })
    .order("featured", { ascending: false });

  // In the query (not afterwards), so `limit` still returns full pages.
  if (EXCLUDED_HOTEL_SLUGS.length) query = query.not("slug", "in", EXCLUDED_LIST);
  if (publicOnly && HOTELS_PRESENTATION_MODE) query = query.in("slug", allowlist);
  if (featuredOnly) query = query.eq("featured", true);
  if (partnerOnly) query = query.eq("is_partner", true);
  if (q) {
    const safeQ = sanitizeSearchQuery(q);
    if (safeQ) query = query.or(`name.ilike.%${safeQ}%,short_description.ilike.%${safeQ}%,address.ilike.%${safeQ}%`);
  }
  if (limit) query = query.limit(limit);

  const { data, error } = await query;

  if (error) {
    if (process.env.NODE_ENV === "development") console.error("getHotels:", error.message);
    return [];
  }

  const hotels = (data ?? []).map((row) => mapHotel(row));
  // Second net for the public list (same rule as the query above).
  return publicOnly ? filterHotelsForPresentation(hotels) : hotels;
}

async function _getHotelBySlug(slug: string, locale?: string): Promise<Hotel | null> {
  if (isHotelSlugExcluded(slug)) return null; // detail page, booking page, mobile API detail
  if (!isSupabaseConfigured()) {
    return mockHotels.find((h) => h.slug === slug) ?? null;
  }

  const supabase = createPublicClient();
  const { data: hotel, error } = await supabase
    .from("hotels")
    .select("*")
    .eq("slug", slug)
    .single();

  // With a real database configured, "no row" means not found — never fall
  // back to mock data. RLS hides drafts from this public client, and the
  // mock set reuses real slugs (e.g. serene-sarovar-premiere-hargeisa), so
  // a fallback would render made-up content at a draft hotel's real URL.
  if (error || !hotel) return null;

  return assembleHotel(supabase, hotel, locale);
}

type HotelReadClient = ReturnType<typeof createPublicClient>;

/** Shared by the public page (anon client — RLS only exposes published
 * hotels and their rooms) and the admin draft preview (the signed-in
 * owner's client — RLS lets the platform owner read drafts too). */
async function assembleHotel(supabase: HotelReadClient, hotel: any, locale?: string): Promise<Hotel> {
  const [{ data: reviewRows }, { data: roomRows }, restaurantRow, cafeRow] = await Promise.all([
    supabase
      .from("reviews")
      .select("*")
      .eq("listing_type", "hotel")
      .eq("listing_id", hotel.id)
      .eq("status", "published")
      .order("created_at", { ascending: false }),
    supabase
      .from("hotel_rooms" as any)
      .select("*, room_images(*)")
      .eq("hotel_id", hotel.id)
      .order("sort_order", { ascending: true }),
    hotel.restaurant_id
      ? supabase.from("restaurants").select("*").eq("id", hotel.restaurant_id).single().then((r) => r.data)
      : Promise.resolve(null),
    hotel.cafe_id
      ? supabase.from("cafes").select("*").eq("id", hotel.cafe_id).single().then((r) => r.data)
      : Promise.resolve(null),
  ]);

  const names = await getPublicDisplayNames(supabase, (reviewRows ?? []).map((r: any) => r.user_id));
  const reviews = (reviewRows ?? []).map((r: any) =>
    mapReview(r, names.get(r.user_id) ?? "Guest")
  );
  const rooms = (roomRows ?? []).map((r: any) => mapHotelRoom(r));

  return mapHotel(
    hotel,
    {
      reviews,
      rooms,
      restaurant: restaurantRow ? mapRestaurant(restaurantRow as any) : null,
      cafe: cafeRow ? mapCafe(cafeRow as any) : null,
    },
    locale
  );
}

/** Cached per-request: dedupes calls from generateMetadata + the page itself. */
export const getHotelBySlug = cache(_getHotelBySlug);

/**
 * PUBLIC hotel detail routes (page AND generateMetadata): null unless the
 * slug is allowed by presentation mode AND the hotel is readable. The
 * visibility check runs before any lookup, so a hidden slug never loads a
 * hotel (real or mock) into the 404 page's metadata.
 */
export async function getPublicHotelBySlug(slug: string, locale?: string): Promise<Hotel | null> {
  if (!isHotelSlugPublic(slug)) return null;
  return getHotelBySlug(slug, locale);
}

/**
 * Admin-only draft preview: loads ANY hotel by id (draft, published or
 * archived) through the signed-in user's own Supabase client, so the
 * existing RLS decides access ("Owners manage hotels" / rooms policies) —
 * an anonymous or unauthorized caller simply gets null. Never falls back
 * to mock data and is never cached, so the preview always reflects the
 * latest saved draft. The caller must also gate the route itself.
 */
export async function getHotelForAdminPreview(id: string, locale?: string): Promise<Hotel | null> {
  if (!isSupabaseConfigured()) return null;
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data: hotel, error } = await supabase.from("hotels").select("*").eq("id", id).single();
  if (error || !hotel) return null;
  return assembleHotel(supabase as unknown as HotelReadClient, hotel, locale);
}

export async function getNearbyAttractionsForHotel(hotelId: string) {
  const { attractions: mockAttractions } = await import("@/lib/mock-data");
  const { mapAttraction } = await import("./mappers");

  if (!isSupabaseConfigured()) {
    const hotel = mockHotels.find((h) => h.id === hotelId);
    return mockAttractions.filter((a) =>
      hotel?.nearbyAttractionIds.includes(a.id)
    );
  }

  const supabase = createPublicClient();
  const { data: links } = await supabase
    .from("hotel_nearby_attractions" as any)
    .select("attraction_id")
    .eq("hotel_id", hotelId);

  const ids = (links ?? []).map((l: any) => l.attraction_id);

  if (ids.length === 0) return [];

  const { data } = await supabase
    .from("attractions")
    .select("*")
    .in("id", ids);

  return (data ?? []).map((row) => mapAttraction(row));
}

export async function getAllHotelSlugs(): Promise<string[]> {
  if (!isSupabaseConfigured()) {
    return mockHotels.map((h) => h.slug).filter((s) => !isHotelSlugExcluded(s));
  }

  const supabase = createPublicClient();
  const { data } = await supabase
    .from("hotels")
    .select("slug")
    .eq("status", "published");

  // Same rule as getHotelBySlug: a configured database with no published
  // hotels pre-renders nothing, rather than pre-rendering mock pages.
  return (data ?? []).map((row) => row.slug).filter((s) => !isHotelSlugExcluded(s));
}