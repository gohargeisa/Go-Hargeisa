import "server-only";
import type { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

/**
 * Is the signed-in user the ACTIVE central supervisor of this business?
 * Answered by the database (is_brand_supervisor(), the same function the RLS
 * policies use), so it is true only for the one business the platform owner
 * appointed them to — never for any other business. Used by the existing
 * catalogue actions so a supervisor can manage their business's shared
 * catalogue without the platform owner's dashboard. RLS + triggers
 * (20261204000001) still decide what each write may change (e.g. permanent
 * product/shade deletion stays platform-owner only).
 */
export async function isBrandSupervisorOf(supabase: Client, listingType: string, listingId: string): Promise<boolean> {
  if (listingType !== "city_service" && listingType !== "service") return false;
  const { data, error } = await supabase.rpc("is_brand_supervisor" as never, { p_listing_type: listingType, p_listing_id: listingId } as never);
  return !error && data === true;
}
