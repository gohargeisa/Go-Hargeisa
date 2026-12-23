import { Suspense, cache } from "react";
import Link from "next/link";
import { branchConsolePlural, branchConsoleText } from "@/lib/i18n/branch-console-messages";
import { formatNumber } from "@/lib/i18n/format-number";
import { getMyAccessibleBranches, roleAtLeast } from "@/lib/auth/branch-access";
import { countUnassignedOrders } from "@/lib/data/branch-console";

export type CentralSection = "overview" | "catalogue" | "orders" | "returns" | "loyalty" | "staff" | "unassigned";

const ITEMS: { key: CentralSection; href: string; label: Parameters<typeof branchConsoleText>[0] }[] = [
  { key: "overview", href: "", label: "navOverview" },
  { key: "catalogue", href: "/catalogue", label: "navCatalogue" },
  { key: "orders", href: "/orders", label: "navOrders" },
  { key: "returns", href: "/returns", label: "navReturns" },
  { key: "loyalty", href: "/loyalty", label: "navLoyalty" },
  { key: "staff", href: "/staff", label: "navStaff" },
  { key: "unassigned", href: "/unassigned", label: "navUnassigned" },
];

/**
 * How many orders of the caller's OWN businesses still have no branch (exact count, same filter as
 * the unassigned page's list). Scope = branches where the caller is supervisor or platform owner,
 * from the database (getMyAccessibleBranches is request-cached). Request-cached itself, so the
 * badge and the orders-page note share ONE query. `null` = could not be counted → nothing is shown.
 */
const unassignedForCaller = cache(async function _unassignedForCaller(): Promise<number | null> {
  try {
    const central = (await getMyAccessibleBranches()).filter((a) => roleAtLeast(a.role, "supervisor")).map((a) => a.branch);
    return await countUnassignedOrders(central);
  } catch {
    return null;
  }
});

function Badge({ count, locale }: { count: number; locale: string }) {
  const formatted = formatNumber(count, locale);
  return (
    <span
      className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-amber-800 dark:bg-amber-400/15 dark:text-amber-300"
      aria-label={branchConsoleText("unassignedCount", locale, { count: formatted })}
      data-testid="unassigned-count-badge"
    >
      {formatted}
    </span>
  );
}

async function LoadedBadge({ locale }: { locale: string }) {
  const count = await unassignedForCaller();
  return count && count > 0 ? <Badge count={count} locale={locale} /> : null;
}

async function OrdersNote({ locale }: { locale: string }) {
  const count = await unassignedForCaller();
  if (!count || count <= 0) return null;
  return (
    <p className="mt-3 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200" role="note" data-testid="orders-unassigned-note">
      {branchConsolePlural("ordersUnassignedNote", locale, count, formatNumber(count, locale))}{" "}
      <Link href={`/${locale}/branches/unassigned`} className="font-semibold underline">
        {branchConsolePlural("assignThem", locale, count)}
      </Link>
    </p>
  );
}

/**
 * Navigation of the central supervisor dashboard (/branches/*). Shown only to central roles.
 *
 * The nav itself never waits for the count: the badge (and the note on the orders page) are
 * streamed in separately inside <Suspense> with no fallback, so the page content is not held back
 * by an extra round trip (2026-12-21). Pass `unassignedTotal` when the page already knows the exact
 * number (the unassigned page) — then nothing is queried; `null` there = unknown → no badge.
 */
export function CentralNav({
  locale,
  active,
  query = "",
  unassignedTotal,
}: {
  locale: string;
  active: CentralSection;
  query?: string;
  unassignedTotal?: number | null;
}) {
  // Local preview (?as=…) has no real orders: nothing is read or invented.
  const preview = !!query;
  const known = unassignedTotal !== undefined;
  return (
    <>
      {/* md+: tabs that do not fit wrap to a second row instead of being clipped (the last tab carries the
          count badge). Phones keep the horizontal swipe. */}
      <nav className="gh-console-nav mt-5 flex gap-1 overflow-x-auto border-b border-ink/8 dark:border-white/10 md:flex-wrap md:overflow-x-visible" aria-label={branchConsoleText("centralTitle", locale)} data-testid="central-nav">
        {ITEMS.map((it) => (
          <Link
            key={it.key}
            href={`/${locale}/branches${it.href}${query}`}
            aria-current={it.key === active ? "page" : undefined}
            className={`flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-semibold ${it.key === active ? "border-primary text-primary" : "border-transparent text-ink/60 hover:text-ink dark:text-sand/60"}`}
            data-central-nav={it.key}
          >
            {branchConsoleText(it.label, locale)}
            {it.key === "unassigned" && !preview &&
              (known ? (
                unassignedTotal && unassignedTotal > 0 ? <Badge count={unassignedTotal} locale={locale} /> : null
              ) : (
                <Suspense fallback={null}>
                  <LoadedBadge locale={locale} />
                </Suspense>
              ))}
          </Link>
        ))}
      </nav>
      {active === "orders" && !preview && (
        <Suspense fallback={null}>
          <OrdersNote locale={locale} />
        </Suspense>
      )}
    </>
  );
}
