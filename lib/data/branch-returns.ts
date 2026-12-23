import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getOrdersForBranches, getReturnsForBranches } from "@/lib/data/branch-console";
import { getBranchPeopleNames } from "@/lib/data/profile-names";
import type { PartnerBranch } from "@/lib/branches/types";
import type { ReturnableLine } from "@/lib/branches/returns";
import type { ProductOrderStatus } from "@/types";

/** A completed order as the returns search lists it. */
export interface ReturnOrderSummary {
  id: string;
  reference: string;
  branchId: string;
  customerName: string;
  createdAt: string;
  total: number;
  returnedAmount: number;
  returnsCount: number;
}

export interface ReturnRecordView {
  id: string;
  amount: number;
  reason: string;
  recordedAt: string;
  recordedByName: string;
  items: {
    /** branch_order_return_items.id (absent in local preview samples). */
    returnItemId?: string;
    productName: string;
    variantName?: string;
    quantity: number;
    unitValue: number;
    /** The stock decision for this returned item, null = not decided yet. */
    decision?: ReturnStockDecisionView | null;
  }[];
}

/** Back to stock or not — recorded once per returned item (20261224000001). */
export interface ReturnStockDecisionView {
  restocked: boolean;
  quantity: number;
  byName: string;
  at: string;
  note: string | null;
}

export interface StatusAuditView {
  previousStatus: string;
  newStatus: string;
  changedAt: string;
  changedByName: string;
}

export interface ReturnOrderDetail {
  id: string;
  reference: string;
  branchId: string;
  status: ProductOrderStatus;
  customerName: string;
  createdAt: string;
  total: number;
  lines: (ReturnableLine & { unitPrice: number })[];
  returns: ReturnRecordView[];
  audit: StatusAuditView[];
  returnedAmount: number;
  /** "supported" = stock decisions can be shown/recorded; "unavailable" = the stock migration is not applied here; "failed" = could not be read. */
  stockDecisions?: "supported" | "unavailable" | "failed";
}

const num = (v: unknown) => Number(v ?? 0) || 0;

/** Completed orders of these branches (optionally searched), with what was already returned. RLS-bound. */
export async function getCompletedOrdersForReturns(branchIds: string[], search?: string): Promise<ReturnOrderSummary[]> {
  if (branchIds.length === 0) return [];
  const [orders, returns] = await Promise.all([getOrdersForBranches(branchIds, { status: "completed", search }, 200), getReturnsForBranches(branchIds)]);
  const byOrder = new Map<string, { amount: number; count: number }>();
  for (const r of returns) {
    const cur = byOrder.get(r.orderId) ?? { amount: 0, count: 0 };
    byOrder.set(r.orderId, { amount: cur.amount + r.amount, count: cur.count + 1 });
  }
  return orders
    .filter((o) => !!o.branchId)
    .map((o) => ({
      id: o.id,
      reference: o.orderReference,
      branchId: o.branchId as string,
      customerName: o.customerName,
      createdAt: o.createdAt,
      total: num(o.total ?? o.subtotal),
      returnedAmount: Math.round((byOrder.get(o.id)?.amount ?? 0) * 100) / 100,
      returnsCount: byOrder.get(o.id)?.count ?? 0,
    }));
}

/**
 * One order with everything the returns screen needs: its lines with what is
 * still returnable, its earlier returns (permanent), and its status-correction
 * audit. Returns null unless the order belongs to one of `allowedBranchIds`
 * (the caller's own scope) — and RLS hides it anyway from anyone else.
 */
export async function getReturnOrderDetail(orderId: string, allowedBranchIds: string[]): Promise<ReturnOrderDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return null;
  const supabase = await createClient();
  const { data: order } = await supabase
    .from("product_orders")
    .select("id, order_reference, branch_id, listing_type, listing_id, status, customer_name, created_at, total, subtotal, order_items(id, product_name, variant_name, quantity, unit_price, line_total)")
    .eq("id", orderId)
    .maybeSingle();
  const o = order as unknown as {
    id: string; order_reference: string; branch_id: string | null; listing_type: string; listing_id: string; status: ProductOrderStatus; customer_name: string; created_at: string; total: number | null; subtotal: number;
    order_items: { id: string; product_name: string; variant_name: string | null; quantity: number; unit_price: number; line_total: number }[];
  } | null;
  if (!o || !o.branch_id || !allowedBranchIds.includes(o.branch_id)) return null;

  const [{ data: retRows }, { data: auditRows }] = await Promise.all([
    supabase
      .from("branch_order_returns" as never)
      .select("id, amount, reason, recorded_at, recorded_by, branch_order_return_items(id, order_item_id, quantity, unit_value, product_name, variant_name)")
      .eq("order_id", orderId)
      .order("recorded_at", { ascending: true }),
    supabase.from("branch_order_status_audit" as never).select("previous_status, new_status, changed_at, changed_by").eq("order_id", orderId).order("changed_at", { ascending: true }),
  ]);
  type RetRow = { id: string; amount: number; reason: string; recorded_at: string; recorded_by: string; branch_order_return_items: { id: string; order_item_id: string; quantity: number; unit_value: number; product_name: string; variant_name: string | null }[] };
  type AuditRow = { previous_status: string; new_status: string; changed_at: string; changed_by: string | null };
  const rets = ((retRows ?? []) as unknown as RetRow[]);
  const audits = ((auditRows ?? []) as unknown as AuditRow[]);
  // Stock decisions per returned item (20261224000001). The table may not exist yet where the stock
  // migration is not applied: then decisions are simply not offered ("unavailable").
  const returnItemIds = rets.flatMap((r) => (r.branch_order_return_items ?? []).map((it) => it.id));
  type DecisionRow = { return_item_id: string; reason: "return_restocked" | "return_not_restocked"; delta: number; actor: string | null; created_at: string; note: string | null };
  let decisions: DecisionRow[] = [];
  let stockDecisions: "supported" | "unavailable" | "failed" = "supported";
  const probe = await supabase
    .from("branch_stock_movements" as never)
    .select("return_item_id, reason, delta, actor, created_at, note")
    .in("return_item_id", returnItemIds.length ? returnItemIds : ["00000000-0000-0000-0000-000000000000"])
    .in("reason", ["return_restocked", "return_not_restocked"]);
  if (probe.error) stockDecisions = probe.error.code === "42P01" || probe.error.code === "PGRST205" ? "unavailable" : "failed";
  else decisions = (probe.data ?? []) as unknown as DecisionRow[];
  const decisionByItem = new Map(decisions.map((d) => [d.return_item_id, d]));

  const people = [...new Set([...rets.map((r) => r.recorded_by), ...audits.map((a) => a.changed_by).filter((x): x is string => !!x), ...decisions.map((d) => d.actor).filter((x): x is string => !!x)])];
  // Names via branch_people_names() (security review H4): checked in the
  // database for THIS branch; only people who acted on this branch resolve.
  const nameOf = await getBranchPeopleNames(supabase, { listingType: o.listing_type, listingId: o.listing_id, branchId: o.branch_id }, people);

  const returnedQty = new Map<string, number>();
  for (const r of rets) for (const it of r.branch_order_return_items ?? []) returnedQty.set(it.order_item_id, (returnedQty.get(it.order_item_id) ?? 0) + it.quantity);
  const returnedAmount = Math.round(rets.reduce((s, r) => s + num(r.amount), 0) * 100) / 100;

  return {
    id: o.id,
    reference: o.order_reference,
    branchId: o.branch_id,
    status: o.status,
    customerName: o.customer_name,
    createdAt: o.created_at,
    total: num(o.total ?? o.subtotal),
    lines: (o.order_items ?? []).map((it) => ({
      orderItemId: it.id,
      productName: it.product_name,
      variantName: it.variant_name ?? undefined,
      quantity: it.quantity,
      unitPrice: num(it.unit_price),
      lineTotal: num(it.line_total),
      returnedQuantity: returnedQty.get(it.id) ?? 0,
    })),
    returns: rets.map((r) => ({
      id: r.id,
      amount: num(r.amount),
      reason: r.reason,
      recordedAt: r.recorded_at,
      recordedByName: nameOf.get(r.recorded_by) ?? "—",
      items: (r.branch_order_return_items ?? []).map((it) => {
        const d = decisionByItem.get(it.id);
        return {
          returnItemId: it.id,
          productName: it.product_name,
          variantName: it.variant_name ?? undefined,
          quantity: it.quantity,
          unitValue: num(it.unit_value),
          decision: d ? { restocked: d.reason === "return_restocked", quantity: d.delta, byName: d.actor ? nameOf.get(d.actor) ?? "—" : "—", at: d.created_at, note: d.note } : null,
        };
      }),
    })),
    audit: audits.map((a) => ({ previousStatus: a.previous_status, newStatus: a.new_status, changedAt: a.changed_at, changedByName: a.changed_by ? nameOf.get(a.changed_by) ?? "—" : "—" })),
    returnedAmount,
    stockDecisions,
  };
}

// ---------------------------------------------------------------------------
// LOCAL PREVIEW ONLY (no database; dev + preview flags; opt-in with ?sample=1):
// a SYNTHETIC sample so the returns screen can be exercised visually. Generic
// names, clearly labelled on screen, Hargeisa only (nothing for Muqdisho), and
// never written anywhere. Not real orders, customers or sales.
// ---------------------------------------------------------------------------
export const PREVIEW_SAMPLE_ORDER_IDS = ["00000000-0000-4000-8000-00000000a001", "00000000-0000-4000-8000-00000000a002"] as const;

export function previewReturnSamples(branches: PartnerBranch[]): ReturnOrderDetail[] {
  const h = branches.find((b) => b.slug === "hargeisa");
  if (!h) return [];
  return [
    {
      id: PREVIEW_SAMPLE_ORDER_IDS[0],
      reference: "SAMPLE-0001",
      branchId: h.id,
      status: "completed",
      customerName: "Sample customer A",
      createdAt: "2026-11-20T10:15:00Z",
      total: 45.5,
      lines: [
        { orderItemId: "00000000-0000-4000-8000-0000000b0001", productName: "Sample product A", variantName: "Sample shade 1", quantity: 3, unitPrice: 12.5, lineTotal: 37.5, returnedQuantity: 1 },
        { orderItemId: "00000000-0000-4000-8000-0000000b0002", productName: "Sample product B", quantity: 1, unitPrice: 8, lineTotal: 8, returnedQuantity: 0 },
      ],
      returns: [
        {
          id: "00000000-0000-4000-8000-0000000c0001",
          amount: 12.5,
          reason: "Sample: damaged packaging",
          recordedAt: "2026-11-22T09:00:00Z",
          recordedByName: "Sample supervisor",
          items: [{ productName: "Sample product A", variantName: "Sample shade 1", quantity: 1, unitValue: 12.5 }],
        },
      ],
      audit: [],
      returnedAmount: 12.5,
    },
    {
      id: PREVIEW_SAMPLE_ORDER_IDS[1],
      reference: "SAMPLE-0002",
      branchId: h.id,
      status: "completed",
      customerName: "Sample customer B",
      createdAt: "2026-11-25T14:40:00Z",
      total: 20,
      lines: [{ orderItemId: "00000000-0000-4000-8000-0000000b0003", productName: "Sample product C", quantity: 2, unitPrice: 10, lineTotal: 20, returnedQuantity: 0 }],
      returns: [],
      audit: [],
      returnedAmount: 0,
    },
  ];
}

export function previewSampleSummary(d: ReturnOrderDetail): ReturnOrderSummary {
  return { id: d.id, reference: d.reference, branchId: d.branchId, customerName: d.customerName, createdAt: d.createdAt, total: d.total, returnedAmount: d.returnedAmount, returnsCount: d.returns.length };
}
