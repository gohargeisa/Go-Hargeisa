import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Locale } from "@/lib/i18n/config";
import { getPartnerTheme } from "@/lib/config/partner-themes";
import { PartnerThemeScope } from "@/components/shared/partner/partner-theme-scope";
import { LoyaltyExperience } from "@/components/loyalty/loyalty-experience";
import { LoyaltyCardStage } from "@/components/loyalty/loyalty-card-stage";
import { generateLoyaltyQrSvg } from "@/lib/loyalty/qr";
import { buildLoyaltyQrPayload } from "@/lib/loyalty/constants";
import { programName, tierName } from "@/lib/loyalty/helpers";
import { buildSampleLoyaltyContext, isLoyaltyPreviewEnabled } from "@/lib/data/flormar-loyalty-preview-sample";

// Private, development-only: noindex, never linked, 404 outside the local preview.
export const metadata: Metadata = {
  title: "Flormar Rewards — Sample Preview",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

const COPY = {
  banner: {
    en: "SAMPLE PREVIEW — development only. The member, card number, QR code, points and history below are invented examples, not real customers or purchases. Rewards, tiers and offers are shown as currently configured and still need approval.",
    ar: "معاينة بعينات — للتطوير فقط. العضو ورقم البطاقة ورمز QR والنقاط والسجل أدناه أمثلة مختلقة، وليست عملاء أو مشتريات حقيقية. المكافآت والمستويات والعروض معروضة كما هي مُعدّة حاليًا وما زالت بحاجة إلى موافقة.",
    so: "MUUQAAL TUSAALE AH — horumarin kaliya. Xubinta, lambarka kaarka, koodka QR, dhibcaha iyo taariikhda hoose waa tusaalooyin la sameeyay, ma aha macaamiil ama iibsi dhab ah. Abaalmarinada, heerarka iyo dalabyada waxaa loo muujiyaa sida hadda loo dejiyay, weli waxay u baahan yihiin oggolaansho.",
  },
  sampleName: { en: "Sample Member", ar: "عضو تجريبي", so: "Xubin Tusaale ah" },
  viewCard: { en: "View full card (sample)", ar: "عرض البطاقة كاملة (عينة)", so: "Eeg kaarka oo dhan (tusaale)" },
  redeemDisabled: {
    en: "Sample preview: redemption is disabled here — no points are spent and no code is issued.",
    ar: "معاينة بعينات: الاستبدال معطّل هنا — لا تُخصم نقاط ولا يُصدر رمز.",
    so: "Muuqaal tusaale ah: beddelaadda halkan waa la xiray — dhibco lama isticmaalo, koodna lama bixiyo.",
  },
} as const;

export default async function FlormarRewardsPreviewPage({
  params: { locale },
  searchParams,
}: {
  params: { locale: Locale };
  searchParams: { view?: string };
}) {
  if (!isLoyaltyPreviewEnabled()) notFound();
  const theme = getPartnerTheme("city_service", "flormar-hargeisa");
  const ctx = buildSampleLoyaltyContext();
  const member = ctx.member!;
  const qrSvg = await generateLoyaltyQrSvg(buildLoyaltyQrPayload(member.memberUid));
  const holderName = COPY.sampleName[locale] ?? COPY.sampleName.en;
  const partnerLogo = theme?.lightRewardsCard ? theme.partnerLogo : (theme?.partnerLogoLight ?? theme?.partnerLogo ?? null);
  const cardVariant = theme?.lightRewardsCard ? "light" : "solid";
  const base = `/${locale}/preview/flormar-rewards`;

  const banner = (
    <div className="border-b border-amber-300 bg-amber-50 px-4 py-3 text-center text-xs font-semibold leading-relaxed text-amber-900" role="note" data-sample-banner>
      {COPY.banner[locale] ?? COPY.banner.en}
    </div>
  );

  if (searchParams.view === "card") {
    return (
      <PartnerThemeScope theme={theme}>
        <div className="pt-[calc(env(safe-area-inset-top)+4.5rem)]">{banner}</div>
        <LoyaltyCardStage
          locale={locale}
          backHref={base}
          partnerName={ctx.listing.name}
          partnerLogo={partnerLogo}
          cardVariant={cardVariant}
          programName={programName(ctx.program, locale)}
          membershipNumber={member.membershipNumber}
          holderName={holderName}
          points={member.currentPoints}
          tierLabel={ctx.currentTier ? tierName(ctx.currentTier, locale) : null}
          tierColor={ctx.currentTier?.color ?? theme?.accentStrong ?? null}
          status={member.status}
          qrSvg={qrSvg}
          accentColor={theme?.accentStrong ?? null}
          programId={ctx.program.id}
          memberId={member.id}
        />
      </PartnerThemeScope>
    );
  }

  return (
    <PartnerThemeScope theme={theme}>
      <div className="pt-[calc(env(safe-area-inset-top)+4.5rem)]">{banner}</div>
      <LoyaltyExperience
        locale={locale}
        context={ctx}
        qrSvg={qrSvg}
        holderName={holderName}
        partnerLogo={partnerLogo}
        cardVariant={cardVariant}
        accentColor={theme?.accentStrong ?? null}
        cardHref={`${base}?view=card`}
        previewNotice={COPY.redeemDisabled[locale] ?? COPY.redeemDisabled.en}
      />
      <div className="pb-10 text-center">
        <Link href={`${base}?view=card`} className="text-sm font-semibold text-primary-700 underline">
          {COPY.viewCard[locale] ?? COPY.viewCard.en}
        </Link>
      </div>
    </PartnerThemeScope>
  );
}
