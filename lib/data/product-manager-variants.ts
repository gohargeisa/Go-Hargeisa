import type { SupabaseClient } from "@supabase/supabase-js";
import type { ProductManagerVariant } from "@/components/business/products-manager";

interface VariantRow {
  id: string;
  product_id: string;
  name: string;
  shade_name: string | null;
  shade_code: string | null;
  hex_color: string | null;
  image: string | null;
  price: number | null;
  is_available: boolean;
  sort_order: number;
}

/**
 * Shades (product_variants) for the product-management list, grouped by product id. Selects only
 * what the list displays — never the SKU. Chunked so a large catalogue (~225 products) never builds
 * an over-long request; any error (e.g. the table missing in an environment) just means "no shades".
 */
export async function getManagerVariantsByProduct(
  supabase: SupabaseClient,
  productIds: string[]
): Promise<Record<string, ProductManagerVariant[]>> {
  const out: Record<string, ProductManagerVariant[]> = {};
  for (let i = 0; i < productIds.length; i += 100) {
    const chunk = productIds.slice(i, i + 100);
    const { data, error } = await supabase
      .from("product_variants")
      .select("id, product_id, name, shade_name, shade_code, hex_color, image, price, is_available, sort_order")
      .in("product_id", chunk)
      .order("sort_order", { ascending: true });
    if (error) return out;
    for (const row of (data ?? []) as VariantRow[]) {
      (out[row.product_id] ??= []).push({
        id: row.id,
        name: row.name,
        shadeName: row.shade_name ?? undefined,
        shadeCode: row.shade_code ?? undefined,
        hexColor: row.hex_color ?? undefined,
        image: row.image ?? undefined,
        price: row.price ?? undefined,
        isAvailable: row.is_available,
      });
    }
  }
  return out;
}
