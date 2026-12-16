"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { assignLegacyOrder } from "@/lib/actions/branches";
import { branchConsoleText } from "@/lib/i18n/branch-console-messages";

/** Assign one unassigned earlier order to a branch, with a required reason (audited in the database). */
export function LegacyOrderAssigner({
  orderId,
  branches,
  locale,
  readOnly = false,
  revalidate,
}: {
  orderId: string;
  branches: { id: string; name: string }[];
  locale: string;
  readOnly?: boolean;
  revalidate: string;
}) {
  const m = (k: Parameters<typeof branchConsoleText>[0]) => branchConsoleText(k, locale);
  const router = useRouter();
  const [branchId, setBranchId] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="mt-3 flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        startTransition(async () => {
          const r = await assignLegacyOrder(orderId, branchId, reason, [revalidate]);
          if (!r.ok) setError(r.error);
          else router.refresh();
        });
      }}
    >
      <label className="flex items-center gap-1.5 text-xs font-semibold">
        {m("assignTo")}
        <select required value={branchId} disabled={readOnly || pending} onChange={(e) => setBranchId(e.target.value)} className="h-9 rounded-xl border border-ink/12 bg-transparent px-2 text-sm dark:border-white/15">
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
        disabled={readOnly || pending}
        onChange={(e) => setReason(e.target.value)}
        placeholder={m("reason")}
        className="h-9 min-w-[200px] flex-1 rounded-xl border border-ink/12 bg-transparent px-3 text-sm dark:border-white/15"
      />
      <button type="submit" disabled={readOnly || pending || !branchId || !reason.trim()} className="h-9 rounded-full bg-primary px-4 text-xs font-bold text-white disabled:opacity-50">
        {pending ? <Loader2 size={14} className="animate-spin" /> : m("assign")}
      </button>
      {error && <p className="w-full text-sm text-red-600" role="alert">{error}</p>}
    </form>
  );
}
