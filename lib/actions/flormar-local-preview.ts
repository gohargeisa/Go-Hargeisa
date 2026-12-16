"use server";

/**
 * LOCAL DEVELOPMENT PREVIEW ONLY — the file-backed counterparts of quickUpdateProduct /
 * setVariantAvailability (lib/actions/products.ts) for the local Flormar manager
 * (/preview/flormar-manage). They write ONLY to .local-preview/flormar-overrides.json and refuse to
 * run unless isFlormarLocalPreviewEnabled() (development, preview flags on, no Supabase, not Vercel).
 * Same validation as the database actions: valid non-negative price; a product can't become visible
 * with a quality error.
 */
import { revalidatePath } from "next/cache";
import { validateProductListing } from "@/lib/validation/partner-quality";
import { writeOverrides } from "@/lib/data/flormar-local-preview-store";
import { FLORMAR_PREVIEW_SERVICE_ID, getPreviewFlormarManagerProducts, isFlormarLocalPreviewEnabled } from "@/lib/data/flormar-local-preview-fixture";
import type { ProductListingType, ProductQuickPatch } from "@/lib/actions/products";

function guard(listingId: string, listingType: ProductListingType) {
  if (!isFlormarLocalPreviewEnabled()) throw new Error("The local preview is not enabled.");
  if (listingId !== FLORMAR_PREVIEW_SERVICE_ID || listingType !== "city_service") throw new Error("Not authorized.");
}

export async function localQuickUpdateProduct(
  productId: string,
  listingId: string,
  patch: ProductQuickPatch,
  revalidatePaths: string[],
  listingType: ProductListingType
): Promise<{ ok: boolean; error?: string }> {
  guard(listingId, listingType);
  const product = getPreviewFlormarManagerProducts("en")?.products.find((p) => p.id === productId);
  if (!product) return { ok: false, error: "Product not found." };
  if (patch.price !== undefined && patch.price !== null && (!Number.isFinite(patch.price) || patch.price < 0)) {
    return { ok: false, error: "Enter a valid price." };
  }
  const price = patch.price !== undefined ? patch.price : (product.price ?? null);
  const isHidden = patch.isHidden !== undefined ? patch.isHidden : product.isHidden;
  const quality = validateProductListing({ name: product.name, price });
  if (!isHidden && quality.errors.length > 0) return { ok: false, error: `Can't publish yet: ${quality.errors.map((e) => e.message).join(" ")}` };

  writeOverrides((o) => {
    const entry = { ...(o.products[productId] ?? {}) };
    if (patch.price !== undefined) entry.price = patch.price;
    if (patch.isAvailable !== undefined) entry.isAvailable = patch.isAvailable;
    if (patch.isHidden !== undefined) entry.isHidden = patch.isHidden;
    o.products[productId] = entry;
  });
  for (const path of revalidatePaths) revalidatePath(path);
  return { ok: true };
}

export async function localSetVariantAvailability(
  variantId: string,
  productId: string,
  listingId: string,
  isAvailable: boolean,
  revalidatePaths: string[],
  listingType: ProductListingType
): Promise<{ ok: boolean; error?: string }> {
  guard(listingId, listingType);
  const product = getPreviewFlormarManagerProducts("en")?.products.find((p) => p.id === productId);
  if (!product?.variants?.some((v) => v.id === variantId)) return { ok: false, error: "Not authorized." };
  writeOverrides((o) => {
    o.shades[variantId] = { isAvailable };
  });
  for (const path of revalidatePaths) revalidatePath(path);
  return { ok: true };
}
