"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { correctCompletedOrderStatus } from "@/lib/actions/branches";
import { CORRECTION_TARGETS } from "@/lib/branches/returns";
import { branchConsoleText } from "@/lib/i18n/branch-console-messages";
import type { ProductOrderStatus } from "@/types";

/**
 * Correct the status of a completed order (central supervisor / platform
 * owner, only while the order has no returns). The database enforces the same
 * rule and writes the audit row (who, when, previous → new).
 */
export function StatusCorrection({ orderId, locale, readOnly = false, revalidate }: { orderId: string; locale: string; readOnly?: boolean; revalidate: string }) {
  const m = (k: Parameters<typeof branchConsoleText>[0]) => branchConsoleText(k, locale);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [to, setTo] = useState<ProductOrderStatus | "">("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirming, setConfirming] = useState(false);

  function apply() {
    if (!to) return;
    setMsg(null);
    start(async () => {
      const r = await correctCompletedOrderStatus(orderId, to, [revalidate]);
      setConfirming(false);
      if (r.ok) {
        setMsg({ ok: true, text: m("saved") });
        router.refresh();
      } else setMsg({ ok: false, text: r.error });
    });
  }

  return (
    <div className="space-y-2" data-testid="status-correction">
      <p className="text-sm text-ink/60 dark:text-sand/60">{m("correctionHint")}</p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm font-semibold">
          {m("correctionTo")}{" "}
          <select value={to} onChange={(e) => { setTo(e.target.value as ProductOrderStatus); setConfirming(false); }} disabled={readOnly || pending} className="ms-1 rounded-lg border border-ink/12 px-2.5 py-1.5 text-sm dark:border-white/15 dark:bg-ink" data-correction-select>
            <option value="">—</option>
            {CORRECTION_TARGETS.map((s) => (
              <option key={s} value={s}>{m(`st_${s}`)}</option>
            ))}
          </select>
        </label>
        {!confirming ? (
          <button type="button" disabled={readOnly || !to || pending} onClick={() => setConfirming(true)} className="rounded-full border border-primary/40 px-4 py-1.5 text-sm font-semibold text-primary disabled:opacity-50">
            {m("correctionConfirm")}
          </button>
        ) : (
          <span className="inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1 text-sm text-amber-900">
            {m("st_completed")} → <strong>{to ? m(`st_${to}`) : ""}</strong>
            <button type="button" onClick={apply} disabled={pending} className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs font-bold text-white">
              {pending && <Loader2 size={12} className="animate-spin" />}
              {m("correctionConfirm")}
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="text-xs underline">{m("editReturn")}</button>
          </span>
        )}
      </div>
      {readOnly && <p className="text-xs text-ink/55 dark:text-sand/55">{m("previewNoSave")}</p>}
      {msg && <p className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-600"}`} role="status">{msg.text}</p>}
    </div>
  );
}
