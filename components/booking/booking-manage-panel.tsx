"use client";

import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  BadgeCheck, Ban, BedDouble, CalendarDays, CheckCircle2, CircleDollarSign, Clock3, CreditCard, History, Loader2,
  Mail, MessageSquareText, Phone, Send, StickyNote, Users, X, XCircle,
} from "lucide-react";
import {
  addBookingNote, getBookingActivity, setBookingConfirmedPrice, setBookingStatus, type BookingActivity,
} from "@/lib/actions/booking-management";
import { bookingSourceLabelKey, formatDateTime, formatStayDate, NEXT_STATUSES, STATUS_BADGE } from "@/lib/booking/format";
import { formatMoney, nightsBetween } from "@/lib/booking/pricing";
import type { Booking, BookingStatus } from "@/types";

const ACTION_STYLE: Record<BookingStatus, string> = {
  confirmed: "bg-emerald-600 text-white hover:bg-emerald-700",
  rejected: "bg-rose-600 text-white hover:bg-rose-700",
  cancelled: "border border-ink/15 text-ink hover:border-rose-400 hover:text-rose-600 dark:border-white/20 dark:text-white",
  completed: "bg-sky-600 text-white hover:bg-sky-700",
  pending: "",
};
const ACTION_ICON: Record<BookingStatus, typeof CheckCircle2> = {
  confirmed: CheckCircle2, rejected: XCircle, cancelled: Ban, completed: BadgeCheck, pending: Clock3,
};

function Section({ icon: Icon, title, children }: { icon: typeof Users; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-ink/8 bg-white p-4 dark:border-white/10 dark:bg-white/[0.03] sm:p-5">
      <h3 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-ink/50 dark:text-sand/50">
        <Icon size={14} aria-hidden="true" className="text-primary" /> {title}
      </h3>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5 text-sm">
      <dt className="shrink-0 text-ink/55 dark:text-sand/55">{label}</dt>
      <dd className="min-w-0 text-end font-medium [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

/**
 * Staff booking detail: guest, stay, price confirmation, payment, status
 * actions (only legal transitions), internal notes, audit history and the
 * notification log. Rendered in a portal so no page stacking context can trap it.
 */
export function BookingManagePanel({ booking, onClose }: { booking: Booking; onClose: () => void }) {
  const t = useTranslations("bookingAdmin");
  const tr = useTranslations("bookingRequest");
  const locale = useLocale();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [activity, setActivity] = useState<BookingActivity | null>(null);
  const [activityError, setActivityError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [perNight, setPerNight] = useState(booking.confirmedPricePerNight?.toString() ?? booking.quotedPricePerNight?.toString() ?? "");
  const [totalOverride, setTotalOverride] = useState("");
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  const nights = nightsBetween(booking.checkIn, booking.checkOut);
  const next = NEXT_STATUSES[booking.status] ?? [];
  const currency = booking.confirmedCurrency ?? booking.quotedCurrency ?? "USD";
  const computedTotal = perNight && Number(perNight) > 0 ? Math.round(Number(perNight) * nights * booking.roomsCount * 100) / 100 : null;

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  function loadActivity() {
    getBookingActivity(booking.id, locale).then((r) => {
      if (r.ok) { setActivity(r.data); setActivityError(null); } else setActivityError(r.error);
    });
  }
  useEffect(loadActivity, [booking.id]); // eslint-disable-line react-hooks/exhaustive-deps

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, okText: string, after?: () => void) {
    setMessage(null);
    startTransition(async () => {
      const r = await fn();
      if (r.ok) {
        setMessage({ kind: "ok", text: okText });
        after?.();
        loadActivity();
        router.refresh();
      } else setMessage({ kind: "error", text: r.error ?? tr("error") });
    });
  }

  if (!mounted) return null;

  const statusLabel = (s: string) => t(`status_${s}` as "status_pending");
  const priceLabel = booking.priceStatus ? t(`price_${booking.priceStatus}` as "price_published_online") : t("price_unknown");

  return createPortal(
    <div className="fixed inset-0 z-[90] flex justify-end" role="dialog" aria-modal="true" aria-labelledby="booking-panel-title">
      <button type="button" aria-label={tr("close")} onClick={onClose} className="absolute inset-0 bg-ink/50 backdrop-blur-[2px]" />
      <div className="relative flex h-full w-full max-w-2xl flex-col bg-sand shadow-2xl dark:bg-ink">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-ink/8 bg-navy px-5 py-4 text-white dark:border-white/10 sm:px-6">
          <div className="min-w-0">
            <p className="font-mono text-xs tracking-wide text-white/60">{booking.bookingReference ?? "—"}</p>
            <h2 id="booking-panel-title" className="mt-0.5 truncate font-display text-xl font-semibold">{booking.hotelName ?? "—"}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ring-1 ${STATUS_BADGE[booking.status]}`}>{statusLabel(booking.status)}</span>
              <span className="text-xs text-white/60">{t("receivedOn", { date: formatDateTime(booking.createdAt, locale) })}</span>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label={tr("close")} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/20">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
          {message && (
            <p role={message.kind === "error" ? "alert" : "status"} className={`rounded-xl px-4 py-2.5 text-sm ${message.kind === "ok" ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-400/10 dark:text-emerald-300" : "bg-rose-50 text-rose-700 dark:bg-rose-400/10 dark:text-rose-300"}`}>
              {message.text}
            </p>
          )}

          {/* Actions */}
          <Section icon={CheckCircle2} title={t("actions")}>
            {next.length === 0 ? (
              <p className="text-sm text-ink/60 dark:text-sand/60">{t("finalStatus", { status: statusLabel(booking.status) })}</p>
            ) : (
              <>
                {booking.status === "pending" && booking.priceStatus !== "hotel_confirmed" && booking.confirmedTotal == null && (
                  <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-400/10 dark:text-amber-300">{t("confirmWithoutPriceHint")}</p>
                )}
                {booking.availabilityBasis !== "inventory_checked" && booking.status === "pending" && (
                  <p className="mb-3 text-xs text-ink/55 dark:text-sand/55">{t("availabilityHint")}</p>
                )}
                <label htmlFor="status-reason" className="mb-1 block text-xs font-semibold text-ink/55 dark:text-sand/55">{t("reasonLabel")}</label>
                <textarea id="status-reason" rows={2} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("reasonPlaceholder")}
                  className="w-full rounded-xl border border-ink/12 bg-transparent px-3 py-2 text-sm outline-none focus:border-primary dark:border-white/15" />
                <div className="mt-3 flex flex-wrap gap-2">
                  {next.map((s) => {
                    const Icon = ACTION_ICON[s];
                    return (
                      <button key={s} type="button" disabled={isPending}
                        onClick={() => run(() => setBookingStatus({ bookingId: booking.id, status: s, reason, locale }), t("statusUpdated", { status: statusLabel(s) }), () => setReason(""))}
                        className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-60 ${ACTION_STYLE[s]}`}>
                        {isPending ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Icon size={14} aria-hidden="true" />}
                        {t(`action_${s}` as "action_confirmed")}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
            {booking.statusReason && (
              <p className="mt-3 rounded-xl bg-ink/[0.04] px-3 py-2 text-xs text-ink/70 dark:bg-white/[0.05] dark:text-sand/70"><span className="font-semibold">{t("lastReason")}:</span> {booking.statusReason}</p>
            )}
          </Section>

          {/* Guest */}
          <Section icon={Users} title={t("guest")}>
            <dl>
              <Row label={tr("guestNameLabel")}>{booking.guestName}</Row>
              {booking.guestPhone && (
                <Row label={tr("guestPhoneLabel")}>
                  <a href={`tel:${booking.guestPhone.replace(/[^+\d]/g, "")}`} dir="ltr" className="inline-flex items-center gap-1 text-primary-700 hover:underline"><Phone size={12} aria-hidden="true" />{booking.guestPhone}</a>
                </Row>
              )}
              {booking.guestEmail && (
                <Row label={tr("guestEmailLabel")}>
                  <a href={`mailto:${booking.guestEmail}`} dir="ltr" className="inline-flex items-center gap-1 text-primary-700 hover:underline"><Mail size={12} aria-hidden="true" />{booking.guestEmail}</a>
                </Row>
              )}
              {booking.guestCountry && <Row label={tr("guestCountryLabel")}>{booking.guestCountry}</Row>}
              <Row label={t("account")}>{booking.userId ? t("accountSignedIn") : t("accountGuest")}</Row>
            </dl>
          </Section>

          {/* Stay */}
          <Section icon={BedDouble} title={t("stay")}>
            <dl>
              <Row label={tr("summaryRoom")}>{booking.roomName ?? tr("anyRoom")}</Row>
              <Row label={tr("checkInLabel")}>{formatStayDate(booking.checkIn, locale, true)}</Row>
              <Row label={tr("checkOutLabel")}>{formatStayDate(booking.checkOut, locale, true)}</Row>
              <Row label={tr("summaryNights")}>{nights}</Row>
              <Row label={tr("summaryGuests")}>{tr("guestsSummary", { adults: booking.adults, children: booking.children })}</Row>
              <Row label={tr("roomsLabel")}>{booking.roomsCount}</Row>
            </dl>
            {booking.notes && (
              <div className="mt-3 rounded-xl bg-ink/[0.04] p-3 text-sm dark:bg-white/[0.05]">
                <p className="mb-1 text-xs font-semibold text-ink/55 dark:text-sand/55">{tr("requestsSectionTitle")}</p>
                <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{booking.notes}</p>
              </div>
            )}
          </Section>

          {/* Price */}
          <Section icon={CircleDollarSign} title={t("price")}>
            <dl>
              <Row label={t("priceStatusAtRequest")}>{priceLabel}</Row>
              {booking.quotedPricePerNight != null && (
                <Row label={t("publishedRate")}><span dir="ltr">{formatMoney(booking.quotedPricePerNight, booking.quotedCurrency ?? "USD")}</span> {tr("perNightShort")}</Row>
              )}
              {booking.quotedTotal != null && <Row label={t("quotedTotal")}><span dir="ltr">{formatMoney(booking.quotedTotal, booking.quotedCurrency ?? "USD")}</span></Row>}
              <Row label={t("confirmedPrice")}>
                {booking.confirmedTotal != null ? (
                  <span><span dir="ltr">{formatMoney(booking.confirmedTotal, currency)}</span>{booking.confirmedPricePerNight != null && <span className="ms-1 text-xs text-ink/50 dark:text-sand/50">(<span dir="ltr">{formatMoney(booking.confirmedPricePerNight, currency)}</span> {tr("perNightShort")})</span>}</span>
                ) : (
                  <span className="text-amber-700 dark:text-amber-300">{t("notConfirmedYet")}</span>
                )}
              </Row>
            </dl>
            {booking.status !== "rejected" && booking.status !== "cancelled" && (
              <form
                className="mt-3 grid gap-2 border-t border-ink/8 pt-3 dark:border-white/10 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
                onSubmit={(e) => {
                  e.preventDefault();
                  run(() => setBookingConfirmedPrice({ bookingId: booking.id, pricePerNight: Number(perNight), currency, total: totalOverride ? Number(totalOverride) : null, locale }), t("priceSaved"), () => setTotalOverride(""));
                }}
              >
                <div>
                  <label htmlFor="confirmed-per-night" className="mb-1 block text-xs font-semibold text-ink/55 dark:text-sand/55">{t("confirmedPerNight", { currency })}</label>
                  <input id="confirmed-per-night" type="number" min="1" step="0.01" inputMode="decimal" required value={perNight} onChange={(e) => setPerNight(e.target.value)}
                    className="w-full rounded-xl border border-ink/12 bg-transparent px-3 py-2 text-sm outline-none focus:border-primary dark:border-white/15" />
                </div>
                <div>
                  <label htmlFor="confirmed-total" className="mb-1 block text-xs font-semibold text-ink/55 dark:text-sand/55">{t("totalOverride")}</label>
                  <input id="confirmed-total" type="number" min="1" step="0.01" inputMode="decimal" value={totalOverride} onChange={(e) => setTotalOverride(e.target.value)}
                    placeholder={computedTotal != null ? formatMoney(computedTotal, currency) : ""}
                    className="w-full rounded-xl border border-ink/12 bg-transparent px-3 py-2 text-sm outline-none focus:border-primary dark:border-white/15" />
                </div>
                <button type="submit" disabled={isPending || !perNight} className="inline-flex items-center justify-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-60">
                  {t("savePrice")}
                </button>
                <p className="text-[11px] text-ink/50 dark:text-sand/50 sm:col-span-3">{t("priceFormHint", { nights, rooms: booking.roomsCount })}</p>
              </form>
            )}
          </Section>

          {/* Payment */}
          <Section icon={CreditCard} title={t("payment")}>
            <dl>
              <Row label={t("paymentMethod")}>{booking.paymentMethod ? tr(`pay_${booking.paymentMethod}` as "pay_pay_at_hotel") : tr("pay_pay_at_hotel")}</Row>
              <Row label={t("paymentStatus")}>{t(`paymentStatus_${booking.paymentStatus}` as "paymentStatus_unpaid")}</Row>
            </dl>
            <p className="mt-2 text-xs text-ink/50 dark:text-sand/50">{t("onlinePaymentsOff")}</p>
          </Section>

          {/* Internal notes */}
          <Section icon={StickyNote} title={t("internalNotes")}>
            <p className="mb-3 text-xs text-ink/50 dark:text-sand/50">{t("internalNotesHint")}</p>
            <ul className="space-y-2">
              {(activity?.notes ?? []).map((n) => (
                <li key={n.id} className="rounded-xl bg-amber-50/70 p-3 text-sm dark:bg-amber-400/[0.06]">
                  <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{n.body}</p>
                  <p className="mt-1 text-[11px] text-ink/50 dark:text-sand/50">{n.author ?? "—"} · {formatDateTime(n.createdAt, locale)}</p>
                </li>
              ))}
              {activity && activity.notes.length === 0 && <li className="text-sm text-ink/45 dark:text-sand/45">{t("noNotes")}</li>}
            </ul>
            <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (note.trim()) run(() => addBookingNote({ bookingId: booking.id, body: note, locale }), t("noteAdded"), () => setNote("")); }}>
              <label htmlFor="new-note" className="sr-only">{t("addNote")}</label>
              <input id="new-note" maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("notePlaceholder")}
                className="min-w-0 flex-1 rounded-full border border-ink/12 bg-transparent px-4 py-2 text-sm outline-none focus:border-primary dark:border-white/15" />
              <button type="submit" disabled={isPending || !note.trim()} aria-label={t("addNote")} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-white disabled:opacity-50">
                <Send size={15} aria-hidden="true" className="rtl:-scale-x-100" />
              </button>
            </form>
          </Section>

          {/* History */}
          <Section icon={History} title={t("history")}>
            {activityError && <p className="text-sm text-rose-600">{activityError}</p>}
            {!activity && !activityError && <Loader2 size={16} className="animate-spin text-ink/40" aria-hidden="true" />}
            <ol className="relative space-y-3 border-s border-ink/10 ps-4 dark:border-white/10">
              {(activity?.history ?? []).map((h) => (
                <li key={h.id} className="relative">
                  <span className="absolute -start-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary ring-4 ring-sand dark:ring-ink" aria-hidden="true" />
                  <p className="text-sm font-medium">
                    {h.event === "created" ? t("historyCreated") : h.event === "price" ? t("historyPrice", { total: h.details?.new_total != null ? formatMoney(Number(h.details.new_total), String(h.details.currency ?? currency)) : "—" }) : t("historyStatus", { from: h.oldStatus ? statusLabel(h.oldStatus) : "—", to: statusLabel(h.newStatus) })}
                  </p>
                  {h.reason && <p className="text-xs text-ink/60 dark:text-sand/60">“{h.reason}”</p>}
                  <p className="text-[11px] text-ink/45 dark:text-sand/45">{h.actor ?? t("actorSystem")} · {formatDateTime(h.createdAt, locale)}</p>
                </li>
              ))}
            </ol>
          </Section>

          {/* Notifications */}
          <Section icon={MessageSquareText} title={t("notifications")}>
            <p className="mb-2 text-xs text-ink/50 dark:text-sand/50">{t("notificationsHint")}</p>
            <ul className="space-y-1.5">
              {(activity?.notifications ?? []).map((n) => (
                <li key={n.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="min-w-0">{t(`tpl_${n.template}` as "tpl_status_confirmed")} <span className="text-xs text-ink/45 dark:text-sand/45" dir="ltr">{n.recipient ?? ""}</span></span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${n.status === "sent" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300" : n.status === "failed" ? "bg-rose-100 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300" : "bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-sand/70"}`}>
                    {t(`delivery_${n.status}` as "delivery_sent")}
                  </span>
                </li>
              ))}
              {activity && activity.notifications.length === 0 && <li className="text-sm text-ink/45 dark:text-sand/45">{t("noNotifications")}</li>}
            </ul>
          </Section>

          <p className="flex items-center gap-1.5 pb-2 text-[11px] text-ink/40 dark:text-sand/40">
            <CalendarDays size={12} aria-hidden="true" /> {t("source", { source: t(bookingSourceLabelKey(booking.source)) })}
          </p>
        </div>
      </div>
    </div>,
    document.body
  );
}
