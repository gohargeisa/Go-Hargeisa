import "server-only";
import type { OrderableListingType } from "@/types";
import { createClient } from "@/lib/supabase/server";
import { mapProduct, mapProductOption, mapProductAddon } from "@/lib/data/mappers";
import { getManagerVariantsByProduct } from "@/lib/data/product-manager-variants";
import type { ProductManagerRow, ProductManagerVariant } from "@/components/business/products-manager";
import type { AddonGroupManagerRow } from "@/components/business/addon-groups-manager";

/**
 * Everything the catalogue editors need for one business: products (+ their
 * options), shades and listing-wide add-on groups. Shared by the business
 * dashboard (/business/products) and the central supervisor's catalogue screen
 * (/branches/catalogue) so both read exactly the same data. Every query runs
 * as the signed-in user, so RLS decides what is returned. Missing optional
 * tables degrade to "none" rather than failing the page (unchanged behaviour).
 */
export async function loadCatalogueEditorData(listingType: OrderableListingType, listingId: string): Promise<{
  rows: ProductManagerRow[];
  variantsByProduct: Record<string, ProductManagerVariant[]>;
  addonGroups: AddonGroupManagerRow[];
}> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("products")
    .select("*")
    .eq("listing_type", listingType)
    .eq("listing_id", listingId)
    .order("sort_order", { ascending: true });

  const products = (data ?? []).map(mapProduct);
  // Shades for the list's per-shade availability toggles (no SKU selected).
  const variantsByProduct = await getManagerVariantsByProduct(supabase, products.map((p) => p.id));

  const { data: optionRows, error: optionError } = await supabase
    .from("product_options")
    .select("*")
    .in("product_id", products.map((p) => p.id))
    .order("sort_order", { ascending: true });
  const optionsByProduct = new Map<string, ProductManagerRow["options"]>();
  if (!optionError) {
    for (const row of optionRows ?? []) {
      const option = mapProductOption(row);
      const list = optionsByProduct.get(option.productId) ?? [];
      list.push(option);
      optionsByProduct.set(option.productId, list);
    }
  }

  // Listing-wide add-on groups (see components/business/addon-groups-manager.tsx
  // and 20260907000017_addon_groups_and_village_side_dishes.sql).
  const { data: groupRows, error: groupError } = await supabase
    .from("addon_groups")
    .select("*")
    .eq("listing_type", listingType)
    .eq("listing_id", listingId)
    .order("sort_order", { ascending: true });

  const { data: groupAddonRows, error: groupAddonError } = groupError
    ? { data: null, error: groupError }
    : await supabase
        .from("product_addons")
        .select("*")
        .in("group_id", (groupRows ?? []).map((g) => g.id))
        .order("sort_order", { ascending: true });

  const { data: assignmentRows, error: assignmentError } = groupError
    ? { data: null, error: groupError }
    : await supabase
        .from("product_addon_groups")
        .select("*")
        .in("group_id", (groupRows ?? []).map((g) => g.id));

  const addonsByGroup = new Map<string, ReturnType<typeof mapProductAddon>[]>();
  if (!groupAddonError) {
    for (const row of groupAddonRows ?? []) {
      const addon = mapProductAddon(row);
      const key = row.group_id as string;
      const list = addonsByGroup.get(key) ?? [];
      list.push(addon);
      addonsByGroup.set(key, list);
    }
  }
  const assignedProductsByGroup = new Map<string, string[]>();
  if (!assignmentError) {
    for (const row of assignmentRows ?? []) {
      const list = assignedProductsByGroup.get(row.group_id) ?? [];
      list.push(row.product_id);
      assignedProductsByGroup.set(row.group_id, list);
    }
  }
  const addonGroups: AddonGroupManagerRow[] = groupError
    ? []
    : (groupRows ?? []).map((g) => ({
        id: g.id,
        name: g.name,
        nameAr: g.name_ar ?? undefined,
        nameSo: g.name_so ?? undefined,
        sortOrder: g.sort_order,
        addons: addonsByGroup.get(g.id) ?? [],
        assignedProductIds: assignedProductsByGroup.get(g.id) ?? [],
      }));

  const rows: ProductManagerRow[] = products.map((p) => ({
    id: p.id,
    name: p.name,
    nameAr: p.nameAr,
    nameSo: p.nameSo,
    description: p.description,
    descriptionAr: p.descriptionAr,
    descriptionSo: p.descriptionSo,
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
    options: optionsByProduct.get(p.id) ?? [],
  }));

  return { rows, variantsByProduct, addonGroups };
}
