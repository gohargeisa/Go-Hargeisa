"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { bookingErrorKey } from "@/lib/booking/errors";
import { nightsBetween, type PriceStatus } from "@/lib/booking/pricing";
import { deliverBookingEmail, statusTemplate, type BookingNotificationContext } from "@/lib/booking/notifications";
import { locales, type Locale } from "@/lib/i18n/config";
import type { BookingStatus } from "@/types";

/**
 * Staff booking management — used by the platform admin dashboard
 * (/admin/bookings) and the hotel's own business dashboard. Every write goes
 * through the signed-in user's own session, so RLS and the
 * bookings_guard_update trigger (20261129000001) are the real gatekeepers:
 * legal transitions only, atomic inventory check on confirmation, audit
 * history written by the database. The checks here only produce clear,
 * translated errors.
 */

const STAFF_STATUSES: BookingStatus[] = ["confirmed", "rejected", "cancelled", "completed"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type Result = { ok: true } | { ok: false; error: string };

function pickLocale(v: string | undefined): Locale {
  return (locales as readonly string[]).includes(v ?? "") ? (v as Locale) : "en";
}

async function staffContext(bookingId: string, locale: Locale) {
  const t = await getTranslations({ locale, namespace: "bookingRequest" });
  if (!UUID.test(bookingId)) return { error: t("errInvalidInput") } as const;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: t("errorSignInRequired") } as const;
  const { data: booking } = await supabase
    .from("bookings")
    .select("id, hotel_id, status, check_in, check_out, rooms_count")
    .eq("id", bookingId)
    .single();
  const b = booking as { id: string; hotel_id: string; status: BookingStatus; check_in: string; check_out: string; rooms_count: number } | null;
  if (!b) return { error: t("errorBookingNotFound") } as const;
  const { data: allowed } = await supabase.rpc("can_manage_hotel_bookings" as never, { p_hotel_id: b.hotel_id } as never);
  if (allowed !== true) return { error: t("errNotAuthorized") } as const;
  return { supabase, user, booking: b, t } as const;
}

function revalidateBookingPages(locale: Locale) {
  revalidatePath(`/${locale}/admin/bookings`);
  revalidatePath(`/${locale}/business/bookings`);
  revalidatePath(`/${locale}/dashboard`);
}

/** Sends the guest a status email when an email exists and email is configured; logs the real outcome. */
async function notifyGuestOfStatus(bookingId: string, status: BookingStatus, fallbackLocale: Locale) {
  const template = statusTemplate(status);
  if (!template || !process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from("bookings")
      .select("id, booking_reference, guest_name, guest_email, guest_locale, user_id, check_in, check_out, adults, children, rooms_count, price_status, confirmed_total, confirmed_currency, status_reason, hotels(name), hotel_rooms(name)")
      .eq("id", bookingId)
      .single();
    const b = data as unknown as {
      id: string; booking_reference: string; guest_name: string; guest_email: string | null; guest_locale: Locale | null;
      user_id: string | null; check_in: string; check_out: string; adults: number; children: number; rooms_count: number;
      price_status: PriceStatus | null; confirmed_total: number | null; confirmed_currency: string | null; status_reason: string | null;
      hotels: { name: string } | null; hotel_rooms: { name: string } | null;
    } | null;
    if (!b?.guest_email) return;
    if (b.user_id) {
      const { data: profile } = await admin.from("profiles").select("notify_activity").eq("id", b.user_id).single();
      if ((profile as { notify_activity: boolean } | null)?.notify_activity === false) {
        await admin.from("booking_notifications").insert({ booking_id: b.id, channel: "email", template, status: "skipped", error: "guest opted out" } as never);
        return;
      }
    }
    const context: BookingNotificationContext = {
      reference: b.booking_reference,
      hotelName: b.hotels?.name ?? "",
      roomName: b.hotel_rooms?.name,
      guestName: b.guest_name,
      checkIn: b.check_in,
      checkOut: b.check_out,
      nights: nightsBetween(b.check_in, b.check_out),
      adults: b.adults,
      children: b.children,
      roomsCount: b.rooms_count,
      priceStatus: b.price_status,
      confirmedTotal: b.confirmed_total != null ? Number(b.confirmed_total) : null,
      currency: b.confirmed_currency,
      reason: b.status_reason,
    };
    await deliverBookingEmail(admin as never, { bookingId: b.id, template, locale: b.guest_locale ?? fallbackLocale, to: b.guest_email, context });
  } catch {
    // best-effort — never fails the status change
  }
}

/** Confirm / reject / cancel / complete a booking request. */
export async function setBookingStatus(input: { bookingId: string; status: BookingStatus; reason?: string; locale?: string }): Promise<Result> {
  const locale = pickLocale(input.locale);
  const ctx = await staffContext(input.bookingId, locale);
  if ("error" in ctx) return { ok: false, error: ctx.error as string };
  if (!STAFF_STATUSES.includes(input.status)) return { ok: false, error: ctx.t("errInvalidTransition") };
  const reason = input.reason?.trim().slice(0, 1000) || null;

  const { error } = await ctx.supabase
    .from("bookings")
    .update({ status: input.status, status_reason: reason } as never)
    .eq("id", input.bookingId);
  if (error) return { ok: false, error: ctx.t(bookingErrorKey(error.message)) };

  await notifyGuestOfStatus(input.bookingId, input.status, locale);
  revalidateBookingPages(locale);
  return { ok: true };
}

/** Records the price the hotel confirmed. The total defaults to nightly × nights × rooms. */
export async function setBookingConfirmedPrice(input: {
  bookingId: string;
  pricePerNight: number;
  currency?: string;
  total?: number | null;
  locale?: string;
}): Promise<Result> {
  const locale = pickLocale(input.locale);
  const ctx = await staffContext(input.bookingId, locale);
  if ("error" in ctx) return { ok: false, error: ctx.error as string };
  const perNight = Number(input.pricePerNight);
  const currency = (input.currency ?? "USD").toUpperCase();
  if (!Number.isFinite(perNight) || perNight <= 0 || perNight > 100_000 || !/^[A-Z]{3}$/.test(currency)) {
    return { ok: false, error: ctx.t("errPriceInvalid") };
  }
  const nights = nightsBetween(ctx.booking.check_in, ctx.booking.check_out);
  const computed = Math.round(perNight * nights * Math.max(1, ctx.booking.rooms_count) * 100) / 100;
  const total = input.total != null && input.total !== undefined ? Number(input.total) : computed;
  if (!Number.isFinite(total) || total <= 0 || total > 10_000_000) return { ok: false, error: ctx.t("errPriceInvalid") };

  const { error } = await ctx.supabase
    .from("bookings")
    .update({
      confirmed_price_per_night: perNight,
      confirmed_total: Math.round(total * 100) / 100,
      confirmed_currency: currency,
      price_confirmed_at: new Date().toISOString(),
      price_confirmed_by: ctx.user.id,
    } as never)
    .eq("id", input.bookingId);
  if (error) return { ok: false, error: ctx.t(bookingErrorKey(error.message)) };
  revalidateBookingPages(locale);
  return { ok: true };
}

/** Internal staff note — never shown to the guest. */
export async function addBookingNote(input: { bookingId: string; body: string; locale?: string }): Promise<Result> {
  const locale = pickLocale(input.locale);
  const ctx = await staffContext(input.bookingId, locale);
  if ("error" in ctx) return { ok: false, error: ctx.error as string };
  const body = input.body?.trim() ?? "";
  if (!body || body.length > 2000) return { ok: false, error: ctx.t("errNoteInvalid") };
  const { error } = await ctx.supabase
    .from("booking_internal_notes")
    .insert({ booking_id: input.bookingId, author_id: ctx.user.id, body } as never);
  if (error) return { ok: false, error: ctx.t("errNotAuthorized") };
  revalidateBookingPages(locale);
  return { ok: true };
}

export interface BookingActivity {
  history: { id: string; event: string; oldStatus: string | null; newStatus: string; reason: string | null; details: Record<string, unknown> | null; actor: string | null; createdAt: string }[];
  notes: { id: string; body: string; author: string | null; createdAt: string }[];
  notifications: { id: string; channel: string; template: string; recipient: string | null; status: string; createdAt: string }[];
}

/** History, internal notes and notification log for one booking (staff only). */
export async function getBookingActivity(bookingId: string, localeInput?: string): Promise<{ ok: true; data: BookingActivity } | { ok: false; error: string }> {
  const locale = pickLocale(localeInput);
  const ctx = await staffContext(bookingId, locale);
  if ("error" in ctx) return { ok: false, error: ctx.error as string };
  const [history, notes, notifications] = await Promise.all([
    ctx.supabase.from("booking_status_history").select("id, event, old_status, new_status, reason, details, changed_by, created_at").eq("booking_id", bookingId).order("created_at", { ascending: true }),
    ctx.supabase.from("booking_internal_notes").select("id, body, author_id, created_at").eq("booking_id", bookingId).order("created_at", { ascending: true }),
    ctx.supabase.from("booking_notifications").select("id, channel, template, recipient, status, created_at").eq("booking_id", bookingId).order("created_at", { ascending: true }),
  ]);
  const actorIds = Array.from(new Set([
    ...((history.data ?? []) as { changed_by: string | null }[]).map((h) => h.changed_by),
    ...((notes.data ?? []) as { author_id: string | null }[]).map((n) => n.author_id),
  ].filter((x): x is string => Boolean(x))));
  // Security review H4: profiles are not readable across users through RLS, so
  // a business owner's own session can no longer resolve other actors' names.
  // These ids come ONLY from history/note rows the caller's own session just
  // read for a booking that staffContext authorised — never from the browser —
  // so exactly those ids are resolved server-side, id + full_name only.
  // On failure, unresolved actors keep the existing fallback (null → "—"/system).
  const names: Record<string, string> = {};
  const lookupIds = actorIds.filter((id) => UUID.test(id)).slice(0, 200);
  if (lookupIds.length) {
    try {
      const { data: profiles, error } = await createAdminClient().from("profiles").select("id, full_name").in("id", lookupIds);
      if (error) console.error("getBookingActivity: actor name lookup failed", { code: error.code || "unknown" });
      for (const p of (profiles ?? []) as { id: string; full_name: string | null }[]) names[p.id] = p.full_name || "—";
    } catch (e) {
      // createAdminClient() throws when the service-role env is missing.
      console.error("getBookingActivity: actor name lookup unavailable", { reason: e instanceof Error ? e.name : "unknown" });
    }
  }
  return {
    ok: true,
    data: {
      history: ((history.data ?? []) as Record<string, unknown>[]).map((h) => ({
        id: String(h.id), event: String(h.event ?? "status"), oldStatus: (h.old_status as string | null) ?? null, newStatus: String(h.new_status),
        reason: (h.reason as string | null) ?? null, details: (h.details as Record<string, unknown> | null) ?? null,
        actor: h.changed_by ? names[h.changed_by as string] ?? null : null, createdAt: String(h.created_at),
      })),
      notes: ((notes.data ?? []) as Record<string, unknown>[]).map((n) => ({
        id: String(n.id), body: String(n.body), author: n.author_id ? names[n.author_id as string] ?? null : null, createdAt: String(n.created_at),
      })),
      notifications: ((notifications.data ?? []) as Record<string, unknown>[]).map((n) => ({
        id: String(n.id), channel: String(n.channel), template: String(n.template), recipient: (n.recipient as string | null) ?? null,
        status: String(n.status), createdAt: String(n.created_at),
      })),
    },
  };
}
