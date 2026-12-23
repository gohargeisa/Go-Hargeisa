import type { Metadata } from "next";
import type { Locale } from "@/lib/i18n/config";
import { requireUser } from "@/lib/supabase/guards";
import { getMyEventRequestById } from "@/lib/data/event-requests";
import { EventRequestTrackingView } from "@/components/dashboard/event-request-tracking-view";
import { InlineNotFound } from "@/components/shared/inline-not-found";

export const metadata: Metadata = { title: { absolute: "Event Request — Go Hargeisa" }, robots: { index: false } };

export default async function EventRequestTrackingPage({ params: { locale, id } }: { params: { locale: Locale; id: string } }) {
  await requireUser(locale, `/${locale}/dashboard/events/${id}`);

  const request = await getMyEventRequestById(id);
  if (!request) return <InlineNotFound locale={locale} />;

  return <EventRequestTrackingView locale={locale} request={request} />;
}
