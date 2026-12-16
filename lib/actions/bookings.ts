"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { bookingErrorCode, bookingErrorKey } from "@/lib/booking/errors";
import type { OfflinePaymentMethod } from "@/lib/booking/payments";
import type { PriceStatus } from "@/lib/booking/pricing";
import { CANCELLATION_WINDOW_HOURS } from "@/lib/booking/cancellation";
import { clientHashFromHeaders, submitHotelBookingCore } from "@/lib/booking/submit-hotel-booking";
import { deliverHotelCancellationNotices } from "@/lib/booking/hotel-cancellation-notices";
import { locales, type Locale } from "@/lib/i18n/config";

export interface BookingRequestInput {
  hotelId: string;
  roomId?: string;
  guestName: string;
  guestPhone: string;
  guestEmail?: string;
  guestCountry?: string;
  adults: number;
  children: number;
  roomsCount: number;
  checkIn: string;
  checkOut: string;
  notes?: string;
  paymentMethod?: OfflinePaymentMethod;
  /** One random UUID per form instance — a double click or retry returns the
   * SAME booking instead of creating a second one. */
  requestKey?: string;
  /** UI locale — validation messages and the guest's notifications use it. */
  locale?: string;
  source?: "web" | "whatsapp";
}

export type BookingRequestResult =
  | {
      ok: true;
      bookingReference: string;
      duplicate: boolean;
      priceStatus: PriceStatus;
      /** Present ONLY when the room's rate is hotel-confirmed. */
      quotedTotal: number | null;
      availabilityBasis: "request_only" | "inventory_checked";
    }
  | { ok: false; error: string };

/**
 * Customer booking request (the /book page, the booking modal and the
 * WhatsApp booking mode). Everything that matters happens in the shared core,
 * lib/booking/submit-hotel-booking.ts — the same code the native app reaches
 * through POST /api/v1/hotels/{slug}/booking-requests: the hotel is re-resolved
 * through the public visibility rule (getPublicHotelBySlug), and the
 * service-role database function submit_hotel_booking_request enforces every
 * rule, idempotency and the rate limits. This action only adds the cookie
 * session's user id (anonymous guests stay allowed), the IP hash and
 * translated errors.
 *
 * A request always starts as PENDING. Nothing here claims availability or a
 * confirmed price unless the database says so.
 */
export async function submitBookingRequest(input: BookingRequestInput): Promise<BookingRequestResult> {
  const locale: Locale = (locales as readonly string[]).includes(input.locale ?? "") ? (input.locale as Locale) : "en";
  const t = await getTranslations({ locale, namespace: "bookingRequest" });

  let userId: string | null = null;
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    userId = data.user?.id ?? null;
  } catch {
    userId = null;
  }

  const result = await submitHotelBookingCore({ id: input.hotelId }, input, {
    userId,
    clientHash: clientHashFromHeaders(headers()),
    locale,
    source: input.source === "whatsapp" ? "whatsapp" : "web",
  });
  if (!result.ok) return { ok: false, error: t(result.errorKey) };
  return result;
}

/**
 * A signed-in guest cancels their own booking — only while it's still
 * pending/confirmed and before the deadline (lib/booking/cancellation.ts:
 * 00:00 Hargeisa time on the check-in date minus 24h). Goes through the
 * cancel_my_booking database function, which returns a clear error code; the
 * "Users cancel their own booking" RLS policy (20260802000007, a UTC-based 24h
 * rule that is 3h more lenient) and the bookings_guard_update trigger
 * (20261129000001, this exact deadline) stay authoritative on every path,
 * and guarantee nothing but the status can change. The
 * database also queues the hotel's notice; it is delivered right away here
 * and retried by the daily cron.
 */
export async function cancelMyBooking(bookingId: string, locale: string): Promise<{ ok: boolean; error?: string }> {
  const t = await getTranslations({ locale, namespace: "bookingRequest" });
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: t("errorSignInRequired") };

  // One database call decides everything (ownership, status, deadline) and
  // returns a stable BOOKING:<code> on refusal — see cancel_my_booking in
  // 20261129000001. It runs with this user's own rights, so RLS and the guard
  // trigger still apply exactly as before.
  const { data, error } = await supabase.rpc("cancel_my_booking" as never, { p_booking_id: bookingId } as never);
  if (error || (data as { status?: string } | null)?.status !== "cancelled") {
    const code = bookingErrorCode(error?.message);
    if (code === "cancellation_window") return { ok: false, error: t("errorCancellationWindow", { hours: CANCELLATION_WINDOW_HOURS }) };
    if (code === "booking_not_found") return { ok: false, error: t("errorBookingNotFound") };
    if (code === "invalid_transition") return { ok: false, error: t("errorNoLongerCancellable") };
    return { ok: false, error: t(bookingErrorKey(error?.message)) };
  }

  // Hotel notice: queued by the database; deliver it now (best-effort — the
  // cancellation already succeeded, and the cron retries anything left).
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      await deliverHotelCancellationNotices(createAdminClient(), { bookingId });
    } catch {
      // recorded on the queue row / retried by the cron
    }
  }

  revalidatePath(`/${locale}/dashboard`);
  return { ok: true };
}
