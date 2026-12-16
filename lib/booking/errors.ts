/**
 * Maps the database's stable error codes ("BOOKING:<code>", raised by
 * supabase/migrations/20261129000001_hotel_booking_requests.sql and
 * 20261129000002_lock_down_mobile_booking_rpc.sql) to keys in the
 * `bookingRequest` translation namespace, so every validation error is shown
 * in the guest's language — never as a raw database message.
 *
 * Import-free on purpose: the native app uses the same map through
 * `@gohargeisa/core` (packages/core/src/booking-errors.ts).
 */
export const BOOKING_ERROR_KEYS = {
  invalid_input: "errInvalidInput",
  name_invalid: "errName",
  phone_invalid: "errPhone",
  email_invalid: "errEmail",
  country_invalid: "errCountry",
  notes_too_long: "errNotesTooLong",
  dates_required: "errDatesRequired",
  check_in_past: "errorCheckInPast",
  check_out_before_check_in: "invalidRange",
  stay_too_long: "errStayTooLong",
  too_far_ahead: "errTooFarAhead",
  adults_invalid: "errorAdultsRequired",
  children_invalid: "errChildren",
  rooms_invalid: "errorRoomsRequired",
  payment_invalid: "errPayment",
  hotel_not_found: "errHotelNotFound",
  room_required: "errRoomRequired",
  room_not_found: "errRoomNotFound",
  room_unavailable: "roomUnavailable",
  capacity_exceeded: "errCapacity",
  not_available: "errNotAvailable",
  rate_limited: "errRateLimited",
  not_authorized: "errNotAuthorized",
  invalid_transition: "errInvalidTransition",
  complete_before_check_in: "errCompleteBeforeCheckIn",
  // Guest cancellation at/after the deadline (lib/booking/cancellation.ts). The message
  // takes {hours}; cancelMyBooking passes it. Staff never receive this code.
  cancellation_window: "errorCancellationWindow",
  // cancel_my_booking: missing OR someone else's booking (never says which).
  booking_not_found: "errorBookingNotFound",
  sign_in_required: "errorSignInRequired",
} as const;

export type BookingErrorCode = keyof typeof BOOKING_ERROR_KEYS;
export type BookingErrorKey = (typeof BOOKING_ERROR_KEYS)[BookingErrorCode];

/** Extracts the code from a Postgres/PostgREST error message, if present. */
export function bookingErrorCode(message: string | undefined | null): BookingErrorCode | null {
  const m = (message ?? "").match(/BOOKING:([a-z_]+)/);
  return m && m[1] in BOOKING_ERROR_KEYS ? (m[1] as BookingErrorCode) : null;
}

export function bookingErrorKey(message: string | undefined | null): BookingErrorKey | "error" {
  const code = bookingErrorCode(message);
  return code ? BOOKING_ERROR_KEYS[code] : "error";
}

export type BookingErrorMessageKey = BookingErrorKey | "errServiceUnavailable" | "error";

/**
 * Maps anything a booking call can fail with — a PostgREST error object
 * ({ code, message }), a thrown Error or a plain string — to a translation key.
 * Raw database or network text is never returned.
 */
export function bookingErrorKeyFromError(err: unknown): BookingErrorMessageKey {
  if (!err) return "error";
  const e = (typeof err === "object" ? err : {}) as { code?: unknown; message?: unknown };
  const message = typeof err === "string" ? err : typeof e.message === "string" ? e.message : "";
  const code = bookingErrorCode(message);
  if (code) return BOOKING_ERROR_KEYS[code];
  // EXECUTE revoked for anonymous callers: the request needs a signed-in account.
  if (e.code === "42501" || /permission denied for function/i.test(message)) return BOOKING_ERROR_KEYS.sign_in_required;
  // Function not found (backend not migrated yet) or the API is unreachable.
  if (e.code === "PGRST202" || e.code === "PGRST301" || e.code === "503") return "errServiceUnavailable";
  return "error";
}
