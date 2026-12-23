"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { decideReturnRestock } from "@/lib/actions/branches";
import { branchConsoleText, type BranchConsoleKey } from "@/lib/i18n/branch-console-messages";
import { formatNumber } from "@/lib/i18n/format-number";

/**
 * Stock decision for ONE returned item: back to stock (how many, up to the returned quantity) or not.
 * Never automatic; recorded once with the person's name and the note (decide_return_restock()).
 * Offered only to the platform owner, the brand's central supervisor and this branch's manager — the
 * database refuses anyone else.
 */
export function ReturnRestockDecision({
  branchId,
  returnItemId,
  returnedQuantity,
  locale,
  readOnly = false,
  revalidate,
}: {
  branchId: string;
  returnItemId: string;
  returnedQuantity: number;
  locale: string;
  readOnly?: boolean;
  revalidate: string;
}) {
  const m = (k: BranchConsoleKey, v?: Record<string, string | number>) => branchConsoleText(k, locale, v);
  const router = useRouter();
  const [qty, setQty] = useState(String(returnedQuantity));
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [, startTransition] = useTransition();

  async function decide(restock: boolean) {
    setError(null);
    let quantity: number | null = null;
    if (restock) {
      const t = qty.trim();
      if (!/^\d{1,4}$/.test(t) || Number(t) < 1 || Number(t) > returnedQuantity) {
        setError(m("restockErrQuantity"));
        return;
      }
      quantity = Number(t);
    }
    setBusy(true);
    const r = await decideReturnRestock(branchId, returnItemId, restock, quantity, note, [revalidate]);
    setBusy(false);
    if (!r.ok) {
      setError(m(r.error));
      return;
    }
    startTransition(() => router.refresh());
  }

  return (
    <div className="mt-2 rounded-lg border border-dashed border-ink/15 p-2.5 dark:border-white/15" data-testid="restock-decision" data-return-item={returnItemId}>
      <p className="text-xs font-semibold">{m("restockTitle")}</p>
      <p className="mt-0.5 text-[11px] text-ink/55 dark:text-sand/55">{m("restockHint")}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink/65 dark:text-sand/65">
          {m("restockQuantity")}
          <input
            type="text"
            inputMode="numeric"
            dir="ltr"
            value={qty}
            disabled={readOnly || busy}
            onChange={(e) => setQty(e.target.value)}
            className="h-8 w-14 rounded-lg border border-ink/15 bg-white px-2 text-sm tabular-nums dark:border-white/15 dark:bg-white/5"
            aria-describedby={`restock-max-${returnItemId}`}
          />
          <span id={`restock-max-${returnItemId}`} className="text-ink/45 dark:text-sand/45">
            / <bdi dir="ltr">{formatNumber(returnedQuantity, locale)}</bdi>
          </span>
        </label>
        <input
          type="text"
          value={note}
          maxLength={500}
          disabled={readOnly || busy}
          onChange={(e) => setNote(e.target.value)}
          placeholder={m("stockNote")}
          aria-label={m("stockNote")}
          className="h-8 min-w-[10rem] flex-1 rounded-lg border border-ink/15 bg-white px-2 text-xs dark:border-white/15 dark:bg-white/5"
        />
        <button
          type="button"
          disabled={readOnly || busy}
          onClick={() => void decide(true)}
          className="h-8 rounded-full bg-primary px-3 text-[11px] font-semibold text-white disabled:opacity-60"
          data-testid="restock-yes"
        >
          {m("restockYes")}
        </button>
        <button
          type="button"
          disabled={readOnly || busy}
          onClick={() => void decide(false)}
          className="h-8 rounded-full border border-ink/20 px-3 text-[11px] font-semibold disabled:opacity-60 dark:border-white/20"
          data-testid="restock-no"
        >
          {m("restockNo")}
        </button>
        {busy && <Loader2 size={14} className="animate-spin text-primary" aria-hidden="true" />}
      </div>
      {error && (
        <p className="mt-1.5 text-[11px] font-semibold text-red-600" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
