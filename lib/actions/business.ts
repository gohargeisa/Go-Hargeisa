"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email/send";
import { reviewReplyEmail } from "@/lib/email/templates";
import { getAccessibleListings, ACTIVE_BUSINESS_COOKIE } from "@/lib/data/business";
import { hasBusinessGrantPermission, readBusinessGrantPermission } from "@/lib/data/access-control";
import { LISTING_ACCESS_MESSAGES, listingAccessError } from "@/lib/auth/listing-access-error";
import { isTransientAuthError, isAccessCheckUnavailable } from "@/lib/utils/supabase-errors";
import { listingKey } from "@/lib/utils/listing-key";
import type { Locale } from "@/lib/i18n/config";
import type { BookingStatus, BusinessListingType, BusinessPermissionKey } from "@/types";
import { setBookingStatus } from "@/lib/actions/booking-management";

/** Every server action here receives revalidatePaths[0] as `/${locale}/...`
 * (verified across every caller) — reused as a best-effort signal for which
 * language to send a best-effort transactional email in. Defaults to 'en'. */
function localeFromRevalidatePaths(paths: string[]): Locale {
  return (paths[0]?.match(/^\/([a-z]{2})\//)?.[1] as Locale) ?? "en";
}

const LISTING_TABLE: Record<BusinessListingType, "hotels" | "restaurants" | "cafes" | "services" | "city_services"> = {
  hotel: "hotels",
  restaurant: "restaurants",
  cafe: "cafes",
  service: "services",
  city_service: "city_services",
};

/**
 * Same ownership check shape as lib/actions/hotel-rooms.ts's
 * assertCanManageRoom, generalized across all three business listing types
 * since bookings/reviews/messages/subscriptions all authorize the same way:
 * via the parent listing's owner_id, not a column of their own. RLS on each
 * new table mirrors this server-side as the authoritative backstop.
 *
 * `requiredPermission` is the Team Member fallback: when the caller isn't
 * the platform owner and doesn't own this listing, they're only let through
 * if they hold an active business_access_grants row for this exact
 * (listingType, listingId) with that specific permission set true. Callers
 * that don't pass it get owner/business_owner-only behavior, unchanged from
 * before this fallback existed — a team grant never widens access beyond
 * what a caller explicitly asked to check.
 */
export async function assertCanManageListing(listingType: BusinessListingType, listingId: string, requiredPermission?: BusinessPermissionKey) {
  // Every refusal is a ListingAccessError (an Error, same messages as before for "not signed in" /
  // "not authorized"). A read that FAILED (network, Supabase slow) is "unavailable" instead of being
  // mistaken for a missing role/ownership and reported as "Not authorized." (2026-12-21).
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (!user) throw listingAccessError(isTransientAuthError(authError) ? "unavailable" : "signed_out");

  const { data: profile, error: profileError, status: profileStatus } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profileError && isAccessCheckUnavailable(profileError, profileStatus)) throw listingAccessError("unavailable");
  const role = (profile as { role: string } | null)?.role;

  if (role === "owner") return supabase;

  if (role === "business_owner") {
    const table = LISTING_TABLE[listingType];
    const { data: listing, error: listingError, status: listingStatus } = await supabase.from(table).select("owner_id").eq("id", listingId).single();
    if (listingError && isAccessCheckUnavailable(listingError, listingStatus)) throw listingAccessError("unavailable");
    if ((listing as { owner_id: string | null } | null)?.owner_id === user.id) return supabase;
  }

  if (requiredPermission) {
    const grant = await readBusinessGrantPermission(user.id, listingType, listingId, requiredPermission);
    if (grant === "allowed") return supabase;
    if (grant === "unavailable") throw listingAccessError("unavailable");
  }

  throw listingAccessError("forbidden");
}

/**
 * Fires a real, anonymous-writable metric event (profile view / website
 * click / call click / WhatsApp click) — see business_metric_events' public
 * INSERT policy. Best-effort: swallows failures so a tracking hiccup never
 * breaks the visitor's page or their outbound click.
 */
export async function trackMetricEvent(
  listingType: BusinessListingType,
  listingId: string,
  eventType: "view" | "website_click" | "call_click" | "whatsapp_click"
): Promise<void> {
  try {
    const supabase = await createClient();
    await supabase.from("business_metric_events").insert({
      listing_type: listingType,
      listing_id: listingId,
      event_type: eventType,
    } as never);
  } catch {
    // best-effort — never let tracking failures affect the visitor
  }
}

export interface BookingInput {
  roomId?: string;
  guestName: string;
  guestPhone?: string;
  guestEmail?: string;
  guestsCount: number;
  checkIn: string;
  checkOut: string;
  status: BookingStatus;
  notes?: string;
}

function bookingPayload(hotelId: string, input: BookingInput) {
  return {
    hotel_id: hotelId,
    room_id: input.roomId || null,
    guest_name: input.guestName,
    guest_phone: input.guestPhone || null,
    guest_email: input.guestEmail || null,
    guests_count: input.guestsCount,
    check_in: input.checkIn,
    check_out: input.checkOut,
    status: input.status,
    notes: input.notes || null,
  };
}

export async function createBooking(
  hotelId: string,
  input: BookingInput,
  revalidatePaths: string[]
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await assertCanManageListing("hotel", hotelId, "bookings_manage");

  if (input.roomId) {
    const { data: available } = await supabase.rpc("room_capacity_available", {
      p_room_id: input.roomId,
      p_check_in: input.checkIn,
      p_check_out: input.checkOut,
      p_rooms_count: 1,
    });
    if (available === false) {
      return { ok: false, error: "This room is no longer available for the selected dates." };
    }
  }

  const { error } = await supabase.from("bookings").insert(bookingPayload(hotelId, input) as never);
  if (error) return { ok: false, error: error.message };

  for (const path of revalidatePaths) revalidatePath(path);
  return { ok: true };
}

export async function updateBookingStatus(
  bookingId: string,
  hotelId: string,
  status: BookingInput["status"],
  revalidatePaths: string[],
  reason?: string
): Promise<{ ok: boolean; error?: string }> {
  // Same permission gate as before (owner, the hotel's business owner, or a
  // team member with bookings_manage), then the shared core: database-enforced
  // transitions, atomic inventory check, audit history and honestly logged
  // guest notifications (lib/actions/booking-management.ts).
  await assertCanManageListing("hotel", hotelId, "bookings_manage");
  if (status === "pending") return { ok: false, error: "A booking cannot be moved back to pending." };
  const result = await setBookingStatus({ bookingId, status, reason, locale: localeFromRevalidatePaths(revalidatePaths) });
  if (!result.ok) return { ok: false, error: result.error };
  for (const path of revalidatePaths) revalidatePath(path);
  return { ok: true };
}

export async function replyToReview(
  reviewId: string,
  listingType: BusinessListingType,
  listingId: string,
  replyText: string,
  revalidatePaths: string[]
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await assertCanManageListing(listingType, listingId, "reviews_moderate");

  const { data: existingReview } = await supabase
    .from("reviews")
    .select("user_id, owner_reply")
    .eq("id", reviewId)
    .single();
  const isFirstReply = !(existingReview as { owner_reply: string | null } | null)?.owner_reply;
  const reviewerId = (existingReview as { user_id: string } | null)?.user_id;

  const { error } = await supabase
    .from("reviews")
    .update({ owner_reply: replyText, owner_reply_at: new Date().toISOString() } as never)
    .eq("id", reviewId)
    .eq("listing_type", listingType)
    .eq("listing_id", listingId);
  if (error) return { ok: false, error: error.message };

  // Email notification — best-effort, only on the first reply (not every
  // subsequent edit), gated by the reviewer's notify_activity preference.
  if (isFirstReply && reviewerId) {
    // The reviewer's private preference: read server-side with the admin
    // client, only after assertCanManageListing + the successful reply above
    // (security review H4 — profiles are not readable across users via RLS).
    const { data: reviewerProfile } = await createAdminClient()
      .from("profiles")
      .select("notify_activity")
      .eq("id", reviewerId)
      .single();
    if ((reviewerProfile as { notify_activity: boolean } | null)?.notify_activity ?? true) {
      const { data: listing } = await supabase.from(LISTING_TABLE[listingType]).select("name").eq("id", listingId).single();
      const listingName = (listing as { name: string } | null)?.name ?? "";
      const { data: reviewerUser } = await createAdminClient().auth.admin.getUserById(reviewerId);
      if (reviewerUser?.user?.email) {
        const { subject, html } = reviewReplyEmail(localeFromRevalidatePaths(revalidatePaths), listingName);
        await sendEmail({ to: reviewerUser.user.email, subject, html });
      }
    }
  }

  for (const path of revalidatePaths) revalidatePath(path);
  return { ok: true };
}

export async function reportReview(
  reviewId: string,
  listingType: BusinessListingType,
  listingId: string,
  revalidatePaths: string[]
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await assertCanManageListing(listingType, listingId);

  const { error } = await supabase
    .from("reviews")
    .update({ is_reported: true } as never)
    .eq("id", reviewId)
    .eq("listing_type", listingType)
    .eq("listing_id", listingId);
  if (error) return { ok: false, error: error.message };

  for (const path of revalidatePaths) revalidatePath(path);
  return { ok: true };
}

/**
 * "My Businesses" switcher — sets which listing (BusinessHeader) the
 * dashboard is scoped to, for both a Business Partner's own listings AND a
 * Team Member's granted ones. Re-derives the user's accessible listings
 * server-side and only accepts a (listingType, id) pair that's actually in
 * that set — the cookie can never point a session at a listing this user
 * neither owns nor was granted, matching the same server-scoped read every
 * other business data fetch already uses (getAccessibleListings). Every
 * mutating action still re-checks its own listingId independently
 * (assertCanManageListing), so this selection carries no authorization
 * weight — it only decides what the dashboard SHOWS, never what it allows.
 */
export async function setActiveBusiness(listingType: BusinessListingType, listingId: string): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const listings = await getAccessibleListings(user.id).catch(() => null);
  if (!listings) return { ok: false, error: LISTING_ACCESS_MESSAGES.unavailable };
  const match = listings.find((l) => l.listingType === listingType && l.id === listingId && l.partnerStatus === "official");
  if (!match) return { ok: false, error: "Not authorized." };

  const cookieStore = await cookies();
  cookieStore.set(ACTIVE_BUSINESS_COOKIE, listingKey(match), {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365,
  });
  return { ok: true };
}

export async function markMessageRead(
  messageId: string,
  listingType: BusinessListingType,
  listingId: string,
  revalidatePaths: string[]
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await assertCanManageListing(listingType, listingId, "businesses_view");

  const { error } = await supabase
    .from("business_messages")
    .update({ is_read: true } as never)
    .eq("id", messageId);
  if (error) return { ok: false, error: error.message };

  for (const path of revalidatePaths) revalidatePath(path);
  return { ok: true };
}

