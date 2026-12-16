/**
 * New labels for the text-only restaurant menu rows. Kept in this module instead of messages/*.json
 * (same owner decision as lib/i18n/home-nav-messages.ts) so this work stays independent of the
 * hotel-booking Commit 1, which also edits those files. Existing menu labels (add-ons, "choice of",
 * price on request, view details) keep coming from the `products` namespace in messages/*.json.
 */
import type { Locale } from "@/lib/i18n/config";

const MESSAGES = {
  add: { en: "Add", ar: "أضف", so: "Ku dar" },
  addAria: { en: "Add {name} — choose options", ar: "أضف {name} — اختر الخيارات", so: "Ku dar {name} — dooro xulashooyinka" },
} as const satisfies Record<string, Record<Locale, string>>;

export type RestaurantMenuKey = keyof typeof MESSAGES;

export function restaurantMenuText(key: RestaurantMenuKey, locale: string, vars?: Record<string, string>): string {
  const table = MESSAGES[key] as Record<string, string>;
  let s = table[locale] ?? table.en;
  for (const [k, v] of Object.entries(vars ?? {})) s = s.replace(`{${k}}`, v);
  return s;
}
