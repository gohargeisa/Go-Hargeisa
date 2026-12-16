import "server-only";
import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getPublicHotelBySlug } from "@/lib/data/hotels";
import { bookingErrorKey, type BookingErrorMessageKey } from "@/lib/booking/errors";
import { isOfflinePaymentMethod, type OfflinePaymentMethod } from "@/lib/booking/payments";
import { nightsBetween, type PriceStatus } from "@/lib/booking/pricing";
import { deliverBookingEmail, type BookingNotificationContext } from "@/lib/booking/notifications";
import type { Locale } from "@/lib/i18n/config";

/**
 * The ONE server-side path for a customer hotel booking request, shared by the
 * website's server action (lib/actions/bookings.ts → submitBookingRequest) and
 * the native app's endpoint (POST /api/v1/hotels/{slug}/booking-requests).
 *
 * Order of checks:
 *   1. Cheap field checks (the database re-checks everything).
 *   2. The hotel is resolved HERE, never taken from the client: by slug (mobile)
 *      or by id (website form), and in both cases it must pass
 *      getPublicHotelBySlug — the same visibility rule as the public hotel page
 *      (presentation allowlist, permanent exclusions, published + RLS). A hidden,
 *      excluded, unpublished or unknown hotel is "not found".
 *   3. submit_hotel_booking_request (service role only, 20261129000001) with the
 *      verified hotel id, the verified user id (or null for an anonymous website
 *      guest) and a salted hash of the caller's IP. The database enforces every
 *      rule, idempotency (request_key / same pending request) and the rate limits:
 *      per IP hash 5/hour, per phone 8/24h, per signed-in account 5/hour + 10/24h.
 *   4. Notifications for a NEW request only (never for a duplicate/retry).
 */

export type HotelBookingSource = "web" | "whatsapp" | "mobile";

export interface HotelBookingFields {
  roomId?: string | null;
  guestName: string;
  guestPhone: string;
  guestEmail?: string | null;
  guestCountry?: string | null;
  adults: number;
  children: number;
  roomsCount: number;
  checkIn: string;
  checkOut: string;
  notes?: string | null;
  paymentMethod?: OfflinePaymentMethod;
  /** One random UUID per form instance — a retry returns the SAME booking. */
  requestKey?: string | null;
}

/** How the caller names the hotel. Either way it is re-resolved and re-checked here. */
export type HotelRef = { slug: string } | { id: string };

export interface HotelBookingContext {
  /** Verified server-side (cookie session or bearer token); null = anonymous website guest. */
  userId: string | null;
  /** salted hash of the caller's IP (clientHashFromHeaders), or null when unknown. */
  clientHash: string | null;
  locale: Locale;
  source: HotelBookingSource;
}

/** Keys in the `bookingRequest` translation namespace (messages/{en,ar,so}.json). */
export type HotelBookingErrorKey = BookingErrorMessageKey | "required";

export type HotelBookingResult =
  | {
      ok: true;
      bookingReference: string;
      duplicate: boolean;
      priceStatus: PriceStatus;
      /** Present ONLY when the room's rate is hotel-confirmed. */
      quotedTotal: number | null;
      availabilityBasis: "request_only" | "inventory_checked";
    }
  | { ok: false; errorKey: HotelBookingErrorKey };

type RpcResult = {
  reference: string;
  duplicate: boolean;
  price_status: PriceStatus;
  quoted_total: number | null;
  availability_basis: "request_only" | "inventory_checked";
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9-]{1,120}$/;

function toInt(v: unknown, fallback: number): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

/** Salted hash of the caller's IP for rate limiting — the raw IP is never stored. */
export function clientHashFromHeaders(h: { get(name: string): string | null }): string | null {
  const ip = (h.get("x-forwarded-for") || h.get("x-real-ip") || "").split(",")[0].trim();
  if (!ip) return null;
  const salt = process.env.BOOKING_RATE_LIMIT_SALT || process.env.SUPABASE_SERVICE_ROLE_KEY || "go-hargeisa";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
}

/** Resolves the hotel through the public visibility rule; null = not bookable. */
async function resolveBookableHotelId(ref: HotelRef, locale: Locale): Promise<string | null> {
  if ("slug" in ref) {
    if (!SLUG.test(ref.slug ?? "")) return null;
    const hotel = await getPublicHotelBySlug(ref.slug, locale);
    return hotel?.id ?? null;
  }
  if (!UUID.test(ref.id ?? "")) return null;
  // The website form posts the hotel id: find its slug, then apply the SAME rule.
  const { data } = await createAdminClient().from("hotels").select("slug").eq("id", ref.id).maybeSingle();
  const slug = (data as { slug: string } | null)?.slug;
  if (!slug) return null;
  const hotel = await getPublicHotelBySlug(slug, locale);
  return hotel && hotel.id === ref.id ? hotel.id : null;
}

export async function submitHotelBookingCore(
  hotelRef: HotelRef,
  input: HotelBookingFields,
  ctx: HotelBookingContext,
): Promise<HotelBookingResult> {
  // 1. Early, friendly checks — the database re-checks everything.
  const guestName = String(input.guestName ?? "").trim();
  const guestPhone = String(input.guestPhone ?? "").trim();
  if (!guestName || !guestPhone) return { ok: false, errorKey: "required" };
  if (!ISO_DATE.test(input.checkIn ?? "") || !ISO_DATE.test(input.checkOut ?? "")) return { ok: false, errorKey: "errDatesRequired" };
  if (input.checkOut <= input.checkIn) return { ok: false, errorKey: "invalidRange" };
  if (
    ("id" in hotelRef && !UUID.test(hotelRef.id ?? "")) ||
    (input.roomId && !UUID.test(input.roomId)) ||
    (input.requestKey && !UUID.test(input.requestKey))
  ) {
    return { ok: false, errorKey: "errInvalidInput" };
  }
  const paymentMethod = input.paymentMethod ?? "pay_at_hotel";
  if (!isOfflinePaymentMethod(paymentMethod)) return { ok: false, errorKey: "errPayment" };
  if (!isSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) return { ok: false, errorKey: "errServiceUnavailable" };

  // 2. The hotel — server-resolved, public visibility rule only.
  let hotelId: string | null;
  try {
    hotelId = await resolveBookableHotelId(hotelRef, ctx.locale);
  } catch {
    return { ok: false, errorKey: "error" };
  }
  if (!hotelId) return { ok: false, errorKey: "errHotelNotFound" };

  // 3. The database decides.
  const admin = createAdminClient();
  const payload = {
    hotel_id: hotelId,
    room_id: input.roomId || null,
    guest_name: guestName,
    guest_phone: guestPhone,
    guest_email: input.guestEmail?.trim() || null,
    guest_country: input.guestCountry?.trim() || null,
    adults: toInt(input.adults, 0),
    children: toInt(input.children, 0),
    rooms_count: toInt(input.roomsCount, 1),
    check_in: input.checkIn,
    check_out: input.checkOut,
    notes: input.notes?.trim() || null,
    payment_method: paymentMethod,
    request_key: input.requestKey || null,
    client_hash: ctx.clientHash,
    user_id: ctx.userId,
    source: ctx.source,
    locale: ctx.locale,
  };

  let result: RpcResult;
  try {
    const { data, error } = await admin.rpc("submit_hotel_booking_request" as never, { p: payload } as never);
    if (error) return { ok: false, errorKey: bookingErrorKey(error.message) };
    result = data as unknown as RpcResult;
    if (!result?.reference) return { ok: false, errorKey: "error" };
  } catch {
    return { ok: false, errorKey: "error" };
  }

  // 4. Notifications — only for a NEW request, never for a duplicate/retry.
  // Every attempt is logged with its real outcome; a failure never fails the booking.
  if (!result.duplicate) {
    try {
      const { data: row } = await admin
        .from("bookings")
        .select("id, hotels(name, owner_id), hotel_rooms(name)")
        .eq("booking_reference", result.reference)
        .single();
      const booking = row as unknown as {
        id: string;
        hotels: { name: string; owner_id: string | null } | null;
        hotel_rooms: { name: string } | null;
      } | null;
      if (booking) {
        const context: BookingNotificationContext = {
          reference: result.reference,
          hotelName: booking.hotels?.name ?? "",
          roomName: booking.hotel_rooms?.name,
          guestName,
          checkIn: input.checkIn,
          checkOut: input.checkOut,
          nights: nightsBetween(input.checkIn, input.checkOut),
          adults: payload.adults,
          children: payload.children,
          roomsCount: payload.rooms_count,
          priceStatus: result.price_status,
          confirmedTotal: result.price_status === "hotel_confirmed" ? result.quoted_total : null,
          currency: "USD",
        };
        if (payload.guest_email) {
          await deliverBookingEmail(admin as never, {
            bookingId: booking.id, template: "request_received_guest", locale: ctx.locale, to: payload.guest_email, context,
          });
        }
        const ownerId = booking.hotels?.owner_id;
        if (ownerId) {
          const { data: ownerProfile } = await admin.from("profiles").select("notify_activity").eq("id", ownerId).single();
          if ((ownerProfile as { notify_activity: boolean } | null)?.notify_activity ?? true) {
            const { data: ownerUser } = await admin.auth.admin.getUserById(ownerId);
            if (ownerUser?.user?.email) {
              await deliverBookingEmail(admin as never, {
                bookingId: booking.id, template: "request_received_staff", locale: ctx.locale, to: ownerUser.user.email, context,
              });
            }
          }
        }
      }
    } catch {
      // best-effort — see comment above
    }
  }

  revalidatePath(`/${ctx.locale}/admin/bookings`);
  return {
    ok: true,
    bookingReference: result.reference,
    duplicate: Boolean(result.duplicate),
    priceStatus: result.price_status,
    quotedTotal: result.price_status === "hotel_confirmed" && result.quoted_total != null ? Number(result.quoted_total) : null,
    availabilityBasis: result.availability_basis,
  };
}
