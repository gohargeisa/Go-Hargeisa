/**
 * Hotel booking — React Query wrapper around the pure request function in
 * ./hotel-booking-request (kept separate so it can be tested without React
 * Native). Sends the request to the website's server endpoint
 * (POST /api/v1/hotels/{slug}/booking-requests) with the signed-in user's
 * token; errors carry `bookingRequest.*` translation keys shared with the website.
 *
 * Room availability shown in the app is the static per-room flag from the
 * hotel detail payload (HotelRoomDTO.isAvailable); the database only checks
 * inventory for rooms whose inventory the hotel has explicitly confirmed.
 */
import { useMutation } from "@tanstack/react-query";

import { api } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import { submitHotelBookingRequest, type SubmitBookingInput } from "@/lib/hotel-booking-request";

export {
  BookingError,
  bookingErrorI18nKey,
  type BookingMessageKey,
  type SubmitBookingInput,
} from "@/lib/hotel-booking-request";

export function useSubmitBookingRequest() {
  return useMutation({
    mutationFn: (input: SubmitBookingInput): Promise<string> =>
      // `supabase` only answers "is there a session?"; the api transport
      // attaches that session's access token as the bearer token.
      submitHotelBookingRequest(supabase as never, (slug, body) => api.hotels.requestBooking(slug, body), input),
  });
}
