/**
 * Booking error codes -> translation keys, shared with the web app. Source:
 *   - `lib/booking/errors.ts` (import-free)
 *
 * Keeps the native booking screen showing the exact same translated messages
 * (messages/{en,ar,so}.json -> `bookingRequest.*`) as the website.
 */
export {
  BOOKING_ERROR_KEYS,
  bookingErrorCode,
  bookingErrorKey,
  bookingErrorKeyFromError,
  type BookingErrorCode,
  type BookingErrorKey,
  type BookingErrorMessageKey,
} from "../../../lib/booking/errors";
