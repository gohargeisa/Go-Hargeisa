import type { Database } from "@/types/database";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/lib/i18n/config";
import { requireListingsAccess } from "@/lib/supabase/guards";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { CafeForm, type CafeFormInput } from "@/components/admin/cafe-form";
import { getUserDisplayInfo } from "@/lib/actions/claims";
import type { MediaVideo } from "@/types";
import { InlineNotFound } from "@/components/shared/inline-not-found";

export const metadata: Metadata = { title: "Edit Cafe — Admin" };

export default async function EditCafePage({
  params: { locale, id },
}: {
  params: { locale: Locale; id: string };
}) {
  const access = await requireListingsAccess(locale, `/${locale}/admin/cafes/${id}/edit`);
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
    .from("cafes")
    .select("*")
    .eq("id", id)
    .single();

  if (error || !data) {
    return <InlineNotFound locale={locale} />;
  }

  const cafe = data as unknown as Database["public"]["Tables"]["cafes"]["Row"];

  if (access?.role === "business_owner" && cafe.owner_id !== access.userId) {
    return <InlineNotFound locale={locale} />;
  }

  const gallery = Array.isArray(cafe.gallery)
    ? (cafe.gallery as unknown as { url: string; alt?: string; category?: string }[])
    : [];

  // Only a site admin may see/change the Assigned Owner field —
  // getUserDisplayInfo is itself admin-gated (assertOwner), so this only
  // ever runs for role='owner'.
  const canAssignOwner = access?.role === "owner";
  const initialOwner = canAssignOwner && cafe.owner_id ? await getUserDisplayInfo(cafe.owner_id) : null;

  return (
    <section className="container-px mx-auto py-14">
      <h1 className="font-display text-2xl font-semibold mb-8">{t("editCafeTitle")}</h1>
      <CafeForm
        locale={locale}
        mode="edit"
        cafeId={cafe.id}
        canFeature={access?.role === "owner"}
        canAssignOwner={canAssignOwner}
        initialOwner={initialOwner ? { id: initialOwner.id, name: initialOwner.fullName, email: initialOwner.email } : null}
        initial={{
          slug: cafe.slug,
          name: cafe.name,
          shortDescription: cafe.short_description,
          description: cafe.description,
          descriptionAr: cafe.description_ar ?? "",
          descriptionSo: cafe.description_so ?? "",
          coverImage: cafe.cover_image,
          logo: cafe.logo_url ?? "",
          gallery: gallery as any,
          videos: Array.isArray(cafe.videos) ? (cafe.videos as unknown as MediaVideo[]) : [],
          address: cafe.address,
          lat: cafe.lat,
          lng: cafe.lng,
          googleMapsUrl: cafe.google_maps_url ?? "",
          phone: cafe.phone ?? "",
          whatsapp: cafe.whatsapp ?? "",
          email: cafe.email ?? "",
          specialDrinks: cafe.special_drinks ?? [],
          wifi: cafe.wifi,
          workingSpace: cafe.working_space,
          openingHours: cafe.opening_hours ?? "",
          openingHoursStructured: Array.isArray(cafe.opening_hours_structured)
            ? (cafe.opening_hours_structured as unknown as CafeFormInput["openingHoursStructured"])
            : [],
          is24Hours: cafe.is_24_hours,
          temporarilyClosed: cafe.temporarily_closed,
          permanentlyClosed: cafe.permanently_closed,
          priceRange: cafe.price_range,
          amenitiesV2: cafe.amenities_v2 ?? [],
          socialInstagram: cafe.social_instagram ?? "",
          socialFacebook: cafe.social_facebook ?? "",
          website: cafe.website ?? "",
          socialTiktok: cafe.social_tiktok ?? "",
          socialSnapchat: cafe.social_snapchat ?? "",
          socialX: cafe.social_x ?? "",
          socialYoutube: cafe.social_youtube ?? "",
          socialTelegram: cafe.social_telegram ?? "",
          menuHighlights: Array.isArray(cafe.menu)
            ? (cafe.menu as unknown as { name: string; price: string; description?: string }[])
            : [],
          menuPdfUrl: cafe.menu_pdf_url ?? "",
          featured: cafe.featured,
          isPartner: cafe.is_partner,
        }}
      />
    </section>
  );
}
