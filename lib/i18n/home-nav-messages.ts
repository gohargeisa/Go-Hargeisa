/**
 * New labels for the unified homepage navigation (phase 1). Kept in this module instead of
 * messages/*.json (owner decision 2026-11-30) so this work stays independent of the hotel-booking
 * Commit 1, which also edits those files. Existing labels (home, services, restaurants, ...) keep
 * coming from messages/*.json as before.
 */
import type { Locale } from "@/lib/i18n/config";

const MESSAGES = {
  partners: { en: "Partners", ar: "الشركاء", so: "Shuraakada" },
  // Phase 2: homepage section chips + the combined restaurants & cafés section.
  all: { en: "All", ar: "الكل", so: "Dhammaan" },
  stay: { en: "Stay", ar: "الإقامة", so: "Hoyga" },
  offers: { en: "Offers", ar: "العروض", so: "Dallacaadaha" },
  sectionNavLabel: { en: "Browse the homepage", ar: "تصفّح أقسام الصفحة الرئيسية", so: "Ka dhex baadh qaybaha bogga hore" },
  eatEyebrow: { en: "Eat & Drink", ar: "طعام وقهوة", so: "Cunto & Cabbid" },
  eatTitle: { en: "Restaurants & Cafés", ar: "المطاعم والمقاهي", so: "Maqaayadaha & Kafateeriyada" },
  eatSubtitle: { en: "Where Hargeisa eats, sips and meets.", ar: "حيث تأكل هرجيسا وتحتسي قهوتها وتلتقي.", so: "Halka Hargeysa ku cunto, ku cabto, kuna kulanto." },
  // Phase 3: partner products.
  shopEyebrow: { en: "Shop", ar: "تسوّق", so: "Dukaamaysi" },
  shopTitle: { en: "Shop Our Partners", ar: "تسوّق من شركائنا", so: "Ka Iibso Shuraakadayada" },
  shopSubtitle: {
    en: "Products from Go Hargeisa's approved partners.",
    ar: "منتجات من شركاء Go Hargeisa المعتمدين.",
    so: "Alaab ka timid shuraakada la ansixiyay ee Go Hargeisa.",
  },
  viewAtPartner: { en: "View at {partner}", ar: "عرض لدى {partner}", so: "Ka eeg {partner}" },
  // Partners page (app/[locale]/partners).
  viewPartner: { en: "View Partner", ar: "عرض الشريك", so: "Eeg Shuraakada" },
  // Shop section: Flormar beauty block (restaurant dishes are not shown on the homepage).
  beautyTitle: { en: "The Beauty Edit", ar: "مختارات الجمال", so: "Xulashada Quruxda" },
  beautySubtitle: {
    en: "Original Flormar makeup and skincare, available in Hargeisa.",
    ar: "مكياج ومستحضرات عناية فلورمار الأصلية، متوفرة في هرجيسا.",
    so: "Qurxinta iyo daryeelka maqaarka ee Flormar ee asalka ah, oo laga heli karo Hargeysa.",
  },
  shopTheLook: { en: "Shop the look", ar: "تسوّق الإطلالة", so: "Iibso muuqaalka" },
  campaignTitle: { en: "The Flormar Hargeisa campaign", ar: "حملة فلورمار هرجيسا", so: "Ololaha Flormar Hargeisa" },
  exploreCollection: { en: "Explore the collection", ar: "اكتشف المجموعة", so: "Daawo ururinta" },
  shopNow: { en: "Shop Now", ar: "تسوّق الآن", so: "Hadda iibso" },
  shopAllAt: { en: "Shop all {partner}", ar: "تسوّق كل منتجات {partner}", so: "Ka iibso dhammaan {partner}" },
  photoCredit: { en: "Product photography: Flormar", ar: "تصوير المنتجات: فلورمار", so: "Sawirada alaabta: Flormar" },
  // Used while City Services is hidden from the public site (lib/config/features.ts) — same texts as
  // hero.searchPlaceholder / home.appPromoDescription, without "services".
  heroSearchPlaceholder: {
    en: "Search hotels, restaurants, places and more…",
    ar: "ابحث عن فنادق، مطاعم، أماكن والمزيد…",
    so: "Raadi hudheello, maqaayado, goobo iyo wax kale…",
  },
  appPromoDescription: {
    en: "Discover hotels, restaurants, cafes, attractions and more across Hargeisa — all in one place.",
    ar: "اكتشف الفنادق والمطاعم والمقاهي والمعالم والمزيد في هرجيسا — كل ذلك في مكان واحد.",
    so: "Soo ogow hoteellada, maqaayadaha, kafateeriyada, meelaha dalxiiska iyo wax ka badan — dhammaantood hal meel.",
  },
  // Draft hotels in the local preview: no detail page and no booking yet.
  hotelNotBookable: {
    en: "Listing in preparation — not open for booking yet",
    ar: "الصفحة قيد الإعداد — الحجز غير متاح بعد",
    so: "Bogga waa la diyaarinayaa — ballansashadu weli ma furna",
  },
} as const satisfies Record<string, Record<Locale, string>>;

export type HomeNavKey = keyof typeof MESSAGES;

export function homeNavText(key: HomeNavKey, locale: Locale): string {
  return MESSAGES[key][locale] ?? MESSAGES[key].en;
}

/** Homepage anchor of the "Our Partners" section (components/home/featured-partners-showcase.tsx). */
export const PARTNERS_SECTION_ID = "partners";

/** Homepage section anchors used by the sticky section chips (components/home/home-section-nav.tsx). */
export const HOME_SECTION_IDS = {
  offers: "offers",
  eat: "eat-drink",
  shop: "shop",
  stay: "stay",
  services: "services",
} as const;

/** Browser event the chips use to switch the restaurants/cafés tab (and the section reports back). */
export const EAT_TAB_EVENT = "gh:home-eat-tab";
export const EAT_TAB_CHANGED_EVENT = "gh:home-eat-tab-changed";
export type EatTab = "restaurants" | "cafes";
