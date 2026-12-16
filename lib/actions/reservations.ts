"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { assertCanManageListing } from "@/lib/actions/business";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { orderGuardMessage, orderGuardText } from "@/lib/i18n/order-guard-messages";
import { hargeisaReservationPastReason } from "@/lib/utils/hargeisa-date";

export interface TableReservationInput {
  /** "service" is a Real Estate property-viewing request — table_reservations
   * reused rather than a third near-identical booking table (see the
   * migration comment); eligibility is enforced server-side by
   * submit_table_reservation() same as restaurant/cafe. */
  listingType: "restaurant" | "cafe" | "service";
  listingId: string;
  customerName: string;
  customerPhone: string;
  reservationDate: string;
  reservationTime: string;
  guestsCount: number;
  notes?: string;
  locale?: string;
  /** One key per reservation form session (see TableReservationForm): a retried or double
   * submission of the same request returns the same reference instead of a second row. */
  idempotencyKey?: string;
}

export type TableReservationResult =
  | { ok: true; reservationReference: string }
  | { ok: false; error: string };

/** PostgREST "function not found" — the held migration that adds p_idempotency_key isn't live. */
const RPC_SIGNATURE_NOT_FOUND = "PGRST202";

/**
 * Public, anonymous-writable reservation REQUEST — never real-time table
 * availability, just a request the business owner reviews (see
 * table_reservations' default 'pending' status). Generic over
 * listingType/listingId: works for Sultan, Beydan, or any future
 * restaurant/cafe with reservable=true, no per-business branching.
 *
 * Goes through the submit_table_reservation() RPC rather than a plain
 * `.insert().select()` for the same reason submitBookingRequest() does (see
 * supabase/migrations/20260813000002_table_reservation_reference_rpc.sql):
 * table_reservations' SELECT policy only grants read access to the
 * business owner or `user_id = auth.uid()`, which a signed-out requester
 * never satisfies — a plain insert+select would fail on the RETURNING
 * clause even though the insert itself is allowed. The RPC re-validates the
 * target listing is published and reservable itself, so this function's own
 * checks are a fast, friendly first pass, not the authoritative guard.
 */
export async function submitTableReservation(input: TableReservationInput): Promise<TableReservationResult> {
  const t = await getTranslations({
    locale: input.locale ?? "en",
    namespace: input.listingType === "service" ? "propertyViewing" : "tableReservation",
  });

  if (!input.customerName.trim() || !input.customerPhone.trim()) {
    return { ok: false, error: t("errorRequired") };
  }
  if (!input.reservationDate || !input.reservationTime) {
    return { ok: false, error: t("errorRequired") };
  }
  // "Past" is judged by Hargeisa's clock (not the server's UTC or the visitor's device), the same
  // rule the database enforces once held migration 20261130000003 is applied.
  const locale: Locale = input.locale && isLocale(input.locale) ? input.locale : "en";
  const pastReason = hargeisaReservationPastReason(input.reservationDate, input.reservationTime);
  if (pastReason === "date") {
    return { ok: false, error: t("errorPastDate") };
  }
  if (pastReason === "time") {
    return { ok: false, error: orderGuardText("time_past", locale) };
  }
  if (input.guestsCount < 1 || input.guestsCount > 50) {
    return { ok: false, error: t("errorGuestsRequired") };
  }

  try {
    const supabase = await createClient();
    const args = {
      p_listing_type: input.listingType,
      p_listing_id: input.listingId,
      p_customer_name: input.customerName.trim(),
      p_customer_phone: input.customerPhone.trim(),
      p_reservation_date: input.reservationDate,
      p_reservation_time: input.reservationTime,
      p_guests_count: input.guestsCount,
      p_notes: input.notes?.trim() || null,
    };
    const key = input.idempotencyKey?.trim();
    let { data, error } = await supabase.rpc(
      "submit_table_reservation",
      key ? { ...args, p_idempotency_key: key } : args
    );
    // Until the held migration is applied the RPC has no p_idempotency_key parameter. Retry once
    // with the original arguments so this code works in either deployment order.
    if (error && key && error.code === RPC_SIGNATURE_NOT_FOUND) {
      ({ data, error } = await supabase.rpc("submit_table_reservation", args));
    }

    if (error) return { ok: false, error: orderGuardMessage(error.message, locale) ?? error.message };
    return { ok: true, reservationReference: data ?? "" };
  } catch {
    return { ok: false, error: t("errorGeneric") };
  }
}

/**
 * Owner-side status change (pending -> confirmed/cancelled/completed) —
 * assertCanManageListing is the same generic ownership guard every other
 * business-dashboard mutation uses (lib/actions/business.ts), so this
 * works identically for a restaurant owner or a cafe owner.
 */
export async function updateReservationStatus(
  reservationId: string,
  listingType: "restaurant" | "cafe" | "service",
  listingId: string,
  status: "pending" | "confirmed" | "cancelled" | "completed",
  revalidatePaths: string[]
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await assertCanManageListing(listingType, listingId, "bookings_manage");

  const { error } = await supabase
    .from("table_reservations")
    .update({ status, updated_at: new Date().toISOString() } as never)
    .eq("id", reservationId)
    .eq("listing_id", listingId);

  if (error) return { ok: false, error: error.message };

  for (const path of revalidatePaths) revalidatePath(path);
  return { ok: true };
}
