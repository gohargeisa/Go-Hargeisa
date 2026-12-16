"use client";

import { useEffect } from "react";
import { localeConfig, type Locale } from "@/lib/i18n/config";

/**
 * app/layout.tsx (the true Next.js root, above the [locale] segment) hardcodes
 * `<html lang="en">` because it renders outside any dynamic route and has no
 * way to receive the locale param — Next.js only threads `params` down
 * through the segments at or below where a layout lives, never from a child
 * segment back up. That left /ar and /so served with an incorrect `lang="en"`
 * on the document element (wrong language for screen readers, translate
 * prompts, and spellcheck), even though `dir` is already correct via the
 * locale-scoped wrapper div in this same layout.
 *
 * Same fix shape as ThemeProvider's `attribute="class"` sync just above it in
 * app/[locale]/layout.tsx (hence the root html tag's existing
 * suppressHydrationWarning) — corrected on mount, before first paint's worth
 * of screen-reader/assistive-tech use, without touching the shared root
 * layout other components rely on.
 */
export function HtmlLangSync({ locale, title }: { locale: Locale; title?: string }) {
  useEffect(() => {
    document.documentElement.lang = locale;
    // Same reasoning for direction: assistive tech and anything rendered
    // outside the locale wrapper (portals on <body>) read it from <html>.
    document.documentElement.dir = localeConfig[locale].dir;
  }, [locale]);

  // Optional document title for screens that cannot export metadata
  // (the not-found pages), so the browser tab is never blank.
  useEffect(() => {
    if (title) document.title = title;
  }, [title]);

  return null;
}
