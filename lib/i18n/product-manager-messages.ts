/**
 * Labels for the product-list tools in components/business/products-manager.tsx (search, filters,
 * quick price/availability/visibility edits, shade toggles) and the local preview of it. Kept in a
 * module like lib/i18n/home-nav-messages.ts so this work doesn't edit messages/*.json.
 * Arabic and Somali wording should get a native-speaker review before release.
 */
import type { Locale } from "@/lib/i18n/config";

const MESSAGES = {
  search: { en: "Search products", ar: "ابحث عن المنتجات", so: "Raadi alaabta" },
  allCategories: { en: "All categories", ar: "كل الفئات", so: "Dhammaan qaybaha" },
  noCategory: { en: "No category", ar: "بدون فئة", so: "Qayb la'aan" },
  statusAll: { en: "All statuses", ar: "كل الحالات", so: "Dhammaan xaaladaha" },
  statusAvailable: { en: "Available", ar: "متوفر", so: "Diyaar" },
  statusUnavailable: { en: "Unavailable", ar: "غير متوفر", so: "Ma diyaarsana" },
  statusHidden: { en: "Hidden", ar: "مخفي", so: "Qarsoon" },
  statusVisible: { en: "Visible", ar: "ظاهر", so: "Muuqda" },
  showing: { en: "Showing {shown} of {total}", ar: "عرض {shown} من {total}", so: "Waxaa la muujinayaa {shown} ee {total}" },
  showMore: { en: "Show more", ar: "عرض المزيد", so: "Muuji wax dheeraad ah" },
  noMatches: { en: "No products match these filters.", ar: "لا توجد منتجات تطابق هذه الفلاتر.", so: "Ma jiraan alaab ku habboon shaandhooyinkan." },
  price: { en: "Retail price", ar: "سعر البيع", so: "Qiimaha tafaariiqda" },
  priceNotSet: { en: "Not set", ar: "غير محدد", so: "Lama dejin" },
  savePrice: { en: "Save price", ar: "حفظ السعر", so: "Kaydi qiimaha" },
  contentOnly: {
    en: "You can edit names, descriptions, the main image and featured status. Prices, availability and stock are managed by the central supervisor.",
    ar: "يمكنك تعديل الأسماء والأوصاف والصورة الرئيسية وحالة التمييز. يدير المشرف المركزي الأسعار والتوفر والمخزون.",
    so: "Waxaad wax ka beddeli kartaa magacyada, sharraxaadda, sawirka ugu weyn iyo xaaladda la soo bandhigay. Qiimayaasha, helitaanka iyo kaydka waxaa maamula kormeeraha guud.",
  },
  pricesCentral: {
    en: "Prices are shared by every branch and set only by the central supervisor or the platform owner.",
    ar: "الأسعار موحّدة لجميع الفروع، ويحددها المشرف المركزي أو مالك المنصة فقط.",
    so: "Qiimayaashu waa isku mid laamaha oo dhan, waxaana dejin kara kormeeraha guud ama milkiilaha madasha oo keliya.",
  },
  saved: { en: "Saved", ar: "تم الحفظ", so: "Waa la kaydiyay" },
  available: { en: "Available", ar: "متوفر", so: "Diyaar" },
  visible: { en: "Visible", ar: "ظاهر", so: "Muuqda" },
  shades: { en: "Shades ({count})", ar: "الدرجات ({count})", so: "Midabada ({count})" },
  shadesAvailable: { en: "{available} of {count} shades available", ar: "{available} من {count} درجات متوفرة", so: "{available} ka mid ah {count} midab ayaa diyaar ah" },
  shadeAvailable: { en: "Shade available", ar: "الدرجة متوفرة", so: "Midabku waa diyaar" },
  imagesNote: {
    en: "Photos are shown exactly as stored — they are not re-matched here.",
    ar: "تُعرض الصور كما هي محفوظة — لا تتم إعادة مطابقتها هنا.",
    so: "Sawirada waxaa loo muujiyaa sida ay u kaydsan yihiin — halkan dib looma isku waafajiyo.",
  },
  previewBanner: {
    en: "Local preview — changes are saved to a local file on this computer only, never to the database.",
    ar: "معاينة محلية — تُحفظ التغييرات في ملف محلي على هذا الجهاز فقط، وليس في قاعدة البيانات.",
    so: "Muuqaal maxalli ah — isbeddelada waxaa lagu kaydiyaa fayl maxalli ah oo kombiyuutarkan kaliya ku jira, weligoodna kaydka xogta.",
  },
} as const;

export type ProductManagerKey = keyof typeof MESSAGES;

export function productManagerText(key: ProductManagerKey, locale: string, vars?: Record<string, string | number>): string {
  const entry = MESSAGES[key] as Record<Locale, string>;
  let s = entry[locale as Locale] ?? entry.en;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
  return s;
}
