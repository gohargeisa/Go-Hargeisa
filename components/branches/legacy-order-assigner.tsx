"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { assignLegacyOrder, getLegacyOrderAssignment, type AssignLegacyFailure } from "@/lib/actions/branches";
import { branchConsoleText } from "@/lib/i18n/branch-console-messages";
import { recheckBlocked, runVerifiedOperation, type OperationDeps, type OperationPhase } from "@/lib/orders/pending-operation";
import { announceAssignment } from "@/components/branches/assign-flash";

type Key = Parameters<typeof branchConsoleText>[0];

/** Every refusal code → its translated message (EN/AR/SO in branch-console-messages.ts). */
const ASSIGN_ERROR_KEY: Record<AssignLegacyFailure, Key> = {
  invalid: "assignErrFailed",
  reason_required: "assignErrReasonRequired",
  not_authorized: "assignErrNotAuthorized",
  not_found: "assignErrNotFound",
  already_assigned: "assignErrAlreadyAssigned",
  wrong_branch: "assignErrWrongBranch",
  unavailable: "assignErrUnavailable",
  unconfirmed: "assignChecking",
  failed: "assignErrFailed",
};

/** Keeps an LTR reference / a branch name in its own direction inside an Arabic sentence. */
const isolate = (text: string) => `\u2068${text}\u2069`;

/**
 * Assign one unassigned earlier order to a branch, with a required reason (audited in the database).
 * Outcome rules (lib/orders/pending-operation.ts, unit-tested): one request at a time; an UNKNOWN
 * outcome (no answer in time / the call failing in the browser) is verified before anything is said;
 * if it still cannot be verified the form stays locked until "Check again" gives a definite answer,
 * so an assignment that may already have gone through is never sent twice.
 */
export function LegacyOrderAssigner({
  orderId,
  reference,
  branches,
  locale,
  readOnly = false,
  revalidate,
}: {
  orderId: string;
  reference: string;
  branches: { id: string; name: string }[];
  locale: string;
  readOnly?: boolean;
  revalidate: string;
}) {
  const m = (k: Key, v?: Record<string, string | number>) => branchConsoleText(k, locale, v);
  const router = useRouter();
  const [branchId, setBranchId] = useState("");
  const [reason, setReason] = useState("");
  const [phase, setPhase] = useState<OperationPhase | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const inflight = useRef(new Set<string>());
  const blocked = useRef(new Set<string>());
  /** The branch of the attempt being settled (verification must check THAT branch). */
  const attempted = useRef("");

  const busy = phase === "sending" || phase === "verifying";
  const isBlocked = phase === "blocked";

  function deps(target: string): OperationDeps {
    return {
      inflight: inflight.current,
      blocked: blocked.current,
      send: async () => {
        const r = await assignLegacyOrder(orderId, target, reason, [revalidate]);
        if (r.ok) return { outcome: "done" };
        if (r.code === "unconfirmed") return { outcome: "unknown" };
        return { outcome: "refused", code: r.code };
      },
      verify: () => getLegacyOrderAssignment(orderId, target),
      onPhase: (p, detail) => {
        setPhase(p);
        if (p === "sending") setMessage(null);
        else if (p === "verifying") setMessage({ tone: "info", text: m("assignChecking") });
        else if (p === "blocked") setMessage({ tone: "error", text: m("assignBlocked") });
        else if (p === "not_done") setMessage({ tone: "error", text: m("assignErrUnavailable") });
        else if (p === "refused") setMessage({ tone: "error", text: m(ASSIGN_ERROR_KEY[(detail?.code as AssignLegacyFailure) ?? "failed"] ?? "assignErrFailed") });
        else if (p === "done") {
          setMessage(null);
          const branchName = branches.find((b) => b.id === target)?.name ?? "";
          // Shown by the page-level <AssignFlash/>: this form disappears with the order after the refresh.
          announceAssignment(m("assignSavedDetail", { reference: isolate(reference), branch: isolate(branchName) }));
          router.refresh();
        }
      },
    };
  }

  return (
    <form
      className="mt-3 flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy || isBlocked || readOnly || !branchId || !reason.trim()) return;
        attempted.current = branchId;
        void runVerifiedOperation(orderId, deps(branchId));
      }}
    >
      <label className="flex items-center gap-1.5 text-xs font-semibold">
        {m("assignTo")}
        <select required value={branchId} disabled={readOnly || busy || isBlocked} onChange={(e) => setBranchId(e.target.value)} className="h-9 rounded-xl border border-ink/12 bg-transparent px-2 text-sm dark:border-white/15">
          <option value="" disabled>
            —
          </option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </label>
      <input
        required
        value={reason}
        disabled={readOnly || busy || isBlocked}
        onChange={(e) => setReason(e.target.value)}
        placeholder={m("reason")}
        className="h-9 min-w-[200px] flex-1 rounded-xl border border-ink/12 bg-transparent px-3 text-sm dark:border-white/15"
      />
      <button type="submit" disabled={readOnly || busy || isBlocked || !branchId || !reason.trim()} className="h-9 rounded-full bg-primary px-4 text-xs font-bold text-white disabled:opacity-50" aria-busy={busy}>
        {busy ? <Loader2 size={14} className="animate-spin" /> : m("assign")}
      </button>
      {isBlocked && (
        <button
          type="button"
          onClick={() => void recheckBlocked(orderId, deps(attempted.current))}
          className="h-9 rounded-full border border-primary/40 px-4 text-xs font-bold text-primary"
          data-testid="assign-check-again"
        >
          {m("checkAgain")}
        </button>
      )}
      {message && (
        <p className={`w-full text-sm ${message.tone === "error" ? "text-red-600" : "text-ink/70 dark:text-sand/70"}`} role={message.tone === "error" ? "alert" : "status"}>
          {message.text}
        </p>
      )}
    </form>
  );
}
