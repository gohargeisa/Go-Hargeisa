/**
 * Locale-aware date/time formatting that renders IDENTICALLY on the server and in every browser.
 *
 * Why: `Intl.DateTimeFormat("so", …)` works in Node (full ICU, Somali data) but browsers ship no
 * Somali date data, so they silently fall back to the browser's own language. A client component
 * then hydrates "Dis 29" (server) against e.g. "29 ديسمبر" or "Dec 29" (browser) → React hydration
 * error and the wrong language on screen.
 *
 * - "en" / "ar" (and any other locale): passed straight to `Intl.DateTimeFormat` — output unchanged.
 * - "so": built from the explicit Somali names below, using the same patterns Node's CLDR data
 *   produces today (e.g. "Dis 29", "Dis 29, 2026", "Talaado, Diseembar 29, 2026", "2:05 GD"), so
 *   Somali text looks exactly as the server rendered it before, now in every browser too.
 *
 * Time zone behaviour is the same as `Intl`: `options.timeZone` when given, otherwise the runtime's.
 */

const SO_MONTHS_SHORT = ["Jan", "Feb", "Mar", "Abr", "May", "Jun", "Lul", "Ogs", "Seb", "Okt", "Nof", "Dis"];
/** Month names as used inside a date ("Diseembar 29, 2026", "Diseembar 2026"). */
const SO_MONTHS_LONG = ["Janaayo", "Febraayo", "Maarso", "Abriil", "Maayo", "Juun", "Luulyo", "Agosto", "Sebtembar", "Oktoobar", "Noofeembar", "Diseembar"];
/** Month names standing alone (month only, no day or year). */
const SO_MONTHS_LONG_STANDALONE = ["Jannaayo", "Febraayo", "Maarso", "Abriil", "Maayo", "Juun", "Luulyo", "Ogosto", "Sebteembar", "Oktoobar", "Noofeembar", "Diseembar"];
const SO_WEEKDAYS_LONG = ["Axad", "Isniin", "Talaado", "Arbaco", "Khamiis", "Jimco", "Sabti"];
const SO_WEEKDAYS_SHORT = ["Axd", "Isn", "Tldo", "Arbc", "Khms", "Jmc", "Sbti"];
const SO_AM = "GH";
const SO_PM = "GD";

export const SOMALI_MONTHS = { short: SO_MONTHS_SHORT, long: SO_MONTHS_LONG, longStandalone: SO_MONTHS_LONG_STANDALONE } as const;

type DateInput = Date | string | number;

const toDate = (value: DateInput) => (value instanceof Date ? value : new Date(value));

/** Calendar fields of `d` in the requested time zone (or the runtime's), independent of any locale data. */
function fields(d: Date, timeZone: string | undefined) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, year: "numeric", month: "numeric", day: "numeric", weekday: "short", hour: "numeric", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  return { year: Number(get("year")), month: Number(get("month")) - 1, day: Number(get("day")), weekday, hour: Number(get("hour")) % 24, minute: get("minute") };
}

function formatSomali(d: Date, o: Intl.DateTimeFormatOptions): string {
  const f = fields(d, o.timeZone);
  const supportedMonth = o.month === undefined || o.month === "short" || o.month === "long";
  const supportedWeekday = o.weekday === undefined || o.weekday === "short" || o.weekday === "long";
  const supportedHour = o.hour === undefined || o.hour === "numeric";
  if (!supportedMonth || !supportedWeekday || !supportedHour || o.dateStyle || o.timeStyle) {
    // Option combinations no caller uses today: en-GB data exists in every runtime, so the output
    // still matches between server and browser (but is not Somali). Extend this function first.
    return new Intl.DateTimeFormat("en-GB", o).format(d);
  }
  let date = "";
  if (o.month) {
    const hasDay = o.day !== undefined, hasYear = o.year !== undefined;
    const name = o.month === "short" ? SO_MONTHS_SHORT[f.month] : hasDay || hasYear ? SO_MONTHS_LONG[f.month] : SO_MONTHS_LONG_STANDALONE[f.month];
    date = hasDay ? `${name} ${f.day}${hasYear ? `, ${f.year}` : ""}` : `${name}${hasYear ? ` ${f.year}` : ""}`;
  } else {
    date = [o.day !== undefined ? String(f.day) : "", o.year !== undefined ? String(f.year) : ""].filter(Boolean).join(" ");
  }
  if (o.weekday) {
    const wd = (o.weekday === "long" ? SO_WEEKDAYS_LONG : SO_WEEKDAYS_SHORT)[f.weekday];
    date = date ? `${wd}, ${date}` : wd;
  }
  let time = "";
  if (o.hour !== undefined) {
    const use24h = o.hour12 === false || o.hourCycle === "h23" || o.hourCycle === "h24";
    time = use24h ? `${f.hour}` : `${f.hour % 12 === 0 ? 12 : f.hour % 12}`;
    if (o.minute !== undefined) time += `:${f.minute}`;
    if (!use24h) time += ` ${f.hour < 12 ? SO_AM : SO_PM}`;
  }
  return date && time ? `${date} ee ${time}` : date || time;
}

/** Format a date and/or time for `locale` with `Intl` options; identical output on server and client. */
export function formatDate(value: DateInput, locale: string, options: Intl.DateTimeFormatOptions = {}): string {
  const d = toDate(value);
  if (Number.isNaN(d.getTime())) return "";
  if (locale === "so") return formatSomali(d, options);
  return new Intl.DateTimeFormat(locale, options).format(d);
}

/** Reusable formatter (drop-in for `new Intl.DateTimeFormat(locale, options)` where `.format()` is used). */
export function dateFormatter(locale: string, options: Intl.DateTimeFormatOptions = {}): { format: (value: DateInput) => string } {
  if (locale !== "so") {
    const intl = new Intl.DateTimeFormat(locale, options);
    return { format: (value) => intl.format(toDate(value)) };
  }
  return { format: (value) => formatDate(value, "so", options) };
}

/** Drop-in for `date.toLocaleTimeString(locale, options)`. */
export function formatTime(value: DateInput, locale: string, options: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" }): string {
  return formatDate(value, locale, options);
}
