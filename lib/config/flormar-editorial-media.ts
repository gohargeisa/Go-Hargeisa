import type { Locale } from "@/lib/i18n/config";

/**
 * Flormar Hargeisa — model photography for the homepage beauty block.
 *
 * ONLY photos that already exist in this project are used: the business owner's own Flormar Hargeisa
 * campaign shoot in public/images/partners/flormar/campaign/ (supplied by the owner, see
 * lib/config/flormar-campaigns.ts). No image from flormar.com, no stock photo, nothing AI-generated.
 *
 * A model photo is attached to a product ONLY on a clear, already-confirmed match, by SKU family
 * (the 8-char parent SKU, the same `base8` the storefront uses). The SKU is matched server-side and
 * never reaches the page. Today exactly one product qualifies:
 *  - 33000021 Silk Matte Liquid Lipstick — the red lip-lacquer tube the model applies is the product
 *    the campaign config already confirmed against the catalogue's own pack shot
 *    (flormar-campaigns.ts → "silk-matte-red-lip").
 * Not matched on purpose (no clear match — the product keeps its own pack shot only):
 *  - the foundation bottle (campaign-02.jpg / campaign-hero-foundation.png) reads "PERFECT COVERAGE …
 *    MATTE FOUNDATION", while the catalogue product (31000246) is "Perfect Coverage Foundation" — it
 *    may be a different product line;
 *  - mascara (campaign-04.jpg, campaign-hero-mascara-clean.webp), blush/powder compact
 *    (campaign-05.jpg, campaign-hero-blush.webp), lip gloss (campaign-hero-lips.png), and
 *    campaign-03.jpg (two unidentified products): the packaging shows no product-line name, and the
 *    owner chose not to link them (flormar-campaigns.ts).
 */
export interface FlormarLook {
  /** 8-char parent SKU family the photo shows. */
  skuFamily: string;
  src: string;
  width: number;
  height: number;
  /** Where the photo already lives in the project / who supplied it. */
  source: string;
  alt: Record<Locale, string>;
}

export const FLORMAR_PRODUCT_LOOKS: readonly FlormarLook[] = [
  {
    skuFamily: "33000021",
    src: "/images/partners/flormar/campaign/campaign-01.jpg",
    width: 720,
    height: 1080,
    source: "Flormar Hargeisa owner campaign shoot (public/images/partners/flormar/campaign/campaign-01.jpg)",
    alt: {
      en: "Model applying Flormar Silk Matte Liquid Lipstick in red — Flormar Hargeisa campaign",
      ar: "عارضة تضع أحمر الشفاه السائل Silk Matte من فلورمار باللون الأحمر — حملة فلورمار هرجيسا",
      so: "Moodel marsanaysa Flormar Silk Matte Liquid Lipstick casaan ah — ololaha Flormar Hargeisa",
    },
  },
];

/**
 * Brand photo for the beauty block when no product with a confirmed model photo is on show. It is a
 * campaign image for the shop as a whole (links to "Shop all"), never presented as a specific product.
 */
export const FLORMAR_BRAND_EDITORIAL: Omit<FlormarLook, "skuFamily"> = {
  src: "/images/partners/flormar/campaign/campaign-01.jpg",
  width: 720,
  height: 1080,
  source: "Flormar Hargeisa owner campaign shoot (public/images/partners/flormar/campaign/campaign-01.jpg)",
  alt: {
    en: "Flormar Hargeisa campaign",
    ar: "حملة فلورمار هرجيسا",
    so: "Ololaha Flormar Hargeisa",
  },
};

/** The confirmed model photo for a product, by its SKU family; null when there is no clear match. */
export function flormarLookForSku(sku: string | null | undefined): FlormarLook | null {
  const family = (sku ?? "").split("-")[0]?.slice(0, 8) ?? "";
  if (family.length !== 8) return null;
  return FLORMAR_PRODUCT_LOOKS.find((l) => l.skuFamily === family) ?? null;
}
