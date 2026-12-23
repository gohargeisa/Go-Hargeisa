"use client";

import { useCallback, useRef, useState } from "react";
import { recheckBlocked, runVerifiedOperation, type OperationDeps } from "@/lib/orders/pending-operation";
import type { OrderDeleteResult } from "@/lib/utils/order-status-error";

/**
 * Deleting an order from the order screens (/admin/product-orders, /business/orders).
 * Rules (lib/orders/pending-operation.ts, unit-tested):
 *  - one delete per order at a time; a second click is ignored;
 *  - UNKNOWN outcome ("unconfirmed" from the server, or the call failing in the browser) → the real
 *    state is checked first (getProductOrderDeletion): gone → "deleted"; still there → "not deleted,
 *    you may try again"; still unknown → the order is BLOCKED (button becomes "Check again") so a
 *    delete that may already have gone through is never sent twice.
 */
export function useVerifiedDelete(options: {
  send: (orderId: string) => Promise<OrderDeleteResult>;
  verify: (orderId: string) => Promise<"done" | "not_done" | "unknown">;
  /** Translated texts. `refused` receives the server result (its code decides the message). */
  messages: { deleted: string; notDone: string; blocked: string; refused: (result: OrderDeleteResult) => string };
  notify: (type: "success" | "error", text: string) => void;
  refresh: () => void;
  onDeleted?: (orderId: string) => void;
}) {
  const latest = useRef(options);
  latest.current = options;
  const inflight = useRef(new Set<string>());
  const blocked = useRef(new Set<string>());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [blockedIds, setBlockedIds] = useState<ReadonlySet<string>>(new Set());

  const deps = useCallback((orderId: string): OperationDeps => {
    let refusal: OrderDeleteResult | undefined;
    return {
      inflight: inflight.current,
      blocked: blocked.current,
      send: async () => {
        const r = await latest.current.send(orderId);
        if (r.ok) return { outcome: "done" };
        if (r.code === "unconfirmed") return { outcome: "unknown" };
        refusal = r;
        return { outcome: "refused", code: r.code };
      },
      verify: () => latest.current.verify(orderId),
      onPhase: (phase) => {
        const o = latest.current;
        if (phase === "sending" || phase === "verifying") return;
        setBusyId(null);
        setBlockedIds(new Set(blocked.current));
        if (phase === "done") {
          o.notify("success", o.messages.deleted);
          o.onDeleted?.(orderId);
          o.refresh();
        } else if (phase === "not_done") {
          o.notify("error", o.messages.notDone);
          o.refresh();
        } else if (phase === "refused") {
          o.notify("error", refusal ? o.messages.refused(refusal) : o.messages.notDone);
          o.refresh();
        } else if (phase === "blocked") {
          o.notify("error", o.messages.blocked); // no refresh: the list must not suggest a state we could not confirm
        }
      },
    };
  }, []);

  const remove = useCallback(
    (orderId: string) => {
      if (inflight.current.size > 0 || blocked.current.has(orderId)) return Promise.resolve("ignored" as const);
      setBusyId(orderId);
      return runVerifiedOperation(orderId, deps(orderId));
    },
    [deps]
  );

  const recheck = useCallback(
    (orderId: string) => {
      if (!blocked.current.has(orderId) || inflight.current.has(orderId)) return Promise.resolve("ignored" as const);
      setBusyId(orderId);
      return recheckBlocked(orderId, deps(orderId));
    },
    [deps]
  );

  return { busyId, blockedIds, remove, recheck };
}
