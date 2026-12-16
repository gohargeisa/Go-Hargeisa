/**
 * Guest cancellation deadline — ONE rule, used by the dashboard button, the
 * cancelMyBooking server action and (as an equivalent SQL function) the
 * bookings_guard_update trigger in
 * supabase/migrations/20261129000001_hotel_booking_requests.sql, which is the
 * authoritative check (it also covers direct API calls).
 *
 * Rule: a guest may cancel their own pending/confirmed booking strictly
 * BEFORE the deadline = 00:00 on the check-in date in Hargeisa time
 * (Africa/Mogadishu, UTC+03:00, no daylight saving), minus 24 hours.
 * At exactly the deadline and afterwards, only hotel staff can cancel.
 *
 * Example: check-in 2026-12-10 → deadline 2026-12-09 00:00 (Hargeisa)
 * = 2026-12-08 21:00 UTC.
 *
 * Import-free so it runs in the browser, on the server and in tests.
 */
export const CANCELLATION_WINDOW_HOURS = 24;

/** Hargeisa's fixed UTC offset (Africa/Mogadishu has no DST). */
export const BOOKING_TIME_ZONE_OFFSET = "+03:00";

/** The instant after which a guest can no longer cancel. `checkIn` is a YYYY-MM-DD date. */
export function guestCancellationDeadline(checkIn: string): Date {
  const startOfCheckIn = Date.parse(`${checkIn}T00:00:00${BOOKING_TIME_ZONE_OFFSET}`);
  return new Date(startOfCheckIn - CANCELLATION_WINDOW_HOURS * 3_600_000);
}

/** True while the guest may still cancel: `now` strictly before the deadline. */
export function isGuestCancellationOpen(checkIn: string, now: Date = new Date()): boolean {
  const deadline = guestCancellationDeadline(checkIn).getTime();
  return Number.isFinite(deadline) && now.getTime() < deadline;
}
