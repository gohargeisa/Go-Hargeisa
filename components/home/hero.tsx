"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { m, useReducedMotion } from "framer-motion";
import { Search, MapPin } from "lucide-react";

import type { Locale } from "@/lib/i18n/config";
import { useSearchOverlay } from "@/components/shared/search-overlay-provider";
import { HeroBackground } from "@/components/home/hero-background";
import { CITY_SERVICES_PUBLIC_ENABLED } from "@/lib/config/features";
import { homeNavText } from "@/lib/i18n/home-nav-messages";

const fadeUp = {
  hidden: { opacity: 0, y: 22 },
  show: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.7, delay: 0.08 * i, ease: [0.22, 1, 0.36, 1] },
  }),
};

export function Hero({ locale }: { locale: Locale }) {
  const t = useTranslations("hero");
  // City Services is hidden from the public site: the placeholder no longer suggests searching "services".
  const searchPlaceholder = CITY_SERVICES_PUBLIC_ENABLED ? t("searchPlaceholder") : homeNavText("heroSearchPlaceholder", locale);
  const reduceMotion = useReducedMotion();
  const searchInputId = useId();

  const [query, setQuery] = useState("");

  const router = useRouter();
  const { open: openSearchOverlay } = useSearchOverlay();

  // No category picker to scope this to anymore — routes to the existing
  // cross-category /search results page (same destination the mobile
  // search overlay button below already uses) instead of a single
  // hardcoded listing type.
  function onSearch(e: React.FormEvent) {
    e.preventDefault();
    router.push(`/${locale}/search?q=${encodeURIComponent(query)}`);
  }

  const initial = reduceMotion ? "show" : "hidden";

  return (
    // Unified homepage (phase 2): a compact hero (~60% of the old full-screen height) so the
    // section chips and the content start within the first screen. Same background, copy keys and
    // search behaviour as before; only the secondary badge/subtitle lines were dropped.
    <section className="relative flex min-h-[500px] items-center overflow-hidden pb-14 sm:min-h-[540px] md:min-h-[560px] lg:min-h-[600px] lg:pb-16">
      <HeroBackground reduceMotion={!!reduceMotion} priority />

      {/* pt- accounts for the fixed SiteHeader (h-20 = 80px) PLUS env(safe-area-inset-top), so the
          header never overlaps the heading on notched phones. */}
      <div className="container-px relative z-10 mx-auto flex w-full flex-col items-center pt-[calc(env(safe-area-inset-top)+6.5rem)] text-center text-white md:pt-[calc(env(safe-area-inset-top)+7rem)] lg:min-w-0">
        <m.span
          custom={0}
          initial={initial}
          animate="show"
          variants={fadeUp}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.2em] backdrop-blur-md"
        >
          <MapPin size={13} aria-hidden="true" />
          {t("eyebrow")}
        </m.span>

        <m.h1
          custom={1}
          initial={initial}
          animate="show"
          variants={fadeUp}
          className="mt-5 max-w-3xl text-balance font-display text-4xl font-semibold leading-[1.08] sm:text-5xl md:text-6xl lg:text-[4.25rem] lg:leading-[1.04] lg:break-words"
        >
          {t("title")}
        </m.h1>

        <m.p
          custom={2}
          initial={initial}
          animate="show"
          variants={fadeUp}
          className="mt-3 max-w-2xl text-balance font-display text-lg font-semibold text-white/95 sm:text-xl md:text-2xl"
        >
          {t("positioning")}
        </m.p>

        <m.div
          custom={3}
          initial={initial}
          animate="show"
          variants={fadeUp}
          className="glass mt-8 w-full max-w-2xl rounded-2xl p-2 shadow-[0_20px_60px_rgba(0,0,0,0.25)] ring-1 ring-white/15 backdrop-saturate-150 md:rounded-full"
        >
          {/* Mobile/tablet: tapping opens the full-screen native search
              takeover (components/shared/global-search.tsx) instead of this
              hero owning its own text field — matches the header search
              icon and bottom-nav Explore tab, which open the same overlay. */}
          <button
            type="button"
            onClick={openSearchOverlay}
            className="flex w-full items-center gap-2.5 rounded-full bg-white/95 px-5 py-3.5 text-start transition-transform active:scale-[0.98] dark:bg-ink/70 lg:hidden"
          >
            <Search size={19} aria-hidden="true" className="shrink-0 text-ink/50 dark:text-sand/50" />
            <span className="min-w-0 truncate text-[15px] text-ink/45 dark:text-sand/45">{searchPlaceholder}</span>
          </button>

          {/* Desktop: existing category-scoped inline search stays as-is —
              there's no anchored header dropdown positioned near the hero
              to hand off to at this breakpoint. */}
          <form onSubmit={onSearch} role="search" aria-label={t("searchButton")} className="hidden lg:flex lg:flex-row lg:gap-2">
            <div className="flex flex-1 items-center gap-2.5 rounded-full bg-white/95 px-5 py-3.5 dark:bg-ink/70">
              <Search
                size={19}
                aria-hidden="true"
                className="shrink-0 text-ink/50 dark:text-sand/50"
              />

              <label htmlFor={searchInputId} className="sr-only">
                {searchPlaceholder}
              </label>
              <input
                id={searchInputId}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full bg-transparent text-[15px] text-ink outline-none placeholder:text-ink/45 dark:text-sand dark:placeholder:text-sand/45"
              />
            </div>

            <button
              type="submit"
              className="shrink-0 rounded-full bg-primary-700 px-7 py-3.5 text-sm font-semibold text-white shadow-[0_8px_20px_rgba(245,158,11,0.35)] transition-all duration-300 hover:-translate-y-0.5 hover:bg-primary-800 hover:shadow-[0_12px_28px_rgba(245,158,11,0.45)] active:translate-y-0 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              {t("searchButton")}
            </button>
          </form>
        </m.div>
      </div>
    </section>
  );
}
