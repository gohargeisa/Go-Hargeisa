import "server-only";
import { createClient } from "@/lib/supabase/server";
import { mapProductOrder } from "@/lib/data/mappers";
import { getBranchPeopleNames } from "@/lib/data/profile-names";
import { getPreviewFlormarManagerProducts } from "@/lib/data/flormar-local-preview-fixture";
import type { Locale } from "@/lib/i18n/config";
import type { PartnerBranch } from "@/lib/branches/types";
import type { BranchReturnSummary } from "@/lib/branches/report";
import { summarizeStock, type BranchStockSummary } from "@/lib/branches/stock";
import type { ProductOrder } from "@/types";

/** One catalogue line as a branch sees it: the SHARED price + this branch's availability/stock. */
export interface BranchCatalogVariant {
  id: string;
  name: string;
  hexColor?: string;
  sharedPrice: number | null;
  catalogueAvailable: boolean;
  branchAvailable: boolean;
  stock: number | null;
  overridden: boolean;
}

export interface BranchCatalogRow {
  id: string;
  name: string;
  image?: string;
  category?: string;
  sharedPrice: number | null;
  currency: string;
  catalogueAvailable: boolean;
  catalogueHidden: boolean;
  branchAvailable: boolean;
  branchHidden: boolean;
  stock: number | null;
  overridden: boolean;
  variants: BranchCatalogVariant[];
}

export interface BranchStaffRow {
  id: string;
  userId: string;
  name: string;
  role: "branch_manager" | "branch_staff";
  isActive: boolean;
  createdAt: string;
}

/** Orders of ONE branch (RLS also limits rows to what the caller may see). */
export async function getBranchOrders(branchId: string): Promise<ProductOrder[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("product_orders")
    .select("*, order_items(*)")
    .eq("branch_id" as never, branchId)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) return [];
  return (data ?? []).map((row: any) => mapProductOrder(row));
}

/**
 * Orders of SEVERAL branches (central supervisor screens), newest first, with
 * optional filters. RLS still limits rows to what the caller may see.
 */
export async function getOrdersForBranches(
  branchIds: string[],
  filters: { status?: string; from?: string; to?: string; search?: string } = {},
  limit = 300
): Promise<ProductOrder[]> {
  if (branchIds.length === 0) return [];
  const supabase = await createClient();
  let q = supabase
    .from("product_orders")
    .select("*, order_items(*)")
    .in("branch_id" as never, branchIds)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (filters.status) q = q.eq("status", filters.status as never);
  if (filters.from) q = q.gte("created_at", filters.from);
  if (filters.to) q = q.lte("created_at", filters.to);
  const s = filters.search?.trim().replace(/[%,()]/g, " ");
  if (s) q = q.or(`order_reference.ilike.%${s}%,customer_name.ilike.%${s}%,customer_phone.ilike.%${s}%`);
  const { data, error } = await q;
  if (error) return [];
  return (data ?? []).map((row: any) => mapProductOrder(row));
}

/** Recorded returns of these branches (empty if none, or before the returns table exists). */
export async function getReturnsForBranches(branchIds: string[]): Promise<BranchReturnSummary[]> {
  if (branchIds.length === 0) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("branch_order_returns" as never)
    .select("branch_id, order_id, amount, recorded_at")
    .in("branch_id", branchIds)
    .limit(5000);
  if (error || !data) return [];
  return (data as unknown as { branch_id: string; order_id: string; amount: number; recorded_at: string }[]).map((r) => ({
    branchId: r.branch_id,
    orderId: r.order_id,
    amount: Number(r.amount),
    recordedAt: r.recorded_at,
  }));
}

/** Effective availability rule — identical to branch_product_is_available() in the migration. */
function effective(primary: boolean, catalogueOn: boolean, override: boolean | undefined): boolean {
  return catalogueOn && (override ?? primary);
}

export async function getBranchCatalog(branch: PartnerBranch): Promise<BranchCatalogRow[]> {
  const supabase = await createClient();
  const [{ data: products }, { data: overrides }, { data: vOverrides }] = await Promise.all([
    supabase
      .from("products")
      .select("id, name, image, category, price, currency, is_available, is_hidden, sort_order, product_variants(id, name, shade_name, hex_color, price, is_available, sort_order)")
      .eq("listing_type", branch.listingType)
      .eq("listing_id", branch.listingId)
      .order("sort_order"),
    supabase.from("branch_product_availability" as never).select("product_id, is_available, is_hidden, stock_quantity").eq("branch_id", branch.id),
    supabase.from("branch_variant_availability" as never).select("variant_id, is_available, stock_quantity").eq("branch_id", branch.id),
  ]);
  const po = new Map(((overrides ?? []) as unknown as { product_id: string; is_available: boolean; is_hidden: boolean; stock_quantity: number | null }[]).map((r) => [r.product_id, r]));
  const vo = new Map(((vOverrides ?? []) as unknown as { variant_id: string; is_available: boolean; stock_quantity: number | null }[]).map((r) => [r.variant_id, r]));
  type P = { id: string; name: string; image: string | null; category: string | null; price: number | null; currency: string; is_available: boolean; is_hidden: boolean;
    product_variants: { id: string; name: string; shade_name: string | null; hex_color: string | null; price: number | null; is_available: boolean; sort_order: number }[] };
  return ((products ?? []) as unknown as P[]).map((p) => {
    const o = po.get(p.id);
    const productOn = effective(branch.isPrimary, p.is_available && !p.is_hidden, o?.is_available) && !(o?.is_hidden ?? false);
    return {
      id: p.id,
      name: p.name,
      image: p.image ?? undefined,
      category: p.category ?? undefined,
      sharedPrice: p.price != null ? Number(p.price) : null,
      currency: p.currency,
      catalogueAvailable: p.is_available,
      catalogueHidden: p.is_hidden,
      branchAvailable: productOn,
      branchHidden: o?.is_hidden ?? false,
      stock: o?.stock_quantity ?? null,
      overridden: !!o,
      variants: [...(p.product_variants ?? [])]
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((v) => {
          const x = vo.get(v.id);
          return {
            id: v.id,
            name: v.shade_name || v.name,
            hexColor: v.hex_color ?? undefined,
            sharedPrice: v.price != null ? Number(v.price) : null,
            catalogueAvailable: v.is_available,
            branchAvailable: productOn && effective(branch.isPrimary, v.is_available, x?.is_available),
            stock: x?.stock_quantity ?? null,
            overridden: !!x,
          };
        }),
    };
  });
}

export async function getBranchStaff(branchId: string): Promise<BranchStaffRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("branch_staff" as never)
    .select("id, user_id, role, is_active, created_at, listing_type, listing_id")
    .eq("branch_id", branchId)
    .order("created_at");
  if (error || !data) return [];
  const rows = data as unknown as { id: string; user_id: string; role: BranchStaffRow["role"]; is_active: boolean; created_at: string; listing_type: string; listing_id: string }[];
  // Names via branch_people_names() (security review H4): the database checks
  // the caller's role for THIS branch and returns this branch's people only.
  const names = rows.length
    ? await getBranchPeopleNames(supabase, { listingType: rows[0].listing_type, listingId: rows[0].listing_id, branchId }, rows.map((r) => r.user_id))
    : new Map<string, string>();
  return rows.map((r) => ({ id: r.id, userId: r.user_id, name: names.get(r.user_id) ?? "—", role: r.role, isActive: r.is_active, createdAt: r.created_at }));
}

/**
 * LOCAL PREVIEW ONLY: the console filled from the existing catalogue fixture
 * (no orders, no staff — nothing is invented). Read-only.
 */
export function getPreviewBranchCatalog(branch: PartnerBranch, locale: Locale): BranchCatalogRow[] | null {
  const fixture = getPreviewFlormarManagerProducts(locale);
  if (!fixture) return null;
  return fixture.products.map((p) => {
    const on = branch.isPrimary && p.isAvailable && !p.isHidden;
    return {
      id: p.id,
      name: p.name,
      image: p.image,
      category: p.category,
      sharedPrice: p.price ?? null,
      currency: p.currency ?? "USD",
      catalogueAvailable: p.isAvailable,
      catalogueHidden: !!p.isHidden,
      branchAvailable: on,
      branchHidden: false,
      stock: null,
      overridden: false,
      variants: (p.variants ?? []).map((v) => ({
        id: v.id,
        name: v.shadeName || v.name,
        hexColor: v.hexColor,
        sharedPrice: v.price ?? null,
        catalogueAvailable: v.isAvailable,
        branchAvailable: on && v.isAvailable,
        stock: null,
        overridden: false,
      })),
    };
  });
}

/** An order of a business with branches that has no branch yet (placed before the business had branches). */
export interface UnassignedOrderRow {
  id: string;
  listing_type: string;
  listing_id: string;
  order_reference: string;
  customer_name: string;
  fulfillment_city: string | null;
  status: string;
  created_at: string;
}

/** The businesses (listing_type + listing_id) the given branches belong to — the caller's central scope. */
function listingsOf(branches: PartnerBranch[]): { types: string[]; ids: string[]; keys: Set<string> } {
  const keys = new Set(branches.map((b) => `${b.listingType}:${b.listingId}`));
  return { types: [...new Set(branches.map((b) => b.listingType))], ids: [...new Set(branches.map((b) => b.listingId))], keys };
}

/**
 * Unassigned orders of the businesses the caller manages centrally (platform owner / central
 * supervisor — `central` must already be limited to those branches). RLS is the real barrier
 * ("Branch isolation: read orders": unassigned orders are readable by the platform owner and the
 * business's supervisor only); the query is additionally scoped to the caller's businesses by
 * listing_type AND listing_id, so another business's orders can never be listed here.
 *
 * `error: true` = the read failed — the page must NOT say "No unassigned orders" then.
 * `total` = the EXACT number of unassigned orders (same filter as the nav badge, countUnassignedOrders),
 * read in the SAME query as the list; `rows` holds at most `limit` of them, newest first.
 */
export async function getUnassignedOrders(central: PartnerBranch[], limit = 500): Promise<{ rows: UnassignedOrderRow[]; total: number; error: boolean }> {
  if (central.length === 0) return { rows: [], total: 0, error: false };
  const { types, ids, keys } = listingsOf(central);
  const supabase = await createClient();
  const { data, error, count } = await supabase
    .from("product_orders")
    .select("id, listing_type, listing_id, order_reference, customer_name, fulfillment_city, status, created_at", { count: "exact" })
    .is("branch_id" as never, null)
    .in("listing_type", types)
    .in("listing_id", ids)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return { rows: [], total: 0, error: true };
  const rows = ((data ?? []) as unknown as UnassignedOrderRow[]).filter((o) => keys.has(`${o.listing_type}:${o.listing_id}`));
  // Never show fewer than what is listed (count is null if the server did not send it).
  return { rows, total: Math.max(count ?? rows.length, rows.length), error: false };
}

/** How many unassigned orders the caller's businesses have (`null` if it could not be counted). */
export async function countUnassignedOrders(central: PartnerBranch[]): Promise<number | null> {
  if (central.length === 0) return 0;
  const { types, ids } = listingsOf(central);
  // types × ids could pair a type with another type's id; ids are UUIDs unique across tables in
  // practice, and RLS limits the rows to what the caller may read anyway — the list view filters exactly.
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("product_orders")
    .select("id", { count: "exact", head: true })
    .is("branch_id" as never, null)
    .in("listing_type", types)
    .in("listing_id", ids);
  return error ? null : count ?? 0;
}

// ---- per-branch stock (20261224000001) ----

export interface BranchStockMovementRow {
  id: string;
  createdAt: string;
  reason: "order" | "order_cancelled" | "order_reinstated" | "manual_adjustment" | "return_restocked" | "return_not_restocked";
  delta: number;
  before: number | null;
  after: number | null;
  productName: string | null;
  variantName: string | null;
  orderReference: string | null;
  note: string | null;
  /** Resolved name, "" when the change was made by the system / a customer order. */
  actorName: string;
  hasActor: boolean;
}

/**
 * This branch's stock history (newest first). RLS limits it to the platform owner, the brand's
 * central supervisor and this branch's own team (staff read-only). "unavailable" = the stock
 * migration is not applied here; "failed" = it could not be read (say so, never "no history").
 */
export async function getBranchStockMovements(branch: PartnerBranch, limit = 60): Promise<BranchStockMovementRow[] | "unavailable" | "failed"> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("branch_stock_movements" as never)
    .select("id, created_at, reason, delta, quantity_before, quantity_after, note, actor, products(name), product_variants(name), product_orders(order_reference)")
    .eq("branch_id", branch.id)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return error.code === "42P01" || error.code === "PGRST205" ? "unavailable" : "failed";
  type Row = {
    id: string; created_at: string; reason: BranchStockMovementRow["reason"]; delta: number; quantity_before: number | null; quantity_after: number | null;
    note: string | null; actor: string | null; products: { name: string } | null; product_variants: { name: string } | null; product_orders: { order_reference: string } | null;
  };
  const rows = (data ?? []) as unknown as Row[];
  const names = rows.some((r) => r.actor)
    ? await getBranchPeopleNames(supabase, { listingType: branch.listingType, listingId: branch.listingId, branchId: branch.id }, rows.map((r) => r.actor))
    : new Map<string, string>();
  return rows.map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    reason: r.reason,
    delta: r.delta,
    before: r.quantity_before,
    after: r.quantity_after,
    productName: r.products?.name ?? null,
    variantName: r.product_variants?.name ?? null,
    orderReference: r.product_orders?.order_reference ?? null,
    note: r.note,
    actorName: r.actor ? names.get(r.actor) ?? "—" : "",
    hasActor: !!r.actor,
  }));
}

/** Counted stock of ONE branch (RLS: platform owner, the brand's supervisor, this branch's team). null = could not be read. */
export async function getBranchStockSummary(branchId: string): Promise<BranchStockSummary | null> {
  const supabase = await createClient();
  const [p, v] = await Promise.all([
    supabase.from("branch_product_availability" as never).select("stock_quantity").eq("branch_id", branchId).not("stock_quantity", "is", null),
    supabase.from("branch_variant_availability" as never).select("stock_quantity").eq("branch_id", branchId).not("stock_quantity", "is", null),
  ]);
  if (p.error || v.error) return null;
  const all = [...((p.data ?? []) as unknown as { stock_quantity: number }[]), ...((v.data ?? []) as unknown as { stock_quantity: number }[])].map((r) => r.stock_quantity);
  return summarizeStock(all);
}
