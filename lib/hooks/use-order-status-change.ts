"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  retireSavedEntries,
  runOrderStatusChange,
  shownStatus,
  type OrderStatus,
  type OrderStatusEntries,
} from "@/lib/orders/status-change";
import type { OrderStatusUpdateResult } from "@/lib/utils/order-status-error";

/** A "saved" entry normally disappears when the refreshed server data arrives; this is the backstop. */
const SAVED_ENTRY_MAX_MS = 30_000;

/**
 * Status changes on the order screens (/admin/product-orders, /business/orders, branch console).
 * Rules (unit-tested): lib/orders/status-change.ts —
 *  - the chosen status shows immediately with a "saving" state (the old status no longer flashes back
 *    while the server works — that flash is what read as "Completed jumps back to Pending");
 *  - one request per order at a time; success only when the server confirmed the row changed;
 *  - on failure the previous status comes back and `onResult` gets the result for a translated message;
 *  - the page data is refreshed either way.
 */
export function useOrderStatusChange(options: {
  /** Server data, re-delivered by router.refresh(): its arrival retires "saved" entries. */
  orders: readonly { id: string; status: OrderStatus }[];
  send: (orderId: string, status: OrderStatus) => Promise<OrderStatusUpdateResult>;
  onResult: (result: OrderStatusUpdateResult | undefined) => void;
  refresh: () => void;
}) {
  const { orders, send, onResult, refresh } = options;
  const [entries, setEntries] = useState<OrderStatusEntries>({});
  const inflight = useRef(new Set<string>());
  const latest = useRef({ send, onResult, refresh });
  latest.current = { send, onResult, refresh };

  useEffect(() => {
    setEntries(retireSavedEntries);
  }, [orders]);

  const change = useCallback(
    (order: { id: string; status: OrderStatus }, status: OrderStatus) =>
      runOrderStatusChange(order, status, {
        inflight: inflight.current,
        setEntry: (id, entry) =>
          setEntries((prev) => {
            if (entry) return { ...prev, [id]: entry };
            if (!(id in prev)) return prev;
            const next = { ...prev };
            delete next[id];
            return next;
          }),
        send: (id, s) => latest.current.send(id, s),
        onResult: (r) => latest.current.onResult(r),
        refresh: () => latest.current.refresh(),
        scheduleRetire: (id, s) =>
          setTimeout(() => {
            setEntries((prev) => {
              if (prev[id]?.phase !== "saved" || prev[id]?.status !== s) return prev;
              const next = { ...prev };
              delete next[id];
              return next;
            });
          }, SAVED_ENTRY_MAX_MS),
      }),
    []
  );

  return {
    change,
    displayStatus: (order: { id: string; status: OrderStatus }) => shownStatus(entries, order),
    isSaving: (orderId: string) => entries[orderId]?.phase === "saving",
    entries,
  };
}
