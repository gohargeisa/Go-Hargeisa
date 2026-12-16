import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/lib/i18n/config";
import { localeAlternates } from "@/lib/i18n/alternates";
import { getHotels } from "@/lib/data/hotels";
import { ListingCard } from "@/components/shared/listing-card";
import { PageHero } from "@/components/shared/page-hero";
import { SearchWithin } from "@/components/shared/search-within";
import { HotelsPageClient } from "@/components/pages/hotels-page-client";
import { filterHotelsForPresentation } from "@/lib/config/features";

// Public content changes infrequently; revalidate hourly instead of
// rendering on every request (this page no longer reads cookies, so
// it's eligible for static generation + ISR).
export const revalidate = 3600;

export async function generateMetadata({
  params: { locale },
}: {
  params: { locale: Locale };
}): Promise<Metadata> {
  // English keeps its SEO title; /ar and /so reuse the page's own translated
  // label + heading so the browser tab is not left in English.
  let title = "Hotels in Hargeisa — Where to Stay";
  if (locale !== "en") {
    const tHero = await getTranslations({ locale: locale as Locale, namespace: "hero" });
    const tHome = await getTranslations({ locale: locale as Locale, namespace: "home" });
    title = `${tHero("hotelCardTitle")} — ${tHome("hotelsTitle")}`;
  }
  return {
    title,
    description:
      "Browse the best hotels in Hargeisa, Somaliland, from business-friendly 4-star hotels to boutique stays. Prices, amenities, maps and reviews.",
    alternates: localeAlternates(locale as Locale, "/hotels"),
  };
}

export default async function HotelsPage({
  params: { locale },
  searchParams,
}: {
  params: { locale: Locale };
  searchParams: { q?: string; minPrice?: string; maxPrice?: string; minRating?: string; sortBy?: string; amenities?: string };
}) {
  const t = await getTranslations("home");
  const tNav = await getTranslations("nav");
  const hotels = filterHotelsForPresentation(await getHotels({ q: searchParams.q }));

  return (
    <>
      <PageHero
        eyebrow={tNav("hotels")}
        title={t("hotelsTitle")}
        subtitle={t("hotelsSubtitle")}
        image="/images/heroes/hotels-hero.png"
      />

      <HotelsPageClient locale={locale} initialHotels={hotels} searchParams={searchParams} />
    </>
  );
}