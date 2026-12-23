"use client";

import { useState, type CSSProperties } from "react";
import { useTranslations } from "next-intl";
import { PartnerContactDialog } from "@/components/partners/partner-contact-dialog";
import type { PartnerContactProfile } from "@/lib/partners/contact-profile";

/**
 * Drop-in "Contact Us" button + dialog for any partner storefront. Opens the
 * dialog in place (no navigation). Pass that partner's own public profile
 * (lib/data/partner-contact.ts → getPublicPartnerContact). Storefronts that
 * need several triggers for one dialog (e.g. a desktop nav AND a mobile menu)
 * can render PartnerContactDialog directly with their own open state instead.
 */
export function PartnerContactButton({
  profile,
  partnerName,
  accentColor,
  className,
  style,
  label,
}: {
  profile: PartnerContactProfile;
  partnerName: string;
  accentColor?: string;
  className?: string;
  style?: CSSProperties;
  /** Overrides the default localized "Contact Us" text. */
  label?: string;
}) {
  const t = useTranslations("partnerContact");
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open} className={className} style={style}>
        {label ?? t("button")}
      </button>
      <PartnerContactDialog open={open} onClose={() => setOpen(false)} profile={profile} partnerName={partnerName} accentColor={accentColor} />
    </>
  );
}
