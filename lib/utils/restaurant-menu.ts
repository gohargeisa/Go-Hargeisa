import type { Product, ProductAddon, ProductOptionChoice } from "@/types";

/**
 * Restaurant menus are text-only: individual dish photos are not shown anywhere in a restaurant
 * menu (rows, signature picks, or the dish detail dialog). This is a DISPLAY-time transform only —
 * no product data, database row, image file or storage object is changed. Restaurant cover photos,
 * galleries, logos and every non-restaurant catalog (e.g. Flormar) are unaffected.
 */
export function withoutDishImages(product: Product): Product {
  return {
    ...product,
    image: undefined,
    gallery: [],
    ...(product.variants ? { variants: product.variants.map((v) => ({ ...v, image: undefined })) } : null),
  };
}

export function fmtMenuPrice(n: number): string {
  return Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`;
}

export function localizedAddonName(addon: ProductAddon, locale: string): string {
  if (locale === "ar" && addon.nameAr) return addon.nameAr;
  if (locale === "so" && addon.nameSo) return addon.nameSo;
  return addon.name;
}

export function localizedChoiceLabel(choice: ProductOptionChoice, locale: string): string {
  if (locale === "ar" && choice.labelAr) return choice.labelAr;
  if (locale === "so" && choice.labelSo) return choice.labelSo;
  return choice.label;
}

/** "Small" -> "S" etc. for the compact size/price chips; other labels unchanged. */
export function shortSizeLabel(label: string): string {
  const l = label.toLowerCase();
  if (l.startsWith("small")) return "S";
  if (l.startsWith("medium")) return "M";
  if (l.startsWith("large")) return "L";
  return label;
}
