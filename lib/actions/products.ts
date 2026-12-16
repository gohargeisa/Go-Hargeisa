"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { hasBusinessGrantPermission } from "@/lib/data/access-control";
import { isBrandSupervisorOf } from "@/lib/auth/brand-supervisor";
import { validateProductListing, qualityStatusFor, type QualityStatus } from "@/lib/validation/partner-quality";
import type { ProductCategory, ProductGender, GalleryImage, OrderableListingType } from "@/types";

export interface ProductInput {
  name: string;
  nameAr?: string;
  nameSo?: string;
  description?: string;
  descriptionAr?: string;
  descriptionSo?: string;
  brand?: string;
  category?: ProductCategory;
  gender?: ProductGender;
  price?: number;
  currency: string;
  image?: string;
  gallery: GalleryImage[];
  isAvailable: boolean;
  isFeatured: boolean;
  isHidden: boolean;
  sortOrder?: number;
  /** Free-text size/variant descriptor (e.g. "50ml", "Large", "Set of 3") — optional, most products won't need it. */
  size?: string;
}

export type ProductListingType = OrderableListingType;

const LISTING_TABLE: Record<ProductListingType, "city_services" | "services" | "cafes" | "restaurants"> = {
  city_service: "city_services",
  service: "services",
  cafe: "cafes",
  restaurant: "restaurants",
};

/**
 * Products authorize via their PARENT listing's owner_id, not a column of
 * their own — same shape as lib/actions/hotel-rooms.ts's
 * assertCanManageRoom (hotels.owner_id) and lib/actions/city-services.ts's
 * assertCanEditCityService. RLS on `products` mirrors this same check
 * server-side as the authoritative gate. `listingType` picks which parent
 * table owns the listing — any OrderableListingType.
 */
async function assertCanManageProduct(listingId: string, listingType: ProductListingType) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in.");

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  const role = (profile as { role: string } | null)?.role;

  if (role === "owner") return supabase;

  if (role === "business_owner") {
    const table = LISTING_TABLE[listingType];
    const { data: listing } = await supabase.from(table).select("owner_id").eq("id", listingId).single();
    if ((listing as { owner_id: string | null } | null)?.owner_id === user.id) return supabase;
  }

  // Central supervisor of THIS business (database-answered; multi-branch only).
  if (await isBrandSupervisorOf(supabase, listingType, listingId)) return supabase;

  if (await hasBusinessGrantPermission(user.id, listingType, listingId, "businesses_edit")) return supabase;

  throw new Error("Not authorized.");
}

function toPayload(input: ProductInput, listingId: string, listingType: ProductListingType) {
  return {
    listing_type: listingType,
    listing_id: listingId,
    name: input.name.trim(),
    name_ar: input.nameAr?.trim() || null,
    name_so: input.nameSo?.trim() || null,
    description: input.description?.trim() || null,
    description_ar: input.descriptionAr?.trim() || null,
    description_so: input.descriptionSo?.trim() || null,
    brand: input.brand?.trim() || null,
    category: input.category ?? null,
    gender: input.gender ?? null,
    price: input.price ?? null,
    currency: input.currency || "USD",
    image: input.image || null,
    gallery: input.gallery,
    is_available: input.isAvailable,
    is_featured: input.isFeatured,
    is_hidden: input.isHidden,
    sort_order: input.sortOrder ?? 0,
    size: input.size?.trim() || null,
  };
}

export interface ProductSaveResult {
  ok: boolean;
  error?: string;
  /** Non-blocking status from validateProductListing (Partner Production
   * Quality System — lib/validation/partner-quality.ts), set on every save,
   * hidden or visible — informational only, never used on its own to stop
   * a draft from saving. A `blocked` status DOES stop the write when it
   * accompanies a save that would make the product visible; see
   * productQualityGate below for the one place that rule lives. */
  qualityStatus?: QualityStatus;
  qualityIssues?: string[];
}

/**
 * The one place "draft always saves, publishing blocks on hard errors
 * only, warnings never block" is decided — both createProduct and
 * updateProduct call this instead of duplicating the rule. Saving hidden
 * (isHidden: true) never blocks regardless of errors, which is what lets
 * an incomplete product exist as a draft; isHidden: false is the one save
 * a hard error can block.
 */
function productQualityGate(
  input: ProductInput
): { blocked: false; qualityStatus: QualityStatus; qualityIssues: string[] } | { blocked: true; error: string; qualityStatus: QualityStatus; qualityIssues: string[] } {
  const quality = validateProductListing({ name: input.name, price: input.price ?? null });
  const qualityIssues = [...quality.errors, ...quality.warnings].map((issue) => issue.message);
  const qualityStatus = qualityStatusFor(quality);

  if (!input.isHidden && quality.errors.length > 0) {
    return { blocked: true, error: `Can't publish yet: ${quality.errors.map((e) => e.message).join(" ")}`, qualityStatus, qualityIssues };
  }
  return { blocked: false, qualityStatus, qualityIssues };
}

export async function createProduct(
  listingId: string,
  input: ProductInput,
  revalidatePaths: string[],
  listingType: ProductListingType = "city_service"
): Promise<ProductSaveResult> {
  const supabase = await assertCanManageProduct(listingId, listingType);

  const gate = productQualityGate(input);
  if (gate.blocked) return { ok: false, error: gate.error, qualityStatus: gate.qualityStatus, qualityIssues: gate.qualityIssues };

  const { error } = await supabase.from("products").insert(toPayload(input, listingId, listingType) as never);
  if (error) return { ok: false, error: error.message };

  for (const path of revalidatePaths) revalidatePath(path);
  return { ok: true, qualityStatus: gate.qualityStatus, qualityIssues: gate.qualityIssues };
}

export async function updateProduct(
  productId: string,
  listingId: string,
  input: ProductInput,
  revalidatePaths: string[],
  listingType: ProductListingType = "city_service"
): Promise<ProductSaveResult> {
  const supabase = await assertCanManageProduct(listingId, listingType);

  const gate = productQualityGate(input);
  if (gate.blocked) return { ok: false, error: gate.error, qualityStatus: gate.qualityStatus, qualityIssues: gate.qualityIssues };

  const { error } = await supabase
    .from("products")
    .update({ ...toPayload(input, listingId, listingType), updated_at: new Date().toISOString() } as never)
    .eq("id", productId);
  if (error) return { ok: false, error: error.message };

  for (const path of revalidatePaths) revalidatePath(path);
  return { ok: true, qualityStatus: gate.qualityStatus, qualityIssues: gate.qualityIssues };
}

/** Fields the product list can change in place, without opening the full form. Images, names,
 * descriptions and everything else are never touched by these quick edits. */
export interface ProductQuickPatch {
  price?: number | null;
  isAvailable?: boolean;
  isHidden?: boolean;
}

/**
 * Quick in-list edit (retail price / availability / show-hide). Same authorization as
 * updateProduct, plus an explicit check that the product belongs to `listingId`. The quality gate
 * runs on the merged result, so a product can't become visible without a valid price/name.
 */
export async function quickUpdateProduct(
  productId: string,
  listingId: string,
  patch: ProductQuickPatch,
  revalidatePaths: string[],
  listingType: ProductListingType = "city_service"
): Promise<ProductSaveResult> {
  const supabase = await assertCanManageProduct(listingId, listingType);

  const { data: current, error: readError } = await supabase
    .from("products")
    .select("name, price, is_hidden, listing_id, listing_type")
    .eq("id", productId)
    .single();
  const row = current as { name: string; price: number | null; is_hidden: boolean; listing_id: string; listing_type: string } | null;
  if (readError || !row) return { ok: false, error: readError?.message ?? "Product not found." };
  if (row.listing_id !== listingId || row.listing_type !== listingType) return { ok: false, error: "Not authorized." };

  if (patch.price !== undefined && patch.price !== null && (!Number.isFinite(patch.price) || patch.price < 0)) {
    return { ok: false, error: "Enter a valid price." };
  }
  const merged = {
    name: row.name,
    price: patch.price !== undefined ? patch.price : row.price,
    isHidden: patch.isHidden !== undefined ? patch.isHidden : row.is_hidden,
  };
  const quality = validateProductListing({ name: merged.name, price: merged.price ?? null });
  if (!merged.isHidden && quality.errors.length > 0) {
    return { ok: false, error: `Can't publish yet: ${quality.errors.map((e) => e.message).join(" ")}` };
  }

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.price !== undefined) update.price = patch.price;
  if (patch.isAvailable !== undefined) update.is_available = patch.isAvailable;
  if (patch.isHidden !== undefined) update.is_hidden = patch.isHidden;

  const { error } = await supabase.from("products").update(update as never).eq("id", productId);
  if (error) return { ok: false, error: error.message };

  for (const path of revalidatePaths) revalidatePath(path);
  return { ok: true };
}

/**
 * Enable/disable one shade (product_variants.is_available) — the existing column the storefront
 * and checkout already honour. Nothing else on the variant (image, name, price) is changed.
 * RLS ("Owners manage variants of their own products") is the authoritative gate; the explicit
 * checks below make the action fail clearly instead of silently updating nothing.
 */
export async function setVariantAvailability(
  variantId: string,
  productId: string,
  listingId: string,
  isAvailable: boolean,
  revalidatePaths: string[],
  listingType: ProductListingType = "city_service"
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await assertCanManageProduct(listingId, listingType);

  const [{ data: variant }, { data: product }] = await Promise.all([
    supabase.from("product_variants").select("product_id").eq("id", variantId).single(),
    supabase.from("products").select("listing_id, listing_type").eq("id", productId).single(),
  ]);
  const v = variant as { product_id: string } | null;
  const p = product as { listing_id: string; listing_type: string } | null;
  if (!v || !p || v.product_id !== productId || p.listing_id !== listingId || p.listing_type !== listingType) {
    return { ok: false, error: "Not authorized." };
  }

  const { error } = await supabase.from("product_variants").update({ is_available: isAvailable } as never).eq("id", variantId);
  if (error) return { ok: false, error: error.message };

  for (const path of revalidatePaths) revalidatePath(path);
  return { ok: true };
}

export async function deleteProduct(
  productId: string,
  listingId: string,
  revalidatePaths: string[],
  listingType: ProductListingType = "city_service"
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await assertCanManageProduct(listingId, listingType);

  const { error } = await supabase.from("products").delete().eq("id", productId);
  if (error) return { ok: false, error: error.message };

  for (const path of revalidatePaths) revalidatePath(path);
  return { ok: true };
}

/** Descriptive product content — the only product fields a multi-branch business's owner may edit
 * (names, descriptions, images, featured status). Prices, availability, visibility, stock,
 * category etc. are never sent, so this can't change them; the database trigger
 * guard_shared_catalogue_product enforces the same limit for every write path. */
export interface ProductContentPatch {
  name: string;
  nameAr?: string;
  nameSo?: string;
  description?: string;
  descriptionAr?: string;
  descriptionSo?: string;
  image?: string;
  isFeatured?: boolean;
}

export async function updateProductContent(
  productId: string,
  listingId: string,
  patch: ProductContentPatch,
  revalidatePaths: string[],
  listingType: ProductListingType = "city_service"
): Promise<ProductSaveResult> {
  const supabase = await assertCanManageProduct(listingId, listingType);
  if (!patch.name?.trim()) return { ok: false, error: "A product name is required." };
  const { data, error } = await supabase
    .from("products")
    .update({
      name: patch.name.trim(),
      name_ar: patch.nameAr?.trim() || null,
      name_so: patch.nameSo?.trim() || null,
      description: patch.description?.trim() || null,
      description_ar: patch.descriptionAr?.trim() || null,
      description_so: patch.descriptionSo?.trim() || null,
      image: patch.image?.trim() || null,
      ...(patch.isFeatured !== undefined ? { is_featured: patch.isFeatured } : null),
      updated_at: new Date().toISOString(),
    } as never)
    .eq("id", productId)
    .eq("listing_id", listingId)
    .select("id");
  if (error) return { ok: false, error: error.message };
  if (!data?.length) return { ok: false, error: "Not authorized." };
  for (const path of revalidatePaths) revalidatePath(path);
  return { ok: true };
}
