import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Locale } from "@/lib/i18n/config";
import { requireUser } from "@/lib/supabase/guards";
import { createClient } from "@/lib/supabase/server";
import { getMyAccessibleBranches, roleAtLeast } from "@/lib/auth/branch-access";
import { previewConsole } from "@/lib/branches/console-context";
import { branchConsoleText } from "@/lib/i18n/branch-console-messages";
import { formatDate } from "@/lib/i18n/format-date";
import { branchName, type PartnerBranch } from "@/lib/branches/types";
import { LegacyOrderAssigner } from "@/components/branches/legacy-order-assigner";
import { CentralNav } from "@/components/branches/central-nav";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Unassigned earlier orders", robots: { index: false, follow: false } };

interface LegacyRow {
  id: string;
  listing_type: string;
  listing_id: string;
  order_reference: string;
  customer_name: string;
  fulfillment_city: string | null;
  status: string;
  created_at: string;
}

/**
 * Earlier orders of a multi-branch business that couldn't be assigned to a
 * branch reliably (branch_id NULL). Platform owner + central supervisor only —
 * the database (RLS) hides them from everyone else, incl. the business owner,
 * branch managers and staff; customers still see their own orders elsewhere.
 */
export default async function UnassignedOrdersPage({ params: { locale }, searchParams }: { params: { locale: Locale }; searchParams: { as?: string } }) {
  const m = (k: Parameters<typeof branchConsoleText>[0]) => branchConsoleText(k, locale);
  const path = `/${locale}/branches/unassigned`;
  const nameOf = (b: PartnerBranch) => branchName({ name: b.name, nameAr: b.nameAr, nameSo: b.nameSo, label: b.cityLabel }, locale);

  let central: PartnerBranch[] = [];
  let rows: LegacyRow[] = [];
  const preview = previewConsole(searchParams.as);
  if (preview) {
    if (preview.persona !== "supervisor") notFound();
    central = preview.branches; // local preview: no orders exist, nothing is invented
  } else {
    const user = await requireUser(locale, path);
    if (!user) notFound();
    central = (await getMyAccessibleBranches()).filter((a) => roleAtLeast(a.role, "supervisor")).map((a) => a.branch);
    if (central.length === 0) notFound();
    const listingIds = [...new Set(central.map((b) => b.listingId))];
    const supabase = await createClient();
    const { data } = await supabase
      .from("product_orders")
      .select("id, listing_type, listing_id, order_reference, customer_name, fulfillment_city, status, created_at")
      .is("branch_id" as never, null)
      .in("listing_id", listingIds)
      .order("created_at", { ascending: false })
      .limit(500);
    rows = (data ?? []) as unknown as LegacyRow[];
  }

  return (
    <div className="container-px mx-auto max-w-6xl pb-10 pt-[calc(env(safe-area-inset-top)+5.5rem)]" data-testid="unassigned-orders">
      {preview && <p className="mb-4 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900" role="note">{m("previewBanner")}</p>}
      <Link href={`/${locale}/branches${preview ? `?as=${preview.persona}` : ""}`} className="text-xs font-semibold text-primary hover:underline">
        {m("title")}
      </Link>
      <h1 className="font-display text-2xl font-bold">{m("unassignedTitle")}</h1>
      <CentralNav locale={locale} active="unassigned" query={preview ? `?as=${preview.persona}` : ""} />
      <p className="mt-1 max-w-3xl text-sm text-ink/60 dark:text-sand/60">{m("unassignedHint")}</p>
      {rows.length === 0 ? (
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
