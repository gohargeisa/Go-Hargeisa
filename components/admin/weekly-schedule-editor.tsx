"use client";

import { useTranslations } from "next-intl";
import type { WeeklyHoursDay } from "@/types";

/**
 * One row per day (Saturday first): Closed toggle + opening/closing time.
 * Every day is independent, so each can have its own hours. Pure controlled
 * component — the caller stores the rows and converts them to the platform's
 * OpeningHoursGroup[] shape on save.
 */
export function WeeklyScheduleEditor({
  value,
  onChange,
  errors,
  disabled,
}: {
  value: WeeklyHoursDay[];
  onChange: (value: WeeklyHoursDay[]) => void;
  /** Error message per day, already localized. */
  errors: Partial<Record<WeeklyHoursDay["day"], string>>;
  disabled?: boolean;
}) {
  const t = useTranslations("partnerContactAdmin");
  const tp = useTranslations("partnerContact");
  const update = (day: WeeklyHoursDay["day"], patch: Partial<WeeklyHoursDay>) => onChange(value.map((d) => (d.day === day ? { ...d, ...patch } : d)));

  return (
    <div>
      <p className="mb-3 text-xs text-ink/55 dark:text-sand/55">{t("hoursHint")}</p>
      <ul className="divide-y divide-ink/5 rounded-xl border border-ink/10 dark:divide-white/5 dark:border-white/10">
        {value.map((d) => {
          const err = errors[d.day];
          const errId = `hours-err-${d.day}`;
          return (
            <li key={d.day} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5" data-day={d.day}>
              <span className="w-24 shrink-0 text-sm font-semibold">{tp(`days.${d.day}`)}</span>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={d.closed}
                  disabled={disabled}
                  onChange={(e) => update(d.day, { closed: e.target.checked })}
                  className="h-4 w-4 accent-primary"
                />
                {t("closed")}
              </label>
              {!d.closed && (
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 text-xs text-ink/60 dark:text-sand/60">
                    {t("opens")}
                    <input
                      type="time"
                      value={d.open}
                      disabled={disabled}
                      onChange={(e) => update(d.day, { open: e.target.value })}
                      aria-invalid={!!err || undefined}
                      aria-describedby={err ? errId : undefined}
                      className="rounded-lg border border-ink/15 bg-white px-2 py-1.5 text-sm text-ink dark:border-white/15 dark:bg-ink dark:text-sand"
                      dir="ltr"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-xs text-ink/60 dark:text-sand/60">
                    {t("closes")}
                    <input
                      type="time"
                      value={d.close}
                      disabled={disabled}
                      onChange={(e) => update(d.day, { close: e.target.value })}
                      aria-invalid={!!err || undefined}
                      aria-describedby={err ? errId : undefined}
                      className="rounded-lg border border-ink/15 bg-white px-2 py-1.5 text-sm text-ink dark:border-white/15 dark:bg-ink dark:text-sand"
                      dir="ltr"
                    />
                  </label>
                </div>
              )}
              {err && (
                <p id={errId} role="alert" className="w-full text-xs font-medium text-red-600 dark:text-red-400">
                  {err}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
