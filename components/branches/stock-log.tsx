import type { BranchStockMovementRow } from "@/lib/data/branch-console";
import { formatStockDelta } from "@/lib/branches/stock";
import { branchConsoleText, type BranchConsoleKey } from "@/lib/i18n/branch-console-messages";
import { formatDate } from "@/lib/i18n/format-date";
import { formatNumber } from "@/lib/i18n/format-number";

const REASON_KEY: Record<BranchStockMovementRow["reason"], BranchConsoleKey> = {
  order: "reason_order",
  order_cancelled: "reason_order_cancelled",
  order_reinstated: "reason_order_reinstated",
  manual_adjustment: "reason_manual_adjustment",
  return_restocked: "reason_return_restocked",
  return_not_restocked: "reason_return_not_restocked",
};

/**
 * One branch's stock history (newest first), read-only for every branch role. Shown only to people the
 * database lets read it (RLS). Numbers here are for the branch team only — never shown to customers.
 */
export function BranchStockLog({ rows, locale }: { rows: BranchStockMovementRow[] | "unavailable" | "failed"; locale: string }) {
  const m = (k: BranchConsoleKey, v?: Record<string, string | number>) => branchConsoleText(k, locale, v);
  const when = (iso: string) => formatDate(new Date(iso), locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const n = (x: number) => formatNumber(x, locale);

  return (
    <section className="mt-8" data-testid="branch-stock-log">
      <h2 className="gh-console-section-title mb-3 text-base font-bold">{m("stockLogTitle")}</h2>
      {rows === "unavailable" ? (
        <p className="text-sm text-ink/55 dark:text-sand/55" data-testid="stock-log-unavailable">{m("stockLogUnavailable")}</p>
      ) : rows === "failed" ? (
        <p className="rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{m("stockLogLoadFailed")}</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-ink/55 dark:text-sand/55">{m("stockLogEmpty")}</p>
      ) : (
        <ol className="divide-y divide-ink/6 rounded-xl2 border border-ink/8 text-sm dark:divide-white/8 dark:border-white/10">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-4 py-2.5" data-stock-movement={r.reason}>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {r.productName ?? "—"}
                  {r.variantName ? <span className="font-normal text-ink/60 dark:text-sand/60"> · {r.variantName}</span> : null}
                </p>
                <p className="text-xs text-ink/60 dark:text-sand/60">
                  {m(REASON_KEY[r.reason])}
                  {r.orderReference ? (
                    <>
                      {" · "}
                      <bdi dir="ltr">{r.orderReference}</bdi>
                    </>
                  ) : null}
                  {" · "}
                  {when(r.createdAt)}
                  {" · "}
                  {m("stockBy")}: {r.hasActor ? r.actorName : r.reason === "order" ? m("stockCustomerOrder") : m("stockSystem")}
                </p>
                {r.note && <p className="mt-0.5 text-xs italic text-ink/55 dark:text-sand/55">“{r.note}”</p>}
              </div>
              <div className="shrink-0 text-end tabular-nums">
                <bdi dir="ltr" className={`block font-bold ${r.delta < 0 ? "text-red-600 dark:text-red-400" : r.delta > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-ink/60 dark:text-sand/60"}`}>
                  {formatStockDelta(r.delta, n)}
                </bdi>
                {(r.before !== null || r.after !== null) && (
                  <bdi dir="ltr" className="block text-[11px] text-ink/50 dark:text-sand/50">
                    {r.before === null ? "—" : n(r.before)} → {r.after === null ? "—" : n(r.after)}
                  </bdi>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
