"use client";
import { dateFormatter } from "@/lib/i18n/format-date";

import { useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check, Globe, Mail } from "lucide-react";
import { locales, localeConfig, type Locale } from "@/lib/i18n/config";
import { FlagIcon } from "@/components/shared/flag-icon";
import { useToast, ToastViewport } from "@/components/shared/toast";
import { updateNotificationPreferences } from "@/lib/actions/account-settings";
import { SettingsSection } from "@/components/dashboard/settings-section";
import { LoadFailed } from "@/components/shared/load-failed";

export function SettingsPanel({
  locale,
  email,
  memberSince,
  hasPassword,
  preferencesLoaded,
  initialNotifyActivity,
  initialNotifyMarketing,
  initialNotifyInApp,
  initialNotifyCategories,
}: {
  locale: Locale;
  email: string;
  memberSince: string;
  hasPassword: boolean;
  /** false = the saved preferences could not be read. Every switch saves ALL of them, so none is
   * shown: one tap would overwrite the real choices with defaults. */
  preferencesLoaded: boolean;
  initialNotifyActivity: boolean;
  initialNotifyMarketing: boolean;
  initialNotifyInApp: boolean;
  initialNotifyCategories: Record<string, boolean>;
}) {
  const t = useTranslations("dashboard");
  const { toast, showToast, dismiss } = useToast();

  const memberSinceLabel = dateFormatter(locale, { year: "numeric", month: "long" }).format(
    new Date(memberSince)
  );

  return (
    <div className="space-y-10">
      <div>
        <h2 className="font-display text-lg font-semibold">{t("settingsTitle")}</h2>
        <p className="mt-1 text-sm text-ink/55 dark:text-sand/60">{t("settingsSubtitle")}</p>
      </div>

      <SettingsSection icon={Mail} title={t("accountSettingsTitle")}>
        <dl className="grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-ink/45 dark:text-sand/45">
              {t("emailLabel")}
            </dt>
            <dd className="mt-1 text-sm">{email}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-ink/45 dark:text-sand/45">
              {t("signInMethodLabel")}
            </dt>
            <dd className="mt-1 text-sm">{hasPassword ? t("signInMethodEmail") : t("signInMethodGoogle")}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-ink/45 dark:text-sand/45">
              {t("memberSinceLabel")}
            </dt>
            <dd className="mt-1 text-sm">{memberSinceLabel}</dd>
          </div>
        </dl>
      </SettingsSection>

      <SettingsSection icon={Globe} title={t("languagePreferencesTitle")}>
        <LanguageOptions locale={locale} />
      </SettingsSection>

      <SettingsSection icon={Check} title={t("notificationPreferencesTitle")}>
        {preferencesLoaded ? (
          <NotificationToggles
            locale={locale}
            initialNotifyActivity={initialNotifyActivity}
            initialNotifyMarketing={initialNotifyMarketing}
            initialNotifyInApp={initialNotifyInApp}
            initialNotifyCategories={initialNotifyCategories}
            showToast={showToast}
          />
        ) : (
          <LoadFailed what="preferences" compact />
        )}
      </SettingsSection>

      <ToastViewport toast={toast} onDismiss={dismiss} />
    </div>
  );
}

function LanguageOptions({ locale }: { locale: Locale }) {
  const pathname = usePathname();
  const router = useRouter();

  function switchTo(next: Locale) {
    const segments = pathname.split("/");
    segments[1] = next;
    router.push(segments.join("/") || "/");
  }

  return (
    <div className="flex flex-wrap gap-2">
      {locales.map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => switchTo(l)}
          aria-pressed={l === locale}
          className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition-all duration-300 ease-premium ${
            l === locale
              ? "border-primary bg-primary/10 text-primary-800"
              : "border-ink/12 hover:-translate-y-0.5 hover:border-primary/40 dark:border-white/15"
          }`}
        >
          <FlagIcon locale={l} size={16} />
          {localeConfig[l].label}
          {l === locale && <Check size={14} />}
        </button>
      ))}
    </div>
  );
}

const NOTIFICATION_CATEGORY_KEYS = ["booking", "review", "promotion", "event", "announcement"] as const;
type NotificationCategoryKey = (typeof NOTIFICATION_CATEGORY_KEYS)[number];

function NotificationToggles({
  locale,
  initialNotifyActivity,
  initialNotifyMarketing,
  initialNotifyInApp,
  initialNotifyCategories,
  showToast,
}: {
  locale: Locale;
  initialNotifyActivity: boolean;
  initialNotifyMarketing: boolean;
  initialNotifyInApp: boolean;
  initialNotifyCategories: Record<string, boolean>;
  showToast: (type: "success" | "error", message: string) => void;
}) {
  const t = useTranslations("dashboard");
  const [notifyActivity, setNotifyActivity] = useState(initialNotifyActivity);
  const [notifyMarketing, setNotifyMarketing] = useState(initialNotifyMarketing);
  const [notifyInApp, setNotifyInApp] = useState(initialNotifyInApp);
  const [categories, setCategories] = useState<Record<string, boolean>>(initialNotifyCategories);
  const [isPending, startTransition] = useTransition();

  function save(next: { notifyActivity: boolean; notifyMarketing: boolean; notifyInApp: boolean; notifyCategories: Record<string, boolean> }, revert: () => void) {
    startTransition(async () => {
      const result = await updateNotificationPreferences(locale, next);
      if (!result.ok) {
        // Revert on failure — never let the UI claim a preference stuck
        // that wasn't actually saved.
        revert();
        showToast("error", result.error ?? t("genericError"));
        return;
      }
      showToast("success", t("preferencesSavedToast"));
    });
  }

  function toggle(key: "notifyActivity" | "notifyMarketing" | "notifyInApp", value: boolean) {
    const previous = { notifyActivity, notifyMarketing, notifyInApp };
    if (key === "notifyActivity") setNotifyActivity(value);
    else if (key === "notifyMarketing") setNotifyMarketing(value);
    else setNotifyInApp(value);

    save(
      {
        notifyActivity: key === "notifyActivity" ? value : notifyActivity,
        notifyMarketing: key === "notifyMarketing" ? value : notifyMarketing,
        notifyInApp: key === "notifyInApp" ? value : notifyInApp,
        notifyCategories: categories,
      },
      () => {
        setNotifyActivity(previous.notifyActivity);
        setNotifyMarketing(previous.notifyMarketing);
        setNotifyInApp(previous.notifyInApp);
      }
    );
  }

  function toggleCategory(key: NotificationCategoryKey, value: boolean) {
    const previous = categories;
    const next = { ...categories, [key]: value };
    setCategories(next);

    save(
      { notifyActivity, notifyMarketing, notifyInApp, notifyCategories: next },
      () => setCategories(previous)
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <ToggleRow
          label={t("notifyActivityLabel")}
          description={t("notifyActivityDescription")}
          checked={notifyActivity}
          disabled={isPending}
          onChange={(v) => toggle("notifyActivity", v)}
        />
        <ToggleRow
          label={t("notifyMarketingLabel")}
          description={t("notifyMarketingDescription")}
          checked={notifyMarketing}
          disabled={isPending}
          onChange={(v) => toggle("notifyMarketing", v)}
        />
        <ToggleRow
          label={t("notifyInAppLabel")}
          description={t("notifyInAppDescription")}
          checked={notifyInApp}
          disabled={isPending}
          onChange={(v) => toggle("notifyInApp", v)}
        />
      </div>

      <div className={notifyInApp ? "" : "pointer-events-none opacity-50"}>
        <p className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-ink/45 dark:text-sand/45">
          {t("notifyCategoriesTitle")}
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {NOTIFICATION_CATEGORY_KEYS.map((key) => (
            <label
              key={key}
              className="flex items-center gap-2.5 rounded-xl border border-ink/8 px-3.5 py-2.5 text-sm dark:border-white/10"
            >
              <input
                type="checkbox"
                checked={categories[key] !== false}
                disabled={isPending || !notifyInApp}
                onChange={(e) => toggleCategory(key, e.target.checked)}
                className="h-4 w-4 shrink-0 rounded accent-primary"
              />
              {t(`notifyCategory_${key}`)}
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border border-ink/8 p-4 transition-colors duration-300 ease-premium hover:border-primary/20 dark:border-white/10">
      <div>
        <p className="text-sm font-semibold">{label}</p>
        <p className="mt-0.5 text-xs text-ink/50 dark:text-sand/55">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors duration-300 ease-premium disabled:opacity-60 ${
          checked ? "bg-primary" : "bg-ink/15 dark:bg-white/15"
        }`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-300 ease-premium ${
            checked ? "translate-x-5" : "translate-x-0.5"
          }`}
        />
      </button>
    </div>
  );
}
