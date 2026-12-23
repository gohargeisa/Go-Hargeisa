import type { OrderStatusUpdateResult } from "@/lib/utils/order-status-error";
import type { ProductOrder } from "@/types";

/**
 * The rules behind useOrderStatusChange (lib/hooks/use-order-status-change.ts), kept free of React
 * so they are unit-tested on their own:
 *  - a change for an order that is already being saved, or to the status it already has, is ignored
 *    (no duplicate requests from double clicks / double selects);
 *  - while saving, the screen shows the chosen status ("saving");
 *  - success only when the server CONFIRMED it (result.ok) → "saved" until fresh server data arrives;
 *  - any failure (refused, 0 rows, timeout, the call itself throwing) → the entry is removed, so the
 *    previous status shows again, and onResult gets the result for a translated message;
 *  - the page data is refreshed in every case, so the list ends up showing what is really stored.
 */
export type OrderStatus = ProductOrder["status"];
export type OrderStatusEntry = { status: OrderStatus; phase: "saving" | "saved" };
export type OrderStatusEntries = Record<string, OrderStatusEntry>;

export interface StatusChangeDeps {
  inflight: Set<string>;
  setEntry: (orderId: string, entry: OrderStatusEntry | null) => void;
  send: (orderId: string, status: OrderStatus) => Promise<OrderStatusUpdateResult>;
  /** `undefined` = the call failed in the browser (network / timeout): outcome unknown. */
  onResult: (result: OrderStatusUpdateResult | undefined) => void;
  refresh: () => void;
  /** Backstop removal of a "saved" entry if fresh data never arrives. */
  scheduleRetire?: (orderId: string, status: OrderStatus) => void;
}

export async function runOrderStatusChange(
  order: { id: string; status: OrderStatus },
  status: OrderStatus,
  deps: StatusChangeDeps,
): Promise<"ignored" | "saved" | "failed"> {
  if (status === order.status || deps.inflight.has(order.id)) return "ignored";
  deps.inflight.add(order.id);
  deps.setEntry(order.id, { status, phase: "saving" });

  let result: OrderStatusUpdateResult | undefined;
  try {
    result = await deps.send(order.id, status);
  } catch {
    result = undefined;
  } finally {
    deps.inflight.delete(order.id);
  }

  const saved = result?.ok === true;
  deps.setEntry(order.id, saved ? { status, phase: "saved" } : null);
  if (saved) deps.scheduleRetire?.(order.id, status);
  deps.onResult(result);
  deps.refresh();
  return saved ? "saved" : "failed";
}

/** Fresh server data arrived: "saved" entries are no longer needed (the data now carries the status). */
export function retireSavedEntries(prev: OrderStatusEntries): OrderStatusEntries {
  const next = Object.fromEntries(Object.entries(prev).filter(([, e]) => e.phase === "saving"));
  return Object.keys(next).length === Object.keys(prev).length ? prev : next;
}

/** What the screen shows: the status being saved / just saved, else the stored one. */
export function shownStatus(entries: OrderStatusEntries, order: { id: string; status: OrderStatus }): OrderStatus {
  return entries[order.id]?.status ?? order.status;
}
