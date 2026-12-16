/**
 * Hotels with bookings must never be deleted through the admin interface.
 *
 * `bookings.hotel_id` references `hotels` ON DELETE CASCADE (pre-existing
 * schema), so deleting a hotel silently deletes every booking it ever had —
 * and with them their status history, internal notes and notification log.
 * deleteListing (lib/actions/admin.ts) calls this first and refuses; the
 * owner archives the hotel instead (status "archived"), which hides it from
 * the public site and keeps every record.
 *
 * Fails closed: if the bookings cannot be counted, the hotel is NOT deleted.
 * The client passed in must be able to see EVERY booking of the hotel (the
 * service role; deleteListing uses it) — a client limited by RLS could count
 * 0 for a hotel that has bookings.
 */
type CountClient = {
  from: (table: "bookings") => {
    select: (columns: string, opts: { count: "exact"; head: true }) => {
      eq: (column: "hotel_id", value: string) => PromiseLike<{ count: number | null; error: unknown }>;
    };
  };
};

export type HotelDeletionCheck =
  | { allowed: true }
  | { allowed: false; reason: "has_bookings"; bookings: number }
  | { allowed: false; reason: "check_failed" };

export async function checkHotelDeletion(client: CountClient, hotelId: string): Promise<HotelDeletionCheck> {
  try {
    const { count, error } = await client.from("bookings").select("id", { count: "exact", head: true }).eq("hotel_id", hotelId);
    if (error || count === null || count === undefined) return { allowed: false, reason: "check_failed" };
    if (count > 0) return { allowed: false, reason: "has_bookings", bookings: count };
    return { allowed: true };
  } catch {
    return { allowed: false, reason: "check_failed" };
  }
}
