/**
 * Screen-side rules for operations whose outcome can be UNKNOWN (assigning an unassigned order,
 * deleting an order). Framework-free so they are unit-tested on their own.
 *
 *  - one operation per record at a time: a second click while one is running is ignored;
 *  - "unknown" (timeout after the request was sent, the call itself failing in the browser) is never
 *    reported as success or as failure: the real state is VERIFIED first;
 *  - verified done → done; verified not done → the person may try again;
 *  - still unknown → the record is BLOCKED: no retry until a later verification says what happened
 *    (no duplicate assignment / delete on top of one that may have gone through).
 */
export type SendOutcome = { outcome: "done" } | { outcome: "refused"; code: string } | { outcome: "unknown" };
export type VerifyOutcome = "done" | "not_done" | "unknown";
export type OperationPhase = "sending" | "verifying" | "done" | "refused" | "not_done" | "blocked";
export type OperationResult = "ignored" | "done" | "refused" | "not_done" | "blocked";

export interface OperationDeps {
  inflight: Set<string>;
  blocked: Set<string>;
  send: () => Promise<SendOutcome>;
  verify: () => Promise<VerifyOutcome>;
  onPhase?: (phase: OperationPhase, detail?: { code?: string }) => void;
}

export async function runVerifiedOperation(key: string, deps: OperationDeps): Promise<OperationResult> {
  if (deps.inflight.has(key) || deps.blocked.has(key)) return "ignored";
  deps.inflight.add(key);
  try {
    deps.onPhase?.("sending");
    let sent: SendOutcome;
    try {
      sent = await deps.send();
    } catch {
      sent = { outcome: "unknown" }; // the call itself failed in the browser: the server may have done it
    }
    if (sent.outcome === "done") {
      deps.onPhase?.("done");
      return "done";
    }
    if (sent.outcome === "refused") {
      deps.onPhase?.("refused", { code: sent.code });
      return "refused";
    }
    return await settleUnknown(key, deps);
  } finally {
    deps.inflight.delete(key);
  }
}

/** Re-check a BLOCKED record (e.g. a "Check again" button). Only a definite answer unblocks it. */
export async function recheckBlocked(key: string, deps: OperationDeps): Promise<OperationResult> {
  if (!deps.blocked.has(key) || deps.inflight.has(key)) return "ignored";
  deps.inflight.add(key);
  try {
    deps.blocked.delete(key);
    return await settleUnknown(key, deps);
  } finally {
    deps.inflight.delete(key);
  }
}

async function settleUnknown(key: string, deps: OperationDeps): Promise<OperationResult> {
  deps.onPhase?.("verifying");
  let verified: VerifyOutcome;
  try {
    verified = await deps.verify();
  } catch {
    verified = "unknown";
  }
  if (verified === "done") {
    deps.onPhase?.("done");
    return "done";
  }
  if (verified === "not_done") {
    deps.onPhase?.("not_done");
    return "not_done";
  }
  deps.blocked.add(key);
  deps.onPhase?.("blocked");
  return "blocked";
}
