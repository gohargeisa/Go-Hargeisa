/**
 * Translated messages for the order / table-reservation protection codes raised by the database
 * (held migration 20261130000003): `ORDER:<code>` and `RESERVATION:<code>`.
 *
 * Kept in this module (not messages/*.json) by owner decision 2026-11-30, so this change ships
 * independently of the hotel-booking Commit 1. Any database error that is NOT one of these codes is
 * passed through unchanged by the callers, exactly as before.
 */
import type { Locale } from "@/lib/i18n/config";

export type OrderGuardCode = "rate_limited" | "phone_invalid" | "date_past" | "time_past" | "invalid_input";

const MESSAGES: Record<OrderGuardCode, Record<Locale, string>> = {
  rate_limited: {
    en: "Too many requests were sent in a short time. Please wait a little and try again.",
    ar: "تم إرسال طلبات كثيرة خلال وقت قصير. يُرجى الانتظار قليلاً ثم المحاولة مرة أخرى.",
    so: "Codsiyo badan ayaa la diray waqti gaaban. Fadlan sug wax yar, kadibna isku day mar kale.",
  },
  phone_invalid: {
    en: "Please enter a valid phone number.",
    ar: "يُرجى إدخال رقم هاتف صحيح.",
    so: "Fadlan geli lambar taleefan oo sax ah.",
  },
  date_past: {
    en: "The selected date has already passed. Please choose today or a later date.",
    ar: "التاريخ المختار قد مضى. يُرجى اختيار اليوم أو تاريخ لاحق.",
    so: "Taariikhda aad dooratay way dhaaftay. Fadlan dooro maanta ama maalin dambe.",
  },
  time_past: {
    en: "That time has already passed. Please choose a later time.",
    ar: "هذا الوقت قد مضى. يُرجى اختيار وقت لاحق.",
    so: "Waqtigaas wuu dhaafay. Fadlan dooro waqti dambe.",
  },
  invalid_input: {
    en: "This request could not be accepted. Please check the details and try again.",
    ar: "تعذّر قبول هذا الطلب. يُرجى مراجعة البيانات والمحاولة مرة أخرى.",
    so: "Codsigan lama aqbali karo. Fadlan hubi xogta, kadibna isku day mar kale.",
  },
};

const CODE_PATTERN = /\b(?:ORDER|RESERVATION):([a-z_]+)\b/;

/** The protection code inside a database error message, or null if it isn't one of ours. */
export function orderGuardCode(message: string | null | undefined): OrderGuardCode | null {
  const match = CODE_PATTERN.exec(message ?? "");
  if (!match) return null;
  return (match[1] in MESSAGES ? match[1] : null) as OrderGuardCode | null;
}

/** Translated text for an order/reservation protection code, or null if it isn't one. */
export function orderGuardMessage(message: string | null | undefined, locale: Locale = "en"): string | null {
  const code = orderGuardCode(message);
  if (!code) return null;
  return MESSAGES[code][locale] ?? MESSAGES[code].en;
}

/** Same text for a known code (used where the code is already parsed, e.g. form-side checks). */
export function orderGuardText(code: OrderGuardCode, locale: Locale = "en"): string {
  return MESSAGES[code][locale] ?? MESSAGES[code].en;
}
