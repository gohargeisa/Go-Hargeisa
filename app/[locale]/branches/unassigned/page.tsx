import type { Metadata } from "next";
import Link from "next/link";
import type { Locale } from "@/lib/i18n/config";
import { requireUser } from "@/lib/supabase/guards";
import { getMyAccessibleBranches, roleAtLeast } from "@/lib/auth/branch-access";
import { previewConsole } from "@/lib/branches/console-context";
import { branchConsoleText } from "@/lib/i18n/branch-console-messages";
import { formatDate } from "@/lib/i18n/format-date";
import { formatNumber } from "@/lib/i18n/format-number";
import { branchName, type PartnerBranch } from "@/lib/branches/types";
import { LegacyOrderAssigner } from "@/components/branches/legacy-order-assigner";
import { AssignFlash } from "@/components/branches/assign-flash";
import { CentralNav } from "@/components/branches/central-nav";
import { InlineNotFound } from "@/components/shared/inline-not-found";
import { InlineAuthUnavailable } from "@/components/shared/inline-auth-unavailable";
import { AUTH_UNAVAILABLE, unlessUnavailable } from "@/lib/auth/unavailable-error";
import { getUnassignedOrders, type UnassignedOrderRow } from "@/lib/data/branch-console";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Unassigned earlier orders", robots: { index: false, follow: false } };

/**
 * Earlier orders of a multi-branch business that couldn't be assigned to a
 * branch reliably (branch_id NULL). Platform owner + central supervisor only —
 * the database (RLS) hides them from everyone else, incl. the business owner,
 * branch managers and staff; customers still see their own orders elsewhere.
 */
export default async function UnassignedOrdersPage({ params: { locale }, searchParams }: { params: { locale: Locale }; searchParams: { as?: string } }) {
  const m = (k: Parameters<typeof branchConsoleText>[0], v?: Record<string, string | number>) => branchConsoleText(k, locale, v);
  const path = `/${locale}/branches/unassigned`;
  const nameOf = (b: PartnerBranch) => branchName({ name: b.name, nameAr: b.nameAr, nameSo: b.nameSo, label: b.cityLabel }, locale);

  let central: PartnerBranch[] = [];
  let rows: UnassignedOrderRow[] = [];
  let loadFailed = false;
  let total = 0;
  const preview = previewConsole(searchParams.as);
  if (preview) {
    if (preview.persona !== "supervisor") return <InlineNotFound locale={locale} />;
    central = preview.branches; // local preview: no orders exist, nothing is invented
  } else {
    const user = await requireUser(locale, path);
    if (!user) return <InlineNotFound locale={locale} />;
    const access = await unlessUnavailable(getMyAccessibleBranches());
    if (access === AUTH_UNAVAILABLE) return <InlineAuthUnavailable locale={locale} />;
    central = access.filter((a) => roleAtLeast(a.role, "supervisor")).map((a) => a.branch);
    if (central.length === 0) return <InlineNotFound locale={locale} />;
    // Scoped to the caller's own businesses (listing_type + listing_id); a failed read is reported
    // as such instead of "No unassigned orders" (2026-12-21).
    const result = await getUnassignedOrders(central);
    rows = result.rows;
    loadFailed = result.error;
    total = result.total;
  }

  return (
    <div className="container-px mx-auto max-w-6xl pb-10 pt-[calc(env(safe-area-inset-top)+5.5rem)]" data-testid="unassigned-orders">
      {preview && <p className="mb-4 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900" role="note">{m("previewBanner")}</p>}
      <Link href={`/${locale}/branches${preview ? `?as=${preview.persona}` : ""}`} className="text-xs font-semibold text-primary hover:underline">
        {m("title")}
      </Link>
      <h1 className="font-display text-2xl font-bold">{m("unassignedTitle")}</h1>
      {/* Assignment confirmations live here, outside the list: the assigned order leaves the list on refresh. */}
      <AssignFlash />
      {/* The page already knows the exact total (same query as the list): the nav badge reuses it instead of counting again. */}
      <CentralNav locale={locale} active="unassigned" query={preview ? `?as=${preview.persona}` : ""} unassignedTotal={preview ? undefined : loadFailed ? null : total} />
      <p className="mt-1 max-w-3xl text-sm text-ink/60 dark:text-sand/60">{m("unassignedHint")}</p>
      {!loadFailed && rows.length > 0 && (
        <p className="mt-3 text-sm font-semibold" data-testid="unassigned-count">
          {m("unassignedCount", { count: formatNumber(total, locale) })}
          {rows.length < total && (
            <span className="ms-2 font-normal text-ink/60 dark:text-sand/60" data-testid="unassigned-showing">
              {m("unassignedShowingNewest", { shown: formatNumber(rows.length, locale), total: formatNumber(total, locale) })}
            </span>
          )}
        </p>
      )}
      {loadFailed ? (
        <p className="mt-6 rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:bg-red-400/10 dark:text-red-300" role="alert" data-testid="unassigned-load-failed">
          {m("unassignedLoadFailed")}
        </p>
      ) : rows.length === 0 ? (
        <p className="mt-6 text-sm text-ink/55 dark:text-sand/55">{m("noUnassigned")}</p>
      ) : (
        <ul className="mt-6 space-y-3">
          {rows.map((o) => (
            <li key={o.id} className="rounded-xl2 border border-ink/8 p-4 dark:border-white/10" data-legacy-order={o.id}>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                <span className="font-semibold">{o.order_reference}</span>
                <span>{o.customer_name}</span>
                <span className="text-ink/55 dark:text-sand/55">{formatDate(new Date(o.created_at), locale, { day: "numeric", month: "short", year: "numeric" })}</span>
                <span className="text-ink/55 dark:text-sand/55">
                  {m("recordedCity")}: <strong>{o.fulfillment_city?.trim() ? o.fulfillment_city : m("noCity")}</strong>
                </span>
              </div>
              <LegacyOrderAssigner
                orderId={o.id}
                reference={o.order_reference}
                branches={central.filter((b) => b.listingId === o.listing_id).map((b) => ({ id: b.id, name: nameOf(b) }))}
                locale={locale}
                readOnly={!!preview}
                revalidate={path}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
