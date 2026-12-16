import type { BookingStatus } from "@/types";

/*
 * Booking dates are formatted by hand, not with Intl/toLocaleDateString:
 * - Node (server render) and the browser ship different ICU data, so Intl
 *   output can differ between the two and break hydration;
 *   toLocaleDateString(undefined, …) even picks the machine's locale, which
 *   rendered Arabic month names on English pages.
 * - Browsers' Somali ICU data is incomplete ("so-SO" came out with Arabic
 *   month names in Chrome).
 * Latin digits everywhere, matching the rest of the site.
 */
const MONTHS: Record<string, string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  ar: ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"],
  so: ["Janaayo", "Febraayo", "Maarso", "Abriil", "May", "Juun", "Luuliyo", "Ogosto", "Sebtembar", "Oktoobar", "Nofembar", "Desembar"],
};
const WEEKDAYS: Record<string, string[]> = {
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  ar: ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"],
  so: ["Axad", "Isniin", "Talaado", "Arbaco", "Khamiis", "Jimce", "Sabti"],
};

function parts(locale: string) {
  const l = locale === "ar" || locale === "so" ? locale : "en";
  return { months: MONTHS[l], weekdays: WEEKDAYS[l], sep: l === "ar" ? "، " : ", " };
}

/** "YYYY-MM-DD" calendar date in the UI language (fixed UTC frame, so the day
 * never shifts with the viewer's timezone). */
export function formatStayDate(iso: string | undefined | null, locale: string, withWeekday = false): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  const p = parts(locale);
  const wd = p.weekdays[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${withWeekday ? wd + p.sep : ""}${d} ${p.months[m - 1]} ${y}`;
}

/** Timestamp in Hargeisa time (UTC+3, no daylight saving). */
export function formatDateTime(iso: string | undefined | null, locale: string): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const h = new Date(date.getTime() + 3 * 3_600_000);
  const p = parts(locale);
  const hh = String(h.getUTCHours()).padStart(2, "0");
  const mm = String(h.getUTCMinutes()).padStart(2, "0");
  return `${h.getUTCDate()} ${p.months[h.getUTCMonth()]} ${h.getUTCFullYear()}${p.sep}${hh}:${mm}`;
}

/**
 * Translation key (bookingAdmin namespace) for a booking's `source`.
 * "Website" is shown ONLY for an explicit 'web'. NULL — bookings created
 * before the booking-request system, whose origin was never recorded — and
 * any unexpected value read as "Earlier / Unknown", never as "Website".
 */
export type BookingSourceLabelKey = "sourceWeb" | "sourceMobile" | "sourceWhatsapp" | "sourceUnknown";
export function bookingSourceLabelKey(source: string | null | undefined): BookingSourceLabelKey {
  switch (source) {
    case "web":
      return "sourceWeb";
    case "mobile":
      return "sourceMobile";
    case "whatsapp":
      return "sourceWhatsapp";
    default:
      return "sourceUnknown";
  }
}

/** Same transition rules as the bookings_guard_update trigger. */
export const NEXT_STATUSES: Record<BookingStatus, BookingStatus[]> = {
  pending: ["confirmed", "rejected", "cancelled"],
  confirmed: ["completed", "cancelled"],
  rejected: [],
  cancelled: [],
  completed: [],
};

export const STATUS_BADGE: Record<BookingStatus, string> = {
  pending: "bg-amber-100 text-amber-800 ring-amber-200 dark:bg-amber-400/15 dark:text-amber-300 dark:ring-amber-400/20",
  confirmed: "bg-emerald-100 text-emerald-800 ring-emerald-200 dark:bg-emerald-400/15 dark:text-emerald-300 dark:ring-emerald-400/20",
  rejected: "bg-rose-100 text-rose-800 ring-rose-200 dark:bg-rose-400/15 dark:text-rose-300 dark:ring-rose-400/20",
  cancelled: "bg-slate-200 text-slate-700 ring-slate-300 dark:bg-white/10 dark:text-sand/70 dark:ring-white/15",
  completed: "bg-sky-100 text-sky-800 ring-sky-200 dark:bg-sky-400/15 dark:text-sky-300 dark:ring-sky-400/20",
};
