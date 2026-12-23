import { createClient } from "@/lib/supabase/server";
import { getRequestAuth } from "@/lib/supabase/request-user";
import { mapTableReservation } from "./mappers";
import { loaded, loadFailed, type LoadResult } from "./load-result";
import { businessNameOf, buildNameLookup, type NameLookup, type WithBusinessName } from "./business-names";
import type { TableReservation } from "@/types";

export type CustomerTableReservation = TableReservation & WithBusinessName;
export type AdminTableReservation = TableReservation & WithBusinessName;

/**
 * Resolves the real business name for each reservation's polymorphic
 * listing_id (no FK — restaurant/cafe/service are separate tables). Shared
 * by getMyTableReservations (customer view) and getAllReservationsForAdmin
 * (founder/admin view) so the lookup logic can't drift between the two
 * call sites — extracted from what used to be inlined only in
 * getMyTableReservations.
 */
async function resolveTableReservationBusinessNames(
  supabase: Awaited<ReturnType<typeof createClient>>,
  reservations: TableReservation[]
): Promise<NameLookup> {
  const idsByType: Record<TableReservation["listingType"], string[]> = { restaurant: [], cafe: [], service: [] };
  for (const r of reservations) idsByType[r.listingType].push(r.listingId);

  const [restaurantRows, cafeRows, serviceRows] = await Promise.all([
    idsByType.restaurant.length ? supabase.from("restaurants").select("id, name").in("id", idsByType.restaurant) : { data: [] },
    idsByType.cafe.length ? supabase.from("cafes").select("id, name").in("id", idsByType.cafe) : { data: [] },
    idsByType.service.length ? supabase.from("services").select("id, name").in("id", idsByType.service) : { data: [] },
  ]);

  return buildNameLookup({ restaurant: restaurantRows, cafe: cafeRows, service: serviceRows });
}

/**
 * Every restaurant/cafe table reservation a signed-in customer has
 * requested, newest first. Backed by the "Customers view their own
 * reservations" RLS policy (user_id = auth.uid()) that has existed since
 * table_reservations was created — this is the customer-facing read the
 * policy was written for but that the app never surfaced anywhere, so a
 * shopper who requested a table had no way to see or track it. Business
 * name is resolved per row (listing_id is polymorphic, no FK).
 */
export async function getMyTableReservations(): Promise<LoadResult<CustomerTableReservation[]>> {
  const auth = await getRequestAuth();
  if (auth.status !== "signed_in") return loadFailed("my table reservations");
  const { user } = auth;
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("table_reservations")
    .select("*")
    .eq("user_id", user.id)
    .order("reservation_date", { ascending: false })
    .order("reservation_time", { ascending: false });

  if (error || !data) return loadFailed("my table reservations", error);
  const reservations = data.map(mapTableReservation);
  const nameLookup = await resolveTableReservationBusinessNames(supabase, reservations);

  return loaded(reservations.map((r) => ({ ...r, ...businessNameOf(nameLookup, r.listingType, r.listingId) })));
}

/**
 * Every restaurant/cafe/service table reservation, platform-wide, newest
 * first — the admin-panel counterpart getAllBookingsForAdmin (hotels) and
 * getAllAppointmentsForAdmin never had: table_reservations previously had
 * NO admin read path at all, so a founder/admin had no way to see any
 * restaurant/cafe reservation anywhere in the app. Backed by the "Owners
 * manage all table reservations" RLS policy (role='owner' full access) —
 * same plain authenticated client as the other two admin data-fetchers,
 * no service-role client needed.
 */
export async function getAllReservationsForAdmin(): Promise<AdminTableReservation[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("table_reservations")
    .select("*")
    .order("created_at", { ascending: false });

  if (error || !data?.length) return [];
  const reservations = data.map(mapTableReservation);
  const nameLookup = await resolveTableReservationBusinessNames(supabase, reservations);

  return reservations.map((r) => ({ ...r, ...businessNameOf(nameLookup, r.listingType, r.listingId) }));
}

/**
 * Every restaurant/cafe table reservation for one listing, newest request
 * first. Scoped entirely by listing_type + listing_id — the same call works
 * for Sultan, Beydan, or any future restaurant/cafe with no per-business
 * code. RLS (table_reservations' "Business owners manage their listing
 * reservations" policy) is what actually keeps an owner from reading a
 * different listing's reservations even if this were called with the wrong
 * id; this function doesn't re-implement that check.
 */
export async function getReservationsForListing(
  listingType: "restaurant" | "cafe" | "service",
  listingId: string
): Promise<TableReservation[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("table_reservations")
    .select("*")
    .eq("listing_type", listingType)
    .eq("listing_id", listingId)
    .order("reservation_date", { ascending: false })
    .order("reservation_time", { ascending: false });

  if (error) return [];
  return (data ?? []).map(mapTableReservation);
}
