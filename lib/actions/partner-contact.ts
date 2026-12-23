"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { hasPlatformPermission } from "@/lib/data/access-control";
import { isPartnerContactColumnMissing, isPartnerContactNotReady } from "@/lib/data/partner-contact";
import { locales } from "@/lib/i18n/config";
import {
  PARTNER_LISTING_TABLE,
  PARTNER_LISTING_TYPES,
  validatePartnerContactProfile,
  type ContactFieldError,
  type PartnerListingType,
} from "@/lib/partners/contact-profile";

export type SavePartnerContactResult =
  | { ok: true; updatedAt: string | null }
  | { ok: false; error: "forbidden" | "invalid" | "not_found" | "not_ready" | "failed"; fields?: ContactFieldError[] };

/** Public detail route of each partner type (where its Contact Us data is shown). */
const PUBLIC_ROUTE: Partial<Record<PartnerListingType, string>> = {
  hotel: "hotels",
  restaurant: "restaurants",
  cafe: "cafes",
  city_service: "city-services",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Saves ONE partner's contact profile. Never trusts the browser: the caller's
 * permission (platform owner, or partners_edit) is re-checked here, the
 * listing must exist, and the whole profile is re-validated and normalized.
 * The row key is (listingType, listingId) from the arguments only — the
 * payload cannot redirect the write to another partner. RLS and the table
 * trigger enforce the same rules again in the database.
 */
export async function savePartnerContactProfile(listingType: string, listingId: string, input: unknown): Promise<SavePartnerContactResult> {
  if (!isSupabaseConfigured()) return { ok: false, error: "not_ready" };
  if (!(PARTNER_LISTING_TYPES as readonly string[]).includes(listingType) || !UUID.test(listingId)) return { ok: false, error: "not_found" };
  const type = listingType as PartnerListingType;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "forbidden" };
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  const allowed = profile?.role === "owner" || (await hasPlatformPermission(user.id, "partners_edit"));
  if (!allowed) return { ok: false, error: "forbidden" };

  const checked = validatePartnerContactProfile(input);
  if (!checked.ok) return { ok: false, error: "invalid", fields: checked.errors };

  const { data: listing } = await supabase.from(PARTNER_LISTING_TABLE[type]).select("id, slug").eq("id", listingId).maybeSingle();
  if (!listing) return { ok: false, error: "not_found" };

  const p = checked.profile;
  const { data, error } = await supabase
    .from("partner_contact_profiles" as never)
    .upsert(
      {
        listing_type: type,
        listing_id: listingId,
        contacts: p.contacts,
        socials: p.socials,
        weekly_hours: p.weeklyHours,
        address: p.address || null,
        address_public: p.addressPublic,
        maps_url: p.mapsUrl || null,
        delivery_info: p.deliveryInfo || null,
        notes: p.notes || null,
        notes_public: p.notesPublic,
        updated_by: user.id,
      } as never,
      { onConflict: "listing_type,listing_id" }
    )
    .select("updated_at")
    .maybeSingle();
  if (error) {
    // Table/function missing, or the visibility columns not added yet → "not ready" (nothing written).
    if (isPartnerContactNotReady(error.code) || isPartnerContactColumnMissing(error.code)) return { ok: false, error: "not_ready" };
    return { ok: false, error: error.code === "42501" ? "forbidden" : "failed" };
  }

  const route = PUBLIC_ROUTE[type];
  const slug = (listing as { slug?: string }).slug;
  if (route && slug) for (const l of locales) revalidatePath(`/${l}/${route}/${slug}`);
  for (const l of locales) revalidatePath(`/${l}/admin/partners/contact`);
  return { ok: true, updatedAt: (data as { updated_at?: string } | null)?.updated_at ?? null };
}
