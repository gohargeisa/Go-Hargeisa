"use client";
import { formatNumber } from "@/lib/i18n/format-number";

import { useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Loader2, Minus, Plus, Users } from "lucide-react";
import { submitTableReservation } from "@/lib/actions/reservations";
import { hargeisaTodayIso } from "@/lib/utils/hargeisa-date";

const inputClass =
  "w-full rounded-xl border border-ink/12 bg-transparent px-3.5 py-2.5 text-sm outline-none focus:border-primary dark:border-white/15";

/** Random request key. crypto.randomUUID only exists in secure contexts (not plain-http LAN
 * testing), so fall back to getRandomValues, which is available everywhere. */
function newRequestKey(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Mirrors the server-side cap in submit_table_reservation() — a fixed
 * platform sanity limit, not a per-business setting (none exists yet). */
const MAX_GUESTS = 50;

function GuestStepper({
  value,
  onChange,
  label,
  locale,
  decreaseLabel,
  increaseLabel,
}: {
  value: number;
  onChange: (next: number) => void;
  label: string;
  locale: string;
  decreaseLabel: string;
  increaseLabel: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-ink/12 px-4 py-3 dark:border-white/15">
      <span className="flex items-center gap-2 text-sm font-medium">
        <Users size={15} className="text-ink/45 dark:text-sand/45" aria-hidden="true" />
        {label}
      </span>
      {/* +/- are bound to explicit decrement/increment regardless of visual
          order, so RTL never inverts their meaning. The count sits in a
          fixed-width, high-contrast, tabular-nums slot so a two-digit party
          size (up to 50) stays centred and fully legible in every language. */}
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => onChange(Math.max(1, value - 1))}
          disabled={value <= 1}
          aria-label={decreaseLabel}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-ink/15 text-ink/70 transition-colors hover:border-primary hover:text-primary disabled:opacity-30 dark:border-white/20 dark:text-sand/70"
        >
          <Minus size={14} aria-hidden="true" />
        </button>
        <span
          aria-live="polite"
          className="min-w-[2.5rem] text-center text-lg font-bold tabular-nums text-ink dark:text-white"
        >
          {formatNumber(value, locale)}
        </span>
        <button
          type="button"
          onClick={() => onChange(Math.min(MAX_GUESTS, value + 1))}
          disabled={value >= MAX_GUESTS}
          aria-label={increaseLabel}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-ink/15 text-ink/70 transition-colors hover:border-primary hover:text-primary disabled:opacity-30 dark:border-white/20 dark:text-sand/70"
        >
          <Plus size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/**
 * Reusable table-reservation REQUEST form — generic over listingType/
 * listingId, so the exact same component drives Sultan's, Beydan's (once
 * enabled), and every future restaurant/cafe's "Reserve a Table" flow. No
 * business-specific branching anywhere in here; eligibility (published +
 * reservable=true) is enforced server-side by submit_table_reservation(),
 * not by this component.
 */
export function TableReservationForm({
  listingType,
  listingId,
  locale,
  variant = "table",
  onClose,
}: {
  listingType: "restaurant" | "cafe" | "service";
  listingId: string;
  locale: string;
  variant?: "table" | "viewing";
  onClose?: () => void;
}) {
  const t = useTranslations(variant === "viewing" ? "propertyViewing" : "tableReservation");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [reservationDate, setReservationDate] = useState("");
  const [reservationTime, setReservationTime] = useState("");
  const [guestsCount, setGuestsCount] = useState(2);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [reference, setReference] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  // One idempotency key per distinct request: a retry or double submit of the SAME details reuses
  // it (the server returns the existing reference), while any edit gets a fresh key.
  const requestKey = useRef<{ fingerprint: string; key: string } | null>(null);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!customerName.trim() || !customerPhone.trim()) {
      setError(t("errorRequired"));
      return;
    }
    if (!reservationDate || !reservationTime) {
      setError(t("errorRequired"));
      return;
    }

    const fingerprint = JSON.stringify([
      listingType, listingId, customerName.trim(), customerPhone.trim(), reservationDate, reservationTime, guestsCount, notes.trim(),
    ]);
    if (requestKey.current?.fingerprint !== fingerprint) {
      requestKey.current = { fingerprint, key: newRequestKey() };
    }
    const idempotencyKey = requestKey.current.key;

    startTransition(async () => {
      const result = await submitTableReservation({
        listingType,
        listingId,
        customerName,
        customerPhone,
        reservationDate,
        reservationTime,
        guestsCount,
        notes: notes || undefined,
        locale,
        idempotencyKey,
      });

      if (!result.ok) {
        setError(result.error || t("errorGeneric"));
        return;
      }

      setReference(result.reservationReference);
      setSent(true);
    });
  }

  if (sent) {
    return (
      <div className="flex flex-col items-center gap-4 p-8 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-accent/10 text-accent-600">
          <CheckCircle2 size={34} aria-hidden="true" />
        </div>
        <h3 className="font-display text-2xl font-bold">{t("successTitle")}</h3>
        <p className="max-w-md text-sm leading-relaxed text-ink/60 dark:text-sand/60">{t("successBody")}</p>
        {reference && (
          <p className="rounded-full bg-ink/5 px-4 py-1.5 text-xs font-bold tracking-wide dark:bg-white/10">{reference}</p>
        )}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="mt-2 inline-flex items-center justify-center rounded-full border border-ink/15 px-5 py-2.5 text-sm font-semibold transition-colors hover:border-primary hover:text-primary dark:border-white/20"
          >
            {t("close")}
          </button>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4 p-1">
      <div>
        <label htmlFor="reservation-name" className="mb-1 block text-xs font-semibold text-ink/50 dark:text-sand/50">
          {t("nameLabel")}
        </label>
        <input
          id="reservation-name"
          required
          placeholder={t("nameLabel")}
          value={customerName}
          onChange={(e) => setCustomerName(e.target.value)}
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="reservation-phone" className="mb-1 block text-xs font-semibold text-ink/50 dark:text-sand/50">
          {t("phoneLabel")}
        </label>
        <input
          id="reservation-phone"
          required
          type="tel"
          inputMode="tel"
          dir="ltr"
          placeholder={t("phoneLabel")}
          value={customerPhone}
          onChange={(e) => setCustomerPhone(e.target.value)}
          className={`${inputClass} text-start`}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-semibold text-ink/50 dark:text-sand/50">{t("dateLabel")}</label>
          <input
            required
            type="date"
            min={hargeisaTodayIso()}
            value={reservationDate}
            onChange={(e) => setReservationDate(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-ink/50 dark:text-sand/50">{t("timeLabel")}</label>
          <input
            required
            type="time"
            value={reservationTime}
            onChange={(e) => setReservationTime(e.target.value)}
            className={inputClass}
          />
        </div>
      </div>

      <GuestStepper
        label={t("guestsLabel")}
        value={guestsCount}
        onChange={setGuestsCount}
        locale={locale}
        decreaseLabel={t("decreaseGuests")}
        increaseLabel={t("increaseGuests")}
      />

      <div>
        <label htmlFor="reservation-notes" className="mb-1 block text-xs font-semibold text-ink/50 dark:text-sand/50">
          {t("notesLabel")}
        </label>
        <textarea
          id="reservation-notes"
          rows={3}
          placeholder={t("notesLabel")}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className={inputClass}
        />
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <button
        type="submit"
        disabled={isPending}
        className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary py-3.5 text-sm font-bold text-white transition-colors hover:bg-primary-700 disabled:opacity-70"
      >
        {isPending && <Loader2 size={15} className="animate-spin" />}
        {isPending ? t("submitting") : t("submit")}
      </button>
    </form>
  );
}
