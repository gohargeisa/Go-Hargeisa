"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ChevronRight, Download, Search } from "lucide-react";
import { BookingManagePanel } from "@/components/booking/booking-manage-panel";
import { formatStayDate, STATUS_BADGE } from "@/lib/booking/format";
import { formatMoney, nightsBetween } from "@/lib/booking/pricing";
import type { Booking, BookingStatus } from "@/types";

const STATUSES: BookingStatus[] = ["pending", "confirmed", "rejected", "cancelled", "completed"];

function csvCell(value: string): string {
  // Neutralise spreadsheet formula injection from guest-entered text.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

function exportCsv(bookings: Booking[]) {
  const header = [
    "Reference", "Hotel", "Room", "Guest", "Phone", "Email", "Country", "Check-in", "Check-out", "Nights",
    "Adults", "Children", "Rooms", "Status", "Price status", "Confirmed total", "Currency", "Payment method", "Created",
  ];
  const rows = bookings.map((b) => [
    b.bookingReference ?? "", b.hotelName ?? "", b.roomName ?? "", b.guestName, b.guestPhone ?? "", b.guestEmail ?? "",
    b.guestCountry ?? "", b.checkIn, b.checkOut, String(nightsBetween(b.checkIn, b.checkOut)), String(b.adults),
    String(b.children), String(b.roomsCount), b.status, b.priceStatus ?? "", b.confirmedTotal != null ? String(b.confirmedTotal) : "",
    b.confirmedCurrency ?? "", b.paymentMethod ?? "", b.createdAt,
  ]);
  const csv = [header, ...rows].map((row) => row.map((cell) => csvCell(String(cell))).join(",")).join("\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `bookings-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Platform admin booking dashboard: every hotel's booking requests, with
 * status/hotel filters, reference/guest search, CSV export and the shared
 * BookingManagePanel (status actions, confirmed price, notes, history,
 * notification log). Guest contact details are only ever rendered here and in
 * the hotel's own dashboard — both behind owner/staff-only access.
 */
export function AdminBookingsList({ bookings, hotels: hotelOptions = [] }: { bookings: Booking[]; hotels?: { id: string; name: string }[] }) {
  const t = useTranslations("bookingAdmin");
  const tr = useTranslations("bookingRequest");
  const locale = useLocale();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<BookingStatus | "all">("all");
  const [hotelFilter, setHotelFilter] = useState("all");
  const [openId, setOpenId] = useState<string | null>(null);

  const hotels = useMemo(() => {
    const map = new Map<string, string>(hotelOptions.map((h) => [h.id, h.name]));
    for (const b of bookings) if (b.hotelId && b.hotelName) map.set(b.hotelId, b.hotelName);
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [bookings, hotelOptions]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: 0 };
    for (const b of bookings) {
      if (hotelFilter !== "all" && b.hotelId !== hotelFilter) continue;
      c.all += 1;
      c[b.status] = (c[b.status] ?? 0) + 1;
    }
    return c;
  }, [bookings, hotelFilter]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return bookings.filter((b) => {
      if (statusFilter !== "all" && b.status !== statusFilter) return false;
      if (hotelFilter !== "all" && b.hotelId !== hotelFilter) return false;
      if (!needle) return true;
      return [b.bookingReference, b.guestName, b.guestPhone, b.guestEmail, b.hotelName, b.roomName]
        .some((v) => (v ?? "").toLowerCase().includes(needle));
    });
  }, [bookings, query, statusFilter, hotelFilter]);

  const open = openId ? bookings.find((b) => b.id === openId) ?? null : null;
  const statusLabel = (s: string) => t(`status_${s}` as "status_pending");
  const priceCell = (b: Booking) =>
    b.confirmedTotal != null ? (
      <span className="font-semibold" dir="ltr">{formatMoney(b.confirmedTotal, b.confirmedCurrency ?? "USD")}</span>
    ) : (
      <span className="text-xs text-amber-700 dark:text-amber-300">{b.priceStatus === "contact_for_pricing" ? tr("contactForPricing") : tr("priceSubjectToConfirmation")}</span>
    );

  return (
    <div>
      {/* Summary */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {STATUSES.map((s) => (
          <button key={s} type="button" onClick={() => setStatusFilter(statusFilter === s ? "all" : s)} aria-pressed={statusFilter === s}
            className={`rounded-2xl border p-4 text-start transition-all ${statusFilter === s ? "border-primary bg-primary/5 shadow-soft" : "border-ink/8 bg-white hover:border-primary/40 dark:border-white/10 dark:bg-white/[0.03]"}`}>
            <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ${STATUS_BADGE[s]}`}>{statusLabel(s)}</span>
            <p className="mt-2 font-display text-2xl font-semibold tabular-nums">{counts[s] ?? 0}</p>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="flex flex-1 items-center gap-2 rounded-full border border-ink/12 bg-white px-4 py-2.5 dark:border-white/15 dark:bg-white/5">
          <Search size={16} className="shrink-0 text-ink/40 dark:text-sand/40" aria-hidden="true" />
          <label htmlFor="bookings-search" className="sr-only">{t("searchPlaceholder")}</label>
          <input id="bookings-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("searchPlaceholder")}
            className="w-full bg-transparent text-sm outline-none placeholder:text-ink/40 dark:placeholder:text-sand/40" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="bookings-hotel" className="sr-only">{t("filterHotel")}</label>
          <select id="bookings-hotel" value={hotelFilter} onChange={(e) => setHotelFilter(e.target.value)}
            className="h-10 max-w-[16rem] rounded-full border border-ink/12 bg-white px-4 text-sm font-semibold outline-none dark:border-white/15 dark:bg-white/5">
            <option value="all">{t("allHotels")}</option>
            {hotels.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
          <label htmlFor="bookings-status" className="sr-only">{t("filterStatus")}</label>
          <select id="bookings-status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as BookingStatus | "all")}
            className="h-10 rounded-full border border-ink/12 bg-white px-4 text-sm font-semibold outline-none dark:border-white/15 dark:bg-white/5">
            <option value="all">{t("allStatuses")} ({counts.all ?? 0})</option>
            {STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)} ({counts[s] ?? 0})</option>)}
          </select>
          <button type="button" onClick={() => exportCsv(filtered)} disabled={filtered.length === 0}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-ink/12 px-4 text-sm font-semibold transition-colors hover:border-primary hover:text-primary disabled:opacity-50 dark:border-white/15">
            <Download size={14} aria-hidden="true" /> {t("exportCsv")}
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-ink/15 bg-white/60 p-12 text-center dark:border-white/15 dark:bg-white/[0.02]">
          <p className="font-semibold">{bookings.length === 0 ? t("emptyTitle") : t("noMatch")}</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-ink/55 dark:text-sand/55">{bookings.length === 0 ? t("emptyBody") : t("noMatchBody")}</p>
        </div>
      ) : (
        <>
          {/* Phone + tablet cards */}
          <ul className="grid gap-3 sm:grid-cols-2 lg:hidden">
            {filtered.map((b) => (
              <li key={b.id}>
                <button type="button" onClick={() => setOpenId(b.id)} className="w-full rounded-2xl border border-ink/8 bg-white p-4 text-start transition-colors hover:border-primary/40 dark:border-white/10 dark:bg-white/[0.03]">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{b.guestName}</p>
                      <p className="truncate text-xs text-ink/55 dark:text-sand/55">{b.hotelName ?? "—"}{b.roomName ? ` · ${b.roomName}` : ""}</p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ${STATUS_BADGE[b.status]}`}>{statusLabel(b.status)}</span>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2 text-xs text-ink/60 dark:text-sand/60">
                    <span>{formatStayDate(b.checkIn, locale)} → {formatStayDate(b.checkOut, locale)}</span>
                    <span className="font-mono text-[11px] text-ink/45 dark:text-sand/45">{b.bookingReference}</span>
                  </div>
                  <div className="mt-2 border-t border-ink/8 pt-2 dark:border-white/10">{priceCell(b)}</div>
                </button>
              </li>
            ))}
          </ul>

          {/* Desktop table */}
          <div className="hidden overflow-x-auto rounded-2xl border border-ink/8 bg-white dark:border-white/10 dark:bg-white/[0.02] lg:block">
            <table className="w-full text-sm">
              <thead className="border-b border-ink/8 bg-ink/[0.02] text-xs uppercase tracking-wide text-ink/50 dark:border-white/10 dark:bg-white/[0.03] dark:text-sand/50">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{t("colReference")}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t("colHotelRoom")}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t("colGuest")}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t("colDates")}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t("colPrice")}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t("colStatus")}</th>
                  <th className="px-4 py-3"><span className="sr-only">{t("open")}</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/5 dark:divide-white/5">
                {filtered.map((b) => (
                  <tr key={b.id} onClick={() => setOpenId(b.id)} className="cursor-pointer transition-colors hover:bg-primary/[0.03]">
                    <td className="px-4 py-3 font-mono text-xs">{b.bookingReference ?? "—"}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{b.hotelName ?? "—"}</p>
                      <p className="text-xs text-ink/50 dark:text-sand/50">{b.roomName ?? tr("anyRoom")}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{b.guestName}</p>
                      <p className="text-xs text-ink/50 dark:text-sand/50">{tr("guestsSummary", { adults: b.adults, children: b.children })}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs">
                      {formatStayDate(b.checkIn, locale)} → {formatStayDate(b.checkOut, locale)}
                      <p className="text-ink/45 dark:text-sand/45">{tr("nightsCount", { count: nightsBetween(b.checkIn, b.checkOut) })}</p>
                    </td>
                    <td className="px-4 py-3">{priceCell(b)}</td>
                    <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ring-1 ${STATUS_BADGE[b.status]}`}>{statusLabel(b.status)}</span></td>
                    <td className="px-4 py-3 text-end">
                      <button type="button" onClick={(e) => { e.stopPropagation(); setOpenId(b.id); }} aria-label={t("open")}
                        className="ms-auto flex h-8 w-8 items-center justify-center rounded-full border border-ink/15 text-ink/60 hover:border-primary hover:text-primary dark:border-white/20 dark:text-sand/60">
                        <ChevronRight size={15} aria-hidden="true" className="rtl:-scale-x-100" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {open && <BookingManagePanel booking={open} onClose={() => setOpenId(null)} />}
    </div>
  );
}
