import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AlertTriangle, CheckCircle2, Eye, Pencil } from "lucide-react";
import type { Locale } from "@/lib/i18n/config";
import { requireListingsAccess } from "@/lib/supabase/guards";
import { createClient } from "@/lib/supabase/server";
import { getHotelForAdminPreview } from "@/lib/data/hotels";
import {
  validateHotelForPublish,
  HOTEL_PUBLISH_COLUMNS,
  ROOM_PUBLISH_COLUMNS,
  type HotelPublishInput,
  type HotelRoomPublishInput,
} from "@/lib/validation/hotel-publish";
import { HotelDetailView } from "@/components/hotels/hotel-detail-view";
import { InlineNotFound } from "@/components/shared/inline-not-found";

// Always the latest saved draft — never cached, never indexed.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Hotel Preview — Admin", robots: { index: false, follow: false } };

/**
 * Admin-only draft preview: renders the exact public hotel page component
 * (HotelDetailView) for a hotel in ANY status, plus a banner listing what
 * still blocks publishing. Access = the admin route guard here AND RLS on
 * the reads (getHotelForAdminPreview uses the signed-in user's client), so
 * a draft is never readable by anyone the database wouldn't already allow.
 */
export default async function AdminHotelPreviewPage({
  params: { locale, id },
}: {
  params: { locale: Locale; id: string };
}) {
  const access = await requireListingsAccess(locale, `/${locale}/admin/hotels/${id}/preview`);
  if (!access) return <InlineNotFound locale={locale} />;

  const hotel = await getHotelForAdminPreview(id, locale);
  if (!hotel) return <InlineNotFound locale={locale} />;

  const t = await getTranslations({ locale, namespace: "admin" });

  const supabase = await createClient();
  const [{ data: row }, { data: rooms }] = await Promise.all([
    supabase.from("hotels").select(`${HOTEL_PUBLISH_COLUMNS}, verification_notes`).eq("id", id).single(),
    supabase.from("hotel_rooms" as never).select(ROOM_PUBLISH_COLUMNS).eq("hotel_id", id),
  ]);
  const check = row
    ? validateHotelForPublish(row as unknown as HotelPublishInput, (rooms ?? []) as unknown as HotelRoomPublishInput[])
    : { errors: [], warnings: [] };
  const notes = (row as { verification_notes?: string | null } | null)?.verification_notes;
  const statusLabel =
    hotel.status === "published" ? t("statusPublished") : hotel.status === "draft" ? t("statusDraft") : (hotel.status ?? "—");

  const banner = (
    <div className="border-b border-amber-300/60 bg-amber-50 text-amber-950 dark:border-amber-400/30 dark:bg-amber-500/10 dark:text-amber-100">
      <div className="container-px mx-auto space-y-3 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="inline-flex items-center gap-2 text-sm font-bold">
            <Eye size={16} aria-hidden="true" />
            {t("hotelPreviewBanner", { status: statusLabel })}
          </p>
          <Link
            href={`/${locale}/admin/hotels/${id}/edit`}
            className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/70 px-3 py-1.5 text-xs font-semibold hover:bg-amber-100 dark:hover:bg-amber-500/20"
          >
            <Pencil size={12} aria-hidden="true" /> {t("backToEdit")}
          </Link>
        </div>

        {check.errors.length === 0 ? (
          <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 size={15} aria-hidden="true" /> {t("hotelPreviewReady")}
          </p>
        ) : (
          <div>
            <p className="mb-1 inline-flex items-center gap-1.5 text-sm font-semibold text-red-700 dark:text-red-300">
              <AlertTriangle size={15} aria-hidden="true" /> {t("hotelPreviewBlockers")} ({check.errors.length})
            </p>
            <ul className="list-disc space-y-0.5 ps-6 text-xs">
              {check.errors.map((e, i) => (
                <li key={`${e.code}-${i}`}>{e.message}</li>
              ))}
            </ul>
          </div>
        )}

        {check.warnings.length > 0 && (
          <div>
            <p className="mb-1 text-sm font-semibold">{t("hotelPreviewWarnings")}</p>
            <ul className="list-disc space-y-0.5 ps-6 text-xs">
              {check.warnings.map((w, i) => (
                <li key={`${w.code}-${i}`}>{w.message}</li>
              ))}
            </ul>
          </div>
        )}

        {notes && (
          <details className="text-xs">
            <summary className="cursor-pointer font-semibold">{t("verificationNotesLabel")}</summary>
            <p className="mt-1 whitespace-pre-line">{notes}</p>
          </details>
        )}
      </div>
    </div>
  );

  return <HotelDetailView hotel={hotel} locale={locale} mode="preview" previewBanner={banner} />;
}
