import type { Metadata } from "next";
import type { Locale } from "@/lib/i18n/config";
import { requireUser } from "@/lib/supabase/guards";
import { getMyPurchaseRequestById } from "@/lib/data/purchase-requests";
import { PurchaseRequestTrackingView } from "@/components/dashboard/purchase-request-tracking-view";
import { InlineNotFound } from "@/components/shared/inline-not-found";

export const metadata: Metadata = { title: { absolute: "Order Request — Go Hargeisa" }, robots: { index: false } };

export default async function PurchaseRequestTrackingPage({ params: { locale, id } }: { params: { locale: Locale; id: string } }) {
  await requireUser(locale, `/${locale}/dashboard/requests/${id}`);

  const request = await getMyPurchaseRequestById(id);
  if (!request) return <InlineNotFound locale={locale} />;

  return <PurchaseRequestTrackingView locale={locale} request={request} />;
}
