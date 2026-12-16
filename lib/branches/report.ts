import type { ProductOrder } from "@/types";

/** One recorded return (branch_order_returns) as the reports need it. */
export interface BranchReturnSummary {
  branchId: string;
  orderId: string;
  amount: number;
  recordedAt: string;
}

/** Per-branch sales summary computed from the orders a user may see (RLS-filtered upstream). */
export interface BranchReport {
  branchId: string;
  totalOrders: number;
  openOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  /** Sum of `total` (falls back to subtotal) of completed orders — before returns. */
  completedRevenue: number;
  /** Number of recorded returns in the period. */
  returnsCount: number;
  /** Sum of recorded return amounts in the period. */
  returnsAmount: number;
  /** completedRevenue − returnsAmount (never below 0). */
  netSales: number;
  /** netSales ÷ completedOrders (0 when there are none). */
  averageOrder: number;
  /** Orders created in the last 30 days (any status). */
  last30Days: number;
  /** Best-selling products of completed orders in the period, by quantity. */
  topProducts: { name: string; quantity: number }[];
  currency: string;
}

const OPEN: ProductOrder["status"][] = ["pending", "confirmed", "preparing", "ready", "out_for_delivery"];
const round2 = (n: number) => Math.round(n * 100) / 100;

export type ReportOrder = Pick<ProductOrder, "status" | "total" | "subtotal" | "createdAt"> & { items?: { productName: string; quantity: number }[] };

/** Period filter for the reports: "7" | "30" | "90" days, or "all". */
export type ReportRange = "7" | "30" | "90" | "all";
export function parseReportRange(v: string | undefined): ReportRange {
  return v === "7" || v === "30" || v === "90" ? v : "all";
}
export function rangeStart(range: ReportRange, now = Date.now()): number | null {
  return range === "all" ? null : now - Number(range) * 24 * 60 * 60 * 1000;
}

/**
 * Orders are counted in the period they were placed; returns in the period
 * they were recorded (a return is its own event — the order stays completed).
 * Net sales = completed sales − returns.
 */
export function buildBranchReport(
  branchId: string,
  orders: ReportOrder[],
  now = Date.now(),
  returns: BranchReturnSummary[] = [],
  range: ReportRange = "all"
): BranchReport {
  const from = rangeStart(range, now);
  const inRange = (iso: string) => from === null || new Date(iso).getTime() >= from;
  const periodOrders = orders.filter((o) => inRange(o.createdAt));
  const periodReturns = returns.filter((r) => r.branchId === branchId && inRange(r.recordedAt));
  const monthAgo = now - 30 * 24 * 60 * 60 * 1000;

  const completed = periodOrders.filter((o) => o.status === "completed");
  const completedRevenue = round2(completed.reduce((s, o) => s + Number(o.total ?? o.subtotal ?? 0), 0));
  const returnsAmount = round2(periodReturns.reduce((s, r) => s + Number(r.amount || 0), 0));
  const netSales = Math.max(0, round2(completedRevenue - returnsAmount));

  const qty = new Map<string, number>();
  for (const o of completed) for (const it of o.items ?? []) qty.set(it.productName, (qty.get(it.productName) ?? 0) + Number(it.quantity || 0));
  const topProducts = [...qty.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([name, quantity]) => ({ name, quantity }));

  return {
    branchId,
    totalOrders: periodOrders.length,
    openOrders: periodOrders.filter((o) => OPEN.includes(o.status)).length,
    completedOrders: completed.length,
    cancelledOrders: periodOrders.filter((o) => o.status === "cancelled").length,
    completedRevenue,
    returnsCount: periodReturns.length,
    returnsAmount,
    netSales,
    averageOrder: completed.length ? round2(netSales / completed.length) : 0,
    last30Days: orders.filter((o) => new Date(o.createdAt).getTime() >= monthAgo).length,
    topProducts,
    currency: "USD",
  };
}
