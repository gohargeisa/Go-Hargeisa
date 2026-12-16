import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { mapHotel, mapRestaurant, mapCafe, mapService, mapAttraction } from "./mappers";
import { getServiceCategories } from "@/lib/data/categories";
import { isHotelSlugExcluded } from "@/lib/config/features";
import type { Hotel, Restaurant, Cafe, Service, Attraction, PolymorphicListingType } from "@/types";

type ListingType = PolymorphicListingType;

/** Whether the signed-in visitor has already favorited this one listing —
 * used to seed a detail page's FavoriteButton with the right initial state
 * (signed-out visitors always get `false`, matching how the button itself
 * treats an unauthenticated toggle attempt). */
export async function isListingFavorited(listingType: ListingType, listingId: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const { data } = await supabase
    .from("favorites")
    .select("id")
    .eq("user_id", user.id)
    .eq("listing_type", listingType)
    .eq("listing_id", listingId)
    .maybeSingle();

  return !!data;
}

type FavoriteEntry =
  | { kind: "hotel"; item: Hotel }
  | { kind: "restaurant"; item: Restaurant }
  | { kind: "cafe"; item: Cafe }
  | { kind: "service"; item: Service }
  | { kind: "attraction"; item: Attraction };

/**
 * Returns the signed-in user's favorited listings, resolved to full
 * objects across all four listing types. Returns an empty array when
 * Supabase isn't configured or nobody is signed in — the dashboard page
 * handles that state with its own auth guard before calling this.
 */
export async function getFavoritesForUser(userId: string): Promise<FavoriteEntry[]> {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createClient();
  const { data: favorites, error } = await supabase.from("favorites").select("*").eq("user_id", userId);
  if (error || !favorites?.length) return [];

  const idsByType = {
    hotel: favorites.filter((f) => f.listing_type === "hotel").map((f) => f.listing_id),
    restaurant: favorites.filter((f) => f.listing_type === "restaurant").map((f) => f.listing_id),
    cafe: favorites.filter((f) => f.listing_type === "cafe").map((f) => f.listing_id),
    service: favorites.filter((f) => f.listing_type === "service").map((f) => f.listing_id),
    attraction: favorites.filter((f) => f.listing_type === "attraction").map((f) => f.listing_id),
  };

  const [hotelRows, restaurantRows, cafeRows, serviceRows, attractionRows] = await Promise.all([
    idsByType.hotel.length ? supabase.from("hotels").select("*").in("id", idsByType.hotel) : { data: [] },
    idsByType.restaurant.length
      ? supabase.from("restaurants").select("*").in("id", idsByType.restaurant)
      : { data: [] },
    idsByType.cafe.length ? supabase.from("cafes").select("*").in("id", idsByType.cafe) : { data: [] },
    idsByType.service.length ? supabase.from("services").select("*").in("id", idsByType.service) : { data: [] },
    idsByType.attraction.length
      ? supabase.from("attractions").select("*").in("id", idsByType.attraction)
      : { data: [] },
  ]);

  const serviceCategoryMap = new Map((await getServiceCategories()).map((c) => [c.id, c]));

  return [
    // Permanently excluded hotels never appear, even in an old favorite.
    ...(hotelRows.data ?? []).filter((row: { slug: string }) => !isHotelSlugExcluded(row.slug)).map((row) => ({ kind: "hotel" as const, item: mapHotel(row) })),
    ...(restaurantRows.data ?? []).map((row) => ({ kind: "restaurant" as const, item: mapRestaurant(row) })),
    ...(cafeRows.data ?? []).map((row) => ({ kind: "cafe" as const, item: mapCafe(row) })),
    ...(serviceRows.data ?? []).map((row) => ({
      kind: "service" as const,
      item: mapService(row, [], row.category_id ? serviceCategoryMap.get(row.category_id) : undefined),
    })),
    ...(attractionRows.data ?? []).map((row) => ({ kind: "attraction" as const, item: mapAttraction(row) })),
  ];
}
