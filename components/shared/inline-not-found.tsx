import { getTranslations } from "next-intl/server";
import { Compass } from "lucide-react";
import { PrimaryButton } from "@/components/shared/buttons";
import type { Locale } from "@/lib/i18n/config";

/**
 * Localized "not found" view rendered INSIDE a private page (admin, dashboard, branch console)
 * instead of calling notFound().
 *
 * Why: every page under app/[locale] streams behind app/[locale]/loading.tsx, so the response has
 * already started (HTTP 200) when a page body calls notFound(). The client then has to swap in the
 * not-found boundary mid-stream, which crashes in production builds (React #310) into
 * app/[locale]/error.tsx — "Something went wrong" instead of "Page not found". Rendering this view
 * from the page avoids that path entirely; the private pages are noindex, so the 200 status of
 * this "soft 404" does not matter there. Public pages keep their real 404s (middleware).
 *
 * Privacy: callers use the SAME view for "does not exist" and "not yours / not allowed", so it
 * never reveals whether another user's record exists. Same texts as the site-wide 404
 * (errors.notFoundTitle / notFoundDescription / backToHomepage), so EN/AR/SO need no new keys;
 * direction (RTL for Arabic) comes from the page's own dir.
 */
export async function InlineNotFound({ locale }: { locale: Locale }) {
  const t = await getTranslations({ locale, namespace: "errors" });
  return (
    <section className="container-px mx-auto flex min-h-[50vh] items-center justify-center py-14" data-testid="inline-not-found">
      <div className="flex max-w-md flex-col items-center rounded-xl3 border border-ink/8 bg-white/80 px-8 py-10 text-center shadow-premium-lg dark:border-white/10 dark:bg-ink/70">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Compass size={28} aria-hidden="true" />
        </span>
        <h1 className="mt-5 font-display text-2xl font-semibold">{t("notFoundTitle")}</h1>
        <p className="mt-3 text-sm text-ink/60 dark:text-sand/60">{t("notFoundDescription")}</p>
        <PrimaryButton href={`/${locale}`} className="mt-7">
          {t("backToHomepage")}
        </PrimaryButton>
      </div>
    </section>
  );
}
