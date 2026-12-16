"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, Minus, Plus } from "lucide-react";
import { recordOrderReturn } from "@/lib/actions/branches";
import { branchConsoleText } from "@/lib/i18n/branch-console-messages";
import { formatCurrency } from "@/lib/i18n/format-currency";
import { formatNumber } from "@/lib/i18n/format-number";
import { lineReturnValue, orderNet, remainingQuantity, returnValue, validateSelection, type ReturnableLine, type ReturnSelection } from "@/lib/branches/returns";

type Line = ReturnableLine & { unitPrice: number };

/**
 * Record a return of one completed order. Quantities are capped at what is
 * left after earlier returns; the amount is calculated (same rounding as the
 * database); a summary is shown before confirming. Permissions are checked
 * again by the server action and by the database — this form only avoids
 * offering what would be refused.
 * readOnly (local preview): everything can be tried up to the summary, but the
 * final confirm button is disabled — nothing can be saved.
 */
export function ReturnForm({
  orderId,
  lines,
  orderTotal,
  returnedSoFar,
  locale,
  currency = "USD",
  readOnly = false,
  revalidate,
}: {
  orderId: string;
  lines: Line[];
  orderTotal: number;
  returnedSoFar: number;
  locale: string;
  currency?: string;
  readOnly?: boolean;
  revalidate: string;
}) {
  const m = (k: Parameters<typeof branchConsoleText>[0]) => branchConsoleText(k, locale);
  const money = (n: number) => formatCurrency(n, locale, currency);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [sel, setSel] = useState<ReturnSelection>({});
  const [reason, setReason] = useState("");
  const [step, setStep] = useState<"edit" | "review" | "done">("edit");
  const [error, setError] = useState<string | null>(null);

  const amount = useMemo(() => returnValue(lines, sel), [lines, sel]);
  const problem = validateSelection(lines, sel);
  const anyLeft = lines.some((l) => remainingQuantity(l) > 0);
  const setQty = (l: Line, q: number) => setSel((s) => ({ ...s, [l.orderItemId]: Math.max(0, Math.min(remainingQuantity(l), Math.floor(q) || 0)) }));

  function review() {
    setError(null);
    if (problem === "empty") return setError(m("errEmpty"));
    if (problem === "too_many") return setError(m("errTooMany"));
    if (problem) return setError(m("errInvalid"));
    if (!reason.trim()) return setError(m("errReason"));
    setStep("review");
  }

  function confirm() {
    setError(null);
    start(async () => {
      const r = await recordOrderReturn(
        orderId,
        Object.entries(sel).filter(([, q]) => q > 0).map(([orderItemId, quantity]) => ({ orderItemId, quantity })),
        reason.trim(),
        [revalidate]
      );
      if (r.ok) {
        setStep("done");
        setSel({});
        setReason("");
        router.refresh();
      } else {
        setError(r.error);
        setStep("edit");
      }
    });
  }

  if (!anyLeft) return <p className="rounded-xl bg-ink/5 px-4 py-3 text-sm dark:bg-white/10" data-testid="nothing-left">{m("nothingLeft")}</p>;

  const selected = lines.filter((l) => (sel[l.orderItemId] ?? 0) > 0);
  return (
    <div className="space-y-4" data-testid="return-form">
      {step === "done" && (
        <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800" role="status">
          <CheckCircle2 size={16} /> {m("returnRecorded")}
        </p>
      )}

      {step !== "review" && (
        <>
          {/* Lines: cards on small screens, table-like grid on wide screens */}
          <div className="overflow-hidden rounded-xl2 border border-ink/8 dark:border-white/10">
            <div className="hidden grid-cols-[minmax(0,2.2fr)_repeat(4,minmax(0,1fr))_minmax(0,1.4fr)_minmax(0,1fr)] gap-3 bg-ink/[0.03] px-4 py-2 text-xs font-semibold text-ink/55 md:grid dark:bg-white/5 dark:text-sand/55">
              <span>{m("colProduct")}</span>
              <span className="text-end">{m("colOrdered")}</span>
              <span className="text-end">{m("colReturned")}</span>
              <span className="text-end">{m("colRemaining")}</span>
              <span className="text-end">{m("colUnitPrice")}</span>
              <span className="text-center">{m("colReturnNow")}</span>
              <span className="text-end">{m("colValue")}</span>
            </div>
            <ul className="divide-y divide-ink/6 dark:divide-white/8">
              {lines.map((l) => {
                const left = remainingQuantity(l);
                const q = sel[l.orderItemId] ?? 0;
                return (
                  <li key={l.orderItemId} className="grid grid-cols-2 gap-x-3 gap-y-2 px-4 py-3 text-sm md:grid-cols-[minmax(0,2.2fr)_repeat(4,minmax(0,1fr))_minmax(0,1.4fr)_minmax(0,1fr)] md:items-center" data-return-line={l.orderItemId} data-left={left}>
                    <div className="col-span-2 min-w-0 md:col-span-1">
                      <p className="truncate font-semibold">{l.productName}</p>
                      {l.variantName && <p className="truncate text-xs text-ink/55 dark:text-sand/55">{l.variantName}</p>}
                    </div>
                    <Cell label={m("colOrdered")} value={formatNumber(l.quantity, locale)} />
                    <Cell label={m("colReturned")} value={formatNumber(l.returnedQuantity, locale)} />
                    <Cell label={m("colRemaining")} value={formatNumber(left, locale)} strong />
                    <Cell label={m("colUnitPrice")} value={money(l.unitPrice)} />
                    <div className="col-span-2 flex items-center justify-between gap-2 md:col-span-1 md:justify-center">
                      <span className="text-xs text-ink/55 md:hidden dark:text-sand/55">{m("colReturnNow")}</span>
                      <div className="inline-flex items-center rounded-full border border-ink/12 dark:border-white/15" dir="ltr">
                        <button type="button" aria-label="−" disabled={q <= 0} onClick={() => setQty(l, q - 1)} className="flex h-9 w-9 items-center justify-center disabled:opacity-30">
                          <Minus size={14} />
                        </button>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={left}
                          value={q}
                          disabled={left === 0}
                          onChange={(e) => setQty(l, Number(e.target.value))}
                          aria-label={`${m("colReturnNow")} — ${l.productName}`}
                          className="h-9 w-12 border-x border-ink/12 bg-transparent text-center text-sm tabular-nums dark:border-white/15"
                          data-return-qty
                        />
                        <button type="button" aria-label="+" disabled={q >= left} onClick={() => setQty(l, q + 1)} className="flex h-9 w-9 items-center justify-center disabled:opacity-30" data-return-plus>
                          <Plus size={14} />
                        </button>
                      </div>
                    </div>
                    <Cell label={m("colValue")} value={money(lineReturnValue(l, q))} strong />
                  </li>
                );
              })}
            </ul>
          </div>

          <label className="block text-sm font-semibold">
            {m("reasonLabel")}
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value.slice(0, 1000))}
              rows={2}
              placeholder={m("reasonPlaceholder")}
              className="mt-1 block w-full rounded-xl border border-ink/12 px-3 py-2 text-sm font-normal dark:border-white/15 dark:bg-ink"
              data-return-reason
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl2 bg-primary/5 px-4 py-3">
            <div>
              <p className="text-xs text-ink/60 dark:text-sand/60">{m("returnAmount")}</p>
              <p className="text-xl font-bold tabular-nums" data-return-amount>{money(amount)}</p>
            </div>
            <button type="button" onClick={review} className="rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-white hover:bg-primary-700 disabled:opacity-50" data-return-review>
              {m("reviewReturn")}
            </button>
          </div>
          {readOnly && <p className="text-xs text-ink/55 dark:text-sand/55">{m("previewNoSave")}</p>}
        </>
      )}

      {step === "review" && (
        <div className="space-y-3 rounded-xl2 border-2 border-primary/30 p-4" data-testid="return-summary">
          <h3 className="font-bold">{m("summaryTitle")}</h3>
          <ul className="space-y-1 text-sm">
            {selected.map((l) => (
              <li key={l.orderItemId} className="flex justify-between gap-3">
                <span className="min-w-0 break-words">
                  {l.productName}
                  {l.variantName ? ` · ${l.variantName}` : ""} × {formatNumber(sel[l.orderItemId], locale)}
                </span>
                <span className="tabular-nums">{money(lineReturnValue(l, sel[l.orderItemId]))}</span>
              </li>
            ))}
          </ul>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 border-t border-ink/8 pt-3 text-sm dark:border-white/10">
            <dt className="text-ink/60 dark:text-sand/60">{m("reasonLabel")}</dt>
            <dd className="text-end">{reason.trim()}</dd>
            <dt className="text-ink/60 dark:text-sand/60">{m("returnAmount")}</dt>
            <dd className="text-end font-bold tabular-nums" data-summary-amount>{money(amount)}</dd>
            <dt className="text-ink/60 dark:text-sand/60">{m("netAfterReturns")}</dt>
            <dd className="text-end tabular-nums" data-summary-net>{money(orderNet(orderTotal, returnedSoFar + amount))}</dd>
          </dl>
          <p className="text-xs font-semibold text-amber-800">{m("summaryNote")}</p>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setStep("edit")} disabled={pending} className="rounded-full border border-ink/12 px-4 py-2 text-sm font-semibold dark:border-white/15">
              {m("editReturn")}
            </button>
            <button type="button" onClick={confirm} disabled={pending || readOnly} className="inline-flex items-center gap-1.5 rounded-full bg-primary px-5 py-2 text-sm font-bold text-white disabled:opacity-50" data-return-confirm>
              {pending && <Loader2 size={14} className="animate-spin" />}
              {m("confirmReturn")}
            </button>
          </div>
          {readOnly && <p className="text-xs text-ink/55 dark:text-sand/55">{m("previewNoSave")}</p>}
        </div>
      )}

      {error && <p className="text-sm font-semibold text-red-600" role="alert" data-return-error>{error}</p>}
    </div>
  );
}

function Cell({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2 md:block md:text-end">
      <span className="text-xs text-ink/55 md:hidden dark:text-sand/55">{label}</span>
      <span className={`tabular-nums ${strong ? "font-semibold" : ""}`}>{value}</span>
    </div>
  );
}
