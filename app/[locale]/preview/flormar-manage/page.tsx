import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Locale } from "@/lib/i18n/config";
import { ProductsManager, type ProductManagerRow, type ProductManagerVariant } from "@/components/business/products-manager";
import { FLORMAR_PREVIEW_SERVICE_ID, getPreviewFlormarManagerProducts } from "@/lib/data/flormar-local-preview-fixture";
import { localQuickUpdateProduct, localSetVariantAvailability } from "@/lib/actions/flormar-local-preview";
import { productManagerText } from "@/lib/i18n/product-manager-messages";

// Private, development-only: noindex, never linked, 404 outside the local preview.
export const metadata: Metadata = {
  title: "Flormar Products — Local Manager Preview",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

const COPY = {
  title: { en: "Flormar Hargeisa — product management (local preview)", ar: "فلورمار هرجيسا — إدارة المنتجات (معاينة محلية)", so: "Flormar Hargeisa — maamulka alaabta (muuqaal maxalli ah)" },
  sources: {
    en: "{official} products from the official Flormar catalogue · {matched} linked to a Hargeisa retail price by exact product code/barcode · products without a Hargeisa price start unavailable.",
    ar: "{official} منتجًا من كتالوج فلورمار الرسمي · {matched} مرتبطة بسعر بيع في هرجيسا عبر رمز المنتج/الباركود المطابق تمامًا · المنتجات بلا سعر في هرجيسا تبدأ غير متوفرة.",
    so: "{official} alaab oo ka timid buugga rasmiga ah ee Flormar · {matched} ayaa ku xiran qiimaha tafaariiqda Hargeysa iyadoo la adeegsanayo koodka/baarkoodka saxda ah · alaabta aan qiimo Hargeysa lahayn waxay ku bilaabmaan iyagoo aan diyaar ahayn.",
  },
  viewStore: { en: "Open the Flormar page", ar: "افتح صفحة فلورمار", so: "Fur bogga Flormar" },
} as const;

export default async function FlormarManagePreviewPage({ params: { locale } }: { params: { locale: Locale } }) {
  const data = getPreviewFlormarManagerProducts(locale);
  if (!data) notFound();

  const rows: ProductManagerRow[] = data.products.map((p) => ({
    id: p.id,
    name: p.name,
    nameAr: p.nameAr,
    nameSo: p.nameSo,
    description: p.description,
    brand: p.brand,
    category: p.category,
    gender: p.gender,
    price: p.price,
    currency: p.currency,
    image: p.image,
    gallery: p.gallery,
    isAvailable: p.isAvailable,
    isFeatured: p.isFeatured,
    isHidden: p.isHidden,
    sortOrder: p.sortOrder,
    size: p.size,
  }));
  const variantsByProduct: Record<string, ProductManagerVariant[]> = {};
  for (const p of data.products) {
    if (p.variants?.length) {
      variantsByProduct[p.id] = p.variants.map((v) => ({
        id: v.id,
        name: v.name,
        shadeName: v.shadeName,
        shadeCode: v.shadeCode,
        hexColor: v.hexColor,
        image: v.image,
        price: v.price,
        isAvailable: v.isAvailable,
      }));
    }
  }
  const path = `/${locale}/preview/flormar-manage`;

  return (
    <div className="container-px mx-auto max-w-5xl space-y-4 pb-16 pt-[calc(env(safe-area-inset-top)+5.5rem)]">
      <div className="rounded-xl2 border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold leading-relaxed text-amber-900" role="note" data-local-banner>
        {productManagerText("previewBanner", locale)}
      </div>
      <h1 className="font-display text-2xl font-bold">{COPY.title[locale] ?? COPY.title.en}</h1>
      <p className="text-sm text-ink/60 dark:text-sand/60" data-source-summary>
        {(COPY.sources[locale] ?? COPY.sources.en).replace("{official}", String(data.officialCount)).replace("{matched}", String(data.matchedCount))}
      </p>
      <Link href={`/${locale}/city-services/flormar-hargeisa`} className="inline-block text-sm font-semibold text-primary-700 underline">
        {COPY.viewStore[locale] ?? COPY.viewStore.en}
      </Link>
      <ProductsManager
        listingId={FLORMAR_PREVIEW_SERVICE_ID}
        initialProducts={rows}
        variantsByProduct={variantsByProduct}
        revalidatePaths={[path, `/${locale}/city-services/flormar-hargeisa`]}
        locale={locale}
        listingType="city_service"
        actions={{ quickUpdate: localQuickUpdateProduct, setVariantAvailability: localSetVariantAvailability }}
        allowFullEditing={false}
      />
    </div>
  );
}
