import { safeJsonLd } from "@/lib/utils/json-ld";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/lib/i18n/config";

import { getHotels } from "@/lib/data/hotels";
import { getRestaurantBySlug } from "@/lib/data/restaurants";
import { getCafeBySlug } from "@/lib/data/cafes";
import { HOMEPAGE_CAFE_SLUGS, HOMEPAGE_HAS_VISIBLE_HOTELS, HOMEPAGE_RESTAURANT_SLUGS, isHomepageHotel } from "@/lib/config/homepage-allowlist";
import { isHomepagePreviewEnabled, loadPreviewHotels, PREVIEW_PARTNERS } from "@/lib/data/homepage-preview-fixture";
import {
  RESTAURANTS_PUBLIC_ENABLED,
  CAFES_PUBLIC_ENABLED,
  CITY_SERVICES_PUBLIC_ENABLED,
  filterHotelsForPresentation,
} from "@/lib/config/features";

import { getLatestAnnouncement } from "@/lib/data/announcements";
import { getFeaturedOffersForHomepage } from "@/lib/data/offers";
import { getFeaturedPartnerShowcase } from "@/lib/data/featured-partner-showcase";
import { getCityServiceCategoryCounts } from "@/lib/data/city-services";
import { getVisibleCategoriesWithCounts } from "@/lib/data/categories";
import { getPartnerShopProducts, shopSectionsCount } from "@/lib/data/partner-shop-products";
import { PartnerProductsSection } from "@/components/home/partner-products-section";
import { homeNavText, HOME_SECTION_IDS, PARTNERS_SECTION_ID } from "@/lib/i18n/home-nav-messages";
import { getHomepageCardImage } from "@/lib/config/homepage-card-images";
import { Hero } from "@/components/home/hero";
import { HomeSectionNav, type HomeSectionChip } from "@/components/home/home-section-nav";
import { EatDrinkSection } from "@/components/home/eat-drink-section";
import { SplashScreenOverlay } from "@/components/shared/splash-overlay";
import { OfferCard } from "@/components/home/offer-card";
import { AnnouncementBanner } from "@/components/home/announcement-banner";
import { FeaturedPartnersShowcase } from "@/components/home/featured-partners-showcase";
import { AppPromotionSection } from "@/components/home/app-promotion-section";
import { ExploreHargeisaSection } from "@/components/home/explore-hargeisa-section";
import { NewsletterSection } from "@/components/home/newsletter-section";
import { Reveal } from "@/components/home/reveal";
import { ScrollRow } from "@/components/shared/scroll-row";
import { PremiumHotelCard } from "@/components/home/premium-hotel-card";
import { PremiumRestaurantCard } from "@/components/home/premium-restaurant-card";
import { PremiumCafeCard } from "@/components/home/premium-cafe-card";
import { ViewAllButton } from "@/components/home/view-all-button";

export const revalidate = 3600;

// Unified homepage (phase 2, 2026-12): each listing row shows at most this many cards (4 columns
// on desktop = two full rows, a horizontal scroll row on phones), then "View all" to the existing
// section page. Only fetched at this cap; the section pages still show everything.
const HOMEPAGE_PREVIEW_COUNT = 8;

/** Card inputs, shared by the real data path and the local preview. */
interface HotelCardData {
  key: string; href: string; image: string; name: string; address: string; rating: number; reviewCount: number;
  priceRange?: string; amenities: string[]; featured?: boolean; hotelId?: string; website?: string;
  /** Draft hotel (local preview only): the card shows this notice and has no links or booking. */
  draftNotice?: string;
}
interface RestaurantCardData {
  key: string; href: string; image: string; name: string; address: string; rating: number; reviewCount: number;
  priceRange?: string; cuisine: string[]; featured?: boolean; reservable?: boolean; restaurantId?: string; website?: string; phone?: string;
}

/** Centered eyebrow / title / subtitle used by every homepage section (unchanged visual style). */
function SectionHeading({ eyebrow, title, subtitle }: { eyebrow: string; title: string; subtitle?: string }) {
  return (
    <Reveal>
      <div className="mx-auto mb-8 max-w-2xl text-center md:mb-10">
        <span className="inline-flex items-center rounded-full bg-primary/10 px-3 py-1 text-xs font-bold uppercase tracking-[0.2em] text-primary-800">
          {eyebrow}
        </span>
        <h2 className="mt-3 text-balance font-display text-3xl font-extrabold tracking-tight md:text-4xl">{title}</h2>
        {subtitle && <p className="mt-2 text-ink/60 dark:text-sand/60">{subtitle}</p>}
      </div>
    </Reveal>
  );
}

export default async function HomePage({
  params: { locale },
}: {
  params: { locale: Locale };
}) {
  const t = await getTranslations("home");
  const tNav = await getTranslations("nav");

  const preview = isHomepagePreviewEnabled(); // local development preview only — see the fixture module
  const [hotelsRaw, restaurantsRaw, cafesRaw, announcement, featuredOffers, featuredPartners, cityServiceCategoryCounts, categories, partnerProducts] =
    await Promise.all([
      // The homepage lists only the seven selected hotels (lib/config/homepage-allowlist.ts), and only
      // when they are publicly visible, so fetch the published hotels and filter below. All seven are
      // currently hidden from the homepage (HOMEPAGE_HIDDEN_HOTEL_SLUGS), so nothing is fetched.
      preview || !HOMEPAGE_HAS_VISIBLE_HOTELS ? Promise.resolve([]) : getHotels(),
      // Restaurants / cafés: ONLY the approved partners, fetched by slug (published ones only).
      preview || !RESTAURANTS_PUBLIC_ENABLED ? Promise.resolve([]) : Promise.all(HOMEPAGE_RESTAURANT_SLUGS.map((s) => getRestaurantBySlug(s))),
      preview || !CAFES_PUBLIC_ENABLED ? Promise.resolve([]) : Promise.all(HOMEPAGE_CAFE_SLUGS.map((s) => getCafeBySlug(s, locale))),
      getLatestAnnouncement(),
      getFeaturedOffersForHomepage(),
      getFeaturedPartnerShowcase(locale),
      // City Services is hidden from the public site (lib/config/features.ts): its homepage section is
      // not rendered, so its category data is not fetched either.
      CITY_SERVICES_PUBLIC_ENABLED ? getCityServiceCategoryCounts() : Promise.resolve([] as Awaited<ReturnType<typeof getCityServiceCategoryCounts>>),
      CITY_SERVICES_PUBLIC_ENABLED ? getVisibleCategoriesWithCounts() : Promise.resolve([] as Awaited<ReturnType<typeof getVisibleCategoriesWithCounts>>),
      // Phase 3: real products of the approved partners only (none in mock mode).
      getPartnerShopProducts(locale),
    ]);
  // Hotels: the seven selected hotels only, minus the ones hidden from the homepage (owner decision
  // 2026-12-02: all seven hidden — UI only), and only when public (presentation mode + published).
  // They are drafts today, so production shows none and the "Stay" section and chip stay hidden.
  // The local preview shows them from the generated draft fixture instead (name + address only).
  // Drafts have no public detail page and take no bookings, so the preview card gets no detail link,
  // no external "Book Now" (the website is deliberately not passed), no price and no image.
  const hotels: HotelCardData[] = preview
    ? loadPreviewHotels(locale)
        .filter((h) => isHomepageHotel(h.slug)) // hidden hotels never show, in the preview either
        .map((h) => ({ key: h.slug, href: "", image: getHomepageCardImage("hotels", h.slug) ?? "", name: h.name, address: h.address, rating: 0, reviewCount: 0, amenities: [], featured: false, draftNotice: homeNavText("hotelNotBookable", locale) }))
    : filterHotelsForPresentation(hotelsRaw)
        .filter((h) => isHomepageHotel(h.slug))
        .slice(0, HOMEPAGE_PREVIEW_COUNT)
        .map((h) => ({ key: h.id, href: `/${locale}/hotels/${h.slug}`, image: getHomepageCardImage("hotels", h.slug) ?? h.coverImage, name: h.name, address: h.address, rating: h.rating, reviewCount: h.reviewCount, priceRange: h.priceRange, amenities: h.amenities, featured: h.featured, hotelId: h.id, website: h.website }));

  // Restaurants (approved partners only). The local preview uses verified facts only.
  const restaurants: RestaurantCardData[] = preview
    ? PREVIEW_PARTNERS.filter((p) => p.table === "restaurants").map((p) => ({ key: p.slug, href: `/${locale}/restaurants/${p.slug}`, image: getHomepageCardImage("restaurants", p.slug) ?? p.image, name: p.name, address: p.address, rating: 0, reviewCount: 0, priceRange: p.priceRange, cuisine: [], featured: false, reservable: p.reservable, phone: p.phone }))
    : restaurantsRaw.filter((r): r is NonNullable<typeof r> => !!r).map((r) => ({ key: r.id, href: `/${locale}/restaurants/${r.slug}`, image: getHomepageCardImage("restaurants", r.slug) ?? r.coverImage, name: r.name, address: r.address, rating: r.rating, reviewCount: r.reviewCount, priceRange: r.priceRange, cuisine: r.cuisine, featured: r.featured, reservable: r.reservable, restaurantId: r.id, website: r.website, phone: r.phone }));
  const cafes = cafesRaw.filter((c): c is NonNullable<typeof c> => !!c);

  // The homepage's "City Services" section shows every non-hotel/restaurant/
  // cafe category as its own premium card — both the literal city_services
  // sub-categories (Hospitals, Pharmacies, ...) and the separate
  // services-vertical categories (Real Estate, Apartments, ...). Both lists
  // are already fetched above with counts populated — no new query needed.
  const serviceVerticalCategories = categories.filter((c) => c.targetTable === "services");
  const cityServicesShowcaseCategories = [
    ...serviceVerticalCategories,
    ...cityServiceCategoryCounts.map(({ category, count }) => ({ ...category, businessCount: count })),
  ].sort((a, b) => a.sortOrder - b.sortOrder);

  // Section chips: only for sections that are actually on the page. "Shopping" points at the
  // partner-products section when it has products, otherwise at the partners section (Flormar).
  const partnerProductCount = shopSectionsCount(partnerProducts);
  const hasShoppingPartner = partnerProductCount > 0 || featuredPartners.some((p) => p.listingType === "city_service");
  const shoppingTarget = partnerProductCount > 0 ? HOME_SECTION_IDS.shop : PARTNERS_SECTION_ID;
  const chips: HomeSectionChip[] = [
    { key: "all", label: homeNavText("all", locale), targetId: null },
    ...(hotels.length > 0 ? [{ key: "stay", label: homeNavText("stay", locale), targetId: HOME_SECTION_IDS.stay }] : []),
    ...(restaurants.length > 0 ? [{ key: "restaurants", label: tNav("restaurants"), targetId: HOME_SECTION_IDS.eat, tab: "restaurants" as const }] : []),
    ...(cafes.length > 0 ? [{ key: "cafes", label: tNav("cafes"), targetId: HOME_SECTION_IDS.eat, tab: "cafes" as const }] : []),
    ...(hasShoppingPartner ? [{ key: "shopping", label: tNav("shopping"), targetId: shoppingTarget }] : []),
    ...(CITY_SERVICES_PUBLIC_ENABLED ? [{ key: "services", label: tNav("services"), targetId: HOME_SECTION_IDS.services }] : []),
    ...(featuredOffers.length > 0 ? [{ key: "offers", label: homeNavText("offers", locale), targetId: HOME_SECTION_IDS.offers }] : []),
  ];

  const restaurantCards = (
    <ScrollRow>
      {restaurants.map((r) => (
        <PremiumRestaurantCard
          key={r.key}
          href={r.href}
          image={r.image}
          name={r.name}
          address={r.address}
          rating={r.rating}
          reviewCount={r.reviewCount}
          priceRange={r.priceRange}
          cuisine={r.cuisine}
          featured={r.featured}
          reservable={r.reservable}
          restaurantId={r.restaurantId}
          locale={locale}
          compactLayout
          website={r.website}
          phone={r.phone}
        />
      ))}
    </ScrollRow>
  );

  const cafeCards = (
    <ScrollRow>
      {cafes.map((c) => (
        <PremiumCafeCard
          key={c.id}
          href={`/${locale}/cafes/${c.slug}`}
          image={c.coverImage}
          name={c.name}
          address={c.address}
          rating={c.rating}
          reviewCount={c.reviewCount}
          specialDrinks={c.specialDrinks}
          wifi={c.wifi}
          workingSpace={c.workingSpace}
          featured={c.featured}
          cafeId={c.id}
          locale={locale}
          compactLayout
          phone={c.phone}
        />
      ))}
    </ScrollRow>
  );

  return (
    <>
      <SplashScreenOverlay />

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd({
            "@context": "https://schema.org",
            "@type": "TouristDestination",
            name: "Go Hargeisa",
            description:
              "Go Hargeisa is a travel and city guide platform for Hargeisa, Somaliland. Discover hotels, restaurants, cafés, tourist attractions, shopping, local experiences and travel information. Users can securely sign in with Google to save favourites, write reviews and manage their travel profile.",
            url: `https://gohargeisa.com/${locale}`,
          }),
        }}
      />

      {announcement && <AnnouncementBanner announcement={announcement} />}

      <Hero locale={locale} />

      <HomeSectionNav chips={chips} ariaLabel={homeNavText("sectionNavLabel", locale)} />

      <FeaturedPartnersShowcase partners={featuredPartners} locale={locale} />

      {featuredOffers.length > 0 && (
        <section id={HOME_SECTION_IDS.offers} className="scroll-mt-36 bg-white py-16 dark:bg-white/[0.03] md:py-20">
          <div className="container-px mx-auto">
            <SectionHeading eyebrow={t("offersEyebrow")} title={t("offersTitle")} subtitle={t("offersSubtitleHome")} />
            <Reveal delay={0.1}>
              <ScrollRow>
                {featuredOffers.map((offer) => (
                  <OfferCard key={offer.id} offer={offer} locale={locale} />
                ))}
              </ScrollRow>
            </Reveal>
          </div>
        </section>
      )}

      {(restaurants.length > 0 || cafes.length > 0) && (
        <EatDrinkSection
          id={HOME_SECTION_IDS.eat}
          eyebrow={homeNavText("eatEyebrow", locale)}
          title={homeNavText("eatTitle", locale)}
          subtitle={homeNavText("eatSubtitle", locale)}
          restaurants={
            restaurants.length > 0
              ? { label: tNav("restaurants"), content: restaurantCards, viewAllHref: `/${locale}/restaurants`, viewAllLabel: t("viewAllRestaurantsButton") }
              : null
          }
          cafes={
            cafes.length > 0
              ? { label: tNav("cafes"), content: cafeCards, viewAllHref: `/${locale}/cafes`, viewAllLabel: t("viewAllCafesButton") }
              : null
          }
        />
      )}

      <PartnerProductsSection id={HOME_SECTION_IDS.shop} sections={partnerProducts} locale={locale} />

      {hotels.length > 0 && (
        <section id={HOME_SECTION_IDS.stay} className="scroll-mt-36 bg-white py-16 dark:bg-white/[0.03] md:py-20">
          <div className="container-px mx-auto">
            <SectionHeading eyebrow={t("hotelsEyebrow")} title={t("hotelsTitle")} subtitle={t("hotelsSubtitle")} />
            <Reveal delay={0.1}>
              <ScrollRow>
                {hotels.map((h) => (
                  <PremiumHotelCard
                    key={h.key}
                    href={h.href}
                    image={h.image}
                    name={h.name}
                    address={h.address}
                    rating={h.rating}
                    reviewCount={h.reviewCount}
                    priceRange={h.priceRange}
                    amenities={h.amenities}
                    featured={h.featured}
                    hotelId={h.hotelId}
                    locale={locale}
                    compactLayout
                    website={h.website}
                    draftNotice={h.draftNotice}
                  />
                ))}
              </ScrollRow>
            </Reveal>
            {/* Preview drafts: the hotels list page would show unrelated listings, so no "View all". */}
            {!preview && <ViewAllButton href={`/${locale}/hotels`} label={t("viewAllHotelsButton")} />}
          </div>
        </section>
      )}

      {/* City Services ("Around You") — hidden from the public site, see lib/config/features.ts. */}
      {CITY_SERVICES_PUBLIC_ENABLED && (
        <div id={HOME_SECTION_IDS.services} className="scroll-mt-36">
          <ExploreHargeisaSection locale={locale} categories={cityServicesShowcaseCategories} />
        </div>
      )}

      <AppPromotionSection locale={locale} />

      <NewsletterSection locale={locale} />
    </>
  );
}
