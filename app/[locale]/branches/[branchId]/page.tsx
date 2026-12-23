import type { Metadata } from "next";
import Link from "next/link";
import type { Locale } from "@/lib/i18n/config";
import type { OrderableListingType } from "@/types";
import { requireUser } from "@/lib/supabase/guards";
import { createClient } from "@/lib/supabase/server";
import { getBranchRole, getMyAccessibleBranches, roleAtLeast } from "@/lib/auth/branch-access";
import { mapBranchRow } from "@/lib/data/branches";
import { getBranchCatalog, getBranchOrders, getBranchStaff, getBranchStockMovements, getBranchStockSummary, getPreviewBranchCatalog, getReturnsForBranches, type BranchCatalogRow, type BranchStaffRow, type BranchStockMovementRow } from "@/lib/data/branch-console";
import type { BranchStockSummary } from "@/lib/branches/stock";
import { BranchStockLog } from "@/components/branches/stock-log";
import { buildBranchReport } from "@/lib/branches/report";
import { previewConsole, previewRole } from "@/lib/branches/console-context";
import { branchConsoleText } from "@/lib/i18n/branch-console-messages";
import { formatNumber } from "@/lib/i18n/format-number";
import { formatCurrency } from "@/lib/i18n/format-currency";
import { branchName, type BranchRole, type PartnerBranch } from "@/lib/branches/types";
import { ProductOrdersTable } from "@/components/business/product-orders-table";
import { BranchCatalogManager } from "@/components/branches/branch-catalog-manager";
import { BranchStaffManager } from "@/components/branches/branch-staff-manager";
import { BranchOperationsForm } from "@/components/branches/branch-operations-form";
import type { ProductOrder } from "@/types";
import { isAccessCheckUnavailable } from "@/lib/utils/supabase-errors";
import { InlineNotFound } from "@/components/shared/inline-not-found";
import { InlineAuthUnavailable } from "@/components/shared/inline-auth-unavailable";
import { AUTH_UNAVAILABLE, unlessUnavailable } from "@/lib/auth/unavailable-error";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Branch dashboard", robots: { index: false, follow: false } };

type Tab = "orders" | "inventory" | "staff" | "reports" | "settings";

/** Which tabs a role gets. Branch staff: orders + products (read). Managers add staff + reports. Supervisor/owner add settings. */
function tabsFor(role: BranchRole): Tab[] {
  if (roleAtLeast(role, "supervisor")) return ["orders", "inventory", "staff", "reports", "settings"];
  if (role === "branch_manager") return ["orders", "inventory", "staff", "reports"];
  if (role === "business_owner") return ["orders", "reports"]; // read-only
  return ["orders", "inventory"];
}

const nameOf = (b: PartnerBranch, locale: string) => branchName({ name: b.name, nameAr: b.nameAr, nameSo: b.nameSo, label: b.cityLabel }, locale);

/**
 * One branch's dashboard. The role is resolved from the database for THIS
 * branch id; a branch the user may not access is a plain 404 (no hint that it
 * exists). Every query below is additionally filtered by RLS.
 */
export default async function BranchDashboardPage({
  params: { locale, branchId },
  searchParams,
}: {
  params: { locale: Locale; branchId: string };
  searchParams: { tab?: string; as?: string };
}) {
  const m = (k: Parameters<typeof branchConsoleText>[0], v?: Record<string, string | number>) => branchConsoleText(k, locale, v);
  const path = `/${locale}/branches/${branchId}`;

  let branch: PartnerBranch;
  let role: BranchRole;
  let siblings: PartnerBranch[] = [];
  let userId: string | null = null;
  const preview = previewConsole(searchParams.as);
  const q = preview ? `as=${preview.persona}&` : "";
  if (preview) {
    const found = preview.branches.find((b) => b.id === branchId);
    const r = found ? previewRole(preview.persona, found) : null;
    if (!found || !r) return <InlineNotFound locale={locale} />;
    branch = found;
    role = r;
    siblings = preview.branches.filter((b) => previewRole(preview.persona, b));
  } else {
    const user = await requireUser(locale, path);
    if (!user) return <InlineNotFound locale={locale} />;
    userId = user.id;
    // A role read that could not be answered is shown as "could not verify", rendered here: thrown,
    // it crashed production builds (see InlineAuthUnavailable). A real "no role" stays not-found.
    const r = await unlessUnavailable(getBranchRole(branchId));
    if (r === AUTH_UNAVAILABLE) return <InlineAuthUnavailable locale={locale} />;
    if (!r) return <InlineNotFound locale={locale} />;
    role = r;
    const supabase = await createClient();
    const { data, error, status } = await supabase.from("partner_branches" as never).select("*").eq("id", branchId).single();
    // Could not read it (network, busy, expired token) is not "does not exist": message + retry.
    if (isAccessCheckUnavailable(error, status)) return <InlineAuthUnavailable locale={locale} />;
    if (!data) return <InlineNotFound locale={locale} />;
    branch = mapBranchRow(data as unknown as Parameters<typeof mapBranchRow>[0]);
    const access = await unlessUnavailable(getMyAccessibleBranches());
    if (access === AUTH_UNAVAILABLE) return <InlineAuthUnavailable locale={locale} />;
    siblings = access.map((a) => a.branch);
  }

  const tabs = tabsFor(role);
  const tab: Tab = tabs.includes(searchParams.tab as Tab) ? (searchParams.tab as Tab) : "orders";
  const canManage = roleAtLeast(role, "branch_manager");
  const isCentral = roleAtLeast(role, "supervisor");
  // Mirrors the database rules (guard_product_order_update + RLS): owner read-only,
  // staff one step forward only, managers/supervisor/platform owner full status control.
  const orderPermissions = {
    advance: role !== "business_owner",
    cancel: roleAtLeast(role, "branch_manager"),
    delete: false,
  };
  const tabLabel: Record<Tab, Parameters<typeof branchConsoleText>[0]> = { orders: "tabOrders", inventory: "tabInventory", staff: "tabStaff", reports: "tabReports", settings: "tabSettings" };

  let orders: ProductOrder[] = [];
  let catalog: BranchCatalogRow[] = [];
  let staff: BranchStaffRow[] = [];
  if (!preview && (tab === "orders" || tab === "reports")) orders = await getBranchOrders(branch.id);
  if (tab === "inventory") catalog = preview ? (getPreviewBranchCatalog(branch, locale) ?? []) : await getBranchCatalog(branch);
  if (!preview && tab === "staff") staff = await getBranchStaff(branch.id);
  const returns = !preview && tab === "reports" ? await getReturnsForBranches([branch.id]) : [];
  // Stock history (stock tab) and counted-stock summary (reports): read-only for every branch role here.
  const stockLog: BranchStockMovementRow[] | "unavailable" | "failed" | null = !preview && tab === "inventory" ? await getBranchStockMovements(branch) : null;
  const stockSummary: BranchStockSummary | null = !preview && tab === "reports" ? await getBranchStockSummary(branch.id) : null;
  const report = buildBranchReport(branch.id, orders, Date.now(), returns);

  return (
    <div className="container-px mx-auto max-w-6xl pb-10 pt-[calc(env(safe-area-inset-top)+5.5rem)]" data-branch-dashboard={branch.slug} data-role={role}>
      {preview && <p className="mb-4 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900" role="note">{m("previewBanner")}</p>}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href={`/${locale}/branches${preview ? `?as=${preview.persona}` : ""}`} className="text-xs font-semibold text-primary hover:underline">
            {m("title")}
          </Link>
          <h1 className="font-display text-2xl font-bold">{nameOf(branch, locale)}</h1>
          <p className="text-sm text-ink/55 dark:text-sand/55">
            {m("yourRole")}: <strong>{m(`role${role}`)}</strong> · {m(`status${branch.status}`)}
          </p>
        </div>
        {siblings.length > 1 && (
          <nav className="flex flex-wrap gap-2" aria-label={m("allBranches")}>
            {siblings.map((s) => (
              <Link
                key={s.id}
                href={`/${locale}/branches/${s.id}?${q}tab=${tab}`}
                aria-current={s.id === branch.id ? "page" : undefined}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${s.id === branch.id ? "border-primary bg-primary/8 text-primary-800" : "border-ink/12 dark:border-white/15"}`}
              >
                {nameOf(s, locale)}
              </Link>
            ))}
          </nav>
        )}
      </div>

      <nav className="gh-console-nav mt-5 flex gap-1 overflow-x-auto border-b border-ink/8 dark:border-white/10" aria-label={nameOf(branch, locale)}>
        {tabs.map((tb) => (
          <Link
            key={tb}
            href={`/${locale}/branches/${branch.id}?${q}tab=${tb}`}
            aria-current={tb === tab ? "page" : undefined}
            className={`whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-semibold ${tb === tab ? "border-primary text-primary" : "border-transparent text-ink/60 dark:text-sand/60"}`}
            data-tab={tb}
          >
            {m(tabLabel[tb])}
          </Link>
        ))}
      </nav>

      {(role === "branch_manager" || role === "supervisor" || role === "platform_owner") && (
        <Link
          href={`/${locale}/branches/returns?${q}branch=${branch.id}`}
          className="mt-4 inline-flex rounded-full border border-primary/30 px-4 py-2 text-xs font-semibold text-primary hover:bg-primary/5"
          data-testid="branch-returns-link"
        >
          {m("navReturns")}
        </Link>
      )}

      <div className="mt-6">
        {role === "business_owner" && (
          <p className="mb-4 rounded-xl bg-ink/5 px-4 py-2.5 text-sm text-ink/70 dark:bg-white/10 dark:text-sand/70" role="note" data-testid="read-only-note">
            {m("readOnlyNote")}
          </p>
        )}
        {tab === "orders" &&
          (orders.length === 0 ? (
            <p className="text-sm text-ink/55 dark:text-sand/55">{m("noOrders")}</p>
          ) : (
            <ProductOrdersTable listingType={branch.listingType as OrderableListingType} listingId={branch.listingId} orders={orders} revalidatePath={path} branchId={branch.id} permissions={orderPermissions} />
          ))}
        {tab === "inventory" && (
          <>
            <BranchCatalogManager branchId={branch.id} rows={catalog} locale={locale} canManage={canManage} canEditPrices={isCentral} readOnly={!!preview} revalidate={path} />
            {stockLog !== null && <BranchStockLog rows={stockLog} locale={locale} />}
          </>
        )}
        {tab === "staff" && (
          <BranchStaffManager
            branchId={branch.id}
            staff={staff}
            locale={locale}
            canManageStaff={canManage}
            canAppointManagers={isCentral}
            currentUserId={userId}
            readOnly={!!preview}
            revalidate={path}
          />
        )}
        {tab === "reports" && (
          <dl className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="branch-report">
            {(
              [
                ["ordersTotal", formatNumber(report.totalOrders, locale)],
                ["ordersOpen", formatNumber(report.openOrders, locale)],
                ["ordersCompleted", formatNumber(report.completedOrders, locale)],
                ["ordersCancelled", formatNumber(report.cancelledOrders, locale)],
                ["last30", formatNumber(report.last30Days, locale)],
                ["completedSales", formatCurrency(report.completedRevenue, locale, report.currency)],
                ["returnsAmount", formatCurrency(report.returnsAmount, locale, report.currency)],
                ["netSales", formatCurrency(report.netSales, locale, report.currency)],
                ...(stockSummary
                  ? ([
                      ["stockTrackedItems", formatNumber(stockSummary.tracked, locale)],
                      ["stockLowItems", formatNumber(stockSummary.low, locale)],
                      ["stockOutItems", formatNumber(stockSummary.out, locale)],
                    ] as const)
                  : []),
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="rounded-xl2 border border-ink/8 p-4 dark:border-white/10" data-report-metric={k}>
                <dt className="text-xs text-ink/50 dark:text-sand/50">{m(k)}</dt>
                <dd className="mt-1 text-xl font-bold">{v}</dd>
              </div>
            ))}
          </dl>
        )}
        {tab === "settings" && <BranchOperationsForm branch={branch} locale={locale} readOnly={!!preview} canOpen={role === "platform_owner"} revalidate={path} />}
      </div>
    </div>
  );
}
