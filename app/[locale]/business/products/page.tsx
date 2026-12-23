import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/lib/i18n/config";
import type { OrderableListingType } from "@/types";
import { getActiveListing } from "@/lib/data/business";
import { ProductsManager } from "@/components/business/products-manager";
import { canEditSharedPrices, getCatalogueMode } from "@/lib/data/branches";
import { loadCatalogueEditorData } from "@/lib/data/catalogue-editor";
import { AddonGroupsManager } from "@/components/business/addon-groups-manager";
import { LoadFailed } from "@/components/shared/load-failed";

export const metadata: Metadata = { title: "Products — Dashboard", robots: { index: false } };

export default async function ProductsPage({ params: { locale } }: { params: { locale: Locale } }) {
  const currentPath = `/${locale}/business/products`;
  const listing = await getActiveListing(locale, currentPath);
  if (!listing) return null;
  // Only listings the universal cart/order system is enabled on get this
  // page — every other listing type has no products table concept.
  // redirect() rather than notFound() — see the identical comment in
  // app/[locale]/city-services/[slug]/book/page.tsx for why.
  if (!listing.supportsProducts) redirect(`/${locale}/business`);
  // supportsProducts is only ever true for OrderableListingType listings —
  // see lib/data/business.ts — so this narrowing is safe.
  const listingType = listing.listingType as OrderableListingType;

  const t = await getTranslations({ locale, namespace: "products" });
  // Same loader as the central supervisor's catalogue screen (/branches/catalogue).
  const { rows, variantsByProduct, addonGroups } = await loadCatalogueEditorData(listingType, listing.id);
  // "full" for every single-location business (unchanged). For a multi-branch
  // business the owner gets "content" (names/descriptions/images only) — add-on
  // prices are shared prices, so the add-on editor is shown only in "full" mode
  // (the database refuses those writes for the owner anyway).
  const catalogueMode = await getCatalogueMode(listingType, listing.id);

  return (
    <div className="max-w-3xl space-y-2">
      <div>
        <h1 className="font-display text-2xl font-bold">{t("pageTitle")}</h1>
        <p className="mt-1 text-sm text-ink/60 dark:text-sand/60">{t("pageSubtitle")}</p>
      </div>

      {catalogueMode === "full" && (
        <div className="pt-4">
          <AddonGroupsManager
            listingType={listingType}
            listingId={listing.id}
            initialGroups={addonGroups}
            products={rows.map((r) => ({ id: r.id, name: r.name }))}
            revalidatePaths={[currentPath]}
          />
        </div>
      )}

      {/* Could not find out who may edit this catalogue: the products stay visible, without tools. */}
      {catalogueMode === "unavailable" && <LoadFailed what="productTools" compact />}

      {!(catalogueMode === "unavailable" && rows.length === 0) && <div className="pt-4">
        <ProductsManager listingId={listing.id} initialProducts={rows} variantsByProduct={variantsByProduct} revalidatePaths={[currentPath]} locale={locale} listingType={listingType} canEditPrices={await canEditSharedPrices(listingType, listing.id)} catalogueMode={catalogueMode === "unavailable" ? "readonly" : catalogueMode} />
      </div>}
    </div>
  );
}
