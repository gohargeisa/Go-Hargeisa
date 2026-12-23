import { LOW_STOCK_THRESHOLD } from "@/lib/branches/stock";
import type { ProductStockLevel } from "@/types";

/**
 * Customer-safe stock state of a product's own `stock_quantity` (the source catalogue's on-hand count).
 * Customers only ever see one of three states — never the number itself, which stays server-side:
 *   null/undefined (not counted)  -> undefined (no stock line, nothing hidden)
 *   0                             -> "out"       (Sold out)
 *   1-4                           -> "low"       (Fewer than 5 left)
 *   5 or more                     -> "available"
 * Same threshold as get_branch_stock_states() and the branch screens (LOW_STOCK_THRESHOLD).
 */
export function productStockLevel(quantity: number | null | undefined): ProductStockLevel | undefined {
  if (quantity == null || !Number.isFinite(quantity)) return undefined;
  if (quantity <= 0) return "out";
  if (quantity < LOW_STOCK_THRESHOLD) return "low";
  return "available";
}
