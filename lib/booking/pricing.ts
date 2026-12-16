/**
 * Booking price rules — shared by the booking form (client) and the server
 * action, and mirrored exactly by the database (supabase/migrations/
 * 20261129000001_hotel_booking_requests.sql: _create_hotel_booking_request +
 * hotel_room_stay_total). The database is authoritative; this file only
 * decides what the UI may SHOW.
 *
 * The one hard rule: a stay total is computed ONLY from a hotel-confirmed
 * rate. Every other price is shown per night with "Price subject to hotel
 * confirmation" — never as a total.
 */
import type { HotelRoom } from "@/types";

export type PriceStatus = "hotel_confirmed" | "published_online" | "pending_verification" | "contact_for_pricing";

export const PRICE_STATUSES: PriceStatus[] = ["hotel_confirmed", "published_online", "pending_verification", "contact_for_pricing"];

type PricedRoom = Pick<HotelRoom, "pricePerNight" | "verificationStatus" | "weekendPrice" | "discountPrice" | "currency">;

export function roomPriceStatus(room: PricedRoom | undefined | null): PriceStatus {
  if (!room || room.pricePerNight == null) return "contact_for_pricing";
  if (room.verificationStatus === "verified") return "hotel_confirmed";
  if (room.verificationStatus === "needs_verification") return "published_online";
  return "pending_verification";
}

export function canShowStayTotal(status: PriceStatus): boolean {
  return status === "hotel_confirmed";
}

/** UTC-based calendar maths — "YYYY-MM-DD" strings name days, not moments
 * (see the long note in components/shared/booking-form.tsx). */
export function parseIsoDateUTC(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function nightsBetween(checkIn: string, checkOut: string): number {
  if (!checkIn || !checkOut) return 0;
  const diff = Math.round((parseIsoDateUTC(checkOut) - parseIsoDateUTC(checkIn)) / 86_400_000);
  return diff > 0 ? diff : 0;
}

export const MAX_STAY_NIGHTS = 90;
export const MAX_DAYS_AHEAD = 548;

/** Nightly rate for one night (weekend = Saturday/Sunday night; a discount
 * price overrides both) — same rule as hotel_room_stay_total() in SQL. */
function nightlyRate(room: PricedRoom, iso: string): number {
  if (room.discountPrice != null) return room.discountPrice;
  const dow = new Date(parseIsoDateUTC(iso)).getUTCDay();
  if (room.weekendPrice != null && (dow === 0 || dow === 6)) return room.weekendPrice;
  return room.pricePerNight ?? 0;
}

/** Stay total — returns null unless the room's rate is hotel-confirmed. */
export function confirmedStayTotal(room: PricedRoom | undefined | null, checkIn: string, checkOut: string, roomsCount: number): number | null {
  if (!room || !canShowStayTotal(roomPriceStatus(room))) return null;
  const nights = nightsBetween(checkIn, checkOut);
  if (nights < 1 || nights > MAX_STAY_NIGHTS) return null;
  let total = 0;
  let cursor = checkIn;
  for (let i = 0; i < nights; i++) {
    total += nightlyRate(room, cursor);
    cursor = addDaysIso(cursor, 1);
  }
  return Math.round(total * Math.max(1, roomsCount) * 100) / 100;
}

export function formatMoney(amount: number, currency = "USD"): string {
  const n = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  return currency === "USD" ? `$${n}` : `${n} ${currency}`;
}
