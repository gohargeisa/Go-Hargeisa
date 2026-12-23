import type { Locale } from "@/lib/i18n/config";
import type { Notification } from "@/types";

type Translator = (key: string, values?: Record<string, string | number>) => string;

const BOOKING_STATUSES = new Set(["pending", "confirmed", "rejected", "cancelled", "completed"]);
const PURCHASE_REQUEST_STATUSES = new Set(["ordered", "shipped", "in_transit", "ready_for_delivery", "completed", "cancelled", "rejected"]);
const EVENT_REQUEST_STATUSES = new Set(["planning", "completed", "cancelled"]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * "New contact message" notifications open the message itself when they carry
 * its id (written by notify_owners_new_contact_message() from migration
 * 20261219000001 on), and the admin inbox otherwise. Older rows were written
 * with action_url '/admin' and no id — they are not rewritten in the database;
 * they simply open the inbox instead of the general dashboard.
 */
function contactMessageHref(locale: Locale, messageId: unknown): string {
  return typeof messageId === "string" && UUID.test(messageId)
    ? `/${locale}/admin/messages/${messageId}`
    : `/${locale}/admin/messages`;
}

/** Categories whose body is ONLY user/stored content (no translated words around it). */
const CONTENT_ONLY_BODY = new Set(["contact_message_new", "purchase_request_new", "purchase_request_quote_ready", "system_announcement"]);
/** Every category getNotificationText translates; anything else shows the stored (untranslated) text. */
const TRANSLATED = new Set([
  "business_claim_new", "contact_message_new", "join_request_new", "join_request_approved", "join_request_rejected",
  "business_claim_approved", "business_claim_rejected", "booking_new", "booking_cancelled_by_guest", "reservation_new", "order_new", "appointment_new",
  "booking_status", "review_new", "offer_approved", "offer_rejected", "message_new", "review_reply", "promotion_new",
  "event_published", "account_verified", "system_announcement", "purchase_request_new", "purchase_request_quote_ready",
  "purchase_request_status", "purchase_request_customer_response", "event_request_new", "event_request_proposal_sent",
  "event_request_status", "event_request_customer_response",
]);

/**
 * Text direction for the title/body getNotificationText returns. "auto" (the browser picks
 * the direction from the text itself) is used ONLY where the text is entirely user/stored
 * content — a visitor's message, a product name, an announcement as written, an old row's
 * raw text — so an English or Somali preview reads LTR on an Arabic page (punctuation at the
 * end) and an Arabic one reads RTL on an English page. Translated sentences keep the page
 * direction (undefined): "auto" there would flip a whole Arabic sentence to LTR whenever it
 * starts with a Latin-script name ("{guest} قام بحجز {listing}").
 */
export function getNotificationTextDir(n: Notification): { titleDir: "auto" | undefined; bodyDir: "auto" | undefined } {
  const known = TRANSLATED.has(n.category ?? "");
  return {
    titleDir: !known || n.category === "system_announcement" ? "auto" : undefined,
    bodyDir: !known || CONTENT_ONLY_BODY.has(n.category ?? "") ? "auto" : undefined,
  };
}

/**
 * Resolves a notification's `category` + `data` into a localized
 * {title, body, href}. Falls back to the row's raw (English) title/message
 * for any notification with no recognised category — old rows written
 * before this system existed, or anything future code forgets to map here.
 * `t` must come from useTranslations("notifications") / getTranslations
 * with that namespace.
 */
export function getNotificationText(
  t: Translator,
  locale: Locale,
  n: Notification
): { title: string; body: string | null; href: string | null } {
  const d = n.data;
  const href = n.actionUrl ? `/${locale}${n.actionUrl}` : null;
  const str = (v: string | number | null | undefined) => (v === null || v === undefined ? "" : String(v));
  /** jsonb booleans arrive as true (typed loosely as string | number in Notification.data). */
  const flag = (v: unknown) => v === true || v === "true";

  switch (n.category) {
    case "business_claim_new":
      return { title: t("businessClaimNewTitle"), body: t("businessClaimNewBody", { name: str(d.fullName) }), href };
    case "contact_message_new":
      return { title: t("contactMessageNewTitle"), body: t("contactMessageNewBody", { name: str(d.name), preview: str(d.messagePreview) }), href: contactMessageHref(locale, d.messageId) };
    case "join_request_new":
      return { title: t("joinRequestNewTitle"), body: t("joinRequestNewBody", { name: str(d.businessName) }), href };
    case "join_request_approved":
      return { title: t("joinRequestApprovedTitle"), body: t("joinRequestApprovedBody", { name: str(d.businessName) }), href };
    case "join_request_rejected":
      return { title: t("joinRequestRejectedTitle"), body: t("joinRequestRejectedBody", { name: str(d.businessName) }), href };
    case "business_claim_approved":
      return { title: t("businessClaimApprovedTitle"), body: t("businessClaimApprovedBody"), href };
    case "business_claim_rejected":
      return { title: t("businessClaimRejectedTitle"), body: t("businessClaimRejectedBody"), href };
    case "booking_new":
      return { title: t("bookingNewTitle"), body: t("bookingNewBody", { guest: str(d.guestName), listing: str(d.listingName) }), href };
    case "reservation_new":
      return { title: t("reservationNewTitle"), body: t("reservationNewBody", { guest: str(d.customerName), listing: str(d.listingName) }), href };
    case "order_new": {
      // Businesses with branches (held migration 20261222000001) add the branch — its name in the
      // reader's language when stored — or flag an order not yet assigned to a branch. Rows without
      // these keys (every business without branches, and all older rows) read exactly as before.
      const branch = str(locale === "ar" ? d.branchNameAr || d.branchName : locale === "so" ? d.branchNameSo || d.branchName : d.branchName);
      const vars = { guest: str(d.customerName), listing: str(d.listingName) };
      const body = branch
        ? t("orderNewBranchBody", { ...vars, branch })
        : flag(d.unassigned)
          ? t("orderNewUnassignedBody", vars)
          : t("orderNewBody", vars);
      return { title: flag(d.assigned) ? t("orderAssignedTitle") : t("orderNewTitle"), body, href };
    }
    case "appointment_new":
      return { title: t("appointmentNewTitle"), body: t("appointmentNewBody", { guest: str(d.patientName), listing: str(d.listingName) }), href };
    case "booking_cancelled_by_guest":
      return {
        title: t("bookingCancelledByGuestTitle"),
        body: t("bookingCancelledByGuestBody", { reference: str(d.bookingReference), listing: str(d.listingName), checkIn: str(d.checkIn) }),
        href,
      };
    case "booking_status": {
      const status = typeof d.status === "string" && BOOKING_STATUSES.has(d.status) ? d.status : "pending";
      return { title: t("bookingStatusTitle"), body: t(`bookingStatusBody_${status}`, { listing: str(d.listingName) }), href };
    }
    case "review_new":
      return { title: t("reviewNewTitle"), body: t("reviewNewBody", { listing: str(d.listingName), rating: str(d.rating) }), href };
    case "offer_approved":
      return { title: t("offerApprovedTitle"), body: t("offerApprovedBody", { offer: str(d.offerTitle) }), href };
    case "offer_rejected":
      return { title: t("offerRejectedTitle"), body: t("offerRejectedBody", { offer: str(d.offerTitle) }), href };
    case "message_new":
      return { title: t("messageNewTitle"), body: t("messageNewBody", { sender: str(d.senderName), listing: str(d.listingName) }), href };
    case "review_reply":
      return { title: t("reviewReplyTitle"), body: t("reviewReplyBody", { listing: str(d.listingName) }), href };
    case "promotion_new":
      return { title: t("promotionNewTitle"), body: t("promotionNewBody", { offer: str(d.offerTitle), listing: str(d.listingName) }), href };
    case "event_published":
      return { title: t("eventPublishedTitle"), body: t("eventPublishedBody", { event: str(d.eventTitle) }), href };
    case "account_verified":
      return { title: t("accountVerifiedTitle"), body: t("accountVerifiedBody", { listing: str(d.listingName) }), href };
    case "system_announcement":
      return { title: str(d.announcementTitle) || n.title, body: str(d.announcementMessage) || n.message, href };
    case "purchase_request_new":
      return { title: t("purchaseRequestNewTitle"), body: t("purchaseRequestNewBody", { customer: str(d.customerName), product: str(d.productName) }), href };
    case "purchase_request_quote_ready":
      return { title: t("purchaseRequestQuoteReadyTitle"), body: t("purchaseRequestQuoteReadyBody", { listing: str(d.listingName), product: str(d.productName) }), href };
    case "purchase_request_status": {
      const status = typeof d.status === "string" && PURCHASE_REQUEST_STATUSES.has(d.status) ? d.status : "ordered";
      return { title: t("purchaseRequestStatusTitle"), body: t(`purchaseRequestStatusBody_${status}`, { product: str(d.productName) }), href };
    }
    case "purchase_request_customer_response":
      return {
        title: d.status === "approved" ? t("purchaseRequestApprovedTitle") : t("purchaseRequestDeclinedTitle"),
        body: t("purchaseRequestResponseBody", { customer: str(d.customerName), product: str(d.productName) }),
        href,
      };
    case "event_request_new":
      return { title: t("eventRequestNewTitle"), body: t("eventRequestNewBody", { customer: str(d.customerName) }), href };
    case "event_request_proposal_sent":
      return { title: t("eventRequestProposalSentTitle"), body: t("eventRequestProposalSentBody", { listing: str(d.listingName) }), href };
    case "event_request_status": {
      const status = typeof d.status === "string" && EVENT_REQUEST_STATUSES.has(d.status) ? d.status : "planning";
      return { title: t("eventRequestStatusTitle"), body: t(`eventRequestStatusBody_${status}`), href };
    }
    case "event_request_customer_response":
      return {
        title: d.status === "approved" ? t("eventRequestApprovedTitle") : t("eventRequestDeclinedTitle"),
        body: t("eventRequestResponseBody", { customer: str(d.customerName) }),
        href,
      };
    default:
      return { title: n.title, body: n.message, href };
  }
}
