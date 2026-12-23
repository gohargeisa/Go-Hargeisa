"use client";
import { formatTime } from "@/lib/i18n/format-date";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useTranslations, useLocale } from "next-intl";
import { Eye } from "lucide-react";
import { WhatsAppIcon } from "@/components/shared/brand-icons";
import { updateAppointmentStatus } from "@/lib/actions/appointments";
import { toWhatsAppHref } from "@/lib/utils/whatsapp";
import { formatTime12h } from "@/lib/utils/opening-hours";
import { ModalShell } from "@/components/shared/modal-shell";
import type { Appointment, AppointmentStatus } from "@/types";

export interface AppointmentManagerRow extends Appointment {
  doctorName: string;
}

const STATUS_OPTIONS: AppointmentStatus[] = ["pending", "confirmed", "completed", "cancelled", "rejected", "no_show"];

const STATUS_STYLES: Record<AppointmentStatus, string> = {
  pending: "bg-amber-100 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300",
  confirmed: "bg-accent/10 text-accent-700 dark:bg-accent/15 dark:text-accent-400",
  cancelled: "bg-red-100 text-red-700 dark:bg-red-400/15 dark:text-red-300",
  completed: "bg-secondary/15 text-secondary-700 dark:bg-white/10 dark:text-sand/70",
  rejected: "bg-red-100 text-red-700 dark:bg-red-400/15 dark:text-red-300",
  no_show: "bg-ink/10 text-ink/60 dark:bg-white/10 dark:text-sand/60",
};

const MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Deterministic, not locale-dependent — toLocaleDateString(undefined, ...)
// resolves the server's locale differently from the client's, producing a
// React hydration mismatch (see components/business/reservations-table.tsx).
function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${MONTH_ABBR[m - 1]} ${d}, ${y}`;
}

function formatCreatedAt(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const datePart = `${MONTH_ABBR[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
  const timePart = formatTime(date, locale, { hour: "numeric", minute: "2-digit" });
  return `${datePart} · ${timePart}`;
}

/** Full-detail modal — every existing Appointment field, reusing the same
 * ModalShell as bookings/reservations so all transaction types open the
 * same kind of detail view instead of separate patterns per table. */
function AppointmentDetailModal({
  appointment,
  isMedical,
  onClose,
}: {
  appointment: AppointmentManagerRow;
  isMedical: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("appointments");
  const locale = useLocale();
  const rows: [string, ReactNode][] = [
    [t(isMedical ? "patientName" : "customerLabel"), appointment.patientName],
    [t("phone"), <bdi key="phone" dir="ltr">{appointment.patientPhone}</bdi>],
    [t(isMedical ? "doctorLabel" : "staffLabel"), appointment.doctorName],
    [t("appointmentDate"), formatDate(appointment.appointmentDate)],
    [t("appointmentTime"), formatTime12h(appointment.appointmentTime)],
    [t("status"), t(`appointmentStatus_${appointment.status}`)],
  ];
  if (appointment.patientEmail) rows.push([t("email"), appointment.patientEmail]);
  if (appointment.notes) rows.push([t("notes"), appointment.notes]);
  if (appointment.createdAt) rows.push([t("createdLabel"), formatCreatedAt(appointment.createdAt, locale)]);

  return (
    <ModalShell title={t("appointmentDetails")} onClose={onClose}>
      <dl className="space-y-3 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-start justify-between gap-4 border-b border-ink/8 pb-2 dark:border-white/10">
            <dt className="text-ink/50 dark:text-sand/50">{label}</dt>
            <dd className="text-end font-medium">{value}</dd>
          </div>
        ))}
      </dl>
    </ModalShell>
  );
}

/** Mirrors components/business/bookings-table.tsx's structure — one shared
 * shape for "list of requests, change status inline" across both engines.
 * `isMedical` swaps "Patient"/"Doctor" copy for generic "Customer"/"Staff"
 * copy — see lib/utils/appointment-domain.ts. */
export function AppointmentsTable({
  appointments,
  revalidatePath,
  isMedical = true,
}: {
  appointments: AppointmentManagerRow[];
  revalidatePath: string;
  isMedical?: boolean;
}) {
  const t = useTranslations("appointments");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [viewing, setViewing] = useState<AppointmentManagerRow | null>(null);

  function onStatusChange(appointment: AppointmentManagerRow, status: AppointmentStatus) {
    startTransition(async () => {
      await updateAppointmentStatus(appointment.id, appointment.doctorId, status, [revalidatePath]);
      router.refresh();
    });
  }

  function contactPatientHref(appointment: AppointmentManagerRow): string | undefined {
    return toWhatsAppHref(
      appointment.patientPhone,
      `Hi ${appointment.patientName}, this is regarding your appointment request with ${appointment.doctorName}.`
    );
  }

  if (appointments.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-ink/15 p-10 text-center dark:border-white/15">
        <p className="text-sm font-medium text-ink/55 dark:text-sand/55">{t("noAppointmentsYet")}</p>
      </div>
    );
  }

  return (
    <div>
      <div className="hidden overflow-x-auto rounded-2xl border border-ink/8 dark:border-white/10 md:block">
        <table className="w-full text-sm">
          <thead className="bg-ink/[0.03] dark:bg-white/5">
            <tr>
              <th className="px-4 py-3 text-start font-semibold">{t(isMedical ? "patientName" : "customerLabel")}</th>
              <th className="px-4 py-3 text-start font-semibold">{t(isMedical ? "doctorLabel" : "staffLabel")}</th>
              <th className="px-4 py-3 text-start font-semibold">{t("appointmentDate")}</th>
              <th className="px-4 py-3 text-start font-semibold">{t("appointmentTime")}</th>
              <th className="px-4 py-3 text-start font-semibold">{t("status")}</th>
              <th className="px-4 py-3 text-end font-semibold">{t("actions")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink/8 dark:divide-white/10">
            {appointments.map((a) => {
              const whatsappHref = contactPatientHref(a);
              return (
                <tr key={a.id}>
                  <td className="px-4 py-3 font-medium">{a.patientName}</td>
                  <td className="px-4 py-3 text-ink/60 dark:text-sand/60">{a.doctorName}</td>
                  <td className="px-4 py-3 text-ink/60 dark:text-sand/60">{formatDate(a.appointmentDate)}</td>
                  <td className="px-4 py-3 text-ink/60 dark:text-sand/60">{formatTime12h(a.appointmentTime)}</td>
                  <td className="px-4 py-3">
                    <select
                      value={a.status}
                      disabled={isPending}
                      onChange={(e) => onStatusChange(a, e.target.value as AppointmentStatus)}
                      className={`rounded-full border-0 px-2.5 py-1 text-xs font-bold capitalize outline-none ${STATUS_STYLES[a.status]}`}
                    >
                      {STATUS_OPTIONS.map((s) => (
                        <option key={s} value={s}>
                          {t(`appointmentStatus_${s}`)}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3 text-end">
                    <div className="ms-auto flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setViewing(a)}
                        aria-label={t("view")}
                        title={t("view")}
                        className="flex h-8 w-8 items-center justify-center rounded-full border border-ink/15 text-ink/60 transition-colors hover:border-primary hover:text-primary dark:border-white/20 dark:text-sand/60"
                      >
                        <Eye size={14} aria-hidden="true" />
                      </button>
                      {whatsappHref && (
                        <a
                          href={whatsappHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={t(isMedical ? "contactPatient" : "contactCustomerLabel")}
                          title={t(isMedical ? "contactPatient" : "contactCustomerLabel")}
                          className="flex h-8 w-8 items-center justify-center rounded-full border border-ink/15 text-[#25D366] transition-colors hover:border-[#25D366] dark:border-white/20"
                        >
                          <WhatsAppIcon size={14} aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="space-y-3 md:hidden">
        {appointments.map((a) => {
          const whatsappHref = contactPatientHref(a);
          return (
            <div key={a.id} className="rounded-2xl border border-ink/8 bg-white p-4 shadow-soft dark:border-white/10 dark:bg-white/[0.03]">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{a.patientName}</p>
                  <p className="text-xs text-ink/50 dark:text-sand/50">{a.doctorName}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold capitalize ${STATUS_STYLES[a.status]}`}>
                  {t(`appointmentStatus_${a.status}`)}
                </span>
              </div>
              <div className="mt-3 text-xs text-ink/60 dark:text-sand/60">
                {formatDate(a.appointmentDate)} • {formatTime12h(a.appointmentTime)}
              </div>
              {/* grid, not flex — six fixed-width status buttons in a flex
                  row with no wrap overflowed the card on narrow viewports
                  (each button's text sets a minimum content width flex-1
                  can't shrink past); a 3-column grid gives two clean, equal
                  rows at every width instead. */}
              <div className="mt-3 grid grid-cols-3 gap-2">
                {STATUS_OPTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onStatusChange(a, s)}
                    disabled={isPending || a.status === s}
                    className={`rounded-full border py-2 text-xs font-semibold disabled:opacity-40 ${
                      a.status === s ? "border-primary text-primary" : "border-ink/15 dark:border-white/20"
                    }`}
                  >
                    {t(`appointmentStatus_${s}`)}
                  </button>
                ))}
              </div>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setViewing(a)}
                  aria-label={t("view")}
                  className="flex items-center justify-center rounded-full border border-ink/15 p-2 text-ink/60 dark:border-white/20 dark:text-sand/60"
                >
                  <Eye size={14} aria-hidden="true" />
                </button>
                {whatsappHref && (
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-1 items-center justify-center gap-1 rounded-full border border-ink/15 py-2 text-xs font-semibold dark:border-white/20"
                  >
                    <WhatsAppIcon size={13} aria-hidden="true" /> {t(isMedical ? "contactPatient" : "contactCustomerLabel")}
                  </a>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {viewing && <AppointmentDetailModal appointment={viewing} isMedical={isMedical} onClose={() => setViewing(null)} />}
    </div>
  );
}
