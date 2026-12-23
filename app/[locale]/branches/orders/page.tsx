import type { Metadata } from "next";
import Link from "next/link";
import type { Locale } from "@/lib/i18n/config";
import type { OrderableListingType, ProductOrder } from "@/types";
import { resolveCentralPage } from "@/lib/branches/central-page";
import { getOrdersForBranches } from "@/lib/data/branch-console";
import { branchConsolePlural, branchConsoleText } from "@/lib/i18n/branch-console-messages";
import { formatNumber } from "@/lib/i18n/format-number";
import { branchName, type PartnerBranch } from "@/lib/branches/types";
import { CentralNav } from "@/components/branches/central-nav";
import { ProductOrdersTable } from "@/components/business/product-orders-table";
import { InlineNotFound } from "@/components/shared/inline-not-found";
import { InlineAuthUnavailable } from "@/components/shared/inline-auth-unavailable";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "All orders", robots: { index: false, follow: false } };

const STATUSES: ProductOrder["status"][] = ["pending", "confirmed", "preparing", "ready", "out_for_delivery", "completed", "cancelled"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Central supervisor: orders of every branch they manage, in one place, with
 * branch / status / date / text filters (plain GET form — no client JS).
 * Results are grouped by branch so every status change still goes through the
 * branch-scoped action (role re-checked per branch, database-enforced again).
 */
export default async function CentralOrdersPage({
  params: { locale },
  searchParams,
}: {
  params: { locale: Locale };
  searchParams: { as?: string; branch?: string; status?: string; from?: string; to?: string; q?: string };
}) {
  const m = (k: Parameters<typeof branchConsoleText>[0], v?: Record<string, string | number>) => branchConsoleText(k, locale, v);
  const path = `/${locale}/branches/orders`;
  const central = await resolveCentralPage(locale, path, searchParams.as);
  if (central === "unavailable") return <InlineAuthUnavailable locale={locale} />;
  if (!central) return <InlineNotFound locale={locale} />;
  const { scope, preview, query } = central;
  const nameOf = (b: PartnerBranch) => branchName({ name: b.name, nameAr: b.nameAr, nameSo: b.nameSo, label: b.cityLabel }, locale);

  // Only branches in the caller's own scope can ever be queried.
  const selected = scope.branches.filter((b) => !searchParams.branch || b.id === searchParams.branch);
  const status = STATUSES.includes(searchParams.status as ProductOrder["status"]) ? searchParams.status : undefined;
  const from = searchParams.from && DATE.test(searchParams.from) ? searchParams.from : undefined;
  const to = searchParams.to && DATE.test(searchParams.to) ? searchParams.to : undefined;
  const q = (searchParams.q ?? "").slice(0, 80);

  const orders = preview
    ? []
    : await getOrdersForBranches(
        selected.map((b) => b.id),
        { status, from: from ? `${from}T00:00:00Z` : undefined, to: to ? `${to}T23:59:59Z` : undefined, search: q }
      );
  const byBranch = new Map<string, ProductOrder[]>();
  for (const o of orders) {
    const key = o.branchId ?? "";
    byBranch.set(key, [...(byBranch.get(key) ?? []), o]);
  }
  const inputCls = "mt-1 w-full rounded-lg border border-ink/12 bg-white px-2.5 py-1.5 text-sm dark:border-white/15 dark:bg-ink";

  return (
    <div className="container-px mx-auto max-w-6xl pb-10 pt-[calc(env(safe-area-inset-top)+5.5rem)]" data-testid="central-orders">
      {preview && <p className="mb-4 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900" role="note">{m("previewBanner")}</p>}
      <h1 className="font-display text-2xl font-bold">{m("centralTitle")}</h1>
      <CentralNav locale={locale} active="orders" query={query} />

      <form method="get" className="mt-5 grid gap-3 rounded-xl2 border border-ink/8 p-4 sm:grid-cols-2 lg:grid-cols-6 dark:border-white/10" data-testid="order-filters">
        {preview && <input type="hidden" name="as" value={query.replace("?as=", "")} />}
        <label className="text-xs font-semibold text-ink/60 dark:text-sand/60">
          {m("filterBranch")}
          <select name="branch" defaultValue={searchParams.branch ?? ""} className={inputCls}>
            <option value="">{m("allBranches")}</option>
            {scope.branches.map((b) => (
              <option key={b.id} value={b.id}>{nameOf(b)}</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-ink/60 dark:text-sand/60">
          {m("filterStatus")}
          <select name="status" defaultValue={status ?? ""} className={inputCls}>
            <option value="">{m("allStatuses")}</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>{s.replace(/_/g, " ")}</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-ink/60 dark:text-sand/60">
          {m("filterFrom")}
          <input type="date" name="from" defaultValue={from ?? ""} className={inputCls} />
        </label>
        <label className="text-xs font-semibold text-ink/60 dark:text-sand/60">
          {m("filterTo")}
          <input type="date" name="to" defaultValue={to ?? ""} className={inputCls} />
        </label>
        <label className="text-xs font-semibold text-ink/60 dark:text-sand/60">
          {m("filterSearch")}
          <input type="search" name="q" defaultValue={q} maxLength={80} className={inputCls} />
        </label>
        <div className="flex items-end gap-2">
          <button type="submit" className="rounded-full bg-primary px-4 py-2 text-xs font-bold text-white hover:bg-primary-700">{m("apply")}</button>
          <Link href={`${path}${query}`} className="rounded-full border border-ink/12 px-4 py-2 text-xs font-semibold dark:border-white/15">{m("reset")}</Link>
        </div>
      </form>

      <p className="mt-3 text-xs text-ink/55 dark:text-sand/55">{m("ordersRulesNote")}</p>
      <p className="mt-4 text-sm font-semibold" data-testid="orders-count">{branchConsolePlural("ordersShown", locale, orders.length, formatNumber(orders.length, locale))}</p>

      {orders.length === 0 ? (
        <p className="mt-4 text-sm text-ink/55 dark:text-sand/55">{m("noOrdersFilter")}</p>
      ) : (
        <div className="mt-4 space-y-8">
          {selected
            .filter((b) => (byBranch.get(b.id) ?? []).length > 0)
            .map((b) => (
              <section key={b.id} data-orders-branch={b.slug}>
                <h2 className="mb-3 text-base font-bold">
                  {nameOf(b)} <span className="text-sm font-normal text-ink/50 dark:text-sand/50">· {formatNumber((byBranch.get(b.id) ?? []).length, locale)}</span>
                </h2>
                <ProductOrdersTable
                  listingType={b.listingType as OrderableListingType}
                  listingId={b.listingId}
                  orders={byBranch.get(b.id) ?? []}
                  revalidatePath={path}
                  branchId={b.id}
                  permissions={{ advance: true, cancel: true, delete: false }}
                />
              </section>
            ))}
        </div>
      )}
    </div>
  );
}
