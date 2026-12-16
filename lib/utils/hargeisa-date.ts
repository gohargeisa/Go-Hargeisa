/**
 * "Today" and "now" in Hargeisa (Africa/Mogadishu, UTC+03:00, no daylight saving), independent of
 * the server's timezone (Vercel runs in UTC) and of the visitor's device timezone (diaspora
 * visitors book from other timezones). Works the same in server code and in the browser.
 *
 * Mirrors the database rule in held migration 20261130000003 (`hargeisa_local_now()`), so the
 * form, the server action and the database agree on what "in the past" means.
 */

export const HARGEISA_TIME_ZONE = "Africa/Mogadishu";

/** Grace period: a table for "now" stays bookable for this many minutes (matches the database). */
export const RESERVATION_PAST_GRACE_MINUTES = 15;

const dateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: HARGEISA_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const timeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: HARGEISA_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Today's date in Hargeisa as "YYYY-MM-DD". */
export function hargeisaTodayIso(now: Date = new Date()): string {
  const parts = dateFormatter.formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Minutes since midnight in Hargeisa (0-1439). */
export function hargeisaMinutesNow(now: Date = new Date()): number {
  const parts = timeFormatter.formatToParts(now);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  return (hour % 24) * 60 + minute;
}

/** True when the "YYYY-MM-DD" date is before today in Hargeisa. */
export function isPastHargeisaDate(dateIso: string, now: Date = new Date()): boolean {
  return dateIso < hargeisaTodayIso(now);
}

/**
 * True when a reservation at dateIso + "HH:mm" is already in the past in Hargeisa, allowing
 * RESERVATION_PAST_GRACE_MINUTES. Returns "date" or "time" for the reason, or null if not past.
 */
export function hargeisaReservationPastReason(
  dateIso: string,
  timeHHMM: string,
  now: Date = new Date(),
  graceMinutes: number = RESERVATION_PAST_GRACE_MINUTES
): "date" | "time" | null {
  const today = hargeisaTodayIso(now);
  if (dateIso < today) return "date";
  if (dateIso > today) return null;
  const match = /^(\d{1,2}):(\d{2})/.exec(timeHHMM);
  if (!match) return null; // malformed time: the database rejects it
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  const nowMinutes = hargeisaMinutesNow(now);
  // Near midnight the grace window reaches back into "yesterday", which can't contain a time
  // on today's date, so only same-day comparisons apply.
  return minutes < nowMinutes - graceMinutes ? "time" : null;
}
