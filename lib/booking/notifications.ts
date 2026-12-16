/**
 * Booking notification templates (English / Arabic / Somali) and an honest
 * delivery log.
 *
 * - Email is sent only when RESEND_API_KEY is configured; every attempt is
 *   recorded in booking_notifications with its REAL outcome (sent / failed /
 *   not_configured). Nothing is ever recorded or shown as delivered unless
 *   the provider accepted it.
 * - SMS and WhatsApp texts are PREPARED here (plain text, same wording) but
 *   no SMS/WhatsApp provider is integrated, so nothing is sent on those
 *   channels and the UI never claims it was.
 * - Every value that came from a guest is HTML-escaped before it goes into
 *   an email.
 */
import { shell } from "@/lib/email/templates";
import { sendEmailWithResult, type EmailDeliveryResult } from "@/lib/email/send";
import type { Locale } from "@/lib/i18n/config";
import type { PriceStatus } from "@/lib/booking/pricing";
import { formatMoney } from "@/lib/booking/pricing";

export type BookingTemplate =
  | "request_received_guest"
  | "request_received_staff"
  | "status_confirmed"
  | "status_rejected"
  | "status_cancelled"
  | "status_completed"
  /** To the hotel when the GUEST cancels (queued by the database, see lib/booking/hotel-cancellation-notices.ts). */
  | "guest_cancelled_hotel";

export interface BookingNotificationContext {
  reference: string;
  hotelName: string;
  roomName?: string;
  guestName: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  adults: number;
  children: number;
  roomsCount: number;
  priceStatus?: PriceStatus | null;
  /** Only ever a hotel-confirmed amount. */
  confirmedTotal?: number | null;
  currency?: string | null;
  reason?: string | null;
}

export function escapeHtml(v: string): string {
  return v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

type Strings = {
  subject: Record<BookingTemplate, (c: BookingNotificationContext) => string>;
  intro: Record<BookingTemplate, (c: BookingNotificationContext) => string>;
  labels: { reference: string; hotel: string; room: string; dates: string; guests: string; price: string; reason: string };
  guests: (a: number, ch: number, r: number) => string;
  nights: (n: number) => string;
  priceConfirmed: (amount: string) => string;
  priceSubject: string;
  pending: string;
  footer: string;
};

const S: Record<Locale, Strings> = {
  en: {
    subject: {
      request_received_guest: (c) => `Booking request received — ${c.reference}`,
      request_received_staff: (c) => `New booking request — ${c.hotelName} (${c.reference})`,
      status_confirmed: (c) => `Booking confirmed — ${c.hotelName} (${c.reference})`,
      status_rejected: (c) => `Booking request declined — ${c.hotelName} (${c.reference})`,
      status_cancelled: (c) => `Booking cancelled — ${c.hotelName} (${c.reference})`,
      status_completed: (c) => `Thank you for staying at ${c.hotelName}`,
      guest_cancelled_hotel: (c) => `Guest cancelled booking — ${c.hotelName} (${c.reference})`,
    },
    intro: {
      request_received_guest: (c) => `We received your booking request at ${c.hotelName}.`,
      request_received_staff: (c) => `A new booking request for ${c.hotelName} is waiting for review.`,
      status_confirmed: (c) => `${c.hotelName} has confirmed your booking.`,
      status_rejected: (c) => `${c.hotelName} could not accept your booking request.`,
      status_cancelled: (c) => `Your booking at ${c.hotelName} has been cancelled.`,
      status_completed: (c) => `Your stay at ${c.hotelName} is complete. We hope you enjoyed it.`,
      guest_cancelled_hotel: (c) => `The guest has cancelled booking ${c.reference} at ${c.hotelName}. The dates below are free again for this request.`,
    },
    labels: { reference: "Reference", hotel: "Hotel", room: "Room", dates: "Dates", guests: "Guests", price: "Price", reason: "Note from the hotel" },
    guests: (a, ch, r) => `${a} adult${a === 1 ? "" : "s"}${ch ? `, ${ch} child${ch === 1 ? "" : "ren"}` : ""} · ${r} room${r === 1 ? "" : "s"}`,
    nights: (n) => `${n} night${n === 1 ? "" : "s"}`,
    priceConfirmed: (a) => `${a} total (confirmed by the hotel)`,
    priceSubject: "Price subject to hotel confirmation",
    pending: "Status: pending — this is a request, not a confirmed booking. The hotel will review it.",
    footer: "Payment is made at the hotel. Go Hargeisa never asks for card details by email.",
  },
  ar: {
    subject: {
      request_received_guest: (c) => `تم استلام طلب الحجز — ${c.reference}`,
      request_received_staff: (c) => `طلب حجز جديد — ${c.hotelName} (${c.reference})`,
      status_confirmed: (c) => `تم تأكيد الحجز — ${c.hotelName} (${c.reference})`,
      status_rejected: (c) => `تم رفض طلب الحجز — ${c.hotelName} (${c.reference})`,
      status_cancelled: (c) => `تم إلغاء الحجز — ${c.hotelName} (${c.reference})`,
      status_completed: (c) => `شكرًا لإقامتك في ${c.hotelName}`,
      guest_cancelled_hotel: (c) => `ألغى الضيف الحجز — ${c.hotelName} (${c.reference})`,
    },
    intro: {
      request_received_guest: (c) => `استلمنا طلب حجزك في ${c.hotelName}.`,
      request_received_staff: (c) => `يوجد طلب حجز جديد في ${c.hotelName} بانتظار المراجعة.`,
      status_confirmed: (c) => `أكّد ${c.hotelName} حجزك.`,
      status_rejected: (c) => `تعذّر على ${c.hotelName} قبول طلب حجزك.`,
      status_cancelled: (c) => `تم إلغاء حجزك في ${c.hotelName}.`,
      status_completed: (c) => `انتهت إقامتك في ${c.hotelName}. نتمنى أن تكون قد استمتعت بها.`,
      guest_cancelled_hotel: (c) => `ألغى الضيف الحجز ${c.reference} في ${c.hotelName}. لم تعد التواريخ أدناه محجوزة لهذا الطلب.`,
    },
    labels: { reference: "المرجع", hotel: "الفندق", room: "الغرفة", dates: "التواريخ", guests: "الضيوف", price: "السعر", reason: "ملاحظة من الفندق" },
    guests: (a, ch, r) => `${a} بالغ${ch ? ` · ${ch} طفل` : ""} · ${r} غرفة`,
    nights: (n) => `${n} ليلة`,
    priceConfirmed: (a) => `${a} الإجمالي (مؤكَّد من الفندق)`,
    priceSubject: "السعر يخضع لتأكيد الفندق",
    pending: "الحالة: قيد الانتظار — هذا طلب وليس حجزًا مؤكدًا. سيراجعه الفندق.",
    footer: "يتم الدفع في الفندق. لا تطلب Go Hargeisa بيانات البطاقة عبر البريد الإلكتروني أبدًا.",
  },
  so: {
    subject: {
      request_received_guest: (c) => `Codsiga ballanta waa la helay — ${c.reference}`,
      request_received_staff: (c) => `Codsi ballan cusub — ${c.hotelName} (${c.reference})`,
      status_confirmed: (c) => `Ballanta waa la xaqiijiyay — ${c.hotelName} (${c.reference})`,
      status_rejected: (c) => `Codsiga ballanta waa la diiday — ${c.hotelName} (${c.reference})`,
      status_cancelled: (c) => `Ballanta waa la joojiyay — ${c.hotelName} (${c.reference})`,
      status_completed: (c) => `Waad ku mahadsan tahay joogitaankaaga ${c.hotelName}`,
      guest_cancelled_hotel: (c) => `Martida ayaa joojisay ballanta — ${c.hotelName} (${c.reference})`,
    },
    intro: {
      request_received_guest: (c) => `Waxaan helnay codsigaaga ballanta ee ${c.hotelName}.`,
      request_received_staff: (c) => `Codsi ballan cusub oo ${c.hotelName} ah ayaa sugaya dib-u-eegis.`,
      status_confirmed: (c) => `${c.hotelName} wuxuu xaqiijiyay ballantaada.`,
      status_rejected: (c) => `${c.hotelName} ma aqbali karin codsigaaga ballanta.`,
      status_cancelled: (c) => `Ballantaadii ${c.hotelName} waa la joojiyay.`,
      status_completed: (c) => `Joogitaankaagii ${c.hotelName} waa dhammaaday. Waxaan rajeyneynaa inaad ku raaxaysatay.`,
      guest_cancelled_hotel: (c) => `Martida ayaa joojisay ballanta ${c.reference} ee ${c.hotelName}. Taariikhaha hoose looma qabto codsigan mar dambe.`,
    },
    labels: { reference: "Tixraac", hotel: "Hudheel", room: "Qol", dates: "Taariikhaha", guests: "Martida", price: "Qiimaha", reason: "Fariin ka timid hudheelka" },
    guests: (a, ch, r) => `${a} qof weyn${ch ? ` · ${ch} carruur` : ""} · ${r} qol`,
    nights: (n) => `${n} habeen`,
    priceConfirmed: (a) => `${a} wadarta (hudheelku wuu xaqiijiyay)`,
    priceSubject: "Qiimaha waxaa xaqiijinaya hudheelka",
    pending: "Xaaladda: sugitaan — kani waa codsi, ma aha ballan la xaqiijiyay. Hudheelka ayaa dib u eegi doona.",
    footer: "Lacagta waxaa la bixiyaa hudheelka. Go Hargeisa weligeed kuma weydiiso faahfaahinta kaarka iimayl.",
  },
};

function lines(locale: Locale, template: BookingTemplate, c: BookingNotificationContext): [string, string][] {
  const s = S[locale];
  const price =
    c.confirmedTotal != null ? s.priceConfirmed(formatMoney(c.confirmedTotal, c.currency ?? "USD")) : s.priceSubject;
  const rows: [string, string][] = [
    [s.labels.reference, c.reference],
    [s.labels.hotel, c.hotelName],
  ];
  if (c.roomName) rows.push([s.labels.room, c.roomName]);
  rows.push([s.labels.dates, `${c.checkIn} → ${c.checkOut} (${s.nights(c.nights)})`]);
  rows.push([s.labels.guests, s.guests(c.adults, c.children, c.roomsCount)]);
  if (template !== "status_completed" && template !== "guest_cancelled_hotel") rows.push([s.labels.price, price]);
  if (c.reason && (template === "status_rejected" || template === "status_cancelled")) rows.push([s.labels.reason, c.reason]);
  return rows;
}

/** Renders one template: email subject + HTML, and the SMS/WhatsApp text. */
export function renderBookingTemplate(locale: Locale, template: BookingTemplate, c: BookingNotificationContext) {
  const s = S[locale] ?? S.en;
  const rows = lines(locale, template, c);
  const showPending = template === "request_received_guest" || template === "request_received_staff";
  const html = shell(
    locale,
    `<p style="font-size:15px;margin:0 0 16px;">${escapeHtml(s.intro[template](c))}</p>
     <table role="presentation" style="width:100%;border-collapse:collapse;font-size:14px;">
       ${rows.map(([k, v]) => `<tr><td style="padding:6px 0;color:#6b7280;vertical-align:top;">${escapeHtml(k)}</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(v)}</td></tr>`).join("")}
     </table>
     ${showPending ? `<p style="margin:16px 0 0;padding:12px;border-radius:10px;background:#fff7ed;color:#9a3412;font-size:13px;">${escapeHtml(s.pending)}</p>` : ""}
     <p style="margin:16px 0 0;color:#6b7280;font-size:12px;">${escapeHtml(s.footer)}</p>`
  );
  const text = [s.intro[template](c), ...rows.map(([k, v]) => `${k}: ${v}`), ...(showPending ? [s.pending] : [])].join("\n");
  return { subject: s.subject[template](c), html, text };
}

export function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!domain) return "***";
  return `${user.slice(0, 1)}***@${domain}`;
}

type AdminClient = { from: (table: string) => { insert: (row: never) => PromiseLike<{ error: unknown }> } };

/**
 * Sends one booking email (if email is configured) and records the real
 * outcome. Never throws — a notification problem must never fail a booking.
 */
export async function deliverBookingEmail(
  admin: AdminClient,
  input: { bookingId: string; template: BookingTemplate; locale: Locale; to: string; context: BookingNotificationContext }
): Promise<EmailDeliveryResult["status"]> {
  let result: EmailDeliveryResult;
  try {
    const { subject, html } = renderBookingTemplate(input.locale, input.template, input.context);
    result = await sendEmailWithResult({ to: input.to, subject, html });
  } catch (e) {
    result = { status: "failed", error: e instanceof Error ? e.message.slice(0, 200) : "render error" };
  }
  try {
    await admin.from("booking_notifications").insert({
      booking_id: input.bookingId,
      channel: "email",
      template: input.template,
      recipient: maskEmail(input.to),
      status: result.status,
      provider_message_id: result.status === "sent" ? result.id ?? null : null,
      error: result.status === "failed" ? result.error : null,
    } as never);
  } catch {
    // logging is best-effort
  }
  return result.status;
}

export function statusTemplate(status: string): BookingTemplate | null {
  switch (status) {
    case "confirmed": return "status_confirmed";
    case "rejected": return "status_rejected";
    case "cancelled": return "status_cancelled";
    case "completed": return "status_completed";
    default: return null;
  }
}
