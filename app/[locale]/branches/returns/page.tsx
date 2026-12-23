import type { Metadata } from "next";
import Link from "next/link";
import type { Locale } from "@/lib/i18n/config";
import { requireUser } from "@/lib/supabase/guards";
import { getMyAccessibleBranches } from "@/lib/auth/branch-access";
import { previewConsole, previewRole } from "@/lib/branches/console-context";
import { getBranchOrders, getReturnsForBranches } from "@/lib/data/branch-console";
import {
  getCompletedOrdersForReturns,
  getReturnOrderDetail,
  previewReturnSamples,
  previewSampleSummary,
  type ReturnOrderDetail,
  type ReturnOrderSummary,
} from "@/lib/data/branch-returns";
import { buildBranchReport, type BranchReport } from "@/lib/branches/report";
import { canCorrectCompleted, canRecordReturn, orderNet } from "@/lib/branches/returns";
import { branchConsoleText } from "@/lib/i18n/branch-console-messages";
import { formatCurrency } from "@/lib/i18n/format-currency";
import { formatDate } from "@/lib/i18n/format-date";
import { formatNumber } from "@/lib/i18n/format-number";
import { branchName, type BranchRole, type PartnerBranch } from "@/lib/branches/types";
import { CentralNav } from "@/components/branches/central-nav";
import { ReturnForm } from "@/components/branches/return-form";
import { StatusCorrection } from "@/components/branches/status-correction";
import { ReturnRestockDecision } from "@/components/branches/return-restock-decision";
import { InlineNotFound } from "@/components/shared/inline-not-found";
import { InlineAuthUnavailable } from "@/components/shared/inline-auth-unavailable";
import { AUTH_UNAVAILABLE, unlessUnavailable } from "@/lib/auth/unavailable-error";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Returns", robots: { index: false, follow: false } };

const RETURN_ROLES: BranchRole[] = ["supervisor", "platform_owner", "branch_manager"];

/**
 * Returns screen. Who gets in (roles from the database, per branch):
 *   central supervisor — every branch of the business: view, record, correct;
 *   platform owner     — every branch: view and correct, NOT record;
 *   branch manager     — own branch only: view and record, NOT correct.
 * Everyone else: 404. Every action is re-checked on the server and in the
 * database (record_order_return(), order-update trigger, RLS).
 */
export default async function ReturnsPage({
  params: { locale },
  searchParams,
}: {
  params: { locale: Locale };
  searchParams: { as?: string; sample?: string; branch?: string; q?: string; order?: string };
}) {
  const m = (k: Parameters<typeof branchConsoleText>[0], v?: Record<string, string | number>) => branchConsoleText(k, locale, v);
  const path = `/${locale}/branches/returns`;
  const money = (n: number) => formatCurrency(n, locale, "USD");
  const when = (iso: string) => formatDate(new Date(iso), locale, { day: "numeric", month: "short", year: "numeric" });
  const nameOf = (b: PartnerBranch) => branchName({ name: b.name, nameAr: b.nameAr, nameSo: b.nameSo, label: b.cityLabel }, locale);

  // ---- access (database roles; local preview personas when there is no database) ----
  const preview = previewConsole(searchParams.as);
  let allowed: { branch: PartnerBranch; role: BranchRole }[] = [];
  if (preview) {
    allowed = preview.branches.map((b) => ({ branch: b, role: previewRole(preview.persona, b) })).filter((x): x is { branch: PartnerBranch; role: BranchRole } => !!x.role && RETURN_ROLES.includes(x.role));
  } else {
    const user = await requireUser(locale, path);
    if (!user) return <InlineNotFound locale={locale} />;
    const access = await unlessUnavailable(getMyAccessibleBranches());
    if (access === AUTH_UNAVAILABLE) return <InlineAuthUnavailable locale={locale} />;
    allowed = access.filter((a) => RETURN_ROLES.includes(a.role)).map((a) => ({ branch: a.branch, role: a.role }));
  }
  if (allowed.length === 0) return <InlineNotFound locale={locale} />;
  const roleOf = new Map(allowed.map((a) => [a.branch.id, a.role]));
  const isCentral = allowed.some((a) => a.role === "supervisor" || a.role === "platform_owner");
  const scope = allowed.map((a) => a.branch).filter((b) => !searchParams.branch || b.id === searchParams.branch);
  const scopeIds = scope.map((b) => b.id);
  const sample = !!preview && searchParams.sample === "1";
  const samples = sample ? previewReturnSamples(preview!.branches).filter((s) => scopeIds.includes(s.branchId)) : [];
  const keep = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    if (preview) p.set("as", preview.persona);
    if (sample) p.set("sample", "1");
    for (const [k, v] of Object.entries(extra)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `?${s}` : "";
  };
  const navQuery = preview ? `?as=${preview.persona}` : "";
  const branchById = new Map(allowed.map((a) => [a.branch.id, a.branch]));
  const q = (searchParams.q ?? "").slice(0, 80);

  // ---- one order ----
  let detail: ReturnOrderDetail | null = null;
  if (searchParams.order) {
    detail = preview ? samples.find((s) => s.id === searchParams.order) ?? null : await getReturnOrderDetail(searchParams.order, scopeIds);
    if (!detail) return <InlineNotFound locale={locale} />;
  }

  // ---- list + net sales ----
  let list: ReturnOrderSummary[] = [];
  let reports: { branch: PartnerBranch; report: BranchReport }[] = [];
  if (!detail) {
    if (preview) {
      list = samples.map(previewSampleSummary).filter((s) => !q || `${s.reference} ${s.customerName}`.toLowerCase().includes(q.toLowerCase()));
      reports = scope.map((b) => {
        const mine = samples.filter((s) => s.branchId === b.id);
        return {
          branch: b,
          report: buildBranchReport(
            b.id,
            mine.map((s) => ({ status: s.status, total: s.total, subtotal: s.total, createdAt: s.createdAt })),
            Date.now(),
            mine.flatMap((s) => s.returns.map((r) => ({ branchId: b.id, orderId: s.id, amount: r.amount, recordedAt: r.recordedAt })))
          ),
        };
      });
    } else {
      list = await getCompletedOrdersForReturns(scopeIds, q);
      const returns = await getReturnsForBranches(scopeIds);
      reports = await Promise.all(scope.map(async (b) => ({ branch: b, report: buildBranchReport(b.id, await getBranchOrders(b.id), Date.now(), returns) })));
    }
  }

  const role = detail ? roleOf.get(detail.branchId) ?? null : null;
  const isCompleted = detail?.status === "completed";
  const mayRecord = !!detail && isCompleted && canRecordReturn(role);
  const mayCorrect = !!detail && isCompleted && canCorrectCompleted(role, detail.returns.length > 0);
  // Back-to-stock decisions: this branch's manager, the brand's central supervisor, the platform owner
  // (never branch staff). The database (decide_return_restock) is the final barrier.
  const mayDecideStock = !!detail && !preview && detail.stockDecisions === "supported" && (role === "branch_manager" || role === "supervisor" || role === "platform_owner");

  return (
    <div className="container-px mx-auto max-w-6xl pb-12 pt-[calc(env(safe-area-inset-top)+5.5rem)]" data-testid="returns-page" data-role-set={[...new Set(allowed.map((a) => a.role))].join(",")}>
      {preview && <p className="mb-3 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900" role="note">{m("previewBanner")}</p>}
      {sample && <p className="mb-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-900" role="note" data-testid="sample-banner">{m("sampleBanner")}</p>}

      {isCentral ? (
        <h1 className="font-display text-2xl font-bold">{m("centralTitle")}</h1>
      ) : (
        <>
          <Link href={`/${locale}/branches${navQuery}`} className="text-xs font-semibold text-primary hover:underline">{m("title")}</Link>
          <h1 className="font-display text-2xl font-bold">{m("navReturns")}</h1>
        </>
      )}
      {isCentral && <CentralNav locale={locale} active="returns" query={navQuery} />}
      <p className="mt-4 max-w-3xl text-sm text-ink/60 dark:text-sand/60">{m("returnsSubtitle")}</p>
      {!isCentral && <p className="mt-1 text-xs font-semibold text-ink/55 dark:text-sand/55">{m("ownBranchOnly")}</p>}

      {!detail && (
        <>
          {/* Net sales after returns, per branch in scope */}
          <section className="mt-6" data-testid="returns-net-sales">
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink/50 dark:text-sand/50">{m("netSalesAllTime")}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {reports.map(({ branch, report }) => (
                <div key={branch.id} className="rounded-xl2 border border-ink/8 p-4 dark:border-white/10" data-net-branch={branch.slug}>
                  <p className="font-semibold">{nameOf(branch)}</p>
                  <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
                    <div><dt className="text-[11px] text-ink/50 dark:text-sand/50">{m("completedSales")}</dt><dd className="font-semibold tabular-nums">{money(report.completedRevenue)}</dd></div>
                    <div><dt className="text-[11px] text-ink/50 dark:text-sand/50">{m("returnsAmount")}</dt><dd className="font-semibold tabular-nums">{money(report.returnsAmount)}</dd></div>
                    <div><dt className="text-[11px] text-ink/50 dark:text-sand/50">{m("netSales")}</dt><dd className="font-bold tabular-nums" data-net-value>{money(report.netSales)}</dd></div>
                  </dl>
                </div>
              ))}
            </div>
          </section>

          {/* Search */}
          <form method="get" className="mt-6 flex flex-wrap items-end gap-2 rounded-xl2 border border-ink/8 p-4 dark:border-white/10" data-testid="returns-search">
            {preview && <input type="hidden" name="as" value={preview.persona} />}
            {sample && <input type="hidden" name="sample" value="1" />}
            <label className="min-w-[14rem] flex-1 text-xs font-semibold text-ink/60 dark:text-sand/60">
              {m("findOrder")}
              <input type="search" name="q" defaultValue={q} maxLength={80} placeholder={m("filterSearch")} className="mt-1 block w-full rounded-lg border border-ink/12 px-3 py-2 text-sm dark:border-white/15 dark:bg-ink" />
            </label>
            {allowed.length > 1 && (
              <label className="text-xs font-semibold text-ink/60 dark:text-sand/60">
                {m("filterBranch")}
                <select name="branch" defaultValue={searchParams.branch ?? ""} className="mt-1 block rounded-lg border border-ink/12 px-3 py-2 text-sm dark:border-white/15 dark:bg-ink">
                  <option value="">{m("allBranches")}</option>
                  {allowed.map((a) => (
                    <option key={a.branch.id} value={a.branch.id}>{nameOf(a.branch)}</option>
                  ))}
                </select>
              </label>
            )}
            <button type="submit" className="rounded-full bg-primary px-5 py-2 text-sm font-bold text-white hover:bg-primary-700">{m("searchBtn")}</button>
          </form>

          <section className="mt-6">
            <h2 className="mb-3 text-base font-bold">{m("completedOrders")}</h2>
            {list.length === 0 ? (
              <p className="text-sm text-ink/55 dark:text-sand/55" data-testid="no-completed">{m("noCompletedOrders")}</p>
            ) : (
              <ul className="space-y-2" data-testid="completed-list">
                {list.map((o) => {
                  const b = branchById.get(o.branchId);
                  return (
                    <li key={o.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl2 border border-ink/8 px-4 py-3 text-sm dark:border-white/10" data-completed-order={o.reference}>
                      <span className="font-semibold">{o.reference}</span>
                      {b && <span className="text-ink/60 dark:text-sand/60">{nameOf(b)}</span>}
                      <span>{o.customerName}</span>
                      <span className="text-ink/55 dark:text-sand/55">{when(o.createdAt)}</span>
                      <span className="tabular-nums">{money(o.total)}</span>
                      {o.returnsCount > 0 && (
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          {m("returnsCount")}: {formatNumber(o.returnsCount, locale)} · {money(o.returnedAmount)}
                        </span>
                      )}
                      <Link href={`${path}${keep({ order: o.id })}`} className="ms-auto rounded-full bg-primary px-4 py-1.5 text-xs font-bold text-white hover:bg-primary-700" data-open-order={o.reference}>
                        {m("open")}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}

      {detail && (
        <div className="mt-6 space-y-8" data-testid="return-order" data-order-ref={detail.reference}>
          <Link href={`${path}${keep({})}`} className="text-xs font-semibold text-primary hover:underline">{m("backToSearch")}</Link>

          <section className="rounded-xl2 border border-ink/8 p-4 dark:border-white/10">
            <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div><dt className="text-[11px] text-ink/50 dark:text-sand/50">{m("orderRef")}</dt><dd className="font-bold">{detail.reference}</dd></div>
              <div><dt className="text-[11px] text-ink/50 dark:text-sand/50">{m("filterBranch")}</dt><dd className="font-semibold">{branchById.get(detail.branchId) ? nameOf(branchById.get(detail.branchId)!) : "—"}</dd></div>
              <div><dt className="text-[11px] text-ink/50 dark:text-sand/50">{m("customer")}</dt><dd className="font-semibold">{detail.customerName}</dd></div>
              <div><dt className="text-[11px] text-ink/50 dark:text-sand/50">{m("date")}</dt><dd className="font-semibold">{when(detail.createdAt)} · {m(`st_${detail.status}`)}</dd></div>
            </dl>
            <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-ink/8 pt-3 text-sm dark:border-white/10" data-testid="order-money">
              <div><dt className="text-[11px] text-ink/50 dark:text-sand/50">{m("orderTotal")}</dt><dd className="font-semibold tabular-nums">{money(detail.total)}</dd></div>
              <div><dt className="text-[11px] text-ink/50 dark:text-sand/50">{m("returnedSoFar")}</dt><dd className="font-semibold tabular-nums" data-returned-so-far>{money(detail.returnedAmount)}</dd></div>
              <div><dt className="text-[11px] text-ink/50 dark:text-sand/50">{m("netAfterReturns")}</dt><dd className="font-bold tabular-nums" data-order-net>{money(orderNet(detail.total, detail.returnedAmount))}</dd></div>
            </dl>
          </section>

          <section>
            <h2 className="mb-3 text-base font-bold">{m("itemsTitle")}</h2>
            {mayRecord ? (
              <ReturnForm orderId={detail.id} lines={detail.lines} orderTotal={detail.total} returnedSoFar={detail.returnedAmount} locale={locale} readOnly={!!preview} revalidate={path} />
            ) : (
              <>
                <ul className="divide-y divide-ink/6 rounded-xl2 border border-ink/8 text-sm dark:divide-white/8 dark:border-white/10" data-testid="lines-readonly">
                  {detail.lines.map((l) => (
                    <li key={l.orderItemId} className="flex flex-wrap justify-between gap-2 px-4 py-2.5">
                      <span className="min-w-0">{l.productName}{l.variantName ? ` · ${l.variantName}` : ""}</span>
                      <span className="tabular-nums text-ink/60 dark:text-sand/60">
                        {formatNumber(l.quantity, locale)} × {money(l.unitPrice)} · {m("colReturned")}: {formatNumber(l.returnedQuantity, locale)}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 rounded-xl bg-ink/5 px-4 py-2.5 text-sm dark:bg-white/10" data-testid="cannot-record">
                  {!isCompleted ? m("notCompleted") : role === "platform_owner" ? m("cannotRecordPlatform") : m("notCompleted")}
                </p>
              </>
            )}
          </section>

          <section>
            <h2 className="mb-3 text-base font-bold">{m("historyTitle")}</h2>
            {detail.returns.length === 0 ? (
              <p className="text-sm text-ink/55 dark:text-sand/55">{m("noReturnsYet")}</p>
            ) : (
              <ol className="space-y-3" data-testid="return-history">
                {detail.returns.map((r) => (
                  <li key={r.id} className="rounded-xl2 border border-ink/8 p-4 text-sm dark:border-white/10" data-return-record={r.id}>
                    <div className="flex flex-wrap justify-between gap-2">
                      <span className="font-semibold">{when(r.recordedAt)} · {m("recordedBy")}: {r.recordedByName}</span>
                      <span className="font-bold tabular-nums">{money(r.amount)}</span>
                    </div>
                    <p className="mt-1 text-ink/70 dark:text-sand/70">{r.reason}</p>
                    <ul className="mt-2 space-y-2 text-xs text-ink/60 dark:text-sand/60">
                      {r.items.map((it, i) => (
                        <li key={it.returnItemId ?? i}>
                          {it.productName}{it.variantName ? ` · ${it.variantName}` : ""} × {formatNumber(it.quantity, locale)} ({money(it.unitValue)})
                          {it.decision ? (
                            <p className="mt-1 font-semibold text-ink/75 dark:text-sand/75" data-testid="restock-decided" data-restocked={it.decision.restocked ? "yes" : "no"}>
                              {it.decision.restocked ? m("restockDoneYes", { count: formatNumber(it.decision.quantity, locale) }) : m("restockDoneNo")}
                              <span className="font-normal text-ink/55 dark:text-sand/55"> · {m("stockBy")}: {it.decision.byName} · {when(it.decision.at)}</span>
                              {it.decision.note && <span className="block font-normal italic text-ink/55 dark:text-sand/55">“{it.decision.note}”</span>}
                            </p>
                          ) : it.returnItemId && mayDecideStock ? (
                            <ReturnRestockDecision branchId={detail.branchId} returnItemId={it.returnItemId} returnedQuantity={it.quantity} locale={locale} revalidate={path} />
                          ) : detail.stockDecisions === "supported" && it.returnItemId ? (
                            <p className="mt-1 text-amber-700 dark:text-amber-300" data-testid="restock-pending">{m("restockPending")}</p>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            )}
          </section>

          {isCompleted && (isCentral || role === "branch_manager") && (
            <section>
              <h2 className="mb-3 text-base font-bold">{m("correctionTitle")}</h2>
              {mayCorrect ? (
                <StatusCorrection orderId={detail.id} locale={locale} readOnly={!!preview} revalidate={path} />
              ) : (
                <p className="text-sm text-ink/60 dark:text-sand/60" data-testid="correction-unavailable">
                  {detail.returns.length > 0 ? m("correctionLocked") : m("correctionManagerNote")}
                </p>
              )}
            </section>
          )}

          {(isCentral || role === "branch_manager") && (
            <section>
              <h2 className="mb-3 text-base font-bold">{m("auditTitle")}</h2>
              {detail.audit.length === 0 ? (
                <p className="text-sm text-ink/55 dark:text-sand/55">{m("noAudit")}</p>
              ) : (
                <ul className="space-y-1 text-sm" data-testid="status-audit">
                  {detail.audit.map((a, i) => (
                    <li key={i}>
                      {when(a.changedAt)} · {m(`st_${a.previousStatus}` as Parameters<typeof m>[0])} → {m(`st_${a.newStatus}` as Parameters<typeof m>[0])} · {m("changedBy")}: {a.changedByName}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
