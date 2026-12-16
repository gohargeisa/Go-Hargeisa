import { headers } from "next/headers";
import { Compass } from "lucide-react";
import { AnimatedBackground } from "@/components/shared/animated-background";
import { PrimaryButton, SecondaryButton } from "@/components/shared/buttons";
import { HtmlLangSync } from "@/components/shared/html-lang-sync";
import { defaultLocale, isLocale, localeConfig, type Locale } from "@/lib/i18n/config";
import enMessages from "../messages/en.json";
import arMessages from "../messages/ar.json";
import soMessages from "../messages/so.json";

const MESSAGES = { en: enMessages, ar: arMessages, so: soMessages } as const;

/**
 * Root-level fallback — app/[locale]/not-found.tsx only ever renders for a
 * `notFound()` call from *within* a matched [locale] route (e.g. a hotel
 * slug that doesn't exist). A URL that doesn't match any route pattern at
 * all (a typo'd path, a broken external link) never enters the [locale]
 * segment, so without this file Next.js falls back to its bare, unbranded
 * default 404. Rendering this file keeps the genuine HTTP 404 status (a
 * [locale] catch-all page would stream it as a 200 behind loading.tsx).
 *
 * The visitor's language comes from the X-NEXT-INTL-LOCALE request header
 * that next-intl's middleware sets for every /en, /ar and /so URL, so an
 * Arabic visitor gets Arabic text, RTL layout and links back into /ar.
 * English is used only when no locale is known (e.g. /some-file.xyz).
 */
export default function RootNotFound() {
  const requested = headers().get("X-NEXT-INTL-LOCALE") ?? "";
  const locale: Locale = isLocale(requested) ? requested : defaultLocale;
  const { errors: t, nav } = MESSAGES[locale];

  return (
    <div
      lang={locale}
      dir={localeConfig[locale].dir}
      className="relative flex min-h-screen items-center justify-center overflow-hidden bg-cream font-body dark:bg-ink"
    >
      <HtmlLangSync locale={locale} title={`${t.notFoundTitle} | Go Hargeisa`} />
      <AnimatedBackground variant="light" />

      <div className="container-px relative mx-auto flex justify-center">
        <div className="flex flex-col items-center rounded-xl3 border border-ink/8 bg-white/80 px-8 py-10 text-center shadow-premium-lg backdrop-blur-xl dark:border-white/10 dark:bg-ink/70 sm:px-14 sm:py-14">
          <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary shadow-soft">
            <Compass size={32} aria-hidden="true" />
          </span>

          <h1 className="mt-6 font-display text-3xl font-semibold text-ink dark:text-sand sm:text-4xl">
            {t.notFoundTitle}
          </h1>
          <p className="mt-3 max-w-sm text-ink/60 dark:text-sand/60">{t.notFoundDescription}</p>

          <PrimaryButton href={`/${locale}`} size="lg" className="mt-8">
            {t.backToHomepage}
          </PrimaryButton>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            <SecondaryButton href={`/${locale}/hotels`} size="sm">
              {nav.hotels}
            </SecondaryButton>
            <SecondaryButton href={`/${locale}/explore`} size="sm">
              {nav.explore}
            </SecondaryButton>
            <SecondaryButton href={`/${locale}/contact`} size="sm">
              {nav.contact}
            </SecondaryButton>
          </div>
        </div>
      </div>
    </div>
  );
}
