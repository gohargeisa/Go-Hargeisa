"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { RefreshCcw, TriangleAlert } from "lucide-react";
import { PrimaryButton } from "@/components/shared/buttons";
import type { Locale } from "@/lib/i18n/config";

/**
 * "We couldn't verify your sign-in — Try again", rendered INSIDE a branch page instead of throwing
 * AuthUnavailableError from the page body.
 *
 * Why: the page streams behind app/[locale]/loading.tsx. A throw that happens before that loading
 * shell is sent makes React hand the boundary to the browser, and in PRODUCTION builds of
 * Next.js 14.2 the error page then crashes (React #310) into the root error page — generic English
 * text, no retry that works. The development build recovers correctly, so the crash is not in the
 * app's components. Same reason and same pattern as InlineNotFound (notFound()).
 *
 * Shows nothing private and grants nothing: the caller only renders it when the access check could
 * not be answered. Same texts as app/[locale]/error.tsx (errors.authUnavailable*, tryAgain,
 * backToHomepage), so EN/AR/SO need no new keys; direction comes from the page's own dir.
 */
export function InlineAuthUnavailable({ locale, kind = "auth" }: { locale: Locale; /** "data": a read of the account's data failed (DataUnavailableError). */ kind?: "auth" | "data" }) {
  const t = useTranslations("errors");
  const router = useRouter();
  const [retrying, startRetry] = useTransition();

  return (
    <section className="container-px mx-auto flex min-h-[50vh] items-center justify-center py-14" data-testid="inline-auth-unavailable">
      <div role="alert" className="flex max-w-md flex-col items-center rounded-xl3 border border-ink/8 bg-white/80 px-8 py-10 text-center shadow-premium-lg dark:border-white/10 dark:bg-ink/70">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <TriangleAlert size={28} aria-hidden="true" />
        </span>
        <h1 className="mt-5 font-display text-2xl font-semibold">{t(kind === "data" ? "dataUnavailableTitle" : "authUnavailableTitle")}</h1>
        <p className="mt-3 text-sm text-ink/60 dark:text-sand/60">{t(kind === "data" ? "loadFailedDescription" : "authUnavailableDescription")}</p>
        {/* Asks the server for this page again; the address and its ?tab= stay the same. */}
        <PrimaryButton onClick={() => startRetry(() => router.refresh())} disabled={retrying} className="mt-7">
          <RefreshCcw size={15} className={retrying ? "animate-spin" : undefined} aria-hidden="true" /> {t("tryAgain")}
        </PrimaryButton>
        <a href={`/${locale}`} className="mt-4 text-sm font-semibold text-ink/60 underline-offset-4 hover:text-primary hover:underline dark:text-sand/60">
          {t("backToHomepage")}
        </a>
      </div>
    </section>
  );
}
