import type { Metadata } from "next";
import type { Locale } from "@/lib/i18n/config";
import type { OrderableListingType } from "@/types";
import { resolveCentralPage } from "@/lib/branches/central-page";
import { loadCatalogueEditorData } from "@/lib/data/catalogue-editor";
import { getPreviewFlormarManagerProducts } from "@/lib/data/flormar-local-preview-fixture";
import { branchConsoleText } from "@/lib/i18n/branch-console-messages";
import { CentralNav } from "@/components/branches/central-nav";
import { ShadeEditor, type ShadeEditorProduct } from "@/components/branches/shade-editor";
import { ProductsManager, type ProductManagerRow, type ProductManagerVariant } from "@/components/business/products-manager";
import { AddonGroupsManager, type AddonGroupManagerRow } from "@/components/business/addon-groups-manager";
import { InlineNotFound } from "@/components/shared/inline-not-found";
import { InlineAuthUnavailable } from "@/components/shared/inline-auth-unavailable";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Shared catalogue", robots: { index: false, follow: false } };

/**
 * Central supervisor: the business's ONE shared catalogue and price list —
 * products (create, content, category, global on/off and hidden, prices incl.
 * sale price), shades (add, name/colour/price/availability), product options
 * and add-on prices. Reuses the business dashboard's editors in "full" mode.
 * No permanent deletion of products (platform owner only — the database
 * refuses it for the supervisor; the button is not offered).
 * Branch availability and stock stay per branch (branch dashboard → Products & stock).
 */
export default async function CentralCataloguePage({ params: { locale }, searchParams }: { params: { locale: Locale }; searchParams: { as?: string } }) {
  const m = (k: Parameters<typeof branchConsoleText>[0]) => branchConsoleText(k, locale);
  const path = `/${locale}/branches/catalogue`;
  const central = await resolveCentralPage(locale, path, searchParams.as);
  if (central === "unavailable") return <InlineAuthUnavailable locale={locale} />;
  if (!central) return <InlineNotFound locale={locale} />;
  const { scope, preview, query } = central;

  const sections: { listingType: OrderableListingType; listingId: string; rows: ProductManagerRow[]; variantsByProduct: Record<string, ProductManagerVariant[]>; addonGroups: AddonGroupManagerRow[] }[] = [];
  if (preview) {
    const data = getPreviewFlormarManagerProducts(locale);
    const rows: ProductManagerRow[] = (data?.products ?? []).map((p) => ({
      id: p.id, name: p.name, nameAr: p.nameAr, nameSo: p.nameSo, description: p.description, brand: p.brand, category: p.category, gender: p.gender,
      price: p.price, currency: p.currency, image: p.image, gallery: p.gallery, isAvailable: p.isAvailable, isFeatured: p.isFeatured, isHidden: p.isHidden, sortOrder: p.sortOrder, size: p.size,
    }));
    const variantsByProduct: Record<string, ProductManagerVariant[]> = {};
    for (const p of data?.products ?? []) {
      if (p.variants?.length) variantsByProduct[p.id] = p.variants.map((v) => ({ id: v.id, name: v.name, shadeName: v.shadeName, shadeCode: v.shadeCode, hexColor: v.hexColor, image: v.image, price: v.price, isAvailable: v.isAvailable }));
    }
    sections.push({ listingType: "city_service", listingId: scope.listings[0].listingId, rows, variantsByProduct, addonGroups: [] });
  } else {
    for (const l of scope.listings) {
      const d = await loadCatalogueEditorData(l.listingType as OrderableListingType, l.listingId);
      sections.push({ listingType: l.listingType as OrderableListingType, listingId: l.listingId, ...d });
    }
  }

  return (
    <div className="container-px mx-auto max-w-5xl pb-10 pt-[calc(env(safe-area-inset-top)+5.5rem)]" data-testid="central-catalogue">
      {preview && <p className="mb-4 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900" role="note">{m("previewBanner")}</p>}
      <h1 className="font-display text-2xl font-bold">{m("centralTitle")}</h1>
      <CentralNav locale={locale} active="catalogue" query={query} />
      <p className="mt-4 max-w-3xl text-sm text-ink/60 dark:text-sand/60">{m("catalogueHint")}</p>

      {sections.map((s) => {
        const shadeProducts: ShadeEditorProduct[] = s.rows.map((r) => ({ id: r.id, name: r.name, price: r.price, shades: s.variantsByProduct[r.id] ?? [] }));
        return (
          <div key={s.listingId} className="mt-6 space-y-8">
            {!preview && (
              <section>
                <h2 className="mb-3 text-base font-bold">{m("addonsTitle")}</h2>
                <AddonGroupsManager listingType={s.listingType} listingId={s.listingId} initialGroups={s.addonGroups} products={s.rows.map((r) => ({ id: r.id, name: r.name }))} revalidatePaths={[path]} />
              </section>
            )}
            <section>
              <h2 className="mb-3 text-base font-bold">{m("shadesTitle")}</h2>
              <ShadeEditor products={shadeProducts} locale={locale} readOnly={preview} revalidate={path} />
            </section>
            <section>
              <ProductsManager
                listingId={s.listingId}
                initialProducts={s.rows}
                variantsByProduct={s.variantsByProduct}
                revalidatePaths={[path]}
                locale={locale}
                listingType={s.listingType}
                canEditPrices={!preview}
                catalogueMode={preview ? "readonly" : "full"}
                canDelete={scope.isPlatformOwner}
              />
            </section>
          </div>
        );
      })}
    </div>
  );
}
