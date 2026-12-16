/**
 * LOCAL DEVELOPMENT PREVIEW ONLY — clearly labelled SAMPLE data for viewing the existing Flormar
 * loyalty screens (card, QR, membership number, points, tier, rewards, history) without a database.
 *
 * - Program / tiers / rewards / offers mirror EXACTLY what migration
 *   20260908000002_loyalty_flormar_activation.sql configures (no rule is new or changed here; those
 *   values still await the owner's approval).
 * - The member, membership number, QR value, points and transactions are invented SAMPLES. They are
 *   not real customers or real purchases, and the page says so.
 *
 * Gate: development, preview flag on, not on Vercel, Supabase NOT configured.
 */
import { isHomepagePreviewEnabled } from "@/lib/data/homepage-preview-fixture";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { FLORMAR_PREVIEW_SERVICE_ID } from "@/lib/data/flormar-local-preview-fixture";
import type { LoyaltyContext, LoyaltyOffer, LoyaltyProgram, LoyaltyReward, LoyaltyTier, LoyaltyTransaction } from "@/lib/loyalty/types";

export function isLoyaltyPreviewEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return isHomepagePreviewEnabled(env) && !isSupabaseConfigured();
}

const PROGRAM_ID = "sample-program";
const MEMBER_ID = "sample-member";
/** Sample QR value: an all-zero UUID that no real member can ever have. */
export const SAMPLE_MEMBER_UID = "00000000-0000-4000-8000-000000000000";
export const SAMPLE_MEMBERSHIP_NUMBER = "FLO-000000";

const tier = (key: string, name: string, nameAr: string, nameSo: string, minPoints: number, maxPoints: number | null, multiplier: number, sortOrder: number, color: string, benefits: LoyaltyTier["benefits"]): LoyaltyTier => ({
  id: `sample-tier-${key}`, programId: PROGRAM_ID, key, name, nameAr, nameSo, minPoints, maxPoints, benefits, multiplier, color, sortOrder, active: true,
});

// Values from migration 20260908000002 (section 2).
const TIERS: LoyaltyTier[] = [
  tier("member", "Member", "عضو", "Xubin", 0, 499, 1.0, 0, "#B98EA7", [
    { en: "Earn 1 point per $1 spent", ar: "اكسبي نقطة واحدة لكل دولار", so: "Ku hel 1 dhibic $1 kasta" },
    { en: "Birthday surprise", ar: "مفاجأة عيد الميلاد", so: "Hadiyad dhalasho" },
  ]),
  tier("silver", "Silver", "فضي", "Silfar", 500, 1499, 1.25, 1, "#9CA3AF", [
    { en: "Earn 1.25 points per $1", ar: "اكسبي 1.25 نقطة لكل دولار", so: "Ku hel 1.25 dhibic $1 kasta" },
    { en: "Early access to sales", ar: "وصول مبكر للتخفيضات", so: "Helitaan hore ee iibka" },
  ]),
  tier("gold", "Gold", "ذهبي", "Dahab", 1500, 3999, 1.5, 2, "#D4AF37", [
    { en: "Earn 1.5 points per $1", ar: "اكسبي 1.5 نقطة لكل دولار", so: "Ku hel 1.5 dhibic $1 kasta" },
    { en: "Free gift with every order", ar: "هدية مجانية مع كل طلب", so: "Hadiyad bilaash ah dalab kasta" },
    { en: "Exclusive Gold rewards", ar: "مكافآت ذهبية حصرية", so: "Abaalmarino Dahabi gaar ah" },
  ]),
  tier("platinum", "Platinum", "بلاتيني", "Balaatin", 4000, null, 2.0, 3, "#5B6472", [
    { en: "Earn 2 points per $1", ar: "اكسبي نقطتين لكل دولار", so: "Ku hel 2 dhibic $1 kasta" },
    { en: "VIP events & previews", ar: "فعاليات ومعاينات حصرية", so: "Munaasabado VIP iyo horudhac" },
    { en: "Personal beauty advisor", ar: "مستشارة تجميل شخصية", so: "Lataliye quruxda gaar ah" },
  ]),
];

const reward = (i: number, r: Partial<LoyaltyReward> & Pick<LoyaltyReward, "name" | "rewardType" | "pointsRequired">): LoyaltyReward => ({
  id: `sample-reward-${i}`, programId: PROGRAM_ID, nameAr: null, nameSo: null, description: null, descriptionAr: null, descriptionSo: null, imageUrl: null,
  discountValue: null, freeProductText: null, freeProductAr: null, freeProductSo: null, terms: null, termsAr: null, termsSo: null, active: true,
  startDate: null, endDate: null, redemptionLimit: null, perMemberLimit: 1, minTierId: null, sortOrder: i, ...r,
});

// Values from migration 20260908000002 (section 3).
const REWARDS: LoyaltyReward[] = [
  reward(0, { name: "$5 Off Your Purchase", nameAr: "خصم 5 دولار", nameSo: "Dhimis $5", description: "Redeem points for $5 off any in-store Flormar purchase.", descriptionAr: "استبدلي نقاطك بخصم 5 دولار على أي عملية شراء من متجر فلورمار.", descriptionSo: "Ku beddel dhibcahaaga $5 dhimis iibsi kasta oo dukaanka Flormar ah.", rewardType: "discount_amount", pointsRequired: 500, discountValue: 5, perMemberLimit: 5 }),
  reward(1, { name: "15% Off Any Order", nameAr: "خصم 15% على أي طلب", nameSo: "Dhimis 15% Dalab kasta", description: "Take 15% off your next Flormar order.", descriptionAr: "احصلي على خصم 15% على طلبك التالي من فلورمار.", descriptionSo: "Ku hel dhimis 15% dalabkaaga xiga ee Flormar.", rewardType: "discount_percent", pointsRequired: 800, discountValue: 15, perMemberLimit: 3 }),
  reward(2, { name: "Free Lip Product", nameAr: "منتج شفاه مجاني", nameSo: "Alaab Bushimo Bilaash ah", description: "Choose any Flormar lipstick or lip gloss, on us.", descriptionAr: "اختاري أي أحمر شفاه أو ملمع شفاه من فلورمار، على حسابنا.", descriptionSo: "Dooro bushimo-midab ama bushimo-dhalaalis Flormar kasta, annaga ayaa bixinayna.", rewardType: "free_product", pointsRequired: 1200, freeProductText: "Any Flormar lipstick or lip gloss (up to $12 value)", freeProductAr: "أي أحمر شفاه أو ملمع شفاه من فلورمار (بقيمة تصل إلى 12 دولار)", freeProductSo: "Bushimo-midab ama bushimo-dhalaalis Flormar kasta (qiimo ilaa $12)", perMemberLimit: 2, minTierId: "sample-tier-silver" }),
  reward(3, { name: "Free Full-Size Mascara", nameAr: "ماسكارا مجانية بالحجم الكامل", nameSo: "Maskaro Bilaash ah oo Cabbir Buuxa", description: "A full-size Flormar mascara of your choice.", descriptionAr: "ماسكارا فلورمار بالحجم الكامل من اختيارك.", descriptionSo: "Maskaro Flormar ah oo cabbir buuxa oo aad dooratay.", rewardType: "free_product", pointsRequired: 2000, freeProductText: "Any full-size Flormar mascara", freeProductAr: "أي ماسكارا فلورمار بالحجم الكامل", freeProductSo: "Maskaro Flormar ah oo cabbir buuxa", perMemberLimit: 2, minTierId: "sample-tier-gold" }),
  reward(4, { name: "$20 Off Your Purchase", nameAr: "خصم 20 دولار", nameSo: "Dhimis $20", description: "Redeem points for $20 off any in-store Flormar purchase.", descriptionAr: "استبدلي نقاطك بخصم 20 دولار على أي عملية شراء من متجر فلورمار.", descriptionSo: "Ku beddel dhibcahaaga $20 dhimis iibsi kasta oo dukaanka Flormar ah.", rewardType: "discount_amount", pointsRequired: 2500, discountValue: 20, perMemberLimit: 3, minTierId: "sample-tier-gold" }),
];

const offer = (i: number, title: string, titleAr: string, titleSo: string, description: string, descriptionAr: string, descriptionSo: string, badge: string): LoyaltyOffer => ({
  id: `sample-offer-${i}`, programId: PROGRAM_ID, title, titleAr, titleSo, description, descriptionAr, descriptionSo, imageUrl: null,
  badgeText: badge, badgeTextAr: null, badgeTextSo: null, active: true, startDate: null, endDate: null, sortOrder: i,
});

// Values from migration 20260908000002 (section 4) — display-only offers; NOT implemented as rules.
const OFFERS: LoyaltyOffer[] = [
  offer(0, "Double Points Weekend", "نهاية أسبوع النقاط المضاعفة", "Todobaadka Dhibcaha Labalaaban", "Earn 2x points on all purchases this weekend.", "اكسبي ضعف النقاط على جميع المشتريات في نهاية هذا الأسبوع.", "Ku hel dhibco laba-jibbaaran iibsiga oo dhan dhammaadka usbuucaan.", "2X"),
  offer(1, "20% Off New Collection", "خصم 20% على المجموعة الجديدة", "Dhimis 20% Uruurinta Cusub", "Members save 20% on the latest Flormar collection.", "يوفّر الأعضاء 20% على أحدث مجموعة من فلورمار.", "Xubnuhu waxay ku badbaadiyaan 20% uruurinta Flormar ee ugu dambaysay.", "-20%"),
  offer(2, "Birthday Month Bonus", "مكافأة شهر الميلاد", "Abaalmarinta Bisha Dhalashada", "Get 250 bonus points during your birthday month.", "احصلي على 250 نقطة إضافية خلال شهر ميلادك.", "Ku hel 250 dhibic dheeraad ah inta lagu jiro bisha dhalashadaada.", "+250"),
];

// SAMPLE history, consistent with the configured rule (1 point per $1 × tier multiplier):
// welcome bonus 100 → purchase $420 (Member ×1) → purchase $576 (Silver ×1.25 = 720) → redeemed $5 off (−500).
const tx = (i: number, type: LoyaltyTransaction["type"], points: number, balanceAfter: number, description: string, daysAgo: number): LoyaltyTransaction => ({
  id: `sample-tx-${i}`, programId: PROGRAM_ID, memberId: MEMBER_ID, type, points, balanceAfter, referenceType: null, referenceId: null, description,
  createdAt: new Date(Date.UTC(2026, 11, 1) - daysAgo * 86_400_000).toISOString(),
});
const TRANSACTIONS: LoyaltyTransaction[] = [
  tx(3, "REDEMPTION", -500, 740, "SAMPLE — $5 Off Your Purchase", 2),
  tx(2, "PURCHASE_EARN", 720, 1240, "SAMPLE — in-store purchase $576.00", 9),
  tx(1, "PURCHASE_EARN", 420, 520, "SAMPLE — in-store purchase $420.00", 30),
  tx(0, "WELCOME_BONUS", 100, 100, "SAMPLE — welcome bonus", 31),
];

/**
 * Local stand-in for getEnabledLoyaltyProgramForListing() on the public Flormar page, so the local
 * preview shows the existing Rewards pill exactly where the published page shows it. Same contract
 * as the real lookup: the program when it is enabled, otherwise null (the pill is then not rendered).
 * Only for the local Flormar preview listing; `GO_HARGEISA_PREVIEW_LOYALTY_ENABLED=false` previews the
 * disabled state. Returns null everywhere else, so production keeps using the database.
 */
export function getPreviewEnabledLoyaltyProgram(listingId: string, env: NodeJS.ProcessEnv = process.env): LoyaltyProgram | null {
  if (!isLoyaltyPreviewEnabled(env) || listingId !== FLORMAR_PREVIEW_SERVICE_ID) return null;
  const program: LoyaltyProgram = { ...buildSampleLoyaltyContext().program, listingId, enabled: env.GO_HARGEISA_PREVIEW_LOYALTY_ENABLED !== "false" };
  return program.enabled ? program : null;
}

export function buildSampleLoyaltyContext(): LoyaltyContext {
  return {
    program: {
      id: PROGRAM_ID, listingType: "city_service", listingId: "sample-listing",
      name: "Flormar Rewards", nameAr: "مكافآت فلورمار", nameSo: "Abaalmarinta Flormar",
      description: "Earn points on every Flormar purchase and unlock exclusive beauty rewards.",
      descriptionAr: "اكسبي نقاطًا مع كل عملية شراء من فلورمار واحصلي على مكافآت تجميل حصرية.",
      descriptionSo: "Ku hel dhibco iibsi kasta oo Flormar ah, kana faa'iidayso abaalmarino gaar ah.",
      enabled: true, pointsPerCurrency: 1, currency: "USD", expirationEnabled: false, expirationMonths: 12, welcomeBonusPoints: 100, redemptionTtlDays: 30,
    },
    listing: { slug: "flormar-hargeisa", name: "Flormar Hargeisa", logoUrl: "/images/partners/flormar/logo-v2.png" },
    tiers: TIERS,
    rewards: REWARDS,
    offers: OFFERS,
    member: {
      id: MEMBER_ID, programId: PROGRAM_ID, userId: "sample-user", membershipNumber: SAMPLE_MEMBERSHIP_NUMBER, memberUid: SAMPLE_MEMBER_UID,
      currentPoints: 740, lifetimePoints: 1240, tierId: "sample-tier-silver", status: "active", joinedAt: new Date(Date.UTC(2026, 9, 31)).toISOString(),
    },
    currentTier: TIERS[1],
    nextTier: TIERS[2],
    transactions: TRANSACTIONS,
    hasMoreTransactions: false,
    redemptions: [
      {
        id: "sample-redemption-0", programId: PROGRAM_ID, rewardId: "sample-reward-0", memberId: MEMBER_ID, redemptionCode: "SAMPLE-CODE",
        pointsSpent: 500, rewardSnapshot: { name: "$5 Off Your Purchase", name_ar: "خصم 5 دولار", name_so: "Dhimis $5", reward_type: "discount_amount", discount_value: 5, free_product_text: null, points_required: 500, image_url: null },
        status: "issued", issuedAt: new Date(Date.UTC(2026, 10, 29)).toISOString(), expiresAt: new Date(Date.UTC(2026, 11, 29)).toISOString(), redeemedAt: null,
      },
    ],
  };
}
