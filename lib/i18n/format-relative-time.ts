/**
 * Relative time ("5 minutes ago") that renders in Somali in every browser.
 *
 * Why: next-intl's `format.relativeTime` uses `Intl.RelativeTimeFormat`, and browsers ship no
 * Somali data for it, so on /so pages notifications read "1 hour ago" in English (Node has the
 * data, browsers don't — the same gap lib/i18n/format-date.ts closes for dates).
 *
 * - "en" / "ar" (any locale but "so"): `format.relativeTime(date)` exactly as before — unchanged.
 * - "so": the same unit choice and rounding next-intl uses (use-intl resolveRelativeTimeUnit +
 *   Math.round, numeric "always"), worded with the CLDR Somali forms Node produces
 *   ("1 saacad kahor", "2 saacadood kahor", "7 maalmood kahor"). Plural rule as CLDR: 1 → singular,
 *   anything else → plural. Future values (a device clock running behind the server) use
 *   "… kadib" ("after …"); CLDR's Somali future form has no marker at all.
 */

const MINUTE = 60;
const HOUR = MINUTE * 60;
const DAY = HOUR * 24;
const WEEK = DAY * 7;
const MONTH = DAY * (365 / 12);
const YEAR = DAY * 365;

type Unit = "second" | "minute" | "hour" | "day" | "week" | "month" | "year";

const UNIT_SECONDS: Record<Unit, number> = { second: 1, minute: MINUTE, hour: HOUR, day: DAY, week: WEEK, month: MONTH, year: YEAR };

/** [singular, plural] — CLDR Somali (Node 24 ICU). */
const SO_UNITS: Record<Unit, [string, string]> = {
  second: ["ilbiriqsi", "ilbiriqsi"],
  minute: ["daqiiqad", "daqiiqadood"],
  hour: ["saacad", "saacadood"],
  day: ["maalin", "maalmood"],
  week: ["toddobaad", "toddobaad"],
  month: ["bil", "bilood"],
  year: ["sannad", "sannadood"],
};

/** Same thresholds as use-intl's resolveRelativeTimeUnit. */
function resolveUnit(seconds: number): Unit {
  const abs = Math.abs(seconds);
  if (abs < MINUTE) return "second";
  if (abs < HOUR) return "minute";
  if (abs < DAY) return "hour";
  if (abs < WEEK) return "day";
  if (abs < MONTH) return "week";
  if (abs < YEAR) return "month";
  return "year";
}

export function formatSomaliRelativeTime(date: Date | string | number, now: Date | number = Date.now()): string {
  const seconds = (new Date(date).getTime() - new Date(now).getTime()) / 1000;
  const unit = resolveUnit(seconds);
  const value = Math.round(seconds / UNIT_SECONDS[unit]);
  // use-intl formats seconds with numeric "auto", so under half a second reads "now" (CLDR so: "Imika").
  if (unit === "second" && value === 0) return "Imika";
  const n = Math.abs(value);
  const word = SO_UNITS[unit][n === 1 ? 0 : 1];
  return value > 0 ? `${n} ${word} kadib` : `${n} ${word} kahor`;
}

/**
 * Drop-in for `format.relativeTime(date)` (next-intl `useFormatter()`): Somali is handled here,
 * every other locale goes to next-intl unchanged.
 */
export function formatRelativeTime(
  format: { relativeTime: (date: Date) => string },
  locale: string,
  date: Date | string | number,
): string {
  return locale === "so" ? formatSomaliRelativeTime(date) : format.relativeTime(new Date(date));
}
