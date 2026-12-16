/**
 * Multi-branch partner businesses (first user: Flormar Hargeisa + Flormar
 * Muqdisho). Mirrors supabase/migrations/20261204000001_partner_branches.sql.
 *
 * One shared catalogue and ONE price per product/shade for every branch —
 * there is deliberately no price anywhere in these types. Branches differ only
 * in operations: status, pickup/delivery, availability, stock, orders, staff.
 */

export type BranchStatus = "active" | "coming_soon" | "inactive";

/** "business_owner" = the listing's owner_id: READ-ONLY (assigned orders of both branches + aggregate reports). */
export type BranchRole = "platform_owner" | "supervisor" | "branch_manager" | "branch_staff" | "business_owner";

export interface PartnerBranch {
  id: string;
  listingType: "city_service" | "service";
  listingId: string;
  slug: string;
  name: string;
  nameAr?: string;
  nameSo?: string;
  cityLabel: string;
  cityLabelAr?: string;
  cityLabelSo?: string;
  /** The key stored on orders (product_orders.fulfillment_city), e.g. "hargeisa" / "mogadishu". */
  fulfillmentCityKey: string;
  status: BranchStatus;
  isPrimary: boolean;
  pickupEnabled: boolean;
  deliveryEnabled: boolean;
  sortOrder: number;
}

/**
 * A branch as the cart/checkout sees it. `value`/`label` are the original
 * fields (kept so every existing consumer keeps working); everything else is
 * optional so a cart persisted before this change still loads.
 */
export interface CartBranch {
  /** Order key sent as p_fulfillment_city — the server re-validates it. */
  value: string;
  /** City label, e.g. "Hargeisa, Somaliland". */
  label: string;
  name?: string;
  nameAr?: string;
  nameSo?: string;
  labelAr?: string;
  labelSo?: string;
  /** Absent = legacy static list (before the branches migration) → treated as active. */
  status?: BranchStatus;
  pickupEnabled?: boolean;
  deliveryEnabled?: boolean;
  /** Products / shades NOT orderable at this branch (only for active branches). */
  unavailableProductIds?: string[];
  unavailableVariantIds?: string[];
}

export function branchName(b: Pick<CartBranch, "name" | "nameAr" | "nameSo" | "label">, locale: string): string {
  return (locale === "ar" && b.nameAr) || (locale === "so" && b.nameSo) || b.name || b.label;
}

export function branchCity(b: Pick<CartBranch, "label" | "labelAr" | "labelSo">, locale: string): string {
  return (locale === "ar" && b.labelAr) || (locale === "so" && b.labelSo) || b.label;
}

export function isBranchOrderable(b: CartBranch): boolean {
  return (b.status ?? "active") === "active";
}

/** Items of a cart that the given branch can't supply (shared by checkout + tests). */
export function unavailableCartItemKeys(
  b: CartBranch,
  items: { key: string; productId: string; variantId?: string }[]
): string[] {
  const p = new Set(b.unavailableProductIds ?? []);
  const v = new Set(b.unavailableVariantIds ?? []);
  // "*" = nothing configured at this branch yet (every item unavailable)
  if (p.has("*")) return items.map((i) => i.key);
  return items.filter((i) => p.has(i.productId) || (i.variantId ? v.has(i.variantId) || v.has("*") : false)).map((i) => i.key);
}

export function partnerBranchToCartBranch(
  b: PartnerBranch,
  unavailable?: { productIds: string[]; variantIds: string[] }
): CartBranch {
  return {
    value: b.fulfillmentCityKey,
    label: b.cityLabel,
    labelAr: b.cityLabelAr,
    labelSo: b.cityLabelSo,
    name: b.name,
    nameAr: b.nameAr,
    nameSo: b.nameSo,
    status: b.status,
    pickupEnabled: b.pickupEnabled,
    deliveryEnabled: b.deliveryEnabled,
    unavailableProductIds: unavailable?.productIds,
    unavailableVariantIds: unavailable?.variantIds,
  };
}
