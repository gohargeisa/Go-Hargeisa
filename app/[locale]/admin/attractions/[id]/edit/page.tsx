import type { Database } from "@/types/database";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/lib/i18n/config";
import { requireAdmin } from "@/lib/supabase/guards";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { AttractionForm } from "@/components/admin/attraction-form";
import type { MediaVideo, OpeningHoursGroup } from "@/types";
import { InlineNotFound } from "@/components/shared/inline-not-found";

export const metadata: Metadata = { title: "Edit Attraction — Admin" };

export default async function EditAttractionPage({
  params: { locale, id },
}: {
  params: { locale: Locale; id: string };
}) {
  await requireAdmin(locale, `/${locale}/admin/attractions/${id}/edit`);
  const t = await getTranslations({ locale, namespace: "admin" });

  if (!isSupabaseConfigured()) {
    return (
      <section className="container-px mx-auto py-14">
        <p className="rounded-xl2 border border-ink/8 dark:border-white/10 p-6 text-sm text-ink/60 dark:text-sand/60">
          {t("editingRequiresSupabaseShort")}
        </p>
      </section>
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("attractions")
    .select("*")
    .eq("id", id)
    .single();

  if (error || !data) {
    return <InlineNotFound locale={locale} />;
  }

  const attraction = data as unknown as Database["public"]["Tables"]["attractions"]["Row"];

  const gallery = Array.isArray(attraction.gallery)
    ? (attraction.gallery as unknown as { url: string; alt?: string; category?: string }[])
    : [];
  const videos = Array.isArray(attraction.videos) ? (attraction.videos as unknown as MediaVideo[]) : [];

  return (
    <section className="container-px mx-auto py-14">
      <h1 className="font-display text-2xl font-semibold mb-8">{t("editAttractionTitle")}</h1>
      <AttractionForm
        locale={locale}
        mode="edit"
        attractionId={attraction.id}
        initial={{
          slug: attraction.slug,
          name: attraction.name,
          shortDescription: attraction.short_description,
          description: attraction.description,
          coverImage: attraction.cover_image,
          gallery: gallery as any,
          videos,
          address: attraction.address,
          lat: attraction.lat,
          lng: attraction.lng,
          googleMapsUrl: attraction.google_maps_url ?? "",
          history: attraction.history ?? "",
          bestTimeToVisit: attraction.best_time_to_visit ?? "",
          entryFee: attraction.entry_fee,
          visitorTips: attraction.visitor_tips ?? [],
          category: attraction.category,
          featured: attraction.featured,
          amenitiesV2: attraction.amenities_v2 ?? [],
          openingHoursStructured: Array.isArray(attraction.opening_hours_structured)
            ? (attraction.opening_hours_structured as unknown as OpeningHoursGroup[])
            : [],
          is24Hours: attraction.is_24_hours,
          temporarilyClosed: attraction.temporarily_closed,
          permanentlyClosed: attraction.permanently_closed,
          phone: attraction.phone ?? "",
          whatsapp: attraction.whatsapp ?? "",
          email: attraction.email ?? "",
          website: attraction.website ?? "",
          socialInstagram: attraction.social_instagram ?? "",
          socialFacebook: attraction.social_facebook ?? "",
          socialTiktok: attraction.social_tiktok ?? "",
          socialSnapchat: attraction.social_snapchat ?? "",
          socialX: attraction.social_x ?? "",
          socialYoutube: attraction.social_youtube ?? "",
          socialTelegram: attraction.social_telegram ?? "",
        }}
      />
    </section>
  );
}
