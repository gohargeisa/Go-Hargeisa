"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { assertCanManageListing } from "@/lib/actions/business";
import { isLocale } from "@/lib/i18n/config";
import { orderGuardMessage } from "@/lib/i18n/order-guard-messages";
import type { OrderableListingType, ProductOrderStatus } from "@/types";
import { classifyOrderUpdateError, type OrderDeleteResult, type OrderStatusUpdateResult } from "@/lib/utils/order-status-error";
import { listingAccessFailureOf } from "@/lib/auth/listing-access-error";
import { explainOrderRefusal } from "@/lib/orders/refusal";
import { readMultiBranch } from "@/lib/data/branches";
import { withTimeout } from "@/lib/utils/with-timeout";
import { runWithDeadline } from "@/lib/orders/deadline";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORDER_STATUSES: ProductOrderStatus[] = ["pending", "confirmed", "preparing", "ready", "out_for_delivery", "completed", "cancelled"];
/** Below the hosting platform's function limit, so the person gets an answer instead of a dead request. */
const ORDER_ACTION_DEADLINE_MS = 15_000;
const TIMED_OUT = "__order_action_timed_out__" as const;

/** assertCanManageListing refusal → status-change code ("try again" vs "sign in" vs "not allowed"). */
function accessFailureCode(e: unknown): "signed_out" | "unavailable" | "not_authorized" {
  const kind = listingAccessFailureOf(e);
  return kind === "signed_out" ? "signed_out" : kind === "unavailable" ? "unavailable" : "not_authorized";
}

/** What the client actually sends for one selected product option — just
 * the key and the raw value. Everything else (label, valueLabel, price) is
 * always resolved server-side from product_options, exactly like variantId
 * is resolved into a name/price and addonIds are resolved into priced
 * add-ons — the client only ever names what it wants, never what it costs. */
/** Database refusals from the branch triggers → productOrder message keys. */
const BRANCH_ORDER_ERRORS: [RegExp, string][] = [
  [/choose the store you are ordering from/i, "errorStoreRequired"],
  [/store is not accepting orders/i, "errorStoreNotOrderable"],
  [/(product|shade) in your cart is not available at this store/i, "errorStoreItemsUnavailable"],
  [/(delivery|pickup) is not available from this store/i, "errorStoreFulfillment"],
  // Per-branch stock (20261224000001): not enough at the chosen store. The message never states a number.
  [/STOCK:insufficient/, "errorStockInsufficient"],
];

export interface CartOrderOptionInput {
  key: string;
  value: string | string[] | boolean | number;
}

export interface CartOrderItemInput {
  productId: string;
  quantity: number;
  addonIds?: string[];
  /** Present only when the shopper picked a specific shade/finish/size —
   * see ProductVariant (types/index.ts). The RPC re-resolves this
   * server-side (price/name/sku), never trusting anything the client sends
   * beyond the id itself. */
  variantId?: string;
  /** The exact per-product configuration the shopper picked — see
   * ProductOption/SelectedProductOption (types/index.ts). Omit entirely for
   * a product with no configured options. */
  selectedOptions?: CartOrderOptionInput[];
}

export interface CartOrderInput {
  listingType: OrderableListingType;
  listingId: string;
  items: CartOrderItemInput[];
  customerName: string;
  customerPhone: string;
  fulfillmentType: "delivery" | "pickup";
  deliveryAddress?: string;
  /** Raw branch key (e.g. "hargeisa"/"mogadishu") for a multi-branch
   * business — see AddToCartBusiness.branches. Omit entirely for a
   * single-location business; the RPC parameter defaults to null. */
  fulfillmentCity?: string;
  preferredDate?: string;
  /** Free-form time/window (e.g. "14:00") — only ever collected/sent for
   * gift-oriented categories (checkout-form.tsx gates the field itself);
   * the RPC accepts it for any order regardless, same posture as every
   * other optional field here. See
   * 20260831000001_product_order_preferred_time.sql. */
  preferredTime?: string;
  recipientName?: string;
  recipientPhone?: string;
  occasion?: string;
  messageNote?: string;
  notes?: string;
  locale?: string;
  /** Idempotency key for this checkout attempt — see CartContext.
   * getOrderAttemptId(). Optional and additive: omitted entirely, the RPC
   * behaves exactly as it does today (no dedup applied to that call). */
  idempotencyKey?: string;
}

export type CartOrderResult =
  | { ok: true; orderReference: string }
  | { ok: false; error: string };

/**
 * Public, anonymous-writable universal order submission — one whole cart (N
 * products from one business) in a single call. Works identically for every
 * OrderableListingType (Restaurant, Cafe, Flower Shop, Perfume Shop, and any
 * future product-selling vertical); the business decides eligibility via
 * ordering_enabled/categories.supports_products, never hardcoded here.
 *
 * Goes through the submit_cart_order() RPC for the same RLS/RETURNING reason
 * submitTableReservation() does — product_orders' SELECT policy only grants
 * read access to the business owner or `user_id = auth.uid()`, which a
 * signed-out shopper never satisfies. Server-side pricing: the RPC looks up
 * each product's current price itself and snapshots it into order_items —
 * the client's cart prices are for display only, never trusted.
 */
export async function submitCartOrder(input: CartOrderInput): Promise<CartOrderResult> {
  const t = await getTranslations({ locale: input.locale ?? "en", namespace: "productOrder" });

  if (!input.customerName.trim() || !input.customerPhone.trim()) {
    return { ok: false, error: t("errorRequired") };
  }
  if (input.fulfillmentType === "delivery" && !input.deliveryAddress?.trim()) {
    return { ok: false, error: t("errorDeliveryAddressRequired") };
  }
  if (input.items.length === 0) {
    return { ok: false, error: t("errorCartEmpty") };
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("submit_cart_order", {
      p_listing_type: input.listingType,
      p_listing_id: input.listingId,
      p_customer_name: input.customerName.trim(),
      p_customer_phone: input.customerPhone.trim(),
      p_fulfillment_type: input.fulfillmentType,
      p_delivery_address: input.deliveryAddress?.trim() || null,
      p_preferred_date: input.preferredDate || null,
      p_recipient_name: input.recipientName?.trim() || null,
      p_recipient_phone: input.recipientPhone?.trim() || null,
      p_occasion: input.occasion?.trim() || null,
      p_message_note: input.messageNote?.trim() || null,
      p_notes: input.notes?.trim() || null,
      p_items: input.items.map((i) => ({
        product_id: i.productId,
        quantity: i.quantity,
        addon_ids: i.addonIds ?? [],
        variant_id: i.variantId ?? null,
        selected_options: (i.selectedOptions ?? []).map((o) => ({ key: o.key, value: o.value })),
      })),
      p_idempotency_key: input.idempotencyKey ?? null,
      p_preferred_time: input.preferredTime?.trim() || null,
      p_fulfillment_city: input.fulfillmentCity?.trim() || null,
    });

    if (error) {
      // Branch rules (20261204000001) and the order protection codes from held migration
      // 20261130000003 (ORDER:rate_limited, ORDER:phone_invalid) get a translated message;
      // any other database message is passed through as before.
      const branchError = BRANCH_ORDER_ERRORS.find(([pattern]) => pattern.test(error.message));
      if (branchError) return { ok: false, error: t(branchError[1]) };
      const locale = input.locale && isLocale(input.locale) ? input.locale : "en";
      return { ok: false, error: orderGuardMessage(error.message, locale) ?? error.message };
    }
    return { ok: true, orderReference: data ?? "" };
  } catch {
    return { ok: false, error: t("errorGeneric") };
  }
}

/**
 * Owner-side status change (pending -> confirmed -> preparing -> ready ->
 * out_for_delivery -> completed, or cancelled at any point) — same generic
 * ownership guard every other business-dashboard mutation uses.
 * assertCanManageListing already grants the platform admin (role='owner')
 * access regardless of the listing's owner_id, including listings that were
 * never claimed by a business (owner_id null) — an order never becomes
 * invisible just because nobody has claimed the business yet.
 */
export async function updateProductOrderStatus(
  orderId: string,
  listingType: OrderableListingType,
  listingId: string,
  status: ProductOrderStatus,
  revalidatePaths: string[]
): Promise<OrderStatusUpdateResult> {
  if (!ORDER_STATUSES.includes(status) || !UUID.test(orderId) || !UUID.test(listingId)) return { ok: false, code: "invalid" };

  // Never throw back into the browser: a thrown server action leaves the
  // caller with no message at all (the status dropdown just snaps back).
  // A deadline: if Supabase does not answer in time, say so ("could not
  // confirm") instead of hanging until the hosting platform kills the request.
  const controller = new AbortController();
  const outcome = await withTimeout(
    (async (): Promise<OrderStatusUpdateResult> => {
      let supabase: Awaited<ReturnType<typeof assertCanManageListing>>;
      try {
        supabase = await assertCanManageListing(listingType, listingId, "orders_manage");
      } catch (e) {
        return { ok: false, code: accessFailureCode(e) };
      }

      // RETURNING the id is what proves the row really changed: when RLS filters
      // the row out (e.g. a multi-branch business, where only the platform owner,
      // the supervisor or that branch's team may change orders), PostgREST
      // updates 0 rows and reports no error — previously reported as success.
      const { data, error, status: httpStatus } = await supabase
        .from("product_orders")
        .update({ status, updated_at: new Date().toISOString() } as never)
        .eq("id", orderId)
        .eq("listing_type", listingType)
        .eq("listing_id", listingId)
        .select("id")
        .abortSignal(controller.signal);

      // Refusal reason from the order's facts (returns), text only as fallback — lib/orders/refusal.ts
      if (error) return { ok: false, code: await explainOrderRefusal(supabase as never, orderId, status, null, error, httpStatus), detail: error.message };
      if (!data || data.length === 0) return { ok: false, code: "not_saved" };
      return { ok: true };
    })(),
    ORDER_ACTION_DEADLINE_MS,
    TIMED_OUT
  );

  if (outcome === TIMED_OUT) {
    controller.abort();
    return { ok: false, code: "unavailable", detail: "timeout" };
  }
  if (outcome.ok) for (const path of revalidatePaths) revalidatePath(path);
  return outcome;
}

/**
 * Owner-side bulk cleanup — deletes every COMPLETED or CANCELLED order for
 * this listing only. Deliberately narrow: the `.in("status", [...])` filter
 * means an active order (pending/confirmed/preparing/ready/
 * out_for_delivery) can never be swept up by this action, no matter what —
 * there is no "delete all" variant. `order_items.order_id` has
 * `on delete cascade` (verified live), so each deleted order's line items
 * are removed automatically; nothing extra to clean up here.
 *
 * Authorization is the same double gate every mutation in this file uses:
 * assertCanManageListing re-verifies ownership server-side, and the
 * existing "Business owners manage their listing product orders" RLS
 * policy (ALL commands, scoped to owner_id = auth.uid()) independently
 * enforces the same boundary at the database level — this required no new
 * migration, since that policy already covers DELETE.
 */
export async function deleteOldProductOrders(
  listingType: OrderableListingType,
  listingId: string,
  revalidatePaths: string[]
): Promise<{ ok: boolean; error?: string; deletedCount?: number }> {
  const supabase = await assertCanManageListing(listingType, listingId, "orders_manage");

  const { data, error } = await supabase
    .from("product_orders")
    .delete()
    .eq("listing_type", listingType)
    .eq("listing_id", listingId)
    .in("status", ["completed", "cancelled"])
    .select("id");

  if (error) return { ok: false, error: error.message };

  for (const path of revalidatePaths) revalidatePath(path);
  return { ok: true, deletedCount: data?.length ?? 0 };
}

/**
 * Owner-side single-order delete — same authorization and
 * completed/cancelled-only gate as deleteOldProductOrders above, just for
 * one order at a time instead of every eligible one. An active order can
 * never be targeted, no matter what id is passed in.
 */
export async function deleteProductOrder(
  orderId: string,
  listingType: OrderableListingType,
  listingId: string,
  revalidatePaths: string[]
): Promise<OrderDeleteResult> {
  if (!UUID.test(orderId) || !UUID.test(listingId)) return { ok: false, code: "failed" };

  // Deadline + abort like the status changes; if the DELETE was sent but no answer came back, the
  // order's real state is read before anything is reported (an aborted request may still have run).
  const run = await runWithDeadline(DELETE_DEADLINE_MS, async ({ signal, markWriteSent }): Promise<OrderDeleteResult | typeof DELETE_UNANSWERED> => {
    try {
      let supabase: Awaited<ReturnType<typeof assertCanManageListing>>;
      try {
        supabase = await assertCanManageListing(listingType, listingId, "orders_manage");
      } catch (e) {
        const code = accessFailureCode(e);
        return { ok: false, code: code === "unavailable" || code === "signed_out" ? code : "not_authorized" };
      }

      // Businesses with branches keep every order as a record: the database refuses the delete for
      // everyone ("Branch isolation: no order deletion", 20261204000001) by filtering the row out —
      // 0 rows, no error. Say so up front instead of the old "Only completed or cancelled orders…".
      const multiBranch = await readMultiBranch(listingType, listingId);
      if (multiBranch === "yes") return { ok: false, code: "kept_record" };
      if (multiBranch === "unknown") return { ok: false, code: "unavailable" }; // nothing was sent

      // Idempotent + no pointless write: already gone (an earlier attempt went through) → done;
      // still active → not deletable.
      const before = await readOrderForDelete(supabase, orderId, listingType, listingId, signal);
      if (before === "gone") return { ok: true };
      if (before === "active") return { ok: false, code: "not_finished" };
      if (before === "unknown") return { ok: false, code: "unavailable" };

      markWriteSent();
      const { data, error, status: httpStatus } = await supabase
        .from("product_orders")
        .delete()
        .eq("id", orderId)
        .eq("listing_type", listingType)
        .eq("listing_id", listingId)
        .in("status", ["completed", "cancelled"])
        .select("id")
        .abortSignal(signal);

      if (error) {
        const code = classifyOrderUpdateError(error, httpStatus);
        if (code === "unavailable") return DELETE_UNANSWERED; // sent, answer lost: may have been applied
        return { ok: false, code: code === "not_authorized" ? code : "failed", detail: error.message };
      }
      if (!data || data.length === 0) {
        // Why nothing was deleted: gone meanwhile (done), became active, or not allowed any more.
        const after = await readOrderForDelete(supabase, orderId, listingType, listingId, signal);
        return after === "gone" ? { ok: true } : { ok: false, code: after === "active" ? "not_finished" : "not_saved" };
      }
      return { ok: true };
    } catch {
      return DELETE_UNANSWERED; // whether the DELETE went out is known from markWriteSent — decided below
    }
  });

  let result: OrderDeleteResult;
  if (run.finished && run.value !== DELETE_UNANSWERED) result = run.value;
  else if (!run.writeSent) result = { ok: false, code: "unavailable" }; // nothing was sent: certainly not deleted
  else {
    const now = await verifyOrderDeletion(orderId, listingType, listingId);
    result = now === "done" ? { ok: true } : now === "not_done" ? { ok: false, code: "unavailable" } : { ok: false, code: "unconfirmed" };
  }
  if (result.ok) for (const path of revalidatePaths) revalidatePath(path);
  return result;
}

/** Below the hosting platform's function limit, leaving room for one verification read. */
const DELETE_DEADLINE_MS = 11_000;
const VERIFY_DEADLINE_MS = 3_000;
const DELETE_UNANSWERED = "__delete_unanswered__" as const;

type DeleteState = "gone" | "active" | "deletable" | "unknown";

async function readOrderForDelete(
  supabase: Awaited<ReturnType<typeof assertCanManageListing>>,
  orderId: string,
  listingType: OrderableListingType,
  listingId: string,
  signal?: AbortSignal
): Promise<DeleteState> {
  let query = supabase.from("product_orders").select("status").eq("id", orderId).eq("listing_type", listingType).eq("listing_id", listingId);
  if (signal) query = query.abortSignal(signal);
  const { data, error } = await query.maybeSingle();
  if (error) return "unknown";
  if (!data) return "gone";
  const status = (data as { status: string }).status;
  return status === "completed" || status === "cancelled" ? "deletable" : "active";
}

async function verifyOrderDeletion(orderId: string, listingType: OrderableListingType, listingId: string): Promise<"done" | "not_done" | "unknown"> {
  const check = await runWithDeadline(VERIFY_DEADLINE_MS, async ({ signal }) => {
    try {
      const supabase = await assertCanManageListing(listingType, listingId, "orders_manage");
      const state = await readOrderForDelete(supabase, orderId, listingType, listingId, signal);
      return state === "gone" ? "done" : state === "unknown" ? "unknown" : "not_done";
    } catch {
      return "unknown" as const;
    }
  });
  return check.finished ? check.value : "unknown";
}

/**
 * Whether an order is really gone — for the screen to settle an UNKNOWN delete before it allows
 * another attempt. Same access check as the delete itself; "unknown" when it cannot be read.
 */
export async function getProductOrderDeletion(
  orderId: string,
  listingType: OrderableListingType,
  listingId: string
): Promise<"done" | "not_done" | "unknown"> {
  if (!UUID.test(orderId) || !UUID.test(listingId)) return "unknown";
  return verifyOrderDeletion(orderId, listingType, listingId);
}
