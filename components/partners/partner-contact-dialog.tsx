"use client";

import { useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Clock, ExternalLink, Info, Link2, MapPin, Truck } from "lucide-react";
import { ModalShell } from "@/components/shared/modal-shell";
import { SOCIAL_ICON } from "@/lib/config/social-links";
import { toWhatsAppHref } from "@/lib/utils/whatsapp";
import { getHargeisaNow } from "@/lib/utils/opening-hours";
import { formatTime } from "@/lib/i18n/format-date";
import { WEEK_DAYS_SAT_FIRST } from "@/lib/utils/weekly-hours";
import {
  hoursForDay,
  isPartnerContactEmpty,
  socialProfileUrl,
  type PartnerContactItem,
  type PartnerContactProfile,
  type PartnerSocialAccount,
} from "@/lib/partners/contact-profile";

/**
 * Reusable "Contact Us" dialog for ANY partner storefront. Renders only the
 * profile it is given — the caller passes the one partner's (already
 * public-filtered) profile, so data can never mix between partners.
 * Accessible via ModalShell: focus trap, Escape / Android Back to close,
 * labelled dialog, scroll lock.
 */
export function PartnerContactDialog({
  open,
  onClose,
  profile,
  partnerName,
  accentColor,
}: {
  open: boolean;
  onClose: () => void;
  profile: PartnerContactProfile;
  partnerName: string;
  /** Optional partner brand colour for the primary buttons (defaults to the site primary). */
  accentColor?: string;
}) {
  const t = useTranslations("partnerContact");
  const locale = useLocale();
  // Business-local "today" (Hargeisa time), computed only while the dialog is open (client-side, after hydration).
  const today = useMemo(() => (open ? getHargeisaNow().day : null), [open]);
  if (!open) return null;

  const time = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    return formatTime(new Date(Date.UTC(1970, 0, 1, h, m)), locale, { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
  };
  const primaryStyle = accentColor ? { backgroundColor: accentColor } : undefined;

  const contactHref = (c: PartnerContactItem): string | null => {
    if (c.kind === "phone") return `tel:${c.value.replace(/[^\d+]/g, "")}`;
    if (c.kind === "whatsapp") return toWhatsAppHref(c.value);
    if (c.kind === "email") return `mailto:${c.value}`;
    if (/^https?:\/\//i.test(c.value)) return c.value;
    return null;
  };
  const contactIcon = (c: PartnerContactItem) =>
    c.kind === "phone" ? SOCIAL_ICON.phone : c.kind === "whatsapp" ? SOCIAL_ICON.whatsapp : c.kind === "email" ? SOCIAL_ICON.email : c.kind === "website" ? SOCIAL_ICON.website : Link2;
  const socialIcon = (s: PartnerSocialAccount) => (s.platform === "other" ? SOCIAL_ICON.website : SOCIAL_ICON[s.platform]);
  const external = (href: string) => /^https?:\/\//i.test(href);

  const hasHours = profile.weeklyHours.length > 0;

  return (
    <ModalShell title={t("title", { name: partnerName })} onClose={onClose}>
      <div className="space-y-6 text-start" data-testid="partner-contact-dialog">
        {isPartnerContactEmpty(profile) && <p className="text-sm text-ink/60 dark:text-sand/60">{t("empty")}</p>}

        {profile.contacts.length > 0 && (
          <section aria-labelledby="pc-contact">
            <h4 id="pc-contact" className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/50 dark:text-sand/50">{t("sectionContact")}</h4>
            <ul className="space-y-2">
              {profile.contacts.map((c) => {
                const href = contactHref(c);
                const Icon = contactIcon(c);
                const title = c.label || t(`kind_${c.kind}`);
                const body = (
                  <>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink/5 text-primary dark:bg-white/10" style={accentColor ? { color: accentColor } : undefined}>
                      <Icon size={17} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">{title}</span>
                      {/* The line follows the page direction (right-aligned in Arabic, like its
                          label); <bdi dir="ltr"> keeps numbers/addresses reading left-to-right. */}
                      <span className="block truncate text-sm text-ink/60 dark:text-sand/60">
                        {c.kind === "phone" || c.kind === "whatsapp" || c.kind === "email" ? <bdi dir="ltr">{c.value}</bdi> : c.value}
                      </span>
                    </span>
                    {href && external(href) && <ExternalLink size={14} className="shrink-0 text-ink/35 rtl:-scale-x-100" aria-hidden="true" />}
                  </>
                );
                return (
                  <li key={c.id}>
                    {href ? (
                      <a
                        href={href}
                        {...(external(href) ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                        className="flex items-center gap-3 rounded-xl border border-ink/10 px-3 py-2.5 transition-colors hover:bg-ink/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary dark:border-white/10 dark:hover:bg-white/5"
                        aria-label={external(href) ? `${title}: ${c.value} ${t("newTab")}` : `${title}: ${c.value}`}
                      >
                        {body}
                      </a>
                    ) : (
                      <div className="flex items-center gap-3 rounded-xl border border-ink/10 px-3 py-2.5 dark:border-white/10">{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {profile.socials.length > 0 && (
          <section aria-labelledby="pc-social">
            <h4 id="pc-social" className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/50 dark:text-sand/50">{t("sectionSocial")}</h4>
            <ul className="grid gap-2 sm:grid-cols-2">
              {profile.socials.map((s) => {
                const href = socialProfileUrl(s);
                const Icon = socialIcon(s);
                const name = s.platform === "other" ? s.label : t(`platform_${s.platform}`);
                const handle = s.username ? `@${s.username}` : s.platform === "other" ? "" : s.label;
                if (!href) return null;
                return (
                  <li key={s.id}>
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${name}${handle ? ` ${handle}` : ""} ${t("newTab")}`}
                      className="flex items-center gap-3 rounded-xl border border-ink/10 px-3 py-2.5 transition-colors hover:bg-ink/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary dark:border-white/10 dark:hover:bg-white/5"
                    >
                      <Icon size={18} aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold">{name}</span>
                        {handle && (
                          <span className="block truncate text-xs text-ink/55 dark:text-sand/55">
                            <bdi dir="ltr">{handle}</bdi>
                          </span>
                        )}
                      </span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <section aria-labelledby="pc-hours">
          <h4 id="pc-hours" className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink/50 dark:text-sand/50">
            <Clock size={13} aria-hidden="true" /> {t("sectionHours")}
          </h4>
          {hasHours ? (
            <table className="w-full text-sm">
              <tbody>
                {WEEK_DAYS_SAT_FIRST.map((day) => {
                  const slots = hoursForDay(profile.weeklyHours, day);
                  const isToday = day === today;
                  return (
                    <tr
                      key={day}
                      className={isToday ? "font-bold" : undefined}
                      style={isToday ? { backgroundColor: "rgba(0,0,0,0.04)" } : undefined}
                      aria-current={isToday ? "date" : undefined}
                      data-today={isToday || undefined}
                    >
                      <th scope="row" className="rounded-s-lg py-1.5 ps-2 text-start font-medium">
                        {t(`days.${day}`)}
                        {isToday && (
                          <span className="ms-2 rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-white" style={primaryStyle}>
                            {t("today")}
                          </span>
                        )}
                      </th>
                      <td className="rounded-e-lg py-1.5 pe-2 text-end tabular-nums">
                        {slots.length ? slots.map((s) => `${time(s.open)} – ${time(s.close)}`).join(", ") : <span className="text-ink/50 dark:text-sand/50">{t("closed")}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-ink/55 dark:text-sand/55">{t("hoursNotSet")}</p>
          )}
        </section>

        {(profile.address || profile.mapsUrl) && (
          <section aria-labelledby="pc-location">
            <h4 id="pc-location" className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink/50 dark:text-sand/50">
              <MapPin size={13} aria-hidden="true" /> {t("sectionLocation")}
            </h4>
            {profile.address && <p className="text-sm leading-relaxed">{profile.address}</p>}
            {profile.mapsUrl && (
              <a
                href={profile.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-bold text-white transition-transform hover:-translate-y-0.5 bg-primary"
                style={primaryStyle}
              >
                <MapPin size={15} aria-hidden="true" /> {t("openMaps")}
                <span className="sr-only"> {t("newTab")}</span>
              </a>
            )}
          </section>
        )}

        {profile.deliveryInfo && (
          <section aria-labelledby="pc-delivery">
            <h4 id="pc-delivery" className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink/50 dark:text-sand/50">
              <Truck size={13} aria-hidden="true" /> {t("sectionDelivery")}
            </h4>
            <p className="whitespace-pre-line text-sm leading-relaxed">{profile.deliveryInfo}</p>
          </section>
        )}

        {profile.notes && (
          <section aria-labelledby="pc-notes">
            <h4 id="pc-notes" className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink/50 dark:text-sand/50">
              <Info size={13} aria-hidden="true" /> {t("sectionNotes")}
            </h4>
            <p className="whitespace-pre-line text-sm leading-relaxed">{profile.notes}</p>
          </section>
        )}
      </div>
    </ModalShell>
  );
}
