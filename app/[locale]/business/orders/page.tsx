import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/lib/i18n/config";
import type { OrderableListingType } from "@/types";
import { getActiveListing } from "@/lib/data/business";
import { getProductOrdersForListing } from "@/lib/data/product-orders";
import { ProductOrdersTable } from "@/components/business/product-orders-table";
import { LoadFailed } from "@/components/shared/load-failed";
import { readMultiBranch } from "@/lib/data/branches";

export const metadata: Metadata = { title: "Orders — Dashboard", robots: { index: false } };

export default async function OrdersPage({ params: { locale } }: { params: { locale: Locale } }) {
  const currentPath = `/${locale}/business/orders`;
  const listing = await getActiveListing(locale, currentPath);
  if (!listing) return null;
  // Only categories with categories.supports_products get this page — same
  // gate as /business/products (a listing can only receive orders once it
  // has a real product catalog). redirect() rather than notFound() — see
  // the identical comment in app/[locale]/city-services/[slug]/book/page.tsx.
  if (!listing.supportsProducts) redirect(`/${locale}/business`);
  const listingType = listing.listingType as OrderableListingType;

  const t = await getTranslations({ locale, namespace: "businessDashboard" });
  const orders = await getProductOrdersForListing(listingType, listing.id);
  // A multi-branch business's orders are run by its branch teams and central
  // supervisor (/branches); here they are view-only — the database refuses
  // changes and deletions from this role anyway.
  const branchState = await readMultiBranch(listingType, listing.id);
  const multiBranch = branchState === "yes";
  // Could not find out whether branches run these orders: no actions, and no "no orders" claim.
  const actionsUnknown = branchState === "unknown";

  return (
    <div>
      <div className="mb-6">
        <h1 className="font-display text-2xl font-bold">{t("ordersTitle")}</h1>
        <p className="mt-1 text-sm text-ink/60 dark:text-sand/60">{t("ordersSubtitle")}</p>
      </div>
      {/* Multi-branch only: RLS ("Branch isolation: read orders") shows the business owner only
          orders assigned to a branch — unassigned ones are handled centrally (/branches/unassigned).
          Say so instead of implying there are no orders. Single-location businesses: unchanged. */}
      {multiBranch && orders.ok && orders.data.length > 0 && (
        <p className="mb-4 rounded-xl border border-ink/8 bg-ink/[0.02] px-4 py-3 text-sm text-ink/65 dark:border-white/10 dark:bg-white/5 dark:text-sand/65" role="note">
          {t("multiBranchOrdersNote")}
        </p>
      )}
      {actionsUnknown && orders.ok && orders.data.length > 0 && <LoadFailed what="orderActions" compact />}
      {orders.ok && !(actionsUnknown && orders.data.length === 0) ? (
        <ProductOrdersTable
          listingType={listingType}
          listingId={listing.id}
          orders={orders.data}
          revalidatePath={currentPath}
          permissions={multiBranch || actionsUnknown ? { advance: false, cancel: false, delete: false } : undefined}
          emptyState={multiBranch ? { title: t("multiBranchOrdersEmptyTitle"), description: t("multiBranchOrdersEmptyDescription") } : undefined}
        />
      ) : (
        <LoadFailed what="orders" />
      )}
    </div>
  );
}
