/**
 * Results of order status changes (updateProductOrderStatus, updateBranchOrderStatus) and order
 * deletion (deleteProductOrder), and the translated message the order screens show when the change
 * did not happen. Plain module (no server-only imports): used by the actions, the screens and tests.
 *
 * Status change — failure codes:
 *   not_saved                 the request ran but no order changed (0 rows — e.g. the order is not
 *                             visible to this account any more)
 *   not_authorized            this account may not change this order's status
 *   signed_out                the session ended — sign in again
 *   unavailable               the server could not be reached / did not answer in time; the change
 *                             could not be confirmed (the list is refreshed to show the real status)
 *   has_returns               the order has recorded returns; its status is final
 *   staff_forward_only        branch staff may only move an order one step forward
 *   manager_completed_locked  a branch manager may not change a completed order
 *   invalid                   unknown status / malformed request
 *   failed                    anything else the database refused (detail kept for support)
 *
 * Delete — failure codes:
 *   kept_record     the business has branches: its orders are kept as records and cannot be deleted
 *   not_finished    only completed or cancelled orders can be deleted
 *   unavailable     certainly NOT deleted (nothing was sent, or verified still there) — may try again
 *   unconfirmed     the DELETE was sent, no answer, and the state could not be read: outcome UNKNOWN —
 *                   the screen must verify (getProductOrderDeletion) before another attempt
 *   not_saved / not_authorized / signed_out / failed — as above
 *
 * The keys live in the `productOrder` namespace of messages/{en,ar,so}.json.
 */
import { isTransientDbError, type SupabaseLikeError } from "@/lib/utils/supabase-errors";

export type OrderStatusFailureCode =
  | "not_saved"
  | "not_authorized"
  | "signed_out"
  | "unavailable"
  | "has_returns"
  | "staff_forward_only"
  | "manager_completed_locked"
  | "invalid"
  | "failed";

export type OrderStatusUpdateResult = { ok: true } | { ok: false; code: OrderStatusFailureCode; detail?: string };

export type OrderDeleteFailureCode = "kept_record" | "not_finished" | "not_saved" | "not_authorized" | "signed_out" | "unavailable" | "unconfirmed" | "failed";

export type OrderDeleteResult = { ok: true } | { ok: false; code: OrderDeleteFailureCode; detail?: string };

/**
 * The exact texts guard_product_order_update() raises (migration 20261204000001_partner_branches.sql).
 * Pinned by a test against that file, so a reworded database message cannot silently fall through
 * to the generic "not authorized".
 */
export const ORDER_GUARD_TEXTS = {
  has_returns: "This order has recorded returns; its status can no longer change",
  manager_completed_locked: "A completed order cannot be changed by a branch manager; record a return instead",
  staff_forward_only: "Branch staff can only move an order one step forward",
} as const;

/** Maps a failed UPDATE on product_orders to a code the screens can translate. */
export function classifyOrderUpdateError(error: SupabaseLikeError, httpStatus?: number | null): OrderStatusFailureCode {
  if (isTransientDbError(error, httpStatus)) return "unavailable";
  const message = error.message ?? "";
  for (const [code, text] of Object.entries(ORDER_GUARD_TEXTS) as [keyof typeof ORDER_GUARD_TEXTS, string][]) {
    if (message.includes(text)) return code;
  }
  if (error.code === "42501") return "not_authorized";
  return "failed";
}

type StatusKey =
  | "statusUpdateNotSaved"
  | "statusUpdateNotAuthorized"
  | "statusUpdateFailed"
  | "statusUpdateSignedOut"
  | "statusUpdateUnavailable"
  | "statusUpdateHasReturns"
  | "statusUpdateStaffForwardOnly"
  | "statusUpdateManagerCompletedLocked"
  | "statusUpdateInvalid";

type DeleteKey = "deleteKeptRecord" | "deleteNotFinished" | "deleteFailed" | "deleteNotDone" | "deleteChecking";

const STATUS_KEYS: Record<OrderStatusFailureCode, StatusKey> = {
  not_saved: "statusUpdateNotSaved",
  not_authorized: "statusUpdateNotAuthorized",
  signed_out: "statusUpdateSignedOut",
  unavailable: "statusUpdateUnavailable",
  has_returns: "statusUpdateHasReturns",
  staff_forward_only: "statusUpdateStaffForwardOnly",
  manager_completed_locked: "statusUpdateManagerCompletedLocked",
  invalid: "statusUpdateInvalid",
  failed: "statusUpdateFailed",
};

/**
 * `result` undefined = the call itself failed in the browser (network down, request timed out,
 * server error page): we cannot know whether the server saved it, so it is "could not confirm".
 */
export function orderStatusErrorMessage(tp: (key: StatusKey) => string, result: OrderStatusUpdateResult | undefined): string {
  if (!result) return tp("statusUpdateUnavailable");
  if (result.ok) return tp("statusUpdateFailed");
  return tp(STATUS_KEYS[result.code] ?? "statusUpdateFailed");
}

export function orderDeleteErrorMessage(
  tp: (key: StatusKey | DeleteKey) => string,
  result: OrderDeleteResult | undefined,
): string {
  if (!result) return tp("deleteChecking"); // the call failed in the browser: outcome unknown, verify
  if (result.ok) return tp("deleteFailed");
  switch (result.code) {
    case "kept_record":
      return tp("deleteKeptRecord");
    case "not_finished":
      return tp("deleteNotFinished");
    case "not_saved":
    case "failed":
      return tp("deleteFailed");
    case "unavailable":
      return tp("deleteNotDone"); // certainly not deleted: safe to try again
    case "unconfirmed":
      return tp("deleteChecking"); // unknown: the screen verifies before allowing anything else
    default:
      return tp(STATUS_KEYS[result.code]);
  }
}
