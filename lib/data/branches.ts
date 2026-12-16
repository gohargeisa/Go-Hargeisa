import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { FLORMAR_PREVIEW_SERVICE_ID, isFlormarLocalPreviewEnabled } from "@/lib/data/flormar-local-preview-fixture";
import { partnerBranchToCartBranch, type CartBranch, type PartnerBranch } from "@/lib/branches/types";

interface PartnerBranchRow {
  id: string;
  listing_type: "city_service" | "service";
  listing_id: string;
  slug: string;
  name: string;
  name_ar: string | null;
  name_so: string | null;
  city_label: string;
  city_label_ar: string | null;
  city_label_so: string | null;
  fulfillment_city_key: string;
  status: PartnerBranch["status"];
  is_primary: boolean;
  pickup_enabled: boolean;
  delivery_enabled: boolean;
  sort_order: number;
}

export function mapBranchRow(r: PartnerBranchRow): PartnerBranch {
  return {
    id: r.id,
    listingType: r.listing_type,
    listingId: r.listing_id,
    slug: r.slug,
    name: r.name,
    nameAr: r.name_ar ?? undefined,
    nameSo: r.name_so ?? undefined,
    cityLabel: r.city_label,
    cityLabelAr: r.city_label_ar ?? undefined,
    cityLabelSo: r.city_label_so ?? undefined,
    fulfillmentCityKey: r.fulfillment_city_key,
    status: r.status,
    isPrimary: r.is_primary,
    pickupEnabled: r.pickup_enabled,
    deliveryEnabled: r.delivery_enabled,
    sortOrder: r.sort_order,
  };
}

/**
 * LOCAL PREVIEW ONLY (dev, no Supabase): Flormar's two branches with the
 * same names/cities/status the migration creates. Muqdisho is "coming_soon"
 * unless GO_HARGEISA_PREVIEW_MUQDISHO_STATUS=active is set locally (used to
 * test the branch-switch confirmation). Never used when a database exists.
 */
export function getPreviewBranches(listingId: string, env: NodeJS.ProcessEnv = process.env): PartnerBranch[] | null {
  if (!isFlormarLocalPreviewEnabled(env) || listingId !== FLORMAR_PREVIEW_SERVICE_ID) return null;
  const muqActive = env.GO_HARGEISA_PREVIEW_MUQDISHO_STATUS === "active";
  return [
    {
      id: "preview-branch-hargeisa", listingType: "city_service", listingId, slug: "hargeisa",
      name: "Flormar Hargeisa", nameAr: "فلورمار هرجيسا", nameSo: "Flormar Hargeisa",
      cityLabel: "Hargeisa, Somaliland", cityLabelAr: "هرجيسا، أرض الصومال", cityLabelSo: "Hargeisa, Somaliland",
      fulfillmentCityKey: "hargeisa", status: "active", isPrimary: true, pickupEnabled: true, deliveryEnabled: true, sortOrder: 0,
    },
    {
      id: "preview-branch-muqdisho", listingType: "city_service", listingId, slug: "muqdisho",
      name: "Flormar Muqdisho", nameAr: "فلورمار مقديشو", nameSo: "Flormar Muqdisho",
      cityLabel: "Mogadishu, Somalia", cityLabelAr: "مقديشو، الصومال", cityLabelSo: "Muqdisho, Soomaaliya",
      fulfillmentCityKey: "mogadishu", status: muqActive ? "active" : "coming_soon", isPrimary: false,
      pickupEnabled: muqActive, deliveryEnabled: false, sortOrder: 1,
    },
  ];
}

/** Public branch list of one business (empty for single-location businesses). */
export const getBranchesForListing = cache(async function _getBranchesForListing(
  listingType: string,
  listingId: string
): Promise<PartnerBranch[] | null> {
  const preview = getPreviewBranches(listingId);
  if (preview) return preview;
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("partner_branches")
    .select("*")
    .eq("listing_type", listingType)
    .eq("listing_id", listingId)
    .order("sort_order");
  // null = the branches table isn't there yet (migration not applied) — the
  // caller keeps the previous behaviour.
  if (error) return null;
  return ((data ?? []) as unknown as PartnerBranchRow[]).map(mapBranchRow);
});

/**
 * Branches for the storefront cart/checkout, with what each ACTIVE branch
 * can't supply. Falls back to the original static Flormar list (exactly the
 * pre-migration behaviour) when the branches table doesn't exist yet.
 */
export async function getCartBranchesForListing(
  listingType: string,
  listingId: string,
  /** What this business showed before the branches table existed (Flormar: its static city list). */
  legacyFallback: CartBranch[] = []
): Promise<CartBranch[]> {
  const branches = await getBranchesForListing(listingType, listingId);
  if (branches === null) return legacyFallback;
  if (branches.length === 0) return [];
  if (getPreviewBranches(listingId)) {
    // Local preview: Hargeisa (primary) mirrors the catalogue flags already
    // applied to the fixture; an activated preview Muqdisho has nothing
    // configured, so nothing is orderable there (same rule as the database).
    return branches.map((b) => partnerBranchToCartBranch(b, b.isPrimary ? { productIds: [], variantIds: [] } : { productIds: ["*"], variantIds: ["*"] }));
  }

  const supabase = await createClient();
  const { data } = await supabase.rpc("get_branch_catalog_availability" as never, { p_listing_type: listingType, p_listing_id: listingId } as never);
  const rows = (data ?? []) as unknown as { branch_id: string; product_id: string; variant_id: string | null; available: boolean }[];
  return branches.map((b) => {
    if (b.status !== "active") return partnerBranchToCartBranch(b);
    const mine = rows.filter((r) => r.branch_id === b.id && !r.available);
    return partnerBranchToCartBranch(b, {
      productIds: mine.filter((r) => !r.variant_id).map((r) => r.product_id),
      variantIds: mine.filter((r) => r.variant_id).map((r) => r.variant_id as string),
    });
  });
}

/**
 * May the signed-in user edit this business's product/shade prices? Always
 * true for a business without branches (unchanged behaviour). For a
 * multi-branch business the database decides (central supervisor or platform
 * owner only) — the same rule its price trigger enforces on every write.
 */
export async function canEditSharedPrices(listingType: string, listingId: string): Promise<boolean> {
  const branches = await getBranchesForListing(listingType, listingId);
  if (!branches || branches.length === 0) return true;
  if (!isSupabaseConfigured()) return false;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("can_manage_shared_prices" as never, { p_listing_type: listingType, p_listing_id: listingId } as never);
  return !error && data === true;
}

/**
 * Catalogue mode for the business dashboard's products page — mirrors the
 * database rules (guard_shared_catalogue_* triggers + restrictive RLS):
 *   no branches → "full" (unchanged behaviour);
 *   platform owner / central supervisor → "full";
 *   the business owner → "content" (names, descriptions, image, featured);
 *   anyone else (e.g. a business-wide team member) → "readonly".
 */
export async function getCatalogueMode(listingType: string, listingId: string): Promise<"full" | "content" | "readonly"> {
  const branches = await getBranchesForListing(listingType, listingId);
  if (!branches || branches.length === 0) return "full";
  if (!isSupabaseConfigured()) return "readonly";
  const supabase = await createClient();
  const [central, owner] = await Promise.all([
    supabase.rpc("can_manage_shared_prices" as never, { p_listing_type: listingType, p_listing_id: listingId } as never),
    supabase.rpc("branch_is_listing_owner" as never, { p_listing_type: listingType, p_listing_id: listingId } as never),
  ]);
  if (!central.error && central.data === true) return "full";
  if (!owner.error && owner.data === true) return "content";
  return "readonly";
}

/** True when this business is split into branches (its orders are then read-only on /business). */
export async function isMultiBranchListing(listingType: string, listingId: string): Promise<boolean> {
  const branches = await getBranchesForListing(listingType, listingId);
  return !!branches && branches.length > 0;
}
