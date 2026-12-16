import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/lib/i18n/config";
import { requireAdmin } from "@/lib/supabase/guards";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getAllBookingsForAdmin } from "@/lib/data/business";
import { AdminBookingsList } from "@/components/admin/admin-bookings-list";

export const metadata: Metadata = { title: "Bookings — Admin", robots: { index: false, follow: false } };

export default async function AdminBookingsPage({ params: { locale } }: { params: { locale: Locale } }) {
  await requireAdmin(locale, `/${locale}/admin/bookings`);
  const t = await getTranslations({ locale, namespace: "bookingAdmin" });

  const bookings = isSupabaseConfigured() ? await getAllBookingsForAdmin() : [];
  // Every hotel (drafts included) so the filter lists all seven hotels even
  // before they receive a request. Owner-only page; RLS allows owners to read all.
  let hotels: { id: string; name: string }[] = [];
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const { data } = await supabase.from("hotels").select("id, name").order("name");
    hotels = (data ?? []) as { id: string; name: string }[];
  }

  return (
    <section className="container-px mx-auto py-10 sm:py-14">
      <div className="mb-8">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">{t("eyebrow")}</p>
        <h1 className="mt-1 font-display text-2xl font-semibold sm:text-3xl">{t("title")}</h1>
        <p className="mt-1 max-w-2xl text-sm text-ink/60 dark:text-sand/60">{t("subtitle", { count: bookings.length })}</p>
      </div>
      <AdminBookingsList bookings={bookings} hotels={hotels} />
    </section>
  );
}
