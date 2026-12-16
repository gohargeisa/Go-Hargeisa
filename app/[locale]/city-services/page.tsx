import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CITY_SERVICES_PUBLIC_ENABLED } from "@/lib/config/features";
import { getTranslations } from "next-intl/server";
import { Building2 } from "lucide-react";
import { PremiumPageHero } from "@/components/shared/premium-page-hero";
import { PremiumSectionHeading } from "@/components/shared/premium-section-heading";
import { EmptyState } from "@/components/shared/empty-state";
import { CityServicesPageClient } from "@/components/pages/city-services-page-client";
import { getCityServicesGroupedByCategory } from "@/lib/data/city-services";
import type { Locale } from "@/lib/i18n/config";
import { localeAlternates } from "@/lib/i18n/alternates";
import { safeJsonLd } from "@/lib/utils/json-ld";

export const revalidate = 3600;

/** Reuses the shared hero photo — same swap-in-place pattern as attractions-hero.tsx / about-hero.tsx. */
const CITY_SERVICES_HERO_IMAGE = "/images/hero-bg.webp";

export async function generateMetadata({
  params: { locale },
}: {
  params: { locale: string };
}): Promise<Metadata> {
  if (!CITY_SERVICES_PUBLIC_ENABLED) return {};
  return {
    title: "City Services — Hospitals, Mosques, Pharmacies & More",
    description: "Essential city services in Hargeisa: hospitals, mosques, pharmacies, schools, and more.",
    alternates: localeAlternates(locale as Locale, "/city-services"),
  };
}

export default async function CityServicesPage({
  params: { locale },
  searchParams,
}: {
  params: { locale: string };
  searchParams: { q?: string; category?: string };
}) {
  // City Services directory is shut down publicly (lib/config/features.ts; middleware.ts sets the 404 status).
  if (!CITY_SERVICES_PUBLIC_ENABLED) notFound();
  const t = await getTranslations({ locale, namespace: "cityServices" });
  const groups = await getCityServicesGroupedByCategory(locale);

  const allServices = groups.flatMap((g) => g.items);
  const jsonLd =
    allServices.length > 0
      ? {
          "@context": "https://schema.org",
          "@graph": groups.flatMap((g) =>
            g.items.map((s) => ({
              "@type": g.category.schemaOrgType ?? "LocalBusiness",
              name: s.name,
              description: s.description ?? undefined,
              image: s.image ?? undefined,
              telephone: s.phone ?? undefined,
              url: s.website ?? undefined,
              address: { "@type": "PostalAddress", addressLocality: "Hargeisa", addressCountry: "Somaliland" },
            }))
          ),
        }
      : null;

  return (
    <>
      {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />}

      <PremiumPageHero
        image={CITY_SERVICES_HERO_IMAGE}
        imageAlt="Panoramic view of Hargeisa"
        eyebrow={t("eyebrow")}
        title={t("pageTitle")}
        subtitle={t("pageSubtitle")}
        scrollHint={t("scrollHint")}
      />

      <section className="container-px mx-auto py-10 md:py-14">
        {allServices.length === 0 ? (
          <EmptyState icon={Building2} title={t("noServicesTitle")} description={t("noServicesDescription")} className="mt-4" />
        ) : (
          <>
            <PremiumSectionHeading title={t("sectionsTitle")} subtitle={t("sectionsSubtitle")} className="mb-10 md:mb-14" />
            <CityServicesPageClient groups={groups} locale={locale} initialQuery={searchParams.q} initialCategorySlug={searchParams.category} />
          </>
        )}
      </section>
    </>
  );
}
