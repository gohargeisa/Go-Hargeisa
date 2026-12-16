import { getTranslations } from "next-intl/server";
import type { SubmitHotelBookingInput, SubmitHotelBookingResult } from "@gohargeisa/api";
import { createBearerClient } from "@/lib/supabase/bearer";
import {
  clientHashFromHeaders,
  submitHotelBookingCore,
  type HotelBookingErrorKey,
} from "@/lib/booking/submit-hotel-booking";
import { corsPreflight, getBearerToken, handle, jsonError, jsonOk } from "../../../_lib/http";

const WRITE_METHODS = "POST, OPTIONS";

export function OPTIONS() {
  return corsPreflight(WRITE_METHODS);
}

type RouteCtx = { params: { slug: string } };

/** HTTP status for each failure; anything not listed is a 400 validation error. */
const STATUS: Partial<Record<HotelBookingErrorKey, number>> = {
  errHotelNotFound: 404,
  errRoomNotFound: 404,
  errNotAvailable: 409,
  roomUnavailable: 409,
  errCapacity: 409,
  errRateLimited: 429,
  errServiceUnavailable: 503,
  error: 500,
};

/**
 * POST /api/v1/hotels/{slug}/booking-requests
 *
 * The native app's hotel booking request. Same server-side core as the
 * website's form (lib/booking/submit-hotel-booking.ts):
 *   - `Authorization: Bearer <access token>` is REQUIRED and verified with
 *     Supabase Auth; the booking is attributed to that verified user only.
 *   - The hotel comes only from the URL slug and must pass
 *     getPublicHotelBySlug (the public website's visibility rule). Any hotel id
 *     in the body is ignored.
 *   - submit_hotel_booking_request (service role) enforces every rule,
 *     idempotency and the rate limits (per account, per IP hash, per phone).
 * Errors: `{ error: <localized message>, code: <bookingRequest.* key> }`.
 */
export const POST = handle<RouteCtx>(async (req, { locale, route }) => {
  const t = await getTranslations({ locale, namespace: "bookingRequest" });
  const fail = (key: HotelBookingErrorKey) => jsonError(STATUS[key] ?? 400, t(key), key, WRITE_METHODS);

  // 1. Authentication — a verified Supabase user, never a client-supplied id.
  const token = getBearerToken(req);
  if (!token) return jsonError(401, t("errorSignInRequired"), "errorSignInRequired", WRITE_METHODS);
  let userId: string | null = null;
  try {
    const { data, error } = await createBearerClient(token).auth.getUser(token);
    userId = error ? null : data.user?.id ?? null;
  } catch {
    userId = null;
  }
  if (!userId) return jsonError(401, t("errorSignInRequired"), "errorSignInRequired", WRITE_METHODS);

  // 2. Body.
  let body: SubmitHotelBookingInput;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, t("errInvalidInput"), "errInvalidInput", WRITE_METHODS);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("errInvalidInput");

  // 3. Shared core — hotel resolved from the slug through the public rule.
  const result = await submitHotelBookingCore(
    { slug: String(route.params.slug ?? "") },
    {
      roomId: typeof body.roomId === "string" ? body.roomId : undefined,
      guestName: typeof body.guestName === "string" ? body.guestName : "",
      guestPhone: typeof body.guestPhone === "string" ? body.guestPhone : "",
      guestEmail: typeof body.guestEmail === "string" ? body.guestEmail : undefined,
      guestCountry: typeof body.guestCountry === "string" ? body.guestCountry : undefined,
      adults: Number(body.adults),
      children: Number(body.children ?? 0),
      roomsCount: Number(body.roomsCount ?? 1),
      checkIn: typeof body.checkIn === "string" ? body.checkIn : "",
      checkOut: typeof body.checkOut === "string" ? body.checkOut : "",
      notes: typeof body.notes === "string" ? body.notes : undefined,
      requestKey: typeof body.requestKey === "string" ? body.requestKey : undefined,
      paymentMethod: "pay_at_hotel",
    },
    { userId, clientHash: clientHashFromHeaders(req.headers), locale, source: "mobile" },
  );
  if (!result.ok) return fail(result.errorKey);

  const response: SubmitHotelBookingResult = {
    ok: true,
    bookingReference: result.bookingReference,
    duplicate: result.duplicate,
    priceStatus: result.priceStatus,
    quotedTotal: result.quotedTotal,
    availabilityBasis: result.availabilityBasis,
  };
  return jsonOk(response, { cache: false, methods: WRITE_METHODS });
});
