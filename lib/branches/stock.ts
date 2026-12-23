/**
 * Pure per-branch stock helpers (20261224000001), shared by the branch screens and tests.
 * Quantities are only ever shown to branch roles; customers get states, never numbers.
 */

export interface BranchStockSummary {
  /** Products/shades with a counted quantity at this branch. */
  tracked: number;
  /** Of those: fewer than 5 left (1-4). */
  low: number;
  /** Of those: none left (0). */
  out: number;
}

/** Same threshold as get_branch_stock_states(): fewer than this many left = "low". */
export const LOW_STOCK_THRESHOLD = 5;

/** The summary of a list of quantities (null = not counted, ignored). */
export function summarizeStock(quantities: (number | null | undefined)[]): BranchStockSummary {
  const counted = quantities.filter((q): q is number => typeof q === "number");
  return {
    tracked: counted.length,
    low: counted.filter((q) => q > 0 && q < LOW_STOCK_THRESHOLD).length,
    out: counted.filter((q) => q === 0).length,
  };
}

/**
 * Parse what a branch role typed in a stock field: "" = not counted (null); otherwise a whole number
 * of 0 or more. Anything else is invalid (undefined) — never silently rounded or clamped.
 */
export function parseStockInput(raw: string): number | null | undefined {
  const t = raw.trim();
  if (t === "") return null;
  if (!/^\d{1,7}$/.test(t)) return undefined;
  return Number(t);
}

/** Signed change for the history list, e.g. "+3" / "−2" / "0". */
export function formatStockDelta(delta: number, format: (n: number) => string): string {
  if (delta > 0) return `+${format(delta)}`;
  if (delta < 0) return `−${format(-delta)}`;
  return format(0);
}
