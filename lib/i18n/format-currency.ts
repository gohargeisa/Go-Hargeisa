/**
 * Currency formatting that renders IDENTICALLY on the server and in every browser.
 *
 * Same root cause as lib/i18n/format-date.ts: browsers ship no Somali number/currency data, so
 * `Intl.NumberFormat("so", { style: "currency" })` falls back to the browser's language in the
 * browser ("‏5.00 US$" with an Arabic browser) while Node renders Somali ("US$5.00") → hydration error.
 *
 * - "en" / "ar" (and any other locale): straight `Intl.NumberFormat` — output unchanged.
 * - "so": the number is formatted with en-US data (available everywhere; Somali uses the same
 *   digits, grouping, decimals and symbol-first order) and the symbol is the Somali one, reproducing
 *   Node's current Somali output exactly ("US$5.00", "-US$3.00", "€20.00", "ETB 5.00", "S 1,235").
 */

/** Currencies whose Somali symbol differs from the en-US one (from Node's Somali CLDR data). */
const SO_SYMBOL_OVERRIDES: Record<string, string> = { USD: "US$", SOS: "S", JPY: "JP¥" };

type CurrencyOptions = Omit<Intl.NumberFormatOptions, "style" | "currency">;

/**
 * Reusable formatter (drop-in for `new Intl.NumberFormat(locale, { style: "currency", currency })`
 * where `.format()` is used). Like Intl, it throws at creation for an invalid currency code.
 */
export function currencyFormatter(locale: string, currency: string, options: CurrencyOptions = {}): { format: (value: number) => string } {
  if (locale !== "so") {
    const intl = new Intl.NumberFormat(locale, { ...options, style: "currency", currency });
    return { format: (value) => intl.format(value) };
  }
  const intl = new Intl.NumberFormat("en-US", { ...options, style: "currency", currency, currencyDisplay: "symbol" });
  const symbol = SO_SYMBOL_OVERRIDES[currency.toUpperCase()];
  return { format: (value) => intl.formatToParts(value).map((p) => (p.type === "currency" && symbol ? symbol : p.value)).join("") };
}

export function formatCurrency(value: number, locale: string, currency: string, options: CurrencyOptions = {}): string {
  return currencyFormatter(locale, currency, options).format(value);
}
