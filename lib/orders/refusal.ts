import { classifyOrderUpdateError, type OrderStatusFailureCode } from "@/lib/utils/order-status-error";
import type { SupabaseLikeError } from "@/lib/utils/supabase-errors";

/**
 * WHY did the database refuse an order status change (SQLSTATE 42501)?
 *
 * Primary answer — from FACTS, not from the error text: the same database functions the guard
 * (guard_product_order_update, 20261204000001) uses, both executable by signed-in users:
 *   branch_order_has_returns(order)          → "has_returns"
 *   caller is a branch manager + order completed → "manager_completed_locked"
 *   caller is branch staff + branch_order_forward_ok(from, to, fulfillment) = false → "staff_forward_only"
 * Rewording a RAISE message in a future migration therefore cannot change what people are told.
 *
 * Fallback — only if those reads fail or explain nothing: the message text
 * (classifyOrderUpdateError, pinned to the migration by a test), then the generic "not_authorized".
 */
export type BranchRoleForRefusal = "platform_owner" | "supervisor" | "branch_manager" | "branch_staff" | "business_owner" | null;

type RpcClient = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: SupabaseLikeError | null }>;
  from: (table: string) => {
    select: (cols: string) => { eq: (c: string, v: string) => { maybeSingle: () => PromiseLike<{ data: unknown; error: SupabaseLikeError | null }> } };
  };
};

/** The pure decision, given the facts (unit-tested). `null` = the facts do not explain it. */
export function refusalFromFacts(facts: {
  hasReturns: boolean | null;
  role: BranchRoleForRefusal;
  currentStatus: string | null;
  forwardOk: boolean | null;
}): OrderStatusFailureCode | null {
  if (facts.hasReturns === true) return "has_returns";
  if (facts.role === "branch_manager" && facts.currentStatus === "completed") return "manager_completed_locked";
  if (facts.role === "branch_staff" && facts.forwardOk === false) return "staff_forward_only";
  return null;
}

export async function explainOrderRefusal(
  supabase: RpcClient,
  orderId: string,
  targetStatus: string,
  role: BranchRoleForRefusal,
  error: SupabaseLikeError,
  httpStatus?: number | null,
): Promise<OrderStatusFailureCode> {
  const byText = classifyOrderUpdateError(error, httpStatus);
  if (error.code !== "42501") return byText; // not a refusal (network, constraint…): text/status rules apply
  try {
    const [returns, row] = await Promise.all([
      supabase.rpc("branch_order_has_returns", { p_order_id: orderId }),
      supabase.from("product_orders").select("status, fulfillment_type").eq("id", orderId).maybeSingle(),
    ]);
    const order = (row.error ? null : row.data) as { status: string; fulfillment_type: string | null } | null;
    let forwardOk: boolean | null = null;
    if (role === "branch_staff" && order) {
      const fw = await supabase.rpc("branch_order_forward_ok", { p_from: order.status, p_to: targetStatus, p_fulfillment: order.fulfillment_type });
      forwardOk = fw.error ? null : fw.data === true;
    }
    const fromFacts = refusalFromFacts({
      hasReturns: returns.error ? null : returns.data === true,
      role,
      currentStatus: order?.status ?? null,
      forwardOk,
    });
    return fromFacts ?? byText;
  } catch {
    return byText;
  }
}
