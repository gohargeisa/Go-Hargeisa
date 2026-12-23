import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/lib/i18n/config";
import { requireUser } from "@/lib/supabase/guards";
import { getMyBookingById } from "@/lib/data/business";
import { BookingConfirmationView } from "@/components/dashboard/booking-confirmation-view";
import { InlineNotFound } from "@/components/shared/inline-not-found";

export const metadata: Metadata = { title: { absolute: "Booking Confirmation — Go Hargeisa" }, robots: { index: false } };

export default async function BookingConfirmationPage({
  params: { locale, id },
}: {
  params: { locale: Locale; id: string };
}) {
  await requireUser(locale, `/${locale}/dashboard/bookings/${id}`);
  const t = await getTranslations({ locale, namespace: "dashboard" });

  const booking = await getMyBookingById(id);
  if (!booking) return <InlineNotFound locale={locale} />;

  return <BookingConfirmationView locale={locale} booking={booking} labels={{ printButton: t("printConfirmation"), backToDashboard: t("backToDashboard") }} />;
}
