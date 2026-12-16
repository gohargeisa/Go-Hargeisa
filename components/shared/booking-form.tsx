"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import Image from "next/image";
import { useTranslations } from "next-intl";
import {
  ArrowLeft, ArrowRight, BedDouble, CalendarDays, Check, CheckCircle2, Copy, CreditCard, Hotel, Info, Loader2,
  Minus, Pencil, Plus, ShieldCheck, Star, UserRound, Users,
} from "lucide-react";
import { submitBookingRequest } from "@/lib/actions/bookings";
import { roomTypeLabel } from "@/lib/utils/room-type";
import { toWhatsAppHref } from "@/lib/utils/whatsapp";
import { buildWhatsAppBookingMessage } from "@/lib/utils/whatsapp-booking-message";
import {
  addDaysIso, canShowStayTotal, confirmedStayTotal, formatMoney, MAX_DAYS_AHEAD, MAX_STAY_NIGHTS, nightsBetween,
  roomPriceStatus, type PriceStatus,
} from "@/lib/booking/pricing";
import { OFFLINE_PAYMENT_METHODS, type OfflinePaymentMethod } from "@/lib/booking/payments";
import { formatStayDate } from "@/lib/booking/format";
import type { Locale } from "@/lib/i18n/config";
import type { HotelRoom } from "@/types";

const inputClass =
  "w-full rounded-xl border border-ink/12 bg-white px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/15 dark:border-white/15 dark:bg-white/[0.04]";

/** Today's calendar date where the guest is (local components, no UTC shift). */
function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function newRequestKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  // RFC 4122 v4 fallback for very old browsers.
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (next: number) => void }) {
  const t = useTranslations("bookingRequest");
  return (
    <div className="flex items-center justify-between rounded-xl border border-ink/12 bg-white px-4 py-2.5 dark:border-white/15 dark:bg-white/[0.04]">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={t("decreaseAriaLabel", { label })}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-ink/15 transition-colors hover:border-primary hover:text-primary disabled:opacity-30 dark:border-white/20">
          <Minus size={14} aria-hidden="true" />
        </button>
        <span className="w-5 text-center text-sm font-bold tabular-nums" aria-live="polite">{value}</span>
        <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={t("increaseAriaLabel", { label })}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-ink/15 transition-colors hover:border-primary hover:text-primary disabled:opacity-30 dark:border-white/20">
          <Plus size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function PriceLine({ room, compact = false }: { room: HotelRoom; compact?: boolean }) {
  const t = useTranslations("bookingRequest");
  const status = roomPriceStatus(room);
  if (status === "contact_for_pricing") return <span className="text-xs font-semibold text-ink/50 dark:text-sand/50">{t("contactForPricing")}</span>;
  const rate = room.discountPrice ?? room.pricePerNight ?? 0;
  return (
    <span className="flex flex-wrap items-baseline gap-x-1.5">
      <span className="text-sm font-bold text-primary-700 dark:text-primary-300" dir="ltr">{formatMoney(rate, room.currency ?? "USD")}</span>
      <span className="text-xs text-ink/50 dark:text-sand/50">{t("perNightShort")}</span>
      {!compact && <span className="text-[11px] font-semibold text-ink/45 dark:text-sand/45">· {t(`priceTag_${status}` as "priceTag_published_online")}</span>}
    </span>
  );
}

function RoomOptionCard({ room, locale, selected, onSelect }: { room: HotelRoom; locale: Locale; selected: boolean; onSelect: () => void }) {
  const t = useTranslations("bookingRequest");
  const disabled = !room.isAvailable;
  const typeLabel = roomTypeLabel(room.roomType, locale);
  return (
    <button type="button" onClick={onSelect} disabled={disabled} aria-pressed={selected}
      className={`group flex w-full items-stretch gap-3 rounded-2xl border p-3 text-start transition-all duration-200 ${
        disabled ? "cursor-not-allowed border-ink/8 opacity-55 dark:border-white/10"
          : selected ? "border-primary bg-primary/[0.05] ring-2 ring-primary/20 dark:bg-primary/10"
            : "border-ink/12 bg-white hover:border-primary/40 dark:border-white/15 dark:bg-white/[0.03]"
      }`}>
      <div className="relative h-20 w-24 shrink-0 overflow-hidden rounded-xl bg-navy sm:w-28">
        {room.image ? (
          <Image src={room.image} alt="" fill sizes="112px" className="object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-white/40"><BedDouble size={24} aria-hidden="true" /></div>
        )}
        {selected && (
          <span className="absolute end-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-white shadow"><Check size={14} aria-hidden="true" /></span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <p className="truncate text-sm font-bold">{room.name}</p>
          {typeLabel && typeLabel.trim().toLowerCase() !== room.name.trim().toLowerCase() && (
            <span className="rounded-full bg-ink/[0.06] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink/55 dark:bg-white/10 dark:text-sand/60">{typeLabel}</span>
          )}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-ink/55 dark:text-sand/55">
          {room.maxGuests > 0 && <span className="inline-flex items-center gap-1"><Users size={12} aria-hidden="true" /> {t("upToGuests", { count: room.maxGuests })}</span>}
          {room.bedType && <span className="inline-flex items-center gap-1"><BedDouble size={12} aria-hidden="true" /> {room.bedType}</span>}
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <PriceLine room={room} />
          <span className={`text-[11px] font-semibold ${disabled ? "text-rose-600" : "text-ink/50 dark:text-sand/50"}`}>
            {disabled ? t("unavailableBadge") : room.inventoryManaged ? t("availabilityChecked") : t("onRequestBadge")}
          </span>
        </div>
      </div>
    </button>
  );
}

function SummaryLine({ label, value, bold = false }: { label: string; value: React.ReactNode; bold?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 text-sm">
      <span className={bold ? "font-bold" : "text-ink/60 dark:text-sand/60"}>{label}</span>
      <span className={`text-end ${bold ? "font-bold" : "font-medium"}`}>{value}</span>
    </div>
  );
}

type Step = 1 | 2 | 3;

/**
 * Hotel booking REQUEST flow (Stage 4): 1 Stay → 2 Your details → 3 Review →
 * submit → reference. Rendered on /hotels/[slug]/book and inside
 * components/shared/booking-request-modal.tsx; both share this component and
 * the submitBookingRequest action, so behaviour can't drift.
 *
 * Honesty rules: nothing claims a room is available unless the hotel manages
 * its inventory; a stay total appears only for a hotel-confirmed rate; every
 * request is "subject to hotel confirmation" and starts as Pending.
 */
export function BookingForm({
  locale, hotelId, hotelName, hotelRating, rooms = [], preselectedRoomId, whatsappNumber, onClose, onSuccess,
}: {
  locale: Locale;
  hotelId: string;
  hotelName: string;
  hotelRating?: number;
  rooms?: HotelRoom[];
  preselectedRoomId?: string;
  whatsappNumber?: string;
  /** Modal usage only — omit on the dedicated page. */
  onClose?: () => void;
  onSuccess?: () => void;
}) {
  const t = useTranslations("bookingRequest");
  const today = todayIso();

  const [step, setStep] = useState<Step>(1);
  const [roomId, setRoomId] = useState(preselectedRoomId && rooms.some((r) => r.id === preselectedRoomId && r.isAvailable) ? preselectedRoomId : "");
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [adults, setAdults] = useState(1);
  const [children, setChildren] = useState(0);
  const [roomsCount, setRoomsCount] = useState(1);
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestCountry, setGuestCountry] = useState("");
  const [notes, setNotes] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<OfflinePaymentMethod>("pay_at_hotel");
  const [requestKey] = useState(newRequestKey);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ reference: string; priceStatus: PriceStatus; quotedTotal: number | null } | null>(null);
  const [copied, setCopied] = useState(false);
  const [isPending, startTransition] = useTransition();

  const selectedRoom = rooms.find((r) => r.id === roomId);
  const nights = useMemo(() => nightsBetween(checkIn, checkOut), [checkIn, checkOut]);
  const priceStatus = roomPriceStatus(selectedRoom);
  const total = useMemo(() => confirmedStayTotal(selectedRoom, checkIn, checkOut, roomsCount), [selectedRoom, checkIn, checkOut, roomsCount]);
  const capacity = selectedRoom && selectedRoom.maxGuests > 0 ? selectedRoom.maxGuests * roomsCount : null;
  const overCapacity = capacity !== null && adults + children > capacity;

  function validateStay(): string | null {
    if (rooms.length > 0 && !selectedRoom) return t("errRoomRequired");
    if (selectedRoom && !selectedRoom.isAvailable) return t("roomUnavailable");
    if (!checkIn || !checkOut) return t("errDatesRequired");
    if (checkIn < today) return t("errorCheckInPast");
    if (checkOut <= checkIn) return t("invalidRange");
    if (nights > MAX_STAY_NIGHTS) return t("errStayTooLong");
    if (checkIn > addDaysIso(today, MAX_DAYS_AHEAD)) return t("errTooFarAhead");
    if (overCapacity) return t("errCapacity");
    return null;
  }
  function validateDetails(): string | null {
    if (guestName.trim().length < 2) return t("errName");
    const digits = guestPhone.replace(/\D/g, "");
    if (!/^\+?[0-9 ()-]{6,40}$/.test(guestPhone.trim()) || digits.length < 6 || digits.length > 15) return t("errPhone");
    if (guestEmail.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(guestEmail.trim())) return t("errEmail");
    if (notes.length > 2000) return t("errNotesTooLong");
    return null;
  }
  function go(next: Step) {
    const err = next >= 2 ? validateStay() : null;
    const err2 = !err && next >= 3 ? validateDetails() : null;
    if (err || err2) { setError(err || err2); return; }
    setError(null);
    setStep(next);
    if (typeof window !== "undefined") document.getElementById("booking-form-top")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (step !== 3) { go((step + 1) as Step); return; }
    const err = validateStay() || validateDetails();
    if (err) { setError(err); return; }
    setError(null);
    startTransition(async () => {
      const r = await submitBookingRequest({
        hotelId, roomId: roomId || undefined, guestName, guestPhone, guestEmail: guestEmail || undefined,
        guestCountry: guestCountry || undefined, adults, children, roomsCount, checkIn, checkOut, notes: notes || undefined,
        paymentMethod, requestKey, locale, source: whatsappNumber ? "whatsapp" : "web",
      });
      if (!r.ok) { setError(r.error || t("error")); return; }
      if (whatsappNumber) {
        const message = buildWhatsAppBookingMessage({
          hotelName, roomName: selectedRoom?.name, checkIn, checkOut, nights, adults, children, roomsCount,
          guestName, guestPhone, guestEmail: guestEmail || undefined, specialRequests: notes || undefined, bookingReference: r.bookingReference,
        });
        window.open(toWhatsAppHref(whatsappNumber, message), "_blank", "noopener,noreferrer");
      }
      setResult({ reference: r.bookingReference, priceStatus: r.priceStatus, quotedTotal: r.quotedTotal });
      onSuccess?.();
    });
  }

  // ── Success ────────────────────────────────────────────────────────────
  if (result) {
    return (
      <div className="flex flex-1 flex-col items-center gap-5 px-5 py-10 text-center sm:px-10 sm:py-14">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-400/15"><CheckCircle2 size={34} aria-hidden="true" /></div>
        <div>
          <h2 className="font-display text-2xl font-bold sm:text-3xl">{t("successTitle")}</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink/60 dark:text-sand/60">{t("successPendingBody", { name: hotelName })}</p>
        </div>
        <div className="w-full max-w-sm rounded-2xl border border-ink/10 bg-white p-5 dark:border-white/10 dark:bg-white/[0.04]">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-ink/45 dark:text-sand/45">{t("referenceLabel")}</p>
          <div className="mt-1 flex items-center justify-center gap-2">
            <p className="font-mono text-2xl font-bold tracking-wide" dir="ltr">{result.reference}</p>
            <button type="button" onClick={() => { navigator.clipboard?.writeText(result.reference).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }); }}
              aria-label={t("copyReference")} className="flex h-9 w-9 items-center justify-center rounded-full border border-ink/12 text-ink/60 hover:border-primary hover:text-primary dark:border-white/15 dark:text-sand/60">
              {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
            </button>
          </div>
          <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800 dark:bg-amber-400/15 dark:text-amber-300">
            <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" /> {t("statusPendingLabel")}
          </span>
          <p className="mt-3 text-sm font-semibold">
            {result.quotedTotal != null ? t("totalConfirmedLine", { total: formatMoney(result.quotedTotal) }) : t("priceSubjectToConfirmation")}
          </p>
        </div>
        <ol className="w-full max-w-md space-y-2 text-start text-sm">
          {(["next1", "next2", "next3"] as const).map((k, i) => (
            <li key={k} className="flex gap-3 rounded-xl bg-ink/[0.03] p-3 dark:bg-white/[0.04]">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-white">{i + 1}</span>
              <span className="text-ink/70 dark:text-sand/70">{t(k)}</span>
            </li>
          ))}
        </ol>
        {whatsappNumber && <p className="max-w-md text-xs text-ink/50 dark:text-sand/50">{t("successWhatsappNote")}</p>}
        <div className="flex w-full max-w-sm flex-col gap-2.5 sm:flex-row">
          <Link href={`/${locale}/dashboard?tab=bookings`} className="inline-flex flex-1 items-center justify-center rounded-full bg-primary px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-primary-700">
            {t("viewMyBookings")}
          </Link>
          {onClose && (
            <button type="button" onClick={onClose} className="inline-flex flex-1 items-center justify-center rounded-full border border-ink/15 px-5 py-3 text-sm font-semibold hover:border-primary hover:text-primary dark:border-white/20">
              {t("close")}
            </button>
          )}
        </div>
        <p className="max-w-md text-[11px] text-ink/45 dark:text-sand/45">{t("trackHint")}</p>
      </div>
    );
  }

  const steps: { n: Step; label: string; icon: typeof CalendarDays }[] = [
    { n: 1, label: t("stepStay"), icon: CalendarDays },
    { n: 2, label: t("stepDetails"), icon: UserRound },
    { n: 3, label: t("stepReview"), icon: ShieldCheck },
  ];

  const summary = (
    <div className="space-y-2 rounded-2xl border border-ink/8 bg-white p-4 dark:border-white/10 dark:bg-ink/60">
      <SummaryLine label={t("summaryHotel")} value={hotelName} />
      <SummaryLine label={t("summaryRoom")} value={selectedRoom?.name ?? (rooms.length ? "—" : t("anyRoom"))} />
      <SummaryLine label={t("checkInLabel")} value={checkIn ? formatStayDate(checkIn, locale) : "—"} />
      <SummaryLine label={t("checkOutLabel")} value={checkOut ? formatStayDate(checkOut, locale) : "—"} />
      <SummaryLine label={t("summaryNights")} value={nights || "—"} />
      <SummaryLine label={t("summaryGuests")} value={t("guestsSummary", { adults, children })} />
      <SummaryLine label={t("roomsLabel")} value={roomsCount} />
      <div className="my-2 border-t border-dashed border-ink/10 dark:border-white/15" />
      {selectedRoom && priceStatus !== "contact_for_pricing" && (
        <SummaryLine label={t(canShowStayTotal(priceStatus) ? "summaryRateConfirmed" : "summaryRatePublished")} value={<span dir="ltr">{formatMoney(selectedRoom.discountPrice ?? selectedRoom.pricePerNight ?? 0, selectedRoom.currency ?? "USD")}</span>} />
      )}
      <div className="my-2 border-t border-ink/10 dark:border-white/15" />
      {total != null ? (
        <SummaryLine label={t("summaryTotal")} value={<span dir="ltr">{formatMoney(total, selectedRoom?.currency ?? "USD")}</span>} bold />
      ) : (
        <div className="rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-800 dark:bg-amber-400/10 dark:text-amber-300">
          {priceStatus === "contact_for_pricing" && selectedRoom ? t("contactForPricing") + " · " : ""}{t("priceSubjectToConfirmation")}
        </div>
      )}
      <p className="pt-1 text-[11px] leading-relaxed text-ink/50 dark:text-sand/50">{t("requestNotice")}</p>
    </div>
  );

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-1 flex-col overflow-hidden lg:flex-row" id="booking-form-top">
      <div className="flex-1 overflow-y-auto p-5 sm:p-7">
        {/* Header */}
        <div className="flex flex-wrap items-center gap-2">
          <Hotel size={18} className="text-primary" aria-hidden="true" />
          <h2 className="font-display text-lg font-bold sm:text-xl">{hotelName}</h2>
          {typeof hotelRating === "number" && hotelRating > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary-800"><Star size={12} fill="currentColor" aria-hidden="true" />{hotelRating.toFixed(1)}</span>
          )}
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-400/15 dark:text-amber-300">
            <Info size={11} aria-hidden="true" /> {t("subjectToConfirmationBadge")}
          </span>
        </div>

        {/* Step indicator */}
        <ol className="mt-5 grid grid-cols-3 gap-2" aria-label={t("stepsAriaLabel")}>
          {steps.map((s) => {
            const Icon = s.icon;
            const state = step === s.n ? "current" : step > s.n ? "done" : "todo";
            return (
              <li key={s.n} aria-current={state === "current" ? "step" : undefined}
                className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-xs font-semibold sm:px-3 sm:text-sm ${
                  state === "current" ? "border-primary bg-primary/[0.06] text-primary-800 dark:text-primary-200" : state === "done" ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-300" : "border-ink/10 text-ink/45 dark:border-white/10 dark:text-sand/45"
                }`}>
                <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${state === "current" ? "bg-primary text-white" : state === "done" ? "bg-emerald-600 text-white" : "bg-ink/10 dark:bg-white/10"}`}>
                  {state === "done" ? <Check size={13} aria-hidden="true" /> : <Icon size={13} aria-hidden="true" />}
                </span>
                <span className="truncate">{s.label}</span>
              </li>
            );
          })}
        </ol>

        <div className="mt-6 space-y-7">
          {step === 1 && (
            <>
              {rooms.length > 0 && (
                <section>
                  <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-ink/50 dark:text-sand/50">{t("roomSectionTitle")}</h3>
                  <div className="space-y-2.5">
                    {rooms.map((room) => (
                      <RoomOptionCard key={room.id} room={room} locale={locale} selected={roomId === room.id} onSelect={() => setRoomId(room.id)} />
                    ))}
                  </div>
                </section>
              )}
              <section>
                <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-ink/50 dark:text-sand/50">{t("datesSectionTitle")}</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="booking-check-in" className="mb-1 block text-xs font-semibold text-ink/55 dark:text-sand/55">{t("checkInLabel")}</label>
                    <input id="booking-check-in" required type="date" min={today} max={addDaysIso(today, MAX_DAYS_AHEAD)} value={checkIn}
                      onChange={(e) => { const v = e.target.value; setCheckIn(v); if (!checkOut || checkOut <= v) setCheckOut(v ? addDaysIso(v, 1) : ""); }}
                      className={inputClass} />
                  </div>
                  <div>
                    <label htmlFor="booking-check-out" className="mb-1 block text-xs font-semibold text-ink/55 dark:text-sand/55">{t("checkOutLabel")}</label>
                    <input id="booking-check-out" required type="date" min={checkIn ? addDaysIso(checkIn, 1) : addDaysIso(today, 1)} max={checkIn ? addDaysIso(checkIn, MAX_STAY_NIGHTS) : undefined}
                      value={checkOut} onChange={(e) => setCheckOut(e.target.value)} className={inputClass} />
                  </div>
                </div>
                {nights > 0 && <p className="mt-2 text-xs font-semibold text-primary-700 dark:text-primary-300">{t("nightsCount", { count: nights })}</p>}
              </section>
              <section>
                <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-ink/50 dark:text-sand/50">{t("guestsSectionTitle")}</h3>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  <Stepper label={t("adultsLabel")} value={adults} min={1} max={30} onChange={setAdults} />
                  <Stepper label={t("childrenLabel")} value={children} min={0} max={30} onChange={setChildren} />
                  <Stepper label={t("roomsLabel")} value={roomsCount} min={1} max={20} onChange={setRoomsCount} />
                </div>
                {capacity !== null && (
                  <p className={`mt-2 text-xs font-medium ${overCapacity ? "text-rose-600" : "text-ink/55 dark:text-sand/55"}`} role={overCapacity ? "alert" : undefined}>
                    {overCapacity ? t("errCapacity") : t("capacityHint", { count: capacity })}
                  </p>
                )}
                {selectedRoom && !(selectedRoom.maxGuests > 0) && <p className="mt-2 text-xs text-ink/50 dark:text-sand/50">{t("capacityUnknown")}</p>}
              </section>
            </>
          )}

          {step === 2 && (
            <>
              <section>
                <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-ink/50 dark:text-sand/50">{t("guestSectionTitle")}</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label htmlFor="booking-guest-name" className="mb-1 block text-xs font-semibold text-ink/55 dark:text-sand/55">{t("guestNameLabel")} *</label>
                    <input id="booking-guest-name" required autoComplete="name" maxLength={120} value={guestName} onChange={(e) => setGuestName(e.target.value)} className={inputClass} />
                  </div>
                  <div>
                    <label htmlFor="booking-guest-phone" className="mb-1 block text-xs font-semibold text-ink/55 dark:text-sand/55">{t("guestPhoneLabel")} *</label>
                    <input id="booking-guest-phone" required type="tel" autoComplete="tel" dir="ltr" maxLength={40} placeholder="+252 63 000 0000" value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} className={`${inputClass} text-start`} />
                  </div>
                  <div>
                    <label htmlFor="booking-guest-email" className="mb-1 block text-xs font-semibold text-ink/55 dark:text-sand/55">{t("guestEmailLabel")}</label>
                    <input id="booking-guest-email" type="email" autoComplete="email" dir="ltr" maxLength={254} value={guestEmail} onChange={(e) => setGuestEmail(e.target.value)} className={`${inputClass} text-start`} />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="booking-guest-country" className="mb-1 block text-xs font-semibold text-ink/55 dark:text-sand/55">{t("guestCountryLabel")}</label>
                    <input id="booking-guest-country" autoComplete="country-name" maxLength={80} value={guestCountry} onChange={(e) => setGuestCountry(e.target.value)} className={inputClass} />
                  </div>
                </div>
              </section>
              <section>
                <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-ink/50 dark:text-sand/50">{t("requestsSectionTitle")}</h3>
                <label htmlFor="booking-notes" className="sr-only">{t("requestsPlaceholder")}</label>
                <textarea id="booking-notes" rows={4} maxLength={2000} placeholder={t("requestsPlaceholder")} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
                <p className="mt-1 text-end text-[11px] text-ink/40 dark:text-sand/40 tabular-nums">{notes.length}/2000</p>
              </section>
              <section>
                <h3 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-ink/50 dark:text-sand/50"><CreditCard size={14} aria-hidden="true" /> {t("paymentSectionTitle")}</h3>
                <div className="grid gap-2.5" role="radiogroup" aria-label={t("paymentSectionTitle")}>
                  {OFFLINE_PAYMENT_METHODS.map((m) => (
                    <label key={m} className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition-colors ${paymentMethod === m ? "border-primary bg-primary/[0.05]" : "border-ink/12 bg-white hover:border-primary/40 dark:border-white/15 dark:bg-white/[0.03]"}`}>
                      <input type="radio" name="payment-method" value={m} checked={paymentMethod === m} onChange={() => setPaymentMethod(m)} className="mt-1 accent-[var(--color-primary,#f59e0b)]" />
                      <span>
                        <span className="block text-sm font-semibold">{t(`pay_${m}`)}</span>
                        <span className="block text-xs text-ink/55 dark:text-sand/55">{t(`payHint_${m}`)}</span>
                      </span>
                    </label>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-ink/50 dark:text-sand/50">{t("noOnlinePayment")}</p>
              </section>
            </>
          )}

          {step === 3 && (
            <section className="space-y-3">
              <h3 className="text-sm font-bold uppercase tracking-wide text-ink/50 dark:text-sand/50">{t("reviewTitle")}</h3>
              {[
                { title: t("stepStay"), edit: 1 as Step, rows: [
                  [t("summaryRoom"), selectedRoom?.name ?? t("anyRoom")],
                  [t("checkInLabel"), formatStayDate(checkIn, locale, true)],
                  [t("checkOutLabel"), formatStayDate(checkOut, locale, true)],
                  [t("summaryNights"), String(nights)],
                  [t("summaryGuests"), t("guestsSummary", { adults, children })],
                  [t("roomsLabel"), String(roomsCount)],
                ] },
                { title: t("stepDetails"), edit: 2 as Step, rows: [
                  [t("guestNameLabel"), guestName],
                  [t("guestPhoneLabel"), guestPhone],
                  ...(guestEmail ? [[t("guestEmailLabel"), guestEmail]] : []),
                  ...(guestCountry ? [[t("guestCountryLabel"), guestCountry]] : []),
                  [t("paymentSectionTitle"), t(`pay_${paymentMethod}`)],
                  ...(notes ? [[t("requestsSectionTitle"), notes]] : []),
                ] },
              ].map((block) => (
                <div key={block.title} className="rounded-2xl border border-ink/10 bg-white p-4 dark:border-white/10 dark:bg-white/[0.03]">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-sm font-bold">{block.title}</p>
                    <button type="button" onClick={() => { setError(null); setStep(block.edit); }} className="inline-flex items-center gap-1 text-xs font-semibold text-primary-700 hover:underline dark:text-primary-300">
                      <Pencil size={12} aria-hidden="true" /> {t("edit")}
                    </button>
                  </div>
                  <dl className="space-y-1.5">
                    {block.rows.map(([k, v]) => (
                      <div key={k} className="flex items-start justify-between gap-4 text-sm">
                        <dt className="shrink-0 text-ink/55 dark:text-sand/55">{k}</dt>
                        <dd className="min-w-0 whitespace-pre-wrap text-end font-medium [overflow-wrap:anywhere]">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
              <div className="flex gap-3 rounded-2xl bg-navy p-4 text-sm text-white/85">
                <ShieldCheck size={18} className="mt-0.5 shrink-0 text-primary-200" aria-hidden="true" />
                <p>{t("privacyNotice", { name: hotelName })}</p>
              </div>
            </section>
          )}
        </div>

        {error && <p role="alert" className="mt-5 rounded-xl bg-rose-50 px-4 py-2.5 text-sm text-rose-700 dark:bg-rose-400/10 dark:text-rose-300">{error}</p>}

        {/* Mobile summary on the review step */}
        {step === 3 && <div className="mt-5 lg:hidden">{summary}</div>}

        <div className="mt-6 flex items-center justify-between gap-3">
          {step > 1 ? (
            <button type="button" onClick={() => { setError(null); setStep((step - 1) as Step); }} className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 px-5 py-3 text-sm font-semibold hover:border-primary hover:text-primary dark:border-white/20">
              <ArrowLeft size={15} aria-hidden="true" className="rtl:-scale-x-100" /> {t("back")}
            </button>
          ) : <span />}
          <button type="submit" disabled={isPending} className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-bold text-white shadow-soft transition-colors hover:bg-primary-700 disabled:opacity-70">
            {isPending && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
            {step === 3 ? (isPending ? t("submitting") : t("submitRequest")) : t("continue")}
            {step !== 3 && <ArrowRight size={15} aria-hidden="true" className="rtl:-scale-x-100" />}
          </button>
        </div>
      </div>

      <aside className="hidden shrink-0 border-s border-ink/8 bg-ink/[0.02] p-6 dark:border-white/10 dark:bg-white/[0.03] lg:block lg:w-[340px] lg:overflow-y-auto">
        <h3 className="mb-3 font-display text-base font-bold">{t("summaryTitle")}</h3>
        {summary}
      </aside>
    </form>
  );
}
