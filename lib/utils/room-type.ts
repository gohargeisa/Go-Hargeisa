import type { RoomType } from "@/types";

export const ROOM_TYPE_ORDER: RoomType[] = [
  "single",
  "standard",
  "double",
  "twin",
  "deluxe",
  "triple",
  "family",
  "junior_suite",
  "suite",
  "executive_suite",
  "presidential_suite",
];

// single/double/triple/junior_suite/suite/presidential_suite were added with
// migration 20261128000001 — their ar/so labels still need a native review.
export const ROOM_TYPE_LABELS: Record<RoomType, { en: string; ar: string; so: string }> = {
  standard: { en: "Standard Room", ar: "غرفة عادية", so: "Qol Caadi ah" },
  deluxe: { en: "Deluxe Room", ar: "غرفة ديلوكس", so: "Qol Deluxe ah" },
  twin: { en: "Twin Room", ar: "غرفة مزدوجة", so: "Qol Laba Sariiro leh" },
  family: { en: "Family Room", ar: "غرفة عائلية", so: "Qolka Qoyska" },
  executive_suite: { en: "Executive Suite", ar: "جناح تنفيذي", so: "Suite Sare" },
  single: { en: "Single Room", ar: "غرفة مفردة", so: "Qol Hal Qof" },
  double: { en: "Double Room", ar: "غرفة بسرير مزدوج", so: "Qol Sariir Weyn leh" },
  triple: { en: "Triple Room", ar: "غرفة ثلاثية", so: "Qol Saddex Qof" },
  junior_suite: { en: "Junior Suite", ar: "جناح صغير", so: "Suite Yar" },
  suite: { en: "Suite", ar: "جناح", so: "Suite" },
  presidential_suite: { en: "Presidential Suite", ar: "الجناح الرئاسي", so: "Suite Madaxtooyo" },
};

export function roomTypeLabel(type: RoomType | undefined, locale: string): string | undefined {
  if (!type) return undefined;
  const entry = ROOM_TYPE_LABELS[type];
  return (locale === "ar" && entry.ar) || (locale === "so" && entry.so) || entry.en;
}
