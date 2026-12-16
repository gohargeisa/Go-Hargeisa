"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { UtensilsCrossed, Coffee } from "lucide-react";
import { ViewAllButton } from "@/components/home/view-all-button";
import { EAT_TAB_CHANGED_EVENT, EAT_TAB_EVENT, type EatTab } from "@/lib/i18n/home-nav-messages";

export interface EatDrinkPanel {
  label: string;
  /** Cards, already rendered by the server page (both panels stay in the HTML). */
  content: ReactNode;
  viewAllHref: string;
  viewAllLabel: string;
}

/**
 * Restaurants and cafés in ONE homepage section with two tabs, instead of two long sections.
 * Each panel is at most 8 cards (the page limits the queries) plus "View all" to the existing
 * section page. With only one non-empty list it renders that list without tabs; the page skips
 * the section entirely when both are empty. The sticky section chips can switch the tab.
 */
export function EatDrinkSection({
  id,
  eyebrow,
  title,
  subtitle,
  restaurants,
  cafes,
}: {
  id: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  restaurants: EatDrinkPanel | null;
  cafes: EatDrinkPanel | null;
}) {
  const baseId = useId();
  const [tab, setTab] = useState<EatTab>(restaurants ? "restaurants" : "cafes");
  const both = !!restaurants && !!cafes;

  useEffect(() => {
    const onChip = (e: Event) => {
      const next = (e as CustomEvent<EatTab>).detail;
      if ((next === "restaurants" && restaurants) || (next === "cafes" && cafes)) setTab(next);
    };
    window.addEventListener(EAT_TAB_EVENT, onChip);
    return () => window.removeEventListener(EAT_TAB_EVENT, onChip);
  }, [restaurants, cafes]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent<EatTab>(EAT_TAB_CHANGED_EVENT, { detail: tab }));
  }, [tab]);

  const panels: [EatTab, EatDrinkPanel | null, typeof UtensilsCrossed][] = [
    ["restaurants", restaurants, UtensilsCrossed],
    ["cafes", cafes, Coffee],
  ];
  const active = tab === "restaurants" ? restaurants : cafes;

  return (
    <section id={id} className="scroll-mt-36 py-16 md:py-20">
      <div className="container-px mx-auto">
        <div className="mx-auto mb-8 max-w-2xl text-center md:mb-10">
          <span className="inline-flex items-center rounded-full bg-primary/10 px-3 py-1 text-xs font-bold uppercase tracking-[0.2em] text-primary-800">
            {eyebrow}
          </span>
          <h2 className="mt-3 text-balance font-display text-3xl font-extrabold tracking-tight md:text-4xl">{title}</h2>
          <p className="mt-2 text-ink/60 dark:text-sand/60">{subtitle}</p>
        </div>

        {both && (
          <div className="mb-8 flex justify-center">
            <div role="tablist" aria-label={title} className="inline-flex rounded-full border border-ink/10 bg-white p-1 shadow-soft dark:border-white/15 dark:bg-white/5">
              {panels.map(([key, panel, Icon]) =>
                panel ? (
                  <button
                    key={key}
                    id={`${baseId}-tab-${key}`}
                    type="button"
                    role="tab"
                    aria-selected={tab === key}
                    aria-controls={`${baseId}-panel-${key}`}
                    onClick={() => setTab(key)}
                    className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition-all duration-300 ease-premium ${
                      tab === key
                        ? "bg-primary-700 text-white shadow-[0_8px_20px_rgba(245,158,11,0.28)]"
                        : "text-ink/65 hover:text-primary-700 dark:text-sand/70"
                    }`}
                  >
                    <Icon size={16} aria-hidden="true" />
                    {panel.label}
                  </button>
                ) : null
              )}
            </div>
          </div>
        )}

        {panels.map(([key, panel]) =>
          panel ? (
            <div
              key={key}
              id={`${baseId}-panel-${key}`}
              role={both ? "tabpanel" : undefined}
              aria-labelledby={both ? `${baseId}-tab-${key}` : undefined}
              hidden={tab !== key}
            >
              {panel.content}
            </div>
          ) : null
        )}

        {active && <ViewAllButton href={active.viewAllHref} label={active.viewAllLabel} />}
      </div>
    </section>
  );
}
