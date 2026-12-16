import type { BranchRole } from "@/lib/branches/types";
import type { ProductOrderStatus } from "@/types";

/**
 * Pure returns logic shared by the returns screen and the server action.
 * The DATABASE (record_order_return() in 20261204000001) is the authority —
 * these helpers mirror its rules exactly so the screen never offers, or shows
 * an amount for, something the database would refuse or compute differently.
 */

export interface ReturnableLine {
  orderItemId: string;
  productName: string;
  variantName?: string;
  quantity: number;
  /** order_items.line_total (incl. add-ons) */
  lineTotal: number;
  /** quantity of this line already returned by earlier returns */
  returnedQuantity: number;
}

export type ReturnSelection = Record<string, number>;

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Value of ONE unit of a line, as the database snapshots it (line_total / quantity). */
export function unitValue(line: Pick<ReturnableLine, "quantity" | "lineTotal">): number {
  return line.quantity > 0 ? line.lineTotal / line.quantity : 0;
}

export function remainingQuantity(line: Pick<ReturnableLine, "quantity" | "returnedQuantity">): number {
  return Math.max(0, line.quantity - line.returnedQuantity);
}

/** Value of one selected line — rounded per line exactly like record_order_return(). */
export function lineReturnValue(line: ReturnableLine, qty: number): number {
  return round2(unitValue(line) * qty);
}

/** Amount of a return = sum of the per-line values (same rounding as the database). */
export function returnValue(lines: ReturnableLine[], selection: ReturnSelection): number {
  let total = 0;
  for (const l of lines) {
    const q = selection[l.orderItemId] ?? 0;
    if (q > 0) total += lineReturnValue(l, q);
  }
  return round2(total);
}

export type SelectionProblem = "empty" | "invalid" | "too_many" | "unknown_item";

/** Same checks the database makes (whole positive quantities, not above what is left). */
export function validateSelection(lines: ReturnableLine[], selection: ReturnSelection): SelectionProblem | null {
  const byId = new Map(lines.map((l) => [l.orderItemId, l]));
  let any = false;
  for (const [id, q] of Object.entries(selection)) {
    if (q === 0) continue;
    if (!Number.isInteger(q) || q < 0) return "invalid";
    const line = byId.get(id);
    if (!line) return "unknown_item";
    if (q > remainingQuantity(line)) return "too_many";
    any = true;
  }
  return any ? null : "empty";
}

/** The selection as the database function expects it (zero lines dropped). */
export function toReturnItemsPayload(selection: ReturnSelection): { order_item_id: string; quantity: number }[] {
  return Object.entries(selection)
    .filter(([, q]) => q > 0)
    .map(([order_item_id, quantity]) => ({ order_item_id, quantity }));
}

/** Net sales of one order after its recorded returns (never below 0). */
export function orderNet(orderTotal: number, returnedAmount: number): number {
  return Math.max(0, round2(orderTotal - returnedAmount));
}

/**
 * Who may RECORD a return (database-enforced; mirrored here):
 * central supervisor (all branches of the business) and the manager of the
 * order's branch. NOT the platform owner, business owner, staff or customers.
 */
export function canRecordReturn(role: BranchRole | null | undefined): boolean {
  return role === "supervisor" || role === "branch_manager";
}

/**
 * Who may CORRECT the status of a completed order: supervisor or platform
 * owner, and only while the order has no returns. Branch managers never.
 */
export function canCorrectCompleted(role: BranchRole | null | undefined, hasReturns: boolean): boolean {
  return !hasReturns && (role === "supervisor" || role === "platform_owner");
}

/** Statuses a completed order may be corrected to (anything but completed itself). */
export const CORRECTION_TARGETS: ProductOrderStatus[] = ["pending", "confirmed", "preparing", "ready", "out_for_delivery", "cancelled"];
