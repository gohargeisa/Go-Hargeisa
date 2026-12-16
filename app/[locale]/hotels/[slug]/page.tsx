import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { Locale } from "@/lib/i18n/config";
import { localeAlternates } from "@/lib/i18n/alternates";
import { getPublicHotelBySlug, getAllHotelSlugs } from "@/lib/data/hotels";
import { isHotelSlugPublic } from "@/lib/config/features";
import { HotelDetailView } from "@/components/hotels/hotel-detail-view";

// Public content changes infrequently; revalidate hourly instead of
// rendering on every request (this page no longer reads cookies, so
// it's eligible for static generation + ISR).
export const revalidate = 3600;

export async function generateStaticParams() {
  const slugs = await getAllHotelSlugs();
  // Only pre-render hotels the public site may show (presentation allowlist,
  // minus permanently excluded hotels — lib/config/features.ts). Every other
  // hotel's page is a genuine 404 (middleware.ts).
  const visibleSlugs = slugs.filter((s) => isHotelSlugPublic(s));
  return visibleSlugs.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params: { locale, slug },
}: {
  params: { locale: Locale; slug: string };
}): Promise<Metadata> {
  // A hidden or excluded hotel is never read, so its name cannot reach the
  // 404 <title> / Open Graph tags (the data function also re-checks this).
  if (!isHotelSlugPublic(slug)) notFound();
  const hotel = await getPublicHotelBySlug(slug, locale);
  // notFound() here, not just in the page: metadata resolves before the
  // response headers are sent, so this gives a real 404 status instead of a
  // 200 "soft 404" streamed behind loading.tsx.
  if (!hotel) notFound();
  return {
    title: `${hotel.name} — Hotel in Hargeisa`,
    description: hotel.shortDescription,
    openGraph: { images: [hotel.coverImage] },
    alternates: localeAlternates(locale as Locale, `/hotels/${hotel.slug}`),
  };
}

export default async function HotelDetailPage({
  params: { locale, slug },
}: {
  params: { locale: Locale; slug: string };
}) {
  // Checked before any data read (middleware.ts already answers HTTP 404 for these).
  if (!isHotelSlugPublic(slug)) notFound();
  const hotel = await getPublicHotelBySlug(slug, locale);
  if (!hotel) notFound();

  return <HotelDetailView hotel={hotel} locale={locale} />;
}
