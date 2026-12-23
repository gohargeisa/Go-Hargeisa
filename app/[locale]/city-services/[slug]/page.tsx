import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Phone as PhoneIcon, Mail, Globe, Wrench, GraduationCap, Send, ShoppingBag, FileText, Sparkles } from "lucide-react";
import { WhatsAppIcon } from "@/components/shared/brand-icons";
import type { Locale } from "@/lib/i18n/config";
import { localeAlternates } from "@/lib/i18n/alternates";
import { getCityServiceBySlug, getAllCityServiceSlugs, getCityServicesGroupedByCategory } from "@/lib/data/city-services";
// Local development preview only (no database): see the fixture module for its gate.
import {
  getPreviewCategory,
  getPreviewCityService,
  getPreviewFlormarProducts,
  getPreviewFlormarViews,
} from "@/lib/data/flormar-local-preview-fixture";
import { getCategoryById } from "@/lib/data/categories";
import { getProductsForListing, deriveInitialProductsPage } from "@/lib/data/products";
import { getPublicOffersForListing } from "@/lib/data/offers";
import { ListingOffersSection } from "@/components/shared/listing-offers-section";
import { HijamaEducationSection } from "@/components/shared/hijama-education-section";
import { ProductsSection } from "@/components/shared/products-section";
import { getDoctorsForListing, getDepartmentsForListing } from "@/lib/data/doctors";
import { DoctorsSection } from "@/components/shared/doctors-section";
import { categoryDisplayName } from "@/lib/utils/category-href";
import { getMyReviewForListing } from "@/lib/data/reviews";
import { isListingFavorited } from "@/lib/data/favorites";
import { getNearbyListings } from "@/lib/data/nearby";
import { HotelHeaderTop } from "@/components/shared/hotel-header-top";
import { HotelGallerySlider } from "@/components/shared/hotel-gallery-slider";
import { HotelNavTabs, type HotelNavTab } from "@/components/shared/hotel-nav-tabs";
import { Breadcrumbs } from "@/components/shared/breadcrumbs";
import { BusinessPhotoGallery } from "@/components/shared/business-photo-gallery";
import { EmptyState } from "@/components/shared/empty-state";
import { ImageOnlyProductGrid } from "@/components/shared/image-only-product-grid";
import { getCuratedProductImages } from "@/lib/config/curated-product-images";
import { SERVICE_GALLERY_CATEGORIES } from "@/lib/utils/gallery-categories";
import { VideoGallery } from "@/components/shared/video-gallery";
import { AddToTripButton } from "@/components/shared/add-to-trip-button";
import { PartnerStatusSection } from "@/components/shared/partner/partner-status-section";
import { isMedicalAppointmentCategory } from "@/lib/utils/appointment-domain";
import { ClaimBusinessButton } from "@/components/shared/claim-business-button";
import { AmenitiesSection, hasAmenities } from "@/components/shared/amenities-section";
import { ServiceTagsSection, hasServiceTags } from "@/components/shared/service-tags-section";
import { SocialLinks } from "@/components/shared/social-links";
import { OpenStatusBadge } from "@/components/shared/open-status-badge";
import { formatDayRange, formatTime12h } from "@/lib/utils/opening-hours";
import { ReviewsSection } from "@/components/shared/reviews-section";
import { ReviewForm } from "@/components/shared/review-form";
import { ShareButton } from "@/components/shared/share-button";
import { FavoriteButton } from "@/components/shared/favorite-button";
import { NearbyListings } from "@/components/shared/nearby-listings";
import { CityServiceCard } from "@/components/shared/city-service-card";
import { SecondaryButton, PrimaryButton } from "@/components/shared/buttons";
import { resolveMapsUrl } from "@/lib/utils/google-maps";
import { LocationMapSection } from "@/components/shared/location-map-section";
import { toWhatsAppHref } from "@/lib/utils/whatsapp";
import { normalizeExternalUrl } from "@/lib/utils/normalize-url";
import { Reveal } from "@/components/home/reveal";
import { safeJsonLd } from "@/lib/utils/json-ld";
import { CityServiceTypedFieldsDisplay } from "@/components/shared/city-service-typed-fields-display";
import { getPrimaryActionGroup } from "@/lib/utils/business-primary-action";
import { getDocumentLabelGroup } from "@/lib/utils/business-document";
import { getPartnerTheme } from "@/lib/config/partner-themes";
import { PartnerThemeScope } from "@/components/shared/partner/partner-theme-scope";
import { PartnerHeroBanner } from "@/components/shared/partner/partner-hero-banner";
import { PinnacleStorefront } from "@/components/pinnacle/pinnacle-storefront";
import { MobileBookingBar } from "@/components/shared/mobile-booking-bar";
import { FlormarStorefront } from "@/components/flormar/flormar-storefront";
import { getPublicPartnerContact } from "@/lib/data/partner-contact";
import { computeFlormarBoundedViews } from "@/lib/utils/flormar-discovery";
import { getEnabledLoyaltyProgramForListing } from "@/lib/data/loyalty";
import { getPreviewEnabledLoyaltyProgram } from "@/lib/data/flormar-loyalty-preview-sample";
import { getCartBranchesForListing } from "@/lib/data/branches";
import { FLORMAR_BRANCHES } from "@/lib/config/flormar-branches";
import { programName as loyaltyProgramName } from "@/lib/loyalty/helpers";
import { LoyaltyEntryCard } from "@/components/loyalty/loyalty-entry-card";
import { PartnerPartnershipFooter } from "@/components/shared/partner/partner-partnership-footer";
import { EmaankooStorefront } from "@/components/emaankoo/emaankoo-storefront";
import { AlHikmaStorefront } from "@/components/al-hikma/al-hikma-storefront";
import { MamaBabyCareStorefront } from "@/components/mama-baby-care/mama-baby-care-storefront";
import type { CityService } from "@/types";
import { CITY_SERVICES_PUBLIC_ENABLED, isPublicCityServiceSlug } from "@/lib/config/features";

// Pinnacle Perfumes & Cosmetics only — a real, published listing whose page
// is transformed into a premium storefront (hero, brand story, categories,
// no-price product catalog with WhatsApp CTAs, featured brands) instead of
// the generic city-services layout below. Scoped by exact slug match; every
// other city_service listing (hundreds of them) renders this page exactly
// as before — see the early return in the component body.
const PINNACLE_SLUG = "pinnacle-perfumes-and-cosmatics";

// Flormar Hargeisa only — the same premium storefront already approved and
// live-reviewed at the private /preview/flormar route. This branch reuses
// the EXACT same FlormarStorefront component (source of truth for the
// approved design), so the day this listing's `status` flips from 'draft'
// to 'published' this route renders identically to the preview — no second
// storefront implementation to keep in sync. Until that flip, RLS keeps
// `city_services.status = 'draft'` invisible to this page's own PUBLIC,
// RLS-respecting `products`/service fetch (same as any other unpublished
// listing), so this branch is unreachable by the public today even though
// the code path exists. Scoped by exact slug match; every other
// city_service listing is unaffected.
const FLORMAR_SLUG = "flormar-hargeisa";

// Emaankoo Group only — a bespoke storefront like Pinnacle/Flormar (the
// generic template has no "Request an Order"/"Request an Event" concept).
// Deliberately renders WITHOUT PartnerThemeScope — see EmaankooStorefront's
// own header comment: the brief requires the partner's magenta to stay an
// accent only, never retinting the site's own primary/CTA colors the way
// Flormar/Pinnacle's themes do. Scoped by exact slug match; every
// other city_service listing is unaffected.
const EMAANKOO_SLUG = "emaankoo-group";
const AL_HIKMA_SLUG = "al-hikma-hijama-wellness-centre";

// Mama & Baby Care only — a premium retail storefront (hero, categories,
// no-price product catalog with WhatsApp CTAs, curated gallery), same
// pattern as Flormar/Pinnacle. Scoped by exact slug match; every other
// city_service listing is unaffected.
const MAMA_BABY_CARE_SLUG = "mama-baby-care";

export const revalidate = 3600;

/** Whether Hospital/Pharmacy's typed columns (see
 * 20260812000002_hospital_pharmacy_fields.sql) have at least one value set —
 * gates the "Details" tab the same way hasDetails does on the services
 * detail page. */
function hasTypedDetails(service: CityService, categorySlug: string): boolean {
  if (categorySlug === "hospital") {
    return [
      service.hospitalType, service.bedsCount, service.doctorsCount, service.nursesCount,
      service.departmentsCount, service.operatingRoomsCount, service.visitingHours,
      service.emergencyDepartment, service.icuAvailable, service.pharmacyOnsite,
      service.laboratoryOnsite, service.radiologyOnsite, service.ambulanceAvailable,
      service.maternityDepartment, service.pediatricDepartment,
    ].some((v) => v !== undefined && v !== false && v !== "");
  }
  if (categorySlug === "pharmacy") {
    return [
      service.pharmacyType, service.pharmacyEmergencyContact,
      service.pharmacyDeliveryAvailable, service.prescriptionRequired, service.homeDelivery,
    ].some((v) => v !== undefined && v !== false && v !== "");
  }
  if (categorySlug === "clinic") {
    const values: (string | number | boolean | undefined)[] = [
      service.clinicType, service.numberOfTreatmentRooms,
      service.insuranceAccepted?.length, service.languages?.length,
    ];
    return values.some((v) => v !== undefined && v !== false && v !== 0 && v !== "");
  }
  if (categorySlug === "school") {
    const values: (string | number | boolean | undefined)[] = [
      service.schoolType, service.curriculum, service.educationLevels?.length, service.ageRangeGrades,
      service.numberOfClassrooms, service.numberOfStudents, service.numberOfTeachers,
      service.languages?.length, service.admissionsOpen, service.educationFacilities?.length,
    ];
    return values.some((v) => v !== undefined && v !== false && v !== 0 && v !== "");
  }
  if (categorySlug === "university") {
    const values: (string | number | boolean | undefined)[] = [
      service.universityType, service.degreeLevels?.length, service.facultiesOffered?.length,
      service.numberOfBuildings, service.numberOfStudents, service.numberOfTeachers,
      service.languages?.length, service.admissionsOpen, service.educationFacilities?.length,
    ];
    return values.some((v) => v !== undefined && v !== false && v !== 0 && v !== "");
  }
  if (categorySlug === "beauty-salon") {
    const values: (string | number | boolean | undefined)[] = [service.salonType, service.staffCount, service.walkInsAccepted, service.homeServiceAvailable];
    return values.some((v) => v !== undefined && v !== false && v !== 0 && v !== "");
  }
  if (categorySlug === "men-barbershop") {
    const values: (string | number | boolean | undefined)[] = [service.shopType, service.staffCount, service.walkInsAccepted, service.homeServiceAvailable];
    return values.some((v) => v !== undefined && v !== false && v !== 0 && v !== "");
  }
  if (categorySlug === "perfume-shop" || categorySlug === "cosmetics-beauty") {
    const values: (string | number | boolean | undefined)[] = [service.storeType, service.brands?.length];
    return values.some((v) => v !== undefined && v !== false && v !== 0 && v !== "");
  }
  return false;
}

export async function generateStaticParams() {
  const slugs = await getAllCityServiceSlugs();
  // Only listings that may be shown publicly (approved partners while the directory is shut down).
  return slugs.filter((slug) => isPublicCityServiceSlug(slug)).map((slug) => ({ slug }));
}

export async function generateMetadata({
  params: { locale, slug },
}: {
  params: { locale: Locale; slug: string };
}): Promise<Metadata> {
  if (!isPublicCityServiceSlug(slug)) return {};
  const service = getPreviewCityService(slug, locale) ?? (await getCityServiceBySlug(slug, locale));
  if (!service) return {};
  if (service.slug === EMAANKOO_SLUG) {
    // Localized, and deliberately scoped to Emaankoo's GLOBAL SHOPPING &
    // LOGISTICS business only — no "Events" (that is a separate future page).
    // Title has NO "| Go Hargeisa" suffix: the root layout's
    // metadata.title.template already appends it (siteMetadata.titleTemplate).
    const te = await getTranslations({ locale, namespace: "emaankooStorefront" });
    return {
      title: te("metaTitle"),
      description: te("metaDescription"),
      keywords: [
        "Emaankoo", "Emaankoo Group", "global shopping Hargeisa", "international shopping Somaliland",
        "shipping Hargeisa", "logistics Somaliland", "product sourcing", "online shopping Somaliland",
        "SHEIN Hargeisa", "iHerb Somaliland", "noon Somaliland", "delivery Hargeisa", "Hargeisa", "Somaliland",
      ],
      openGraph: {
        title: te("metaTitle"),
        description: te("metaDescription"),
        images: service.logoUrl ? [service.logoUrl] : service.image ? [service.image] : undefined,
      },
      alternates: localeAlternates(locale, `/city-services/${service.slug}`),
    };
  }
  if (service.slug === PINNACLE_SLUG) {
    // Own SEO title/description — the generic "{name} — Hargeisa City
    // Services" fallback below doesn't carry any of the real search terms
    // customers actually use for this business (perfumes/cosmetics/beauty,
    // Hargeisa/Somaliland). Never claims "official"/"authorized distributor"
    // — only that the real, verified catalog (see PinnacleStorefront's own
    // header comment) is listed and orderable through Go Hargeisa.
    return {
      title: "Pinnacle Perfumes & Cosmetics | Luxury Perfumes & Beauty in Hargeisa, Somaliland",
      description:
        "Shop authentic designer and niche perfumes, fragrances, and beauty products at Pinnacle Perfumes & Cosmetics in Hargeisa, Somaliland — Dior, Tom Ford, Yves Saint Laurent, Giorgio Armani, and more, orderable through Go Hargeisa.",
      openGraph: service.image ? { images: [service.image] } : undefined,
      alternates: localeAlternates(locale, `/city-services/${service.slug}`),
    };
  }
  if (service.slug === FLORMAR_SLUG) {
    // Own title/description rather than falling through to the generic
    // "{name} — Hargeisa City Services" + service.description below — the
    // DB row's own description field still reads "private catalog preview
    // pending partner confirmation" from before this listing was published,
    // and neither string reflects the premium storefront this slug actually
    // renders. Never asserts an official Flormar-corporate relationship —
    // "listed on Go Hargeisa", not "Flormar's official/authorized partner".
    // Title deliberately does NOT end in "| Go Hargeisa" — the root layout's
    // own metadata.title.template ("%s | Go Hargeisa", messages/*.json's
    // common.titleTemplate) already appends that suffix to every page title,
    // so including it here doubled it to "...| Go Hargeisa | Go Hargeisa" in
    // production (confirmed via curl against the live page).
    // /ar and /so: the storefront's own translated hero title + eyebrow.
    const tFlormar = locale === "en" ? null : await getTranslations({ locale, namespace: "flormarPreview" });
    return {
      title: tFlormar ? `${tFlormar("heroTitle")} | ${tFlormar("heroEyebrow")}` : "Flormar Hargeisa | Beauty & Cosmetics",
      description: "Flormar cosmetics and skincare in Hargeisa, Somaliland — browse the collection and order through Go Hargeisa.",
      openGraph: service.image ? { images: [service.image] } : undefined,
      alternates: localeAlternates(locale, `/city-services/${service.slug}`),
    };
  }
  if (service.slug === AL_HIKMA_SLUG) {
    // Own title/description + the brand logo as the OG image — the generic
    // "{name} — Hargeisa City Services" fallback carries none of the search
    // terms customers use (hijama / cupping / wellness / Hargeisa) and this
    // listing has no `service.image`. Same pattern as Flormar/Pinnacle
    // above; no "| Go Hargeisa" suffix (the root layout appends it).
    return {
      title: "Al-Hikma Hijama & Wellness Centre | Hijama & Cupping Therapy in Hargeisa, Somaliland",
      description:
        "Sunnah Hijama (wet and dry cupping) and massage therapy at Al-Hikma Hijama & Wellness Centre in Hargeisa, Somaliland. Book an appointment or contact the clinic through Go Hargeisa.",
      openGraph: { images: ["/images/partners/al-hikma/logo.png"] },
      alternates: localeAlternates(locale, `/city-services/${service.slug}`),
    };
  }
  if (service.slug === MAMA_BABY_CARE_SLUG) {
    // Own title/description — the generic fallback below carries none of the
    // real search terms customers use (kids clothing, baby essentials,
    // Hargeisa) and this listing's own `service.image` is a duplicate of its
    // logo, not real storefront photography. Same pattern as Flormar/
    // Al-Hikma; no "| Go Hargeisa" suffix (the root layout appends it).
    return {
      title: "Mama & Baby Care | Kids Clothing & Baby Essentials in Hargeisa, Somaliland",
      description:
        "Shop kids clothing, baby essentials, shoes and accessories at Mama & Baby Care in Hargeisa, Somaliland — browse the collection and contact the shop on WhatsApp through Go Hargeisa.",
      openGraph: { images: ["/images/partners/mama-baby-care/kids-clothing/mint-seashell-print-dress.jpg"] },
      alternates: localeAlternates(locale, `/city-services/${service.slug}`),
    };
  }
  return {
    title: `${service.name} — Hargeisa City Services`,
    description: service.description ?? undefined,
    openGraph: service.image ? { images: [service.image] } : undefined,
    alternates: localeAlternates(locale, `/city-services/${service.slug}`),
  };
}

export default async function CityServiceDetailPage({
  params: { locale, slug },
}: {
  params: { locale: Locale; slug: string };
}) {
  // City Services directory shut down publicly: only approved partners (Flormar) keep their page.
  // middleware.ts sets the HTTP 404 status; this renders the not-found page. Nothing is deleted.
  if (!isPublicCityServiceSlug(slug)) notFound();
  const service = getPreviewCityService(slug, locale) ?? (await getCityServiceBySlug(slug, locale));
  if (!service) notFound();

  // None of these 11 depend on each other (category only depends on
  // `service`, already resolved above) — they were previously 11 separate
  // sequential awaits, each one blocking the next before the render could
  // even reach the (already-parallel) Promise.all below. Batching them
  // removes 10 round-trips' worth of unnecessary serialized latency from
  // every single page load.
  const [category, t, tNav, td, th, tw, tl, tn, tp, ta, thj] = await Promise.all([
    getPreviewCategory(service.categoryId) ?? getCategoryById(service.categoryId),
    getTranslations("common"),
    getTranslations("nav"),
    getTranslations("detail"),
    getTranslations("hotelDetail"),
    getTranslations("weekdays"),
    getTranslations("listings"),
    getTranslations("nearby"),
    getTranslations("products"),
    getTranslations("appointments"),
    getTranslations("hijamaEducation"),
  ]);
  if (!category) notFound();

  const featureEligible = category.supportsNewFeatures;
  const galleryEligible = category.supportsGallery;
  const categoryLabel = categoryDisplayName(category, locale);
  const productsEligible = category.supportsProducts;
  const appointmentsEligible = category.supportsAppointments;
  // "dental-clinic" was the old standalone category slug before Dental was
  // folded into Clinics as one clinicType value — real dental listings today
  // are category.slug === "clinic" with clinicType === "dental".
  const isDental = category.slug === "dental-clinic" || (category.slug === "clinic" && service.clinicType === "dental");
  // Every Hijama clinic (clinic_type = 'hijama') gets the shared Hijama
  // education + "in the Sunnah" + Women's-Hijama-coming-soon sections —
  // category-driven, not a per-partner branch.
  const isHijamaClinic = category.slug === "clinic" && service.clinicType === "hijama";
  // A Hijama practitioner is not a "doctor" and clients are not "patients" —
  // opt Hijama clinics out of the medical vocabulary so the CTA reads
  // "Book an Appointment" (spec) rather than "Book a Doctor".
  const isMedical = isMedicalAppointmentCategory(category.slug) && !isHijamaClinic;
  const primaryActionGroup = getPrimaryActionGroup(category.slug, productsEligible);
  const documentLabelGroup = getDocumentLabelGroup({ listingType: "city_service", categorySlug: category.slug });
  const documentLabelKey = `document_${documentLabelGroup}` as const;

  const [myReview, isFavorited, nearbyPlaces, allGroups, products, doctors, departments, offers] = await Promise.all([
    featureEligible ? getMyReviewForListing("city_service", service.id) : Promise.resolve(null),
    featureEligible ? isListingFavorited("city_service", service.id) : Promise.resolve(false),
    getNearbyListings({ lat: service.coords.lat, lng: service.coords.lng, excludeType: "city_service", excludeId: service.id }),
    getCityServicesGroupedByCategory(locale),
    productsEligible ? (getPreviewFlormarProducts(service.id, locale) ?? getProductsForListing(service.id)) : Promise.resolve([]),
    appointmentsEligible ? getDoctorsForListing(service.id) : Promise.resolve([]),
    appointmentsEligible ? getDepartmentsForListing(service.id) : Promise.resolve([]),
    getPublicOffersForListing("city_service", service.id),
  ]);
  const moreInCategory = (allGroups.find((g) => g.category.id === service.categoryId)?.items ?? [])
    .filter((s) => s.id !== service.id)
    .slice(0, 4);
  // Image-only bridge for real photos that don't (yet) have their own
  // verified name/price — see lib/config/curated-product-images.ts. Renders
  // alongside any real `products` rows (not only when there are none), so a
  // partner can have some real product cards and some "photo, ask on
  // WhatsApp" entries at once. `null` for every listing without a curated
  // entry, so this changes nothing for any city_service other than the ones
  // explicitly configured there.
  const curatedProductImages = getCuratedProductImages("city_service", service.slug);
  // First page only, for the generic ProductsSection branch below — the
  // bespoke partner storefronts (Pinnacle/Flormar/Emaankoo/Al-Hikma/Mama &
  // Baby Care) still read `products` directly, unaffected. See
  // deriveInitialProductsPage's own doc comment.
  const { initialProducts, initialTotal, facets } = deriveInitialProductsPage(products, 48);

  const showTypedDetails = hasTypedDetails(service, category.slug);
  const hasStructuredHours = !!service.openingHoursStructured && service.openingHoursStructured.length > 0;
  const hasHoursInfo = featureEligible && (hasStructuredHours || service.is24Hours || service.temporarilyClosed || service.permanentlyClosed);
  const serviceWhatsappHref = service.whatsapp ? toWhatsAppHref(service.whatsapp, `Hi, I'd like to know more about ${service.name}.`) : undefined;
  const serviceWebsiteHref = service.website ? normalizeExternalUrl(service.website) : undefined;

  // Category-aware primary action, mutually exclusive with the doctor/staff
  // appointment button above it — see lib/utils/business-primary-action.ts.
  // "product_order" scrolls to the universal cart/Products section (see
  // product_orders table) once the listing actually has products; otherwise
  // (and for every other non-appointment category) it falls back to the same
  // real contact channels already computed above, just wrapped in a
  // category-appropriate label (Book Service / Inquire Now / Request
  // Booking / Contact Us) instead of a second flat Call/WhatsApp row.
  const showDoctorPrimary = appointmentsEligible && doctors.length > 0;
  const showOrderPrimary = !showDoctorPrimary && primaryActionGroup === "product_order" && products.length > 0;
  const showCatalogSecondary = productsEligible && products.length > 0;
  const genericPrimaryAction = serviceWhatsappHref
    ? { href: serviceWhatsappHref, external: true }
    : service.phone
      ? { href: `tel:${service.phone}`, external: false }
      : serviceWebsiteHref
        ? { href: serviceWebsiteHref, external: true }
        : undefined;
  const showGenericPrimary = !showDoctorPrimary && !showOrderPrimary && !!genericPrimaryAction;
  const genericGroup = primaryActionGroup === "product_order" ? "contact" : primaryActionGroup;

  const navTabs: HotelNavTab[] = [
    { id: "overview", label: td("overview") },
    ...(offers.length > 0 ? [{ id: "offers", label: td("offersTabLabel") }] : []),
    ...(productsEligible ? [{ id: "products", label: tp("title") }] : []),
    ...(showTypedDetails ? [{ id: "details", label: td("details") }] : []),
    ...(appointmentsEligible && doctors.length > 0 ? [{ id: "doctors", label: ta(isMedical ? "doctorsTitle" : "staffLabel") }] : []),
    ...(isHijamaClinic ? [{ id: "hijama-education", label: thj("navTab") }] : []),
    ...(galleryEligible && service.gallery.length > 0 ? [{ id: "gallery", label: t("gallery") }] : []),
    ...(featureEligible && service.videos && service.videos.length > 0 ? [{ id: "videos", label: td("videoGallery") }] : []),
    ...(hasHoursInfo ? [{ id: "hours", label: td("openingHoursByDay") }] : []),
    ...(hasServiceTags(service.serviceTags) ? [{ id: "services-offered", label: t("servicesOffered") }] : []),
    ...(featureEligible && hasAmenities(service.amenitiesV2) ? [{ id: "amenities", label: t("amenities") }] : []),
    { id: "location", label: td("location") },
    ...(featureEligible ? [{ id: "reviews", label: t("reviews") }] : []),
  ];

  const googleMapsHref = resolveMapsUrl(service.coords, service.mapsUrl);
  // Everything partner-specific (colors, optional hero image) lives in
  // lib/config/partner-themes.ts — this page stays generic for every other
  // city service (getPartnerTheme returns null for the hundreds of
  // unthemed listings, rendering this page exactly as before).
  const partnerTheme = getPartnerTheme("city_service", service.slug);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: service.name,
    // Same stale-description reasoning as generateMetadata above — the raw
    // DB field predates this listing's publication for every other
    // city_service too, so it's still the right general-case source, just
    // not for Flormar specifically.
    description: service.slug === FLORMAR_SLUG ? "Flormar cosmetics and skincare in Hargeisa, Somaliland." : (service.description ?? undefined),
    image: service.image ?? undefined,
    telephone: service.phone ?? undefined,
    ...(featureEligible && service.reviewCount > 0
      ? { aggregateRating: { "@type": "AggregateRating", ratingValue: service.rating, reviewCount: service.reviewCount } }
      : {}),
    // Emaankoo Group's verified address, kept as the exact English string in
    // structured data too (never translated/transliterated). Decomposed only
    // into the parts the given address string actually contains — nothing
    // (e.g. an addressRegion) is invented.
    ...(service.slug === EMAANKOO_SLUG
      ? {
          email: service.email ?? undefined,
          areaServed: "Somaliland",
          address: {
            "@type": "PostalAddress",
            streetAddress: "Alloore Mall, Star Area",
            addressLocality: "Hargeisa",
            addressCountry: "Somaliland",
          },
        }
      : {}),
  };

  if (service.slug === PINNACLE_SLUG && partnerTheme) {
    return (
      <PartnerThemeScope theme={partnerTheme}>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
        <Breadcrumbs
          items={[
            ...(CITY_SERVICES_PUBLIC_ENABLED ? [{ label: tNav("cityServices"), href: `/${locale}/city-services` }] : []),
            { label: service.name, href: `/${locale}/city-services/${service.slug}` },
          ]}
        />
        <PinnacleStorefront
          theme={partnerTheme}
          service={service}
          initialProducts={initialProducts}
          productsTotal={initialTotal}
          productFacets={facets}
          locale={locale}
        />
        <PartnerStatusSection
          isPartner={service.isPartner}
          logoUrl={partnerTheme.partnerLogo}
          businessName={service.name}
          locale={locale}
        />
        <MobileBookingBar
          listingType="city_service"
          listingId={service.id}
          name={service.name}
          phone={service.phone ?? undefined}
          whatsappFallback={service.whatsapp ?? undefined}
          locale={locale}
          initiallyFavorited={isFavorited}
        />
      </PartnerThemeScope>
    );
  }

  if (service.slug === FLORMAR_SLUG && partnerTheme) {
    // Loyalty entry — rendered only when Flormar's program is enabled (it is;
    // every other partner returns null here). Public client, no per-user
    // read, so this stays cacheable with the rest of the page.
    // Local preview only: the sample program (same rows as the activation migration) so the Rewards
    // pill renders where the published page renders it; null in every deployed environment.
    const loyaltyProgram = getPreviewEnabledLoyaltyProgram(service.id) ?? (await getEnabledLoyaltyProgramForListing("city_service", service.id));
    // Every whole-catalog-derived view FlormarStorefront needs, computed
    // here from the SAME full `products` fetch above — no second Supabase
    // query. See computeFlormarBoundedViews' own doc comment for why this
    // is what actually fixes the page's measured ~1.2MB payload.
    const flormarViews = getPreviewFlormarViews(service.id, locale) ?? computeFlormarBoundedViews(products, locale);
    // Checkout "Choose Your Store": the business's branches (status, pickup/
    // delivery, per-branch availability). Before the branches migration is
    // applied this returns the original static city list unchanged.
    const cartBranches = await getCartBranchesForListing("city_service", service.id, FLORMAR_BRANCHES);
    // Contact Us dialog: this partner's saved public contact profile (universal partner
    // contact system); null → the storefront derives it from this row's own columns.
    const contactProfile = await getPublicPartnerContact("city_service", service.id);
    return (
      <PartnerThemeScope theme={partnerTheme}>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
        <FlormarStorefront
          theme={partnerTheme}
          service={service}
          locale={locale}
          featuredProducts={flormarViews.featuredProducts}
          discoverPicksProducts={flormarViews.discoverPicksProducts}
          categoryImageByGroup={flormarViews.categoryImageByGroup}
          availableGenders={flormarViews.availableGenders}
          campaignProductsByCampaignId={flormarViews.campaignProductsByCampaignId}
          initialDiscoveryProducts={flormarViews.initialDiscoveryProducts}
          discoveryTotal={flormarViews.discoveryTotal}
          branches={cartBranches}
          contactProfile={contactProfile ?? undefined}
          loyaltySlot={
            loyaltyProgram ? (
              <LoyaltyEntryCard
              locale={locale}
                href={`/${locale}/rewards/${service.slug}`}
                partnerName={service.name}
                programName={loyaltyProgramName(loyaltyProgram, locale)}
                mode="promo"
                size="compact"
                partnerLogo={partnerTheme.partnerLogoLight ?? partnerTheme.partnerLogo}
                accentColor={partnerTheme.accentStrong}
              />
            ) : null
          }
        />
        <PartnerPartnershipFooter theme={partnerTheme} locale={locale} />
        {/* Extra mobile-only clearance above MobileBookingBar's own in-flow
            spacer — reported on a real mobile screenshot as the fixed bar
            sitting too close to the footer's own content. Purely additive
            (the bar's own component/spacer/design are untouched); scoped to
            this one route's Flormar branch only. */}
        <div aria-hidden="true" className="h-6 lg:hidden" />
        <MobileBookingBar
          listingType="city_service"
          listingId={service.id}
          name={service.name}
          phone={service.phone ?? undefined}
          whatsappFallback={service.whatsapp ?? undefined}
          locale={locale}
          initiallyFavorited={isFavorited}
        />
      </PartnerThemeScope>
    );
  }

  if (service.slug === EMAANKOO_SLUG && partnerTheme) {
    return (
      <>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
        <Breadcrumbs
          items={[
            ...(CITY_SERVICES_PUBLIC_ENABLED ? [{ label: tNav("cityServices"), href: `/${locale}/city-services` }] : []),
            { label: service.name, href: `/${locale}/city-services/${service.slug}` },
          ]}
        />
        <EmaankooStorefront theme={partnerTheme} service={service} locale={locale} />
        <MobileBookingBar
          listingType="city_service"
          listingId={service.id}
          name={service.name}
          phone={service.phone ?? undefined}
          whatsappFallback={service.whatsapp ?? undefined}
          locale={locale}
          initiallyFavorited={isFavorited}
        />
      </>
    );
  }

  if (service.slug === AL_HIKMA_SLUG && partnerTheme) {
    // Al-Hikma Hijama & Wellness Centre — a premium, single-listing storefront
    // (deep-emerald PartnerThemeScope retint, like Flormar/Pinnacle): full-bleed
    // image hero + sticky section tabs + a 2-column body with the shared action
    // sidebar, composed from the existing shared pieces (DoctorsSection, the
    // category-driven HijamaEducationSection, LocationMapSection, ReviewsSection /
    // ReviewForm, AddToTrip/Share/Favorite/Claim). Imagery falls back to licensed
    // illustrative stock (lib/config/al-hikma-media.ts) until the clinic uploads
    // its own gallery. Scoped by exact slug; every other clinic keeps the
    // generic page below, education section included.
    return (
      <PartnerThemeScope theme={partnerTheme}>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
        <Breadcrumbs
          items={[
            ...(CITY_SERVICES_PUBLIC_ENABLED ? [{ label: tNav("cityServices"), href: `/${locale}/city-services` }] : []),
            { label: service.name, href: `/${locale}/city-services/${service.slug}` },
          ]}
        />
        <AlHikmaStorefront
          theme={partnerTheme}
          service={service}
          locale={locale}
          categoryLabel={categoryLabel}
          doctors={doctors}
          offers={offers}
          myReview={myReview}
          isFavorited={isFavorited}
        />
        <PartnerPartnershipFooter theme={partnerTheme} locale={locale} />
        <MobileBookingBar
          listingType="city_service"
          listingId={service.id}
          name={service.name}
          phone={service.phone ?? undefined}
          whatsappFallback={service.whatsapp ?? undefined}
          locale={locale}
          initiallyFavorited={isFavorited}
        />
      </PartnerThemeScope>
    );
  }

  if (service.slug === MAMA_BABY_CARE_SLUG && partnerTheme) {
    return (
      <PartnerThemeScope theme={partnerTheme}>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
        <Breadcrumbs
          items={[
            ...(CITY_SERVICES_PUBLIC_ENABLED ? [{ label: tNav("cityServices"), href: `/${locale}/city-services` }] : []),
            { label: service.name, href: `/${locale}/city-services/${service.slug}` },
          ]}
        />
        <MamaBabyCareStorefront
          theme={partnerTheme}
          service={service}
          locale={locale}
          products={products}
          myReview={myReview}
        />
        <PartnerPartnershipFooter theme={partnerTheme} locale={locale} />
        <MobileBookingBar
          listingType="city_service"
          listingId={service.id}
          name={service.name}
          phone={service.phone ?? undefined}
          whatsappFallback={service.whatsapp ?? undefined}
          locale={locale}
          initiallyFavorited={isFavorited}
        />
      </PartnerThemeScope>
    );
  }

  return (
    <PartnerThemeScope theme={partnerTheme}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />

      <Breadcrumbs
        items={[
          ...(CITY_SERVICES_PUBLIC_ENABLED ? [{ label: tNav("cityServices"), href: `/${locale}/city-services` }] : []),
          { label: service.name, href: `/${locale}/city-services/${service.slug}` },
        ]}
      />

      {partnerTheme?.heroImage && <PartnerHeroBanner theme={partnerTheme} alt={service.name} locale={locale} />}

      <HotelHeaderTop
        logo={service.logoUrl}
        name={service.name}
        rating={service.rating}
        reviewCount={service.reviewCount}
        categoryLabel={categoryLabel}
        showRating={featureEligible}
        locale={locale}
        isPartner={service.isPartner}
        fallbackIcon={category.icon}
        fallbackColor={category.color}
        logoFit="contain"
      />

      {showDoctorPrimary || showOrderPrimary || showGenericPrimary || showCatalogSecondary || service.phone || serviceWhatsappHref || service.email || serviceWebsiteHref ? (
        <Reveal delay={0.05}>
          <div className="container-px mx-auto mt-6 flex flex-wrap items-center justify-center gap-3">
            {showDoctorPrimary && (
              <PrimaryButton href={`/${locale}/city-services/${service.slug}/book`} size="sm">
                {isMedical ? (isDental ? ta("bookADentist") : ta("bookADoctor")) : ta("bookAppointmentButton")}
              </PrimaryButton>
            )}
            {showOrderPrimary && (
              <PrimaryButton href="#products" size="sm">
                <ShoppingBag size={15} aria-hidden="true" />
                {t("viewProducts")}
              </PrimaryButton>
            )}
            {!showOrderPrimary && showCatalogSecondary && (
              <SecondaryButton href="#products" size="sm">
                <ShoppingBag size={15} aria-hidden="true" />
                {t("viewProducts")}
              </SecondaryButton>
            )}
            {showGenericPrimary && genericPrimaryAction && (
              <PrimaryButton href={genericPrimaryAction.href} external={genericPrimaryAction.external} size="sm">
                {genericGroup === "car_service" ? (
                  <Wrench size={15} aria-hidden="true" />
                ) : genericGroup === "education" ? (
                  <GraduationCap size={15} aria-hidden="true" />
                ) : genericGroup === "travel" ? (
                  <Send size={15} aria-hidden="true" />
                ) : (
                  <WhatsAppIcon size={15} aria-hidden="true" />
                )}
                {genericGroup === "car_service"
                  ? t("bookService")
                  : genericGroup === "education"
                    ? t("inquireNow")
                    : genericGroup === "travel"
                      ? t("requestBooking")
                      : t("contactUs")}
              </PrimaryButton>
            )}
            {service.phone && (
              <SecondaryButton href={`tel:${service.phone}`} size="sm">
                <PhoneIcon size={15} aria-hidden="true" />
                {th("call")}
              </SecondaryButton>
            )}
            {serviceWhatsappHref && (
              <SecondaryButton href={serviceWhatsappHref} external size="sm">
                <WhatsAppIcon size={15} aria-hidden="true" />
                {th("whatsapp")}
              </SecondaryButton>
            )}
            {serviceWebsiteHref && (
              <SecondaryButton href={serviceWebsiteHref} external size="sm">
                <Globe size={15} aria-hidden="true" />
                {th("website")}
              </SecondaryButton>
            )}
            {service.email && (
              <SecondaryButton href={`mailto:${service.email}`} size="sm">
                <Mail size={15} aria-hidden="true" />
                {th("email")}
              </SecondaryButton>
            )}
            {service.documentUrl && (
              <SecondaryButton href={service.documentUrl} external size="sm">
                <FileText size={15} aria-hidden="true" />
                {t(documentLabelKey)}
              </SecondaryButton>
            )}
          </div>
        </Reveal>
      ) : null}

      {featureEligible && (
        <SocialLinks
          instagram={service.socialInstagram}
          facebook={service.socialFacebook}
          tiktok={service.socialTiktok}
          snapchat={service.socialSnapchat}
          x={service.socialX}
          youtube={service.socialYoutube}
          telegram={service.socialTelegram}
          labels={{
            instagram: td("followInstagram"),
            facebook: td("followFacebook"),
            tiktok: td("followTiktok"),
            snapchat: td("followSnapchat"),
            x: td("followX"),
            youtube: td("followYoutube"),
            telegram: td("followTelegram"),
          }}
          className="container-px mx-auto mt-3 justify-center"
        />
      )}

      {service.isPartner && (
        <Reveal delay={0.08}>
          <div className="container-px mx-auto mt-5 flex flex-col items-center gap-1 text-center">
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-primary-700 dark:text-primary-300">
              <Sparkles size={14} aria-hidden="true" />
              {td("featuredOnGoHargeisa")}
            </span>
            <p className="max-w-md text-xs text-ink/55 dark:text-sand/55">{td("featuredOnGoHargeisaBody")}</p>
          </div>
        </Reveal>
      )}

      {/* SHOP — the main offering for any products-eligible city_service
          category (retail/flowers/perfume/cosmetics etc., not just Mama
          Baby Care), promoted above the generic gallery/tabs so the actual
          products are the star. Renders nothing for every category without
          products (hospitals, schools, mosques...) — same `productsEligible`
          gate as before, just moved up and given real visual weight. */}
      {productsEligible && (
        <Reveal>
          <section
            id="products"
            aria-labelledby="products-heading"
            className="scroll-mt-36 border-t border-ink/8 bg-white py-14 dark:border-white/10 dark:bg-white/[0.03] sm:py-20"
          >
            <div className="container-px mx-auto">
              <div className="mx-auto mb-8 max-w-2xl text-center">
                <span className="mb-2 block text-xs font-bold uppercase tracking-[0.14em] text-primary">{tp("shopEyebrow")}</span>
                <h2 id="products-heading" className="font-display text-2xl font-semibold sm:text-3xl">
                  {tp("shopSectionTitle", { store: service.name })}
                </h2>
              </div>
              {products.length > 0 || curatedProductImages ? (
                <div>
                  {products.length > 0 && (
                    <ProductsSection
                      initialProducts={initialProducts}
                      initialTotal={initialTotal}
                      facets={facets}
                      storeName={service.name}
                      business={{
                        listingType: "city_service",
                        listingId: service.id,
                        businessName: service.name,
                        deliveryEnabled: true,
                        addons: service.flowerAddons ?? [],
                        whatsapp: service.whatsapp ?? undefined,
                      }}
                      locale={locale}
                    />
                  )}
                  {/* Real photos with no verified name/price of their own —
                      shown alongside (not instead of) any real product rows
                      above, never re-showing a photo already promoted to a
                      real product card (see curated-product-images.ts). */}
                  {curatedProductImages && (
                    <div className={products.length > 0 ? "mt-10 border-t border-ink/8 pt-10 dark:border-white/10" : undefined}>
                      {products.length > 0 && (
                        <p className="mb-4 text-center text-sm font-semibold text-ink/60 dark:text-sand/60">{tp("morePhotosTitle", { store: service.name })}</p>
                      )}
                      <ImageOnlyProductGrid images={curatedProductImages} alt={service.name} />
                      {serviceWhatsappHref && (
                        <div className="mt-6 flex flex-col items-center gap-2.5 text-center">
                          <p className="max-w-md text-sm text-ink/60 dark:text-sand/60">{tp("shopComingSoonBody", { store: service.name })}</p>
                          <a
                            href={serviceWhatsappHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-2 rounded-full bg-[#25D366] px-5 py-2.5 text-sm font-bold text-white transition-all duration-300 ease-premium hover:-translate-y-0.5 hover:bg-[#1FB855] active:scale-95"
                          >
                            <WhatsAppIcon size={16} aria-hidden="true" />
                            {th("whatsapp")}
                          </a>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <EmptyState
                  icon={ShoppingBag}
                  title={tp("shopComingSoonTitle")}
                  description={tp("shopComingSoonBody", { store: service.name })}
                  action={
                    serviceWhatsappHref ? (
                      <a
                        href={serviceWhatsappHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 rounded-full bg-[#25D366] px-5 py-2.5 text-sm font-bold text-white transition-all duration-300 ease-premium hover:-translate-y-0.5 hover:bg-[#1FB855] active:scale-95"
                      >
                        <WhatsAppIcon size={16} aria-hidden="true" />
                        {th("whatsapp")}
                      </a>
                    ) : undefined
                  }
                />
              )}
            </div>
          </section>
        </Reveal>
      )}

      {service.image && (
        <HotelGallerySlider
          cover={service.image}
          images={galleryEligible ? service.gallery : []}
          alt={service.name}
          productOriented={productsEligible}
        />
      )}

      <div className="mt-8">
        <HotelNavTabs tabs={navTabs} />
      </div>

      <div className="container-px mx-auto grid gap-10 py-10 lg:grid-cols-3 lg:gap-12">
        <div className="min-w-0 lg:col-span-2 space-y-14">
          {service.description && (
            <Reveal>
              <section id="overview" aria-labelledby="overview-heading" className="scroll-mt-36">
                <h2 id="overview-heading" className="mb-5 font-display text-2xl font-semibold">
                  {td("overview")}
                </h2>
                <p dir="auto" className="leading-relaxed text-ink/75 dark:text-sand/75">{service.description}</p>
              </section>
            </Reveal>
          )}

          {offers.length > 0 && (
            <Reveal>
              <ListingOffersSection
                offers={offers}
                title={td("offersTabLabel")}
                couponLabel={td("offerCouponCodeLabel")}
                validUntilLabel={(date) => td("offerValidUntil", { date })}
                saveLabel={(amount) => td("offerSave", { amount })}
                percentOffLabel={(pct) => td("offerPercentOff", { pct })}
              />
            </Reveal>
          )}

          {showTypedDetails && (
            <Reveal>
              <section id="details" aria-labelledby="details-heading" className="scroll-mt-36">
                <h2 id="details-heading" className="mb-5 font-display text-2xl font-semibold">
                  {td("details")}
                </h2>
                <CityServiceTypedFieldsDisplay service={service} categorySlug={category.slug} locale={locale} />
              </section>
            </Reveal>
          )}

          {appointmentsEligible && doctors.length > 0 && (
            <Reveal>
              <section id="doctors" aria-labelledby="doctors-heading" className="scroll-mt-36">
                <h2 id="doctors-heading" className="mb-5 font-display text-2xl font-semibold">
                  {ta(isMedical ? "doctorsTitle" : "staffLabel")}
                </h2>
                <DoctorsSection
                  doctors={doctors}
                  departments={departments}
                  locale={locale}
                  bookHref={(doctorId) => `/${locale}/city-services/${service.slug}/book?doctor=${doctorId}`}
                  bookLabel={ta("bookAppointment")}
                  isMedical={isMedical}
                />
              </section>
            </Reveal>
          )}

          {isHijamaClinic && <HijamaEducationSection locale={locale} />}

          {galleryEligible && service.gallery.length > 0 && (
            <Reveal>
              <section id="gallery" aria-labelledby="photo-gallery-heading" className="scroll-mt-36">
                <h2 id="photo-gallery-heading" className="mb-5 font-display text-2xl font-semibold">
                  {th("photoGallery")}
                </h2>
                <BusinessPhotoGallery
                  images={service.gallery}
                  alt={service.name}
                  categories={SERVICE_GALLERY_CATEGORIES}
                  whatsappHref={
                    service.whatsapp ? toWhatsAppHref(service.whatsapp, td("chatAboutGalleryMessage", { name: service.name })) : undefined
                  }
                  whatsappPromptText={td("chatAboutGallery", { name: service.name })}
                  whatsappButtonLabel={th("whatsapp")}
                />
              </section>
            </Reveal>
          )}

          {featureEligible && service.videos && service.videos.length > 0 && (
            <Reveal>
              <section id="videos" aria-labelledby="video-gallery-heading" className="scroll-mt-36">
                <h2 id="video-gallery-heading" className="mb-5 font-display text-2xl font-semibold">
                  {td("videoGallery")}
                </h2>
                <VideoGallery videos={service.videos} />
              </section>
            </Reveal>
          )}

          {hasHoursInfo && (
            <Reveal>
              <section id="hours" aria-labelledby="hours-heading" className="scroll-mt-36">
                <div className="mb-5 flex flex-wrap items-center gap-3">
                  <h2 id="hours-heading" className="font-display text-2xl font-semibold">
                    🕒 {td("openingHoursByDay")}
                  </h2>
                  <OpenStatusBadge
                    groups={service.openingHoursStructured ?? []}
                    is24Hours={service.is24Hours}
                    temporarilyClosed={service.temporarilyClosed}
                    permanentlyClosed={service.permanentlyClosed}
                  />
                </div>
                {hasStructuredHours ? (
                  <div className="divide-y divide-ink/8 overflow-hidden rounded-xl2 border border-ink/8 dark:divide-white/10 dark:border-white/10">
                    {service.openingHoursStructured!.map((group, i) => (
                      <div key={i} className="flex flex-col gap-1 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:p-5">
                        <span className="min-w-0 break-words text-sm font-semibold">{formatDayRange(group.days, tw)}</span>
                        <span className="shrink-0 text-sm text-ink/70 dark:text-sand/70">
                          {formatTime12h(group.open)} – {formatTime12h(group.close)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : service.openingHours ? (
                  <p className="text-sm text-ink/70 dark:text-sand/70">{service.openingHours}</p>
                ) : null}
              </section>
            </Reveal>
          )}

          {hasServiceTags(service.serviceTags) && (
            <Reveal>
              <section id="services-offered" aria-labelledby="services-offered-heading" className="scroll-mt-36">
                <h2 id="services-offered-heading" className="mb-5 font-display text-2xl font-semibold">
                  {t("servicesOffered")}
                </h2>
                <ServiceTagsSection tags={service.serviceTags} />
              </section>
            </Reveal>
          )}

          {featureEligible && hasAmenities(service.amenitiesV2) && (
            <Reveal>
              <section id="amenities" aria-labelledby="amenities-heading" className="scroll-mt-36">
                <h2 id="amenities-heading" className="mb-5 font-display text-2xl font-semibold">
                  {t("amenities")}
                </h2>
                <AmenitiesSection amenities={service.amenitiesV2} />
              </section>
            </Reveal>
          )}

          {/* city_services has no address column; every listing is in
              Hargeisa, so show that rather than the category name. The map
              itself still only renders with verified coordinates (the
              Hargeisa-centre fallback is filtered inside LocationMapSection). */}
          <LocationMapSection locale={locale} address={td("locality")} coords={service.coords} mapsHref={googleMapsHref} name={service.name} />

          {featureEligible && (
            <Reveal>
              <section id="reviews" aria-labelledby="reviews-heading" className="scroll-mt-36">
                <h2 id="reviews-heading" className="mb-5 font-display text-2xl font-semibold">
                  {t("reviews")}
                </h2>
                <ReviewsSection
                  rating={service.rating}
                  reviewCount={service.reviewCount}
                  reviews={service.reviews}
                  locale={locale}
                  pathToRevalidate={`/${locale}/city-services/${service.slug}`}
                />
                <div className="mt-6">
                  <ReviewForm
                    key={myReview?.id ?? "new"}
                    listingType="city_service"
                    listingId={service.id}
                    locale={locale}
                    pathToRevalidate={`/${locale}/city-services/${service.slug}`}
                    allowPhotos
                    existingReview={myReview}
                  />
                </div>
              </section>
            </Reveal>
          )}
        </div>

        <aside className="h-fit space-y-3 rounded-xl3 border border-ink/8 p-6 shadow-card dark:border-white/10 lg:sticky lg:top-24">
          <AddToTripButton locale={locale} listingType="city_service" listingId={service.id} />
          <ShareButton title={service.name} />
          {featureEligible && (
            <FavoriteButton
              listingType="city_service"
              listingId={service.id}
              locale={locale}
              initiallyFavorited={isFavorited}
              count={service.favoriteCount}
              showSpinner={false}
              size={15}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-ink/15 py-3 text-sm font-semibold text-ink transition-colors hover:border-primary hover:text-primary dark:border-white/20 dark:text-white"
              addLabel={tl("addToFavorites", { name: service.name })}
              removeLabel={tl("removeFromFavorites", { name: service.name })}
            />
          )}
          <ClaimBusinessButton
            listingType="city_service"
            listingId={service.id}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-ink/15 py-3 text-sm font-semibold text-ink transition-colors hover:border-primary hover:text-primary dark:border-white/20 dark:text-white"
          />
        </aside>
      </div>

      {nearbyPlaces.length > 0 && (
        <section className="border-t border-ink/8 bg-white py-14 dark:border-white/10 dark:bg-white/[0.03] sm:py-20">
          <div className="container-px mx-auto">
            <Reveal>
              <h2 className="mb-6 font-display text-2xl font-semibold sm:text-3xl">{tn("nearbyPlaces")}</h2>
            </Reveal>
            <Reveal delay={0.1}>
              <NearbyListings listings={nearbyPlaces} locale={locale} distanceLabel={(km) => tn("distanceAway", { km })} />
            </Reveal>
          </div>
        </section>
      )}

      {moreInCategory.length > 0 && (
        <section className="border-t border-ink/8 bg-white py-14 dark:border-white/10 dark:bg-white/[0.03] sm:py-20">
          <div className="container-px mx-auto">
            <Reveal>
              <h2 className="mb-6 font-display text-2xl font-semibold sm:text-3xl">{categoryLabel}</h2>
            </Reveal>
            <Reveal delay={0.1}>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {moreInCategory.map((s) => (
                  <CityServiceCard key={s.id} service={s} category={category} locale={locale} />
                ))}
              </div>
            </Reveal>
          </div>
        </section>
      )}

      <PartnerStatusSection
        isPartner={service.isPartner}
        // A themed partner whose listing row has no logo_url yet (e.g.
        // Al-Hikma) still has its official logo in the theme config — use
        // that so the "Go Hargeisa × {partner}" lockup isn't a placeholder.
        logoUrl={service.logoUrl || partnerTheme?.partnerLogo || null}
        businessName={service.name}
        locale={locale}
      />
    </PartnerThemeScope>
  );
}
