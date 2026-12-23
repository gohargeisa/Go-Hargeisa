"use client";

import { useId } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

/** Partner selector for the universal contact editor — selection lives in the URL (?partner=<type>:<id>). */
export function PartnerContactPicker({
  locale,
  options,
  selectedKey,
}: {
  locale: string;
  options: { key: string; name: string; typeLabel: string }[];
  selectedKey: string;
}) {
  const t = useTranslations("partnerContactAdmin");
  const router = useRouter();
  const id = useId();
  if (options.length === 0) return null;
  return (
    <div className="max-w-md">
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">
        {t("selectPartner")}
      </label>
      <select
        id={id}
        value={selectedKey}
        onChange={(e) => {
          const v = e.target.value;
          router.push(v ? `/${locale}/admin/partners/contact?partner=${encodeURIComponent(v)}` : `/${locale}/admin/partners/contact`);
        }}
        className="w-full rounded-xl border border-ink/15 bg-white px-3 py-2.5 text-sm dark:border-white/15 dark:bg-ink"
        data-testid="partner-contact-picker"
      >
        <option value="">{t("selectPlaceholder")}</option>
        {options.map((o) => (
          <option key={o.key} value={o.key}>
            {o.name} — {o.typeLabel}
          </option>
        ))}
      </select>
    </div>
  );
}
