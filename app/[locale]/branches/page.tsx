import type { Metadata } from "next";
import Link from "next/link";
import { Building2 } from "lucide-react";
import type { Locale } from "@/lib/i18n/config";
import { requireUser } from "@/lib/supabase/guards";
import { getMyAccessibleBranches, roleAtLeast } from "@/lib/auth/branch-access";
import { getBranchOrders, getBranchStockSummary, getReturnsForBranches } from "@/lib/data/branch-console";
import type { BranchStockSummary } from "@/lib/branches/stock";
import { buildBranchReport, parseReportRange, type BranchReport, type ReportRange } from "@/lib/branches/report";
import { CentralNav } from "@/components/branches/central-nav";
import { previewConsole, previewRole } from "@/lib/branches/console-context";
import { branchConsoleText } from "@/lib/i18n/branch-console-messages";
import { formatNumber } from "@/lib/i18n/format-number";
import { formatCurrency } from "@/lib/i18n/format-currency";
import { branchCity, branchName, type BranchRole, type PartnerBranch } from "@/lib/branches/types";
import { InlineNotFound } from "@/components/shared/inline-not-found";
import { InlineAuthUnavailable } from "@/components/shared/inline-auth-unavailable";
import { AUTH_UNAVAILABLE, unlessUnavailable } from "@/lib/auth/unavailable-error";
import { BranchAutoRedirect } from "@/components/branches/branch-auto-redirect";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Branch management", robots: { index: false, follow: false } };

/**
 * Branch overview. The central supervisor (and platform owner) see every
 * branch side by side; a branch manager/staff member sees only their own
 * branch and is sent straight to it. Access comes from the database
 * (getMyAccessibleBranches → my_branch_access), never from the URL.
 */
export default async function BranchesPage({ params: { locale }, searchParams }: { params: { locale: Locale }; searchParams: { as?: string; range?: string } }) {
  const m = (k: Parameters<typeof branchConsoleText>[0], v?: Record<string, string | number>) => branchConsoleText(k, locale, v);
  const path = `/${locale}/branches`;

  let items: { branch: PartnerBranch; role: BranchRole; report: BranchReport; stock?: BranchStockSummary | null }[] = [];
  let previewAs: string | null = null;
  const range: ReportRange = parseReportRange(searchParams.range);
  const preview = previewConsole(searchParams.as);
  if (preview) {
    previewAs = preview.persona;
    items = preview.branches
      .map((b) => ({ branch: b, role: previewRole(preview.persona, b) }))
      .filter((x): x is { branch: PartnerBranch; role: BranchRole } => !!x.role)
      .map((x) => ({ ...x, report: buildBranchReport(x.branch.id, [], Date.now(), [], range) }));
  } else {
    const user = await requireUser(locale, path);
    if (!user) return <InlineNotFound locale={locale} />;
    const access = await unlessUnavailable(getMyAccessibleBranches());
    if (access === AUTH_UNAVAILABLE) return <InlineAuthUnavailable locale={locale} />;
    if (access.length === 0) return <InlineNotFound locale={locale} />;
    // Single branch, below supervisor: open their own branch. Client-side replace after
    // hydration, not redirect() — a streamed redirect() here causes React #310 on full
    // page loads (see BranchAutoRedirect). Target still decided here, from the database.
    if (access.length === 1 && !roleAtLeast(access[0].role, "supervisor")) {
      return <BranchAutoRedirect href={`/${locale}/branches/${access[0].branch.id}`} message={m("openingBranch")} linkLabel={m("openBranchLink")} />;
    }
    // Returns and the per-branch orders are independent reads — fetched together
    // (returns used to wait for its own round trip first). Same queries, same RLS.
    const [returns, ordersByBranch, stockByBranch] = await Promise.all([
      getReturnsForBranches(access.map((a) => a.branch.id)),
      Promise.all(access.map((a) => getBranchOrders(a.branch.id))),
      // Counted stock per branch (20261224000001 columns already exist): null = could not be read.
      Promise.all(access.map((a) => getBranchStockSummary(a.branch.id))),
    ]);
    items = access.map((a, i) => ({ branch: a.branch, role: a.role, report: buildBranchReport(a.branch.id, ordersByBranch[i], Date.now(), returns, range), stock: stockByBranch[i] }));
  }
  if (items.length === 0) return <InlineNotFound locale={locale} />;
  const q = previewAs ? `?as=${previewAs}` : "";
  const isCentral = items.some((x) => roleAtLeast(x.role, "supervisor"));
  const nameOf = (b: PartnerBranch) => branchName({ name: b.name, nameAr: b.nameAr, nameSo: b.nameSo, label: b.cityLabel }, locale);
  const money = (n: number, r: BranchReport) => formatCurrency(n, locale, r.currency);

  return (
    <div className="container-px mx-auto max-w-6xl pb-10 pt-[calc(env(safe-area-inset-top)+5.5rem)]">
      {previewAs && <p className="mb-4 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900" role="note">{m("previewBanner")}</p>}
      <h1 className="font-display text-2xl font-bold">{isCentral ? m("centralTitle") : m("title")}</h1>
      <p className="mt-1 text-sm text-ink/60 dark:text-sand/60">{m("subtitle")}</p>
      {isCentral && <CentralNav locale={locale} active="overview" query={q} />}

      {/* Period selector (links, no client JS). */}
      <div className="mt-5 flex flex-wrap items-center gap-2" data-testid="report-range">
        <span className="text-xs font-semibold text-ink/55 dark:text-sand/55">{m("period")}:</span>
        {(["7", "30", "90", "all"] as const).map((r) => (
          <Link
            key={r}
            href={`/${locale}/branches?${previewAs ? `as=${previewAs}&` : ""}range=${r}`}
            aria-current={r === range ? "true" : undefined}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${r === range ? "border-primary bg-primary/8 text-primary-800" : "border-ink/12 dark:border-white/15"}`}
          >
            {m(`range${r}`)}
          </Link>
        ))}
      </div>

      {isCentral && items.length > 1 && (
        <section className="mt-6" data-testid="branch-comparison">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink/50 dark:text-sand/50">{m("comparisonTitle")}</h2>
          <div className="overflow-x-auto rounded-xl2 border border-ink/8 dark:border-white/10">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="bg-ink/[0.03] text-xs text-ink/55 dark:bg-white/5 dark:text-sand/55">
                <tr>
                  <th scope="col" className="px-4 py-2.5 text-start font-semibold">{m("metric")}</th>
                  {items.map(({ branch }) => (
                    <th key={branch.id} scope="col" className="px-4 py-2.5 text-end font-semibold">{nameOf(branch)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ["ordersTotal", (r: BranchReport) => formatNumber(r.totalOrders, locale)],
                    ["ordersOpen", (r: BranchReport) => formatNumber(r.openOrders, locale)],
                    ["ordersCompleted", (r: BranchReport) => formatNumber(r.completedOrders, locale)],
                    ["ordersCancelled", (r: BranchReport) => formatNumber(r.cancelledOrders, locale)],
                    ["completedSales", (r: BranchReport) => money(r.completedRevenue, r)],
                    ["returnsCount", (r: BranchReport) => formatNumber(r.returnsCount, locale)],
                    ["returnsAmount", (r: BranchReport) => money(r.returnsAmount, r)],
                    ["netSales", (r: BranchReport) => money(r.netSales, r)],
                    ["averageOrder", (r: BranchReport) => money(r.averageOrder, r)],
                  ] as const
                ).map(([k, fmt]) => (
                  <tr key={k} className="border-t border-ink/6 dark:border-white/8" data-metric={k}>
                    <th scope="row" className={`px-4 py-2 text-start font-medium ${k === "netSales" ? "text-ink dark:text-sand" : "text-ink/70 dark:text-sand/70"}`}>{m(k)}</th>
                    {items.map(({ branch, report }) => (
                      <td key={branch.id} className={`px-4 py-2 text-end tabular-nums ${k === "netSales" ? "font-bold" : ""}`}>{fmt(report)}</td>
                    ))}
                  </tr>
                ))}
                {(
                  [
                    ["stockTrackedItems", (x: BranchStockSummary) => x.tracked],
                    ["stockLowItems", (x: BranchStockSummary) => x.low],
                    ["stockOutItems", (x: BranchStockSummary) => x.out],
                  ] as const
                ).map(([k, pick]) => (
                  <tr key={k} className="border-t border-ink/6 dark:border-white/8" data-metric={k}>
                    <th scope="row" className="px-4 py-2 text-start font-medium text-ink/70 dark:text-sand/70">
                      {m("stockSummaryTitle")} · {m(k)}
                    </th>
                    {items.map(({ branch, stock }) => (
                      <td key={branch.id} className="px-4 py-2 text-end tabular-nums">{stock ? formatNumber(pick(stock), locale) : "—"}</td>
                    ))}
                  </tr>
                ))}
                <tr className="border-t border-ink/6 align-top dark:border-white/8">
                  <th scope="row" className="px-4 py-2 text-start font-medium text-ink/70 dark:text-sand/70">{m("topProducts")}</th>
                  {items.map(({ branch, report }) => (
                    <td key={branch.id} className="px-4 py-2 text-end">
                      {report.topProducts.length === 0 ? (
                        <span className="text-ink/45 dark:text-sand/45">{m("none")}</span>
                      ) : (
                        <ol className="space-y-0.5">
                          {report.topProducts.map((p) => (
                            <li key={p.name} className="text-xs">
                              {p.name} <span className="tabular-nums text-ink/50 dark:text-sand/50">× {formatNumber(p.quantity, locale)}</span>
                            </li>
                          ))}
                        </ol>
                      )}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      <h2 className="mb-3 mt-6 text-sm font-semibold uppercase tracking-wide text-ink/50 dark:text-sand/50">{m("allBranches")}</h2>
      {items.some((x) => roleAtLeast(x.role, "supervisor")) && (
        <Link href={`/${locale}/branches/unassigned${q}`} className="mb-4 inline-flex rounded-full border border-primary/30 px-4 py-2 text-xs font-semibold text-primary hover:bg-primary/5" data-testid="unassigned-link">
          {m("unassignedTitle")}
        </Link>
      )}
      {items.some((x) => x.role === "business_owner") && (
        <p className="mb-4 rounded-xl bg-ink/5 px-4 py-2.5 text-sm text-ink/70 dark:bg-white/10 dark:text-sand/70" role="note">{m("readOnlyNote")}</p>
      )}
      <div className="grid gap-4 md:grid-cols-2" data-testid="branch-overview">
        {items.map(({ branch, role, report }) => (
          <div key={branch.id} className="rounded-xl2 border border-ink/8 p-5 shadow-soft dark:border-white/10" data-branch-card={branch.slug}>
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Building2 size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{branchName({ name: branch.name, nameAr: branch.nameAr, nameSo: branch.nameSo, label: branch.cityLabel }, locale)}</p>
                <p className="text-xs text-ink/55 dark:text-sand/55">{branchCity({ label: branch.cityLabel, labelAr: branch.cityLabelAr, labelSo: branch.cityLabelSo }, locale)}</p>
              </div>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${branch.status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-ink/5 text-ink/60"}`}>{m(`status${branch.status}`)}</span>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              {(
                [
                  ["ordersTotal", formatNumber(report.totalOrders, locale)],
                  ["ordersOpen", formatNumber(report.openOrders, locale)],
                  ["last30", formatNumber(report.last30Days, locale)],
                  ["netSales", formatCurrency(report.netSales, locale, report.currency)],
                ] as const
              ).map(([k, v]) => (
                <div key={k}>
                  <dt className="text-[11px] text-ink/50 dark:text-sand/50">{m(k)}</dt>
                  <dd className="font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-4 flex items-center justify-between">
              <span className="text-xs text-ink/55 dark:text-sand/55">
                {m("yourRole")}: <strong>{m(`role${role}`)}</strong>
              </span>
              <Link href={`/${locale}/branches/${branch.id}${q}`} className="rounded-full bg-primary px-4 py-2 text-xs font-bold text-white hover:bg-primary-700">
                {m("openBranch")}
              </Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
