/**
 * Hotel booking request — the pure part of the mobile flow (no React, no
 * React Native imports), so it can be tested with a fake transport.
 *
 * Requests go to the website's server — POST /api/v1/hotels/{slug}/booking-requests
 * — never straight to the database: the server verifies the signed-in user's
 * token, re-checks the hotel with the website's public visibility rule, applies
 * the rate limits and calls the service-role booking function (the same code the
 * website's own booking form uses). A signed-in account is required. Every
 * failure is reported as a `bookingRequest.*` translation key — the same keys
 * and the same en/ar/so strings the website shows — never as raw server text.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SubmitHotelBookingInput, SubmitHotelBookingResult } from "@gohargeisa/api";
import { BOOKING_ERROR_KEYS, type BookingErrorMessageKey } from "@gohargeisa/core";

export interface SubmitBookingInput {
  /** The hotel's public slug — the only hotel identifier the server accepts. */
  hotelSlug: string;
  roomId?: string;
  guestName: string;
  guestPhone: string;
  guestEmail?: string;
  guestCountry?: string;
  adults: number;
  children: number;
  roomsCount: number;
  /** "YYYY-MM-DD". */
  checkIn: string;
  /** "YYYY-MM-DD". */
  checkOut: string;
  notes?: string;
  /** Optional UUID per booking form: a retry returns the same booking. */
  requestKey?: string;
}

/** Keys in the shared `bookingRequest` namespace (messages/{en,ar,so}.json). */
export type BookingMessageKey =
  | BookingErrorMessageKey
  | "required"
  | "errName"
  | "errPhone"
  | "errDatesRequired"
  | "errorCheckInPast"
  | "invalidRange"
  | "errorAdultsRequired"
  | "errorRoomsRequired"
  | "errorSignInRequired";

/** Every key the server may send back as `code` and that the app can translate. */
const KNOWN_KEYS: ReadonlySet<string> = new Set<string>([
  ...Object.values(BOOKING_ERROR_KEYS),
  "errServiceUnavailable",
  "error",
  "required",
]);

export class BookingError extends Error {
  constructor(public readonly key: BookingMessageKey) {
    super(key);
    this.name = "BookingError";
  }
}

/** i18next key for a BookingError (or any other error) — always translatable. */
export function bookingErrorI18nKey(err: unknown): `bookingRequest.${BookingMessageKey}` {
  return `bookingRequest.${err instanceof BookingError ? err.key : "error"}`;
}

/** Maps a failed server call (ApiError: { status, body: { error, code } }) to a key. */
export function bookingKeyFromServerError(err: unknown): BookingMessageKey {
  const e = (err && typeof err === "object" ? err : {}) as { status?: unknown; body?: unknown };
  const code = e.body && typeof e.body === "object" ? (e.body as { code?: unknown }).code : undefined;
  if (typeof code === "string" && KNOWN_KEYS.has(code)) return code as BookingMessageKey;
  if (e.status === 401) return "errorSignInRequired";
  if (e.status === 429) return BOOKING_ERROR_KEYS.rate_limited;
  if (e.status === 503) return "errServiceUnavailable";
  return "error";
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Fast client-side checks; the server and database re-check everything authoritatively. */
export function validateBookingInput(input: SubmitBookingInput): BookingMessageKey | null {
  if (input.guestName.trim().length < 2) return "errName";
  if (!input.guestPhone.trim()) return "errPhone";
  if (!input.checkIn || !input.checkOut) return "errDatesRequired";
  if (input.checkIn < todayIso()) return "errorCheckInPast";
  if (input.checkOut <= input.checkIn) return "invalidRange";
  if (input.adults < 1) return "errorAdultsRequired";
  if (input.roomsCount < 1) return "errorRoomsRequired";
  return null;
}

/** Sends one booking request to the server (in the app: `api.hotels.requestBooking`). */
export type HotelBookingSender = (slug: string, body: SubmitHotelBookingInput) => Promise<SubmitHotelBookingResult>;

/**
 * Sends the request. `client` is only used to check that the user is signed
 * in (the transport attaches the session's access token). Resolves to the
 * booking reference; rejects with a BookingError carrying a translation key.
 */
export async function submitHotelBookingRequest(
  client: SupabaseClient,
  send: HotelBookingSender,
  input: SubmitBookingInput,
): Promise<string> {
  const invalid = validateBookingInput(input);
  if (invalid) throw new BookingError(invalid);
  if (!input.hotelSlug) throw new BookingError("errHotelNotFound");

  const { data: session } = await client.auth.getSession();
  if (!session.session) throw new BookingError("errorSignInRequired");

  let result: SubmitHotelBookingResult;
  try {
    result = await send(input.hotelSlug, {
      roomId: input.roomId || undefined,
      guestName: input.guestName.trim(),
      guestPhone: input.guestPhone.trim(),
      guestEmail: input.guestEmail?.trim() || undefined,
      guestCountry: input.guestCountry?.trim() || undefined,
      adults: input.adults,
      children: input.children,
      roomsCount: input.roomsCount,
      checkIn: input.checkIn,
      checkOut: input.checkOut,
      notes: input.notes?.trim() || undefined,
      requestKey: input.requestKey,
    });
  } catch (err) {
    throw new BookingError(bookingKeyFromServerError(err));
  }

  if (!result || typeof result.bookingReference !== "string" || !result.bookingReference) throw new BookingError("error");
  return result.bookingReference;
}
