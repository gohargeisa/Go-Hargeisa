"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getBranchRole, requireBranchAccess, requireCentralForListing, roleAtLeast } from "@/lib/auth/branch-access";
import { CORRECTION_TARGETS, canCorrectCompleted, canRecordReturn } from "@/lib/branches/returns";
import { type OrderStatusUpdateResult } from "@/lib/utils/order-status-error";
import { explainOrderRefusal, type BranchRoleForRefusal } from "@/lib/orders/refusal";
import { isAccessCheckUnavailable, isTransientAuthError, isTransientDbError } from "@/lib/utils/supabase-errors";
import { withTimeout } from "@/lib/utils/with-timeout";
import { runWithDeadline } from "@/lib/orders/deadline";
import type { ProductOrderStatus } from "@/types";
import type { BranchRole, BranchStatus } from "@/lib/branches/types";

/** Below the hosting platform's function limit, so the person gets an answer instead of a dead request. */
const ORDER_ACTION_DEADLINE_MS = 15_000;
const TIMED_OUT = "__order_action_timed_out__" as const;

/**
 * Branch console actions. Each one:
 *   1. re-derives the caller's role in THIS branch from the database
 *      (requireBranchAccess → my_branch_access) — never from the browser;
 *   2. scopes the write to the branch id as well as the record id;
 *   3. relies on RLS + triggers (20261204000001) as the final barrier, so a
 *      tampered request is refused by the database even if 1–2 were bypassed.
 */

type Result = { ok: true } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORDER_STATUSES: ProductOrderStatus[] = ["pending", "confirmed", "preparing", "ready", "out_for_delivery", "completed", "cancelled"];

function fail(e: unknown): Result {
  return { ok: false, error: e instanceof Error ? e.message : "Something went wrong" };
}

function done(paths: string[]): Result {
  for (const p of paths) revalidatePath(p);
  return { ok: true };
}

/**
 * Status change from the branch console. Returns a CODE (translated on screen in EN/AR/SO) instead
 * of the database's English text, and tells a failed check ("could not reach the server, try
 * again") apart from a refusal. The role is read the same way as requireBranchAccess
 * (my_branch_access, from the database), but its failure is not mistaken for "no access".
 * Database rules stay the final barrier: staff one step forward, managers not out of completed,
 * nobody once returns are recorded (guard_product_order_update).
 */
export async function updateBranchOrderStatus(branchId: string, orderId: string, status: ProductOrderStatus, paths: string[] = []): Promise<OrderStatusUpdateResult> {
  if (!UUID.test(orderId) || !UUID.test(branchId) || !ORDER_STATUSES.includes(status)) return { ok: false, code: "invalid" };
  const controller = new AbortController();
  const outcome = await withTimeout(
    (async (): Promise<OrderStatusUpdateResult> => {
      try {
        const supabase = await createClient();
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();
        if (!user) return { ok: false, code: isTransientAuthError(authError) ? "unavailable" : "signed_out" };

        const { data: role, error: roleError, status: roleStatus } = await supabase.rpc("my_branch_access" as never, { p_branch_id: branchId } as never);
        if (roleError) return { ok: false, code: isAccessCheckUnavailable(roleError, roleStatus) ? "unavailable" : "not_authorized" };
        if (!roleAtLeast(role as unknown as BranchRole | null, "branch_staff")) return { ok: false, code: "not_authorized" };

        const { data, error, status: httpStatus } = await supabase
          .from("product_orders")
          .update({ status, updated_at: new Date().toISOString() } as never)
          .eq("id", orderId)
          .eq("branch_id" as never, branchId)
          .select("id")
          .abortSignal(controller.signal);
        // Refusal reason from the order's facts + the caller's role, text only as fallback — lib/orders/refusal.ts
        if (error) return { ok: false, code: await explainOrderRefusal(supabase as never, orderId, status, role as BranchRoleForRefusal, error, httpStatus), detail: error.message };
        if (!data?.length) return { ok: false, code: "not_saved" };
        return { ok: true };
      } catch {
        return { ok: false, code: "unavailable" };
      }
    })(),
    ORDER_ACTION_DEADLINE_MS,
    TIMED_OUT
  );
  if (outcome === TIMED_OUT) {
    controller.abort();
    return { ok: false, code: "unavailable", detail: "timeout" };
  }
  if (outcome.ok) for (const p of paths) revalidatePath(p);
  return outcome;
}

export async function setBranchProductAvailability(
  branchId: string,
  productId: string,
  patch: { isAvailable?: boolean; isHidden?: boolean; stockQuantity?: number | null },
  paths: string[] = []
): Promise<Result> {
  try {
    if (!UUID.test(productId)) return { ok: false, error: "Invalid request" };
    if (patch.stockQuantity != null && (!Number.isInteger(patch.stockQuantity) || patch.stockQuantity < 0)) return { ok: false, error: "Stock must be a whole number ≥ 0" };
    const { supabase, branch } = await requireBranchAccess(branchId, "branch_manager");
    // Start from the branch's current effective values so a partial patch
    // never flips an unrelated field (primary branch: catalogue default).
    const { data: existing } = await supabase
      .from("branch_product_availability" as never)
      .select("is_available, is_hidden, stock_quantity")
      .eq("branch_id", branchId)
      .eq("product_id", productId)
      .maybeSingle();
    const cur = existing as { is_available: boolean; is_hidden: boolean; stock_quantity: number | null } | null;
    const row = {
      branch_id: branchId,
      product_id: productId,
      is_available: patch.isAvailable ?? cur?.is_available ?? branch.isPrimary,
      is_hidden: patch.isHidden ?? cur?.is_hidden ?? false,
      stock_quantity: patch.stockQuantity !== undefined ? patch.stockQuantity : (cur?.stock_quantity ?? null),
    };
    const { error } = await supabase.from("branch_product_availability" as never).upsert(row as never, { onConflict: "branch_id,product_id" });
    if (error) return { ok: false, error: error.message };
    return done(paths);
  } catch (e) {
    return fail(e);
  }
}

export async function setBranchVariantAvailability(
  branchId: string,
  variantId: string,
  patch: { isAvailable?: boolean; stockQuantity?: number | null },
  paths: string[] = []
): Promise<Result> {
  try {
    if (!UUID.test(variantId)) return { ok: false, error: "Invalid request" };
    if (patch.stockQuantity != null && (!Number.isInteger(patch.stockQuantity) || patch.stockQuantity < 0)) return { ok: false, error: "Stock must be a whole number ≥ 0" };
    const { supabase, branch } = await requireBranchAccess(branchId, "branch_manager");
    const { data: existing } = await supabase
      .from("branch_variant_availability" as never)
      .select("is_available, stock_quantity")
      .eq("branch_id", branchId)
      .eq("variant_id", variantId)
      .maybeSingle();
    const cur = existing as { is_available: boolean; stock_quantity: number | null } | null;
    const row = {
      branch_id: branchId,
      variant_id: variantId,
      is_available: patch.isAvailable ?? cur?.is_available ?? branch.isPrimary,
      stock_quantity: patch.stockQuantity !== undefined ? patch.stockQuantity : (cur?.stock_quantity ?? null),
    };
    const { error } = await supabase.from("branch_variant_availability" as never).upsert(row as never, { onConflict: "branch_id,variant_id" });
    if (error) return { ok: false, error: error.message };
    return done(paths);
  } catch (e) {
    return fail(e);
  }
}

/** requireBranchAccess refused because the caller has no (sufficient) role in this branch. */
function isNoBranchAccess(e: unknown): boolean {
  return e instanceof Error && /do not have access to this branch|Branch not found/.test(e.message);
}

/** PostgREST / Postgres "this function does not exist" — the stock migration (20261224000001) is not applied here. */
function isMissingFunction(error: { code?: string } | null | undefined): boolean {
  return error?.code === "PGRST202" || error?.code === "42883";
}

/** Outcome of a stock action: `error` is a branch-console message KEY (translated on screen in EN/AR/SO). */
export type StockActionResult =
  | { ok: true }
  | { ok: false; error: "stockErrInvalid" | "stockErrForbidden" | "stockErrGeneric" | "restockErrForbidden" | "restockErrAlready" | "restockErrQuantity" | "restockErrGeneric" | "restockUnavailable" };

/**
 * Set this branch's stock for one product or one shade, with an optional reason. NULL = not tracked
 * (availability only). Goes through adjust_branch_stock() so the change is logged with the person and
 * the reason; the database decides who may (platform owner, the brand's central supervisor, this
 * branch's manager — never branch staff). Where the stock migration is not applied yet, the previous
 * direct write is used unchanged.
 */
export async function adjustBranchStock(
  branchId: string,
  target: { productId: string; variantId?: string },
  quantity: number | null,
  note: string,
  paths: string[] = []
): Promise<StockActionResult> {
  if (!UUID.test(branchId) || !UUID.test(target.productId) || (target.variantId !== undefined && !UUID.test(target.variantId))) return { ok: false, error: "stockErrInvalid" };
  if (quantity !== null && (!Number.isInteger(quantity) || quantity < 0)) return { ok: false, error: "stockErrInvalid" };
  try {
    const { supabase } = await requireBranchAccess(branchId, "branch_manager");
    const { error } = await supabase.rpc("adjust_branch_stock" as never, {
      p_branch_id: branchId,
      p_product_id: target.productId,
      p_variant_id: target.variantId ?? null,
      p_quantity: quantity,
      p_note: note.trim().slice(0, 500) || null,
    } as never);
    if (isMissingFunction(error)) {
      const r = target.variantId
        ? await setBranchVariantAvailability(branchId, target.variantId, { stockQuantity: quantity }, paths)
        : await setBranchProductAvailability(branchId, target.productId, { stockQuantity: quantity }, paths);
      return r.ok ? { ok: true } : { ok: false, error: "stockErrGeneric" };
    }
    if (error) return { ok: false, error: error.code === "42501" ? "stockErrForbidden" : error.code === "23514" ? "stockErrInvalid" : "stockErrGeneric" };
    for (const p of paths) revalidatePath(p);
    return { ok: true };
  } catch (e) {
    // A real "no role here" is a refusal; anything else (could not verify, network) is a retryable failure.
    return { ok: false, error: isNoBranchAccess(e) ? "stockErrForbidden" : "stockErrGeneric" };
  }
}

/**
 * Decision on ONE returned item: back to stock (quantity, default the whole returned quantity) or not.
 * Never automatic; one decision per returned item, recorded with the person and the note. The database
 * decides who may (platform owner, the brand's central supervisor, this branch's manager — never staff).
 */
export async function decideReturnRestock(
  branchId: string,
  returnItemId: string,
  restock: boolean,
  quantity: number | null,
  note: string,
  paths: string[] = []
): Promise<StockActionResult> {
  if (!UUID.test(branchId) || !UUID.test(returnItemId)) return { ok: false, error: "restockErrGeneric" };
  if (quantity !== null && (!Number.isInteger(quantity) || quantity < 1)) return { ok: false, error: "restockErrQuantity" };
  try {
    const { supabase } = await requireBranchAccess(branchId, "branch_manager");
    const { error } = await supabase.rpc("decide_return_restock" as never, {
      p_return_item_id: returnItemId,
      p_restock: restock,
      p_quantity: restock ? quantity : null,
      p_note: note.trim().slice(0, 500) || null,
    } as never);
    if (isMissingFunction(error)) return { ok: false, error: "restockUnavailable" };
    if (error) {
      if (error.code === "42501") return { ok: false, error: "restockErrForbidden" };
      if (/already recorded/i.test(error.message)) return { ok: false, error: "restockErrAlready" };
      if (/quantity must be/i.test(error.message)) return { ok: false, error: "restockErrQuantity" };
      return { ok: false, error: "restockErrGeneric" };
    }
    for (const p of paths) revalidatePath(p);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: isNoBranchAccess(e) ? "restockErrForbidden" : "restockErrGeneric" };
  }
}

/** Shared (all-branch) price — central supervisor / platform owner only (database-enforced). */
export async function updateSharedPrice(
  branchId: string,
  target: { kind: "product" | "variant"; id: string },
  price: number | null,
  paths: string[] = []
): Promise<Result> {
  try {
    if (!UUID.test(target.id)) return { ok: false, error: "Invalid request" };
    if (price !== null && (!Number.isFinite(price) || price < 0 || price > 100000)) return { ok: false, error: "Invalid price" };
    const { supabase, branch } = await requireBranchAccess(branchId, "supervisor");
    const rounded = price === null ? null : Math.round(price * 100) / 100;
    if (target.kind === "product") {
      const { data, error } = await supabase
        .from("products")
        .update({ price: rounded, updated_at: new Date().toISOString() } as never)
        .eq("id", target.id)
        .eq("listing_type", branch.listingType)
        .eq("listing_id", branch.listingId)
        .select("id");
      if (error) return { ok: false, error: error.message };
      if (!data?.length) return { ok: false, error: "Product not found" };
    } else {
      const { data: v } = await supabase.from("product_variants").select("id, products!inner(listing_type, listing_id)").eq("id", target.id).maybeSingle();
      const owner = (v as unknown as { products?: { listing_type: string; listing_id: string } } | null)?.products;
      if (!owner || owner.listing_type !== branch.listingType || owner.listing_id !== branch.listingId) return { ok: false, error: "Shade not found" };
      const { data, error } = await supabase.from("product_variants").update({ price: rounded } as never).eq("id", target.id).select("id");
      if (error) return { ok: false, error: error.message };
      if (!data?.length) return { ok: false, error: "Shade not found" };
    }
    return done(paths);
  } catch (e) {
    return fail(e);
  }
}

export async function addBranchStaff(branchId: string, userId: string, role: "branch_staff" | "branch_manager", paths: string[] = []): Promise<Result> {
  try {
    if (!UUID.test(userId) || !["branch_staff", "branch_manager"].includes(role)) return { ok: false, error: "Invalid request" };
    // Managers may add staff only; managers are created by the supervisor or platform owner.
    await requireBranchAccess(branchId, role === "branch_manager" ? "supervisor" : "branch_manager");
    const supabase = await createClient();
    const { error } = await supabase.from("branch_staff" as never).insert({ branch_id: branchId, user_id: userId, role } as never);
    if (error) return { ok: false, error: error.message };
    return done(paths);
  } catch (e) {
    return fail(e);
  }
}

export async function setBranchStaffActive(branchId: string, staffId: string, isActive: boolean, paths: string[] = []): Promise<Result> {
  try {
    if (!UUID.test(staffId)) return { ok: false, error: "Invalid request" };
    const { supabase } = await requireBranchAccess(branchId, "branch_manager");
    const { data, error } = await supabase
      .from("branch_staff" as never)
      .update({ is_active: isActive } as never)
      .eq("id", staffId)
      .eq("branch_id", branchId)
      .select("id");
    if (error) return { ok: false, error: error.message };
    if (!(data as unknown[] | null)?.length) return { ok: false, error: "Not allowed" };
    return done(paths);
  } catch (e) {
    return fail(e);
  }
}

/**
 * Activation / pickup / delivery switches. Supervisor or platform owner — but
 * (security review M2, platform-owner decision) ONLY the platform owner may
 * open a branch for orders (any status → active) or set up pickup/delivery on
 * a branch that is not active yet (e.g. Muqdisho while Coming Soon). The
 * database trigger guard_partner_branch_update enforces the same rule.
 */
export async function setBranchOperations(
  branchId: string,
  patch: { status?: BranchStatus; pickupEnabled?: boolean; deliveryEnabled?: boolean },
  paths: string[] = []
): Promise<Result> {
  try {
    if (patch.status && !["active", "coming_soon", "inactive"].includes(patch.status)) return { ok: false, error: "Invalid status" };
    const { supabase, role, branch } = await requireBranchAccess(branchId, "supervisor");
    if (role !== "platform_owner") {
      if (patch.status === "active" && branch.status !== "active") return { ok: false, error: "Only the platform owner can open a branch for orders" };
      if (branch.status !== "active" && (patch.pickupEnabled !== undefined || patch.deliveryEnabled !== undefined)) {
        return { ok: false, error: "Only the platform owner can set up ordering for a branch that is not open yet" };
      }
    }
    const update: Record<string, unknown> = {};
    if (patch.status) update.status = patch.status;
    if (patch.pickupEnabled !== undefined) update.pickup_enabled = patch.pickupEnabled;
    if (patch.deliveryEnabled !== undefined) update.delivery_enabled = patch.deliveryEnabled;
    const { data, error } = await supabase.from("partner_branches" as never).update(update as never).eq("id", branchId).select("id");
    if (error) {
      if (/partner_branches_active_configured/.test(error.message)) return { ok: false, error: "Turn on pickup or delivery before activating this branch" };
      return { ok: false, error: error.message };
    }
    if (!(data as unknown[] | null)?.length) return { ok: false, error: "Not allowed" };
    return done(paths);
  } catch (e) {
    return fail(e);
  }
}

/**
 * Staff picker search via search_profiles_for_branch_staff() (security review
 * H4): the database checks the caller manages this business, matches a name
 * by part or a phone only by the COMPLETE number, and returns id + name only —
 * phone numbers are never read here or sent to the browser.
 */
async function searchStaffCandidates(supabase: Awaited<ReturnType<typeof createClient>>, listingType: string, listingId: string, query: string) {
  const q = query.trim();
  if (q.length < 2 || q.length > 100) return [];
  const { data, error } = await supabase.rpc("search_profiles_for_branch_staff" as never, { p_listing_type: listingType, p_listing_id: listingId, p_query: q } as never);
  if (error) return [];
  return ((data ?? []) as unknown as { id: string; full_name: string | null }[]).map((p) => ({ id: p.id, name: p.full_name || "—" }));
}

/** Staff picker: find existing accounts by name or full phone number (names only come back). */
export async function searchProfilesForBranch(branchId: string, query: string): Promise<{ id: string; name: string }[]> {
  try {
    if (query.trim().length < 2) return [];
    const { supabase, branch } = await requireBranchAccess(branchId, "branch_manager");
    return await searchStaffCandidates(supabase, branch.listingType, branch.listingId, query);
  } catch {
    return [];
  }
}

/**
 * Assign an UNASSIGNED earlier (pre-branch) order to a branch — platform owner
 * or the business's central supervisor only. The database function
 * assign_legacy_order_branch() re-checks everything (role, order still
 * unassigned, branch of the same business, reason present) and writes the
 * audit row; the order's recorded city is never changed.
 *
 * Result CODES (translated on screen in EN/AR/SO), never the database's English text:
 *   unavailable  the assignment was certainly NOT made (nothing was sent, or the server said so
 *                before writing) — the person may try again;
 *   unconfirmed  the write was sent but no answer came back in time AND the order's state could not
 *                be read afterwards — the outcome is UNKNOWN; the screen must verify
 *                (getLegacyOrderAssignment) before allowing another attempt.
 * When the database refuses, the reason comes from the FACTS the caller can see, not the RAISE text.
 * Re-sending an assignment that already went through is answered "ok" without a second write, so a
 * retry can never create a second audit entry.
 */
export type AssignLegacyFailure =
  | "invalid"
  | "reason_required"
  | "not_authorized"
  | "not_found"
  | "already_assigned"
  | "wrong_branch"
  | "unavailable"
  | "unconfirmed"
  | "failed";
export type AssignLegacyResult = { ok: true } | { ok: false; code: AssignLegacyFailure };

/** Below the hosting platform's function limit, leaving room for one verification read. */
const ASSIGN_DEADLINE_MS = 11_000;
const VERIFY_DEADLINE_MS = 3_000;

type AssignmentState = "assigned_here" | "assigned_elsewhere" | "unassigned" | "gone" | "unknown";

/** Where the order stands right now, as the caller is allowed to see it (RLS). */
async function readAssignment(
  supabase: Awaited<ReturnType<typeof createClient>>,
  orderId: string,
  branchId: string,
  signal?: AbortSignal
): Promise<AssignmentState> {
  let query = supabase.from("product_orders").select("branch_id").eq("id", orderId);
  if (signal) query = query.abortSignal(signal);
  const { data, error } = await query.maybeSingle();
  if (error) return "unknown";
  if (!data) return "gone";
  const current = (data as { branch_id: string | null }).branch_id;
  return current === branchId ? "assigned_here" : current ? "assigned_elsewhere" : "unassigned";
}

/** One verification read with its own short deadline (after an unanswered write). */
async function verifyAssignment(orderId: string, branchId: string): Promise<AssignmentState> {
  const check = await runWithDeadline(VERIFY_DEADLINE_MS, async ({ signal }) => readAssignment(await createClient(), orderId, branchId, signal));
  return check.finished ? check.value : "unknown";
}

const WRITE_UNANSWERED = "__write_unanswered__" as const;

export async function assignLegacyOrder(orderId: string, branchId: string, reason: string, paths: string[] = []): Promise<AssignLegacyResult> {
  if (!UUID.test(orderId) || !UUID.test(branchId)) return { ok: false, code: "invalid" };
  if (!reason.trim()) return { ok: false, code: "reason_required" };

  const run = await runWithDeadline(ASSIGN_DEADLINE_MS, async ({ signal, markWriteSent }): Promise<AssignLegacyResult | typeof WRITE_UNANSWERED> => {
    try {
      const supabase = await createClient();
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();
      if (!user) return { ok: false, code: isTransientAuthError(authError) ? "unavailable" : "not_authorized" };

      const { data: role, error: roleError, status: roleStatus } = await supabase
        .rpc("my_branch_access" as never, { p_branch_id: branchId } as never)
        .abortSignal(signal);
      if (roleError) return { ok: false, code: isAccessCheckUnavailable(roleError, roleStatus) ? "unavailable" : "not_authorized" };
      if (!roleAtLeast(role as unknown as BranchRole | null, "supervisor")) return { ok: false, code: "not_authorized" };

      // Idempotent: already assigned to this branch (e.g. an earlier attempt went through) → done,
      // without a second write / audit entry.
      const before = await readAssignment(supabase, orderId, branchId, signal);
      if (before === "assigned_here") return { ok: true };
      if (before === "gone") return { ok: false, code: "not_found" };
      if (before === "assigned_elsewhere" && role !== "platform_owner") return { ok: false, code: "already_assigned" };

      markWriteSent();
      const { error, status: httpStatus } = await supabase
        .rpc("assign_legacy_order_branch" as never, { p_order_id: orderId, p_branch_id: branchId, p_reason: reason.trim() } as never)
        .abortSignal(signal);
      if (!error) return { ok: true };
      // Sent, but the answer was lost (network / server error): it may have been applied.
      if (isTransientDbError(error, httpStatus)) return WRITE_UNANSWERED;

      const [orderRes, branchRes] = await Promise.all([
        supabase.from("product_orders").select("branch_id, listing_type, listing_id").eq("id", orderId).abortSignal(signal).maybeSingle(),
        supabase.from("partner_branches" as never).select("listing_type, listing_id").eq("id", branchId).abortSignal(signal).maybeSingle(),
      ]);
      const order = orderRes.error ? undefined : (orderRes.data as { branch_id: string | null; listing_type: string; listing_id: string } | null);
      const branch = branchRes.error ? undefined : (branchRes.data as { listing_type: string; listing_id: string } | null);
      if (order === null) return { ok: false, code: "not_found" };
      if (order && order.branch_id === branchId) return { ok: true }; // a concurrent attempt already did it
      if (order && order.branch_id && role !== "platform_owner") return { ok: false, code: "already_assigned" };
      if (order && branch && (order.listing_type !== branch.listing_type || order.listing_id !== branch.listing_id)) return { ok: false, code: "wrong_branch" };
      return { ok: false, code: error.code === "42501" ? "not_authorized" : "failed" };
    } catch {
      // Unexpected failure: whether the write went out is tracked by markWriteSent — decided below.
      return WRITE_UNANSWERED;
    }
  });

  let result: AssignLegacyResult;
  if (run.finished && run.value !== WRITE_UNANSWERED) {
    result = run.value;
  } else if (!run.writeSent) {
    result = { ok: false, code: "unavailable" }; // deadline / failure before anything was written
  } else {
    // The write may or may not have been applied: read the real state before saying anything.
    const now = await verifyAssignment(orderId, branchId);
    result = now === "assigned_here" ? { ok: true } : now === "unassigned" ? { ok: false, code: "unavailable" } : now === "assigned_elsewhere" ? { ok: false, code: "already_assigned" } : { ok: false, code: "unconfirmed" };
  }
  if (result.ok) for (const p of paths) revalidatePath(p);
  return result;
}

/**
 * Where an assignment stands now — for the screen to settle an UNKNOWN outcome before it allows
 * another attempt. "done" = assigned to that branch; "not_done" = still unassigned or assigned
 * elsewhere (another attempt will be answered correctly by assignLegacyOrder); "unknown" = could not
 * be read (stay blocked). Same RLS as everything else: the caller only sees what they may see.
 */
export async function getLegacyOrderAssignment(orderId: string, branchId: string): Promise<"done" | "not_done" | "unknown"> {
  if (!UUID.test(orderId) || !UUID.test(branchId)) return "unknown";
  try {
    const state = await verifyAssignment(orderId, branchId);
    return state === "assigned_here" ? "done" : state === "unassigned" || state === "assigned_elsewhere" ? "not_done" : "unknown";
  } catch {
    return "unknown";
  }
}

// ---------------------------------------------------------------------------
// Central supervisor: shared shades. Supervisor / platform owner of THIS
// business only (requireCentralForListing — role from the database); the
// shared-catalogue trigger + RLS re-check every write. No delete here:
// permanent shade deletion is platform-owner only.
// ---------------------------------------------------------------------------
export interface ShadeInput {
  name: string;
  shadeName?: string;
  hexColor?: string;
  price: number | null;
  isAvailable: boolean;
}

function cleanShade(input: ShadeInput): { ok: true; row: Record<string, unknown> } | { ok: false; error: string } {
  const name = input.name?.trim() ?? "";
  if (name.length < 1 || name.length > 120) return { ok: false, error: "Enter a shade name" };
  const hex = input.hexColor?.trim() || null;
  if (hex && !/^#[0-9a-f]{6}$/i.test(hex)) return { ok: false, error: "Colour must look like #A1B2C3" };
  if (input.price !== null && (!Number.isFinite(input.price) || input.price < 0 || input.price > 100000)) return { ok: false, error: "Invalid price" };
  return {
    ok: true,
    row: {
      name,
      shade_name: input.shadeName?.trim() || name,
      hex_color: hex,
      price: input.price === null ? null : Math.round(input.price * 100) / 100,
      is_available: !!input.isAvailable,
    },
  };
}

async function productListing(productId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("products").select("listing_type, listing_id").eq("id", productId).maybeSingle();
  return data as { listing_type: string; listing_id: string } | null;
}

export async function createShade(productId: string, input: ShadeInput, paths: string[] = []): Promise<Result> {
  try {
    if (!UUID.test(productId)) return { ok: false, error: "Invalid request" };
    const clean = cleanShade(input);
    if (!clean.ok) return clean;
    const owner = await productListing(productId);
    if (!owner) return { ok: false, error: "Product not found" };
    const { supabase } = await requireCentralForListing(owner.listing_type, owner.listing_id);
    const { data: last } = await supabase.from("product_variants").select("sort_order").eq("product_id", productId).order("sort_order", { ascending: false }).limit(1);
    const sort = ((last as { sort_order: number }[] | null)?.[0]?.sort_order ?? 0) + 1;
    const { error } = await supabase.from("product_variants").insert({ product_id: productId, sort_order: sort, ...clean.row } as never);
    if (error) return { ok: false, error: error.message };
    return done(paths);
  } catch (e) {
    return fail(e);
  }
}

export async function updateShade(variantId: string, input: ShadeInput, paths: string[] = []): Promise<Result> {
  try {
    if (!UUID.test(variantId)) return { ok: false, error: "Invalid request" };
    const clean = cleanShade(input);
    if (!clean.ok) return clean;
    const { data: v } = await (await createClient()).from("product_variants").select("product_id").eq("id", variantId).maybeSingle();
    const productId = (v as { product_id: string } | null)?.product_id;
    const owner = productId ? await productListing(productId) : null;
    if (!owner) return { ok: false, error: "Shade not found" };
    const { supabase } = await requireCentralForListing(owner.listing_type, owner.listing_id);
    const { data, error } = await supabase.from("product_variants").update(clean.row as never).eq("id", variantId).select("id");
    if (error) return { ok: false, error: error.message };
    if (!data?.length) return { ok: false, error: "Shade not found" };
    return done(paths);
  } catch (e) {
    return fail(e);
  }
}

// ---------------------------------------------------------------------------
// Central supervisor: loyalty counter staff (who may record purchases and
// redemptions at the shop counter). Branch assignment decides which branch a
// counter transaction is recorded against. Points rules are not touched.
// ---------------------------------------------------------------------------
async function programListing(programId: string) {
  const { data } = await (await createClient()).from("loyalty_programs").select("listing_type, listing_id").eq("id", programId).maybeSingle();
  return data as { listing_type: string; listing_id: string } | null;
}

async function requireCentralForProgram(programId: string, branchId?: string) {
  const owner = await programListing(programId);
  if (!owner) throw new Error("Program not found");
  const central = await requireCentralForListing(owner.listing_type, owner.listing_id);
  if (branchId && !central.listing.branches.some((b) => b.id === branchId)) throw new Error("Branch does not belong to this business");
  return central;
}

export async function addLoyaltyCounterStaff(programId: string, userId: string, role: "staff" | "manager", branchId: string, paths: string[] = []): Promise<Result> {
  try {
    if (!UUID.test(programId) || !UUID.test(userId) || !UUID.test(branchId) || !["staff", "manager"].includes(role)) return { ok: false, error: "Invalid request" };
    const { supabase } = await requireCentralForProgram(programId, branchId);
    const { error } = await supabase.from("loyalty_staff").insert({ program_id: programId, user_id: userId, role, active: true, branch_id: branchId } as never);
    if (error) return { ok: false, error: /duplicate|unique/i.test(error.message) ? "This person is already counter staff" : error.message };
    return done(paths);
  } catch (e) {
    return fail(e);
  }
}

export async function updateLoyaltyCounterStaff(programId: string, staffId: string, patch: { branchId?: string; active?: boolean }, paths: string[] = []): Promise<Result> {
  try {
    if (!UUID.test(programId) || !UUID.test(staffId) || (patch.branchId !== undefined && !UUID.test(patch.branchId))) return { ok: false, error: "Invalid request" };
    const { supabase } = await requireCentralForProgram(programId, patch.branchId);
    const update: Record<string, unknown> = {};
    if (patch.branchId !== undefined) update.branch_id = patch.branchId;
    if (patch.active !== undefined) update.active = patch.active;
    if (Object.keys(update).length === 0) return { ok: false, error: "Nothing to change" };
    const { data, error } = await supabase.from("loyalty_staff").update(update as never).eq("id", staffId).eq("program_id", programId).select("id");
    if (error) return { ok: false, error: error.message };
    if (!data?.length) return { ok: false, error: "Not allowed" };
    return done(paths);
  } catch (e) {
    return fail(e);
  }
}

/** Account picker for counter staff (central roles only). */
export async function searchProfilesForProgram(programId: string, query: string): Promise<{ id: string; name: string }[]> {
  try {
    if (query.trim().length < 2 || !UUID.test(programId)) return [];
    const { supabase, listing } = await requireCentralForProgram(programId);
    return await searchStaffCandidates(supabase, listing.listingType, listing.listingId, query);
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Returns + completed-order corrections (2026-12-05). Three layers:
//   1. here: the caller's role for the ORDER'S branch comes from the database
//      (my_branch_access) and must allow the action;
//   2. record_order_return() / the order-update trigger re-check everything;
//   3. RLS: rows outside the caller's scope are invisible.
// ---------------------------------------------------------------------------
async function orderBranch(orderId: string): Promise<{ branchId: string; status: string } | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("product_orders").select("branch_id, status").eq("id", orderId).maybeSingle();
  const row = data as unknown as { branch_id: string | null; status: string } | null;
  return row?.branch_id ? { branchId: row.branch_id, status: row.status } : null;
}

/**
 * Record a return of a completed order. Allowed: central supervisor (any
 * branch of the business) and the manager of the order's branch. NOT the
 * platform owner, business owner, staff or customers. The order stays
 * completed; the amount is computed by the database from the returned items.
 */
export async function recordOrderReturn(
  orderId: string,
  items: { orderItemId: string; quantity: number }[],
  reason: string,
  paths: string[] = []
): Promise<Result> {
  try {
    if (!UUID.test(orderId)) return { ok: false, error: "Invalid request" };
    const clean = (items ?? []).filter((i) => i && i.quantity !== 0);
    if (clean.length === 0) return { ok: false, error: "Choose at least one item to return" };
    if (clean.some((i) => !UUID.test(i.orderItemId) || !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 10000)) return { ok: false, error: "Invalid quantity" };
    const why = (reason ?? "").trim();
    if (!why) return { ok: false, error: "A reason is required" };
    if (why.length > 1000) return { ok: false, error: "The reason is too long" };
    const ob = await orderBranch(orderId);
    if (!ob) return { ok: false, error: "Order not found" };
    if (!canRecordReturn(await getBranchRole(ob.branchId))) return { ok: false, error: "You are not allowed to record returns for this branch" };
    const supabase = await createClient();
    // Sent as-is: the database sums repeated lines and checks them against what is left.
    const payload = clean.map((i) => ({ order_item_id: i.orderItemId, quantity: i.quantity }));
    const { error } = await supabase.rpc("record_order_return" as never, { p_order_id: orderId, p_items: payload, p_reason: why, p_amount: null } as never);
    if (error) return { ok: false, error: error.message };
    return done(paths);
  } catch (e) {
    return fail(e);
  }
}

/**
 * Correct the status of a COMPLETED order: central supervisor or platform
 * owner only, and only while the order has no returns (database-enforced).
 * The database writes the audit row (who, when, previous → new).
 */
export async function correctCompletedOrderStatus(orderId: string, newStatus: ProductOrderStatus, paths: string[] = []): Promise<Result> {
  try {
    if (!UUID.test(orderId) || !CORRECTION_TARGETS.includes(newStatus)) return { ok: false, error: "Invalid request" };
    const ob = await orderBranch(orderId);
    if (!ob) return { ok: false, error: "Order not found" };
    if (ob.status !== "completed") return { ok: false, error: "Only completed orders are corrected here" };
    const supabase = await createClient();
    const { data: hasReturns } = await supabase.rpc("branch_order_has_returns" as never, { p_order_id: orderId } as never);
    if (!canCorrectCompleted(await getBranchRole(ob.branchId), hasReturns === true)) return { ok: false, error: "You are not allowed to correct this order" };
    const { data, error } = await supabase
      .from("product_orders")
      .update({ status: newStatus, updated_at: new Date().toISOString() } as never)
      .eq("id", orderId)
      .eq("status", "completed")
      .select("id");
    if (error) return { ok: false, error: error.message };
    if (!data?.length) return { ok: false, error: "Order not found" };
    return done(paths);
  } catch (e) {
    return fail(e);
  }
}
