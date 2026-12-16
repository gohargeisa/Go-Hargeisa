/**
 * Hotel notice when a GUEST cancels a booking.
 *
 * Queueing is done by the database, so it happens on every cancellation path
 * (the dashboard's server action AND a direct API call): the
 * trg_bookings_notify_hotel_cancel trigger
 * (supabase/migrations/20261129000001_hotel_booking_requests.sql) writes the
 * hotel owner's in-app notification and queues exactly one
 * booking_notifications row (channel 'email', template
 * 'guest_cancelled_hotel', status 'pending'); a partial unique index makes a
 * second row impossible.
 *
 * This module delivers queued rows. It runs right after a cancellation in
 * cancelMyBooking and again from the daily cron (/api/cron/booking-reminders),
 * which retries failures and picks up cancellations made through the API.
 *
 * - Claiming is an optimistic update (status + attempts must still match),
 *   so two runs can never both send the same notice.
 * - Every attempt stores its REAL outcome: sent / failed (with the error) /
 *   not_configured / skipped (with the reason, e.g. no hotel contact email).
 * - Failed rows are retried after 15 min, 30 min, 1 h and 2 h
 *   (RETRY_DELAYS_MINUTES), at most MAX_ATTEMPTS (5) attempts in total; how
 *   soon a retry really happens also depends on when the next run comes (the
 *   cron is daily today). A row stuck in 'sending' (process died mid-send)
 *   becomes retryable after STALE_SENDING_MINUTES.
 * - Every attempt of one notice carries the same Resend idempotency key, so
 *   a retry after a lost response (timeout after the provider accepted it)
 *   cannot deliver the email twice.
 * - The email carries the reference, hotel, room, dates and guest counts
 *   only: no guest name, phone or email.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { renderBookingTemplate, maskEmail, type BookingNotificationContext } from "@/lib/booking/notifications";
import { sendEmailWithResult, type EmailDeliveryResult } from "@/lib/email/send";
import { nightsBetween } from "@/lib/booking/pricing";
import { locales, type Locale } from "@/lib/i18n/config";

export const HOTEL_CANCEL_TEMPLATE = "guest_cancelled_hotel";
export const MAX_ATTEMPTS = 5;
export const STALE_SENDING_MINUTES = 15;
/** Wait after failed attempt 1, 2, 3, 4 before the next one (attempt 5 is the last). */
export const RETRY_DELAYS_MINUTES = [15, 30, 60, 120] as const;

/** Stable per queued email: every retry of the same notice reuses it, so the
 *  provider never delivers it twice (Resend keeps keys for 24h). */
export const hotelNoticeIdempotencyKey = (queueRowId: string) => `guest-cancelled-hotel/${queueRowId}`;

/** When a FAILED notice may be tried again (null = never: attempts used up). */
export function nextRetryAt(attempts: number, lastAttemptAt: string | null): Date | null {
  if (attempts >= MAX_ATTEMPTS) return null;
  if (attempts <= 0 || !lastAttemptAt) return new Date(0);
  const delay = RETRY_DELAYS_MINUTES[Math.min(attempts, RETRY_DELAYS_MINUTES.length) - 1];
  return new Date(Date.parse(lastAttemptAt) + delay * 60_000);
}

type Sender = (input: { to: string; subject: string; html: string; idempotencyKey?: string }) => Promise<EmailDeliveryResult>;
// The generated Database types do not include the Stage A columns used here
// (attempts, last_attempt_at), so the client is used untyped.
type Admin = SupabaseClient<any, any, any>;

export type HotelNoticeOutcome = {
  id: string;
  bookingId: string;
  status: "sent" | "failed" | "not_configured" | "skipped" | "claimed_elsewhere";
  attempts: number;
  error?: string | null;
};

type QueueRow = { id: string; booking_id: string; status: string; attempts: number; last_attempt_at: string | null };
type BookingRow = {
  id: string; booking_reference: string; check_in: string; check_out: string; adults: number; children: number;
  rooms_count: number; guest_locale: string | null;
  hotels: { name: string; owner_id: string | null; email: string | null } | null;
  hotel_rooms: { name: string } | null;
};

const clip = (v: unknown) => (v instanceof Error ? v.message : String(v ?? "")).slice(0, 300);

/** Resolves where the hotel notice goes, or why it cannot be sent. */
async function resolveRecipient(admin: Admin, hotel: BookingRow["hotels"]): Promise<{ to: string } | { skip: string }> {
  if (!hotel) return { skip: "hotel not found" };
  if (hotel.owner_id) {
    const { data: profile } = await admin.from("profiles").select("notify_activity").eq("id", hotel.owner_id).maybeSingle();
    if ((profile as { notify_activity: boolean | null } | null)?.notify_activity === false) {
      return { skip: "hotel owner turned off activity emails" };
    }
    const { data: owner } = await admin.auth.admin.getUserById(hotel.owner_id);
    if (owner?.user?.email) return { to: owner.user.email };
  }
  const listed = hotel.email?.trim();
  if (listed && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(listed)) return { to: listed };
  return { skip: "no hotel contact email (no owner account email and no valid email on the hotel listing)" };
}

export async function deliverHotelCancellationNotices(
  admin: Admin,
  opts: { bookingId?: string; send?: Sender; now?: Date; limit?: number } = {}
): Promise<HotelNoticeOutcome[]> {
  const send = opts.send ?? sendEmailWithResult;
  const now = opts.now ?? new Date();
  const staleBefore = now.getTime() - STALE_SENDING_MINUTES * 60_000;

  let query = admin
    .from("booking_notifications")
    .select("id, booking_id, status, attempts, last_attempt_at")
    .eq("template", HOTEL_CANCEL_TEMPLATE)
    .eq("channel", "email")
    .in("status", ["pending", "failed", "sending"])
    .lt("attempts", MAX_ATTEMPTS)
    .order("created_at", { ascending: true })
    .limit(opts.limit ?? 50);
  if (opts.bookingId) query = query.eq("booking_id", opts.bookingId);
  const { data: queued, error: queueError } = await query;
  if (queueError) throw new Error(`hotel notice queue unreadable: ${queueError.message}`);

  const outcomes: HotelNoticeOutcome[] = [];
  for (const row of (queued ?? []) as QueueRow[]) {
    if (row.status === "sending" && row.last_attempt_at && Date.parse(row.last_attempt_at) > staleBefore) continue;
    if (row.status === "failed") {
      const due = nextRetryAt(row.attempts, row.last_attempt_at);
      if (!due || due.getTime() > now.getTime()) continue; // retry delay not over yet (or attempts used up)
    }

    // Claim: only succeeds if nobody else changed the row since we read it.
    const attempts = row.attempts + 1;
    const { data: claimed } = await admin
      .from("booking_notifications")
      .update({ status: "sending", attempts, last_attempt_at: now.toISOString() })
      .eq("id", row.id)
      .eq("status", row.status)
      .eq("attempts", row.attempts)
      .select("id");
    if (!claimed || claimed.length === 0) {
      outcomes.push({ id: row.id, bookingId: row.booking_id, status: "claimed_elsewhere", attempts: row.attempts });
      continue;
    }

    let final: { status: HotelNoticeOutcome["status"]; recipient: string | null; providerId: string | null; error: string | null };
    try {
      const { data: b } = await admin
        .from("bookings")
        .select("id, booking_reference, check_in, check_out, adults, children, rooms_count, guest_locale, hotels(name, owner_id, email), hotel_rooms(name)")
        .eq("id", row.booking_id)
        .maybeSingle();
      const booking = b as unknown as BookingRow | null;
      if (!booking) {
        final = { status: "failed", recipient: null, providerId: null, error: "booking not found" };
      } else {
        const target = await resolveRecipient(admin, booking.hotels);
        if ("skip" in target) {
          final = { status: "skipped", recipient: null, providerId: null, error: target.skip };
        } else {
          const locale: Locale = (locales as readonly string[]).includes(booking.guest_locale ?? "") ? (booking.guest_locale as Locale) : "en";
          const context: BookingNotificationContext = {
            reference: booking.booking_reference,
            hotelName: booking.hotels?.name ?? "",
            roomName: booking.hotel_rooms?.name,
            guestName: "", // deliberately not shared in this notice
            checkIn: booking.check_in,
            checkOut: booking.check_out,
            nights: nightsBetween(booking.check_in, booking.check_out),
            adults: booking.adults,
            children: booking.children,
            roomsCount: booking.rooms_count,
          };
          const { subject, html } = renderBookingTemplate(locale, HOTEL_CANCEL_TEMPLATE, context);
          const result = await send({ to: target.to, subject, html, idempotencyKey: hotelNoticeIdempotencyKey(row.id) });
          final = {
            status: result.status,
            recipient: maskEmail(target.to),
            providerId: result.status === "sent" ? result.id ?? null : null,
            error: result.status === "failed" ? clip(result.error) : result.status === "not_configured" ? "email provider not configured (RESEND_API_KEY)" : null,
          };
        }
      }
    } catch (e) {
      final = { status: "failed", recipient: null, providerId: null, error: clip(e) };
    }

    await admin
      .from("booking_notifications")
      .update({ status: final.status, recipient: final.recipient, provider_message_id: final.providerId, error: final.error })
      .eq("id", row.id)
      .eq("status", "sending");
    outcomes.push({ id: row.id, bookingId: row.booking_id, status: final.status, attempts, error: final.error });
  }
  return outcomes;
}
