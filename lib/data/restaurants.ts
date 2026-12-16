import { cache } from "react";
import { createPublicClient } from "@/lib/supabase/public";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { mapRestaurant, mapReview } from "./mappers";
import { getPublicDisplayNames } from "./profile-names";
import { restaurants as mockRestaurants } from "@/lib/mock-data";
import { sanitizeSearchQuery } from "@/lib/utils/sanitize-search-query";
import type { Restaurant } from "@/types";

export async function getRestaurants(options?: { q?: string; featuredOnly?: boolean; limit?: number; partnerOnly?: boolean }): Promise<Restaurant[]> {
  const { q, featuredOnly, limit, partnerOnly } = options ?? {};

  if (!isSupabaseConfigured()) {
    let results = mockRestaurants;
    if (featuredOnly) results = results.filter((r) => r.featured);
    if (partnerOnly) results = results.filter((r) => r.isPartner);
    if (q) {
      const needle = q.toLowerCase();
      results = results.filter(
        (r) =>
          r.name.toLowerCase().includes(needle) ||
          r.shortDescription.toLowerCase().includes(needle) ||
          r.cuisine.some((c) => c.toLowerCase().includes(needle))
      );
    }
    return limit ? results.slice(0, limit) : results;
  }

  const supabase = createPublicClient();
  let query = supabase
    .from("restaurants")
    .select("*")
    .eq("status", "published")
    .order("is_pinned", { ascending: false })
    .order("featured", { ascending: false });
  if (featuredOnly) query = query.eq("featured", true);
  if (partnerOnly) query = query.eq("is_partner", true);
  if (q) {
    const safeQ = sanitizeSearchQuery(q);
    if (safeQ) query = query.or(`name.ilike.%${safeQ}%,short_description.ilike.%${safeQ}%,address.ilike.%${safeQ}%`);
  }
  if (limit) query = query.limit(limit);

  const { data, error } = await query;
  if (error) {
    if (process.env.NODE_ENV === "development") console.error("getRestaurants:", error.message);
    return [];
  }
  return (data ?? []).map((row) => mapRestaurant(row));
}

async function _getRestaurantBySlug(slug: string): Promise<Restaurant | null> {
  if (!isSupabaseConfigured()) {
    return mockRestaurants.find((r) => r.slug === slug) ?? null;
  }

  const supabase = createPublicClient();
  const { data: restaurant, error } = await supabase.from("restaurants").select("*").eq("slug", slug).single();
  if (error || !restaurant) return null;

  const { data: reviewRows } = await supabase
    .from("reviews")
    .select("*")
    .eq("listing_type", "restaurant")
    .eq("listing_id", restaurant.id)
    .eq("status", "published")
    .order("created_at", { ascending: false });

  const names = await getPublicDisplayNames(supabase, (reviewRows ?? []).map((r: any) => r.user_id));
  const reviews = (reviewRows ?? []).map((r: any) => mapReview(r, names.get(r.user_id) ?? "Guest"));
  return mapRestaurant(restaurant, reviews);
}

/** Cached per-request: dedupes calls from generateMetadata + the page itself. */
export const getRestaurantBySlug = cache(_getRestaurantBySlug);

export async function getAllRestaurantSlugs(): Promise<string[]> {
  if (!isSupabaseConfigured()) return mockRestaurants.map((r) => r.slug);
  const supabase = createPublicClient();
  const { data } = await supabase.from("restaurants").select("slug").eq("status", "published");
  return (data ?? []).map((row) => row.slug);
}
