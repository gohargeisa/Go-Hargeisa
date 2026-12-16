/**
 * Number formatting that renders IDENTICALLY on the server and in every browser.
 *
 * Same root cause as lib/i18n/format-date.ts: browsers ship no Somali number data, so
 * `(-500).toLocaleString("so")` falls back to the browser's language in the browser (e.g. "‎-500"
 * with a left-to-right mark from Arabic) while Node renders "-500" → hydration error.
 *
 * Node's Somali number format is identical to en-US (digits, grouping, decimals, sign, percent,
 * compact — verified case by case), so "so" uses en-US data, which every runtime has.
 * "en" / "ar" (and any other locale) are passed through unchanged.
 */
export function formatNumber(value: number, locale: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(locale === "so" ? "en-US" : locale, options).format(value);
}
