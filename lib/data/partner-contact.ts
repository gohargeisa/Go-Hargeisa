import "server-only";
import { createPublicClient } from "@/lib/supabase/public";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import {
  PARTNER_LISTING_TABLE,
  legacyListingToProfile,
  publicPartnerContact,
  storedRowToProfile,
  type PartnerContactProfile,
  type PartnerListingType,
} from "@/lib/partners/contact-profile";
import type { OpeningHoursGroup } from "@/types";

/**
 * Server-side reads for the universal partner contact profile.
 * See lib/partners/contact-profile.ts for the model and the fallback rule.
 */

/** PostgREST / Postgres codes meaning "the proposed migration is not applied yet". */
function isNotReady(code: string | undefined): boolean {
  return code === "PGRST202" || code === "PGRST205" || code === "42P01" || code === "42883";
}

/** PostgREST / Postgres codes meaning "a column the code writes does not exist yet" (migration 20261221000003 pending). */
export function isPartnerContactColumnMissing(code: string | undefined): boolean {
  return code === "PGRST204" || code === "42703";
}

/**
 * Visitor-facing profile of ONE partner. Bound to (listingType, listingId) by
 * the caller's own page, so one partner's data can never appear on another's
 * storefront. Uses the cookie-less public client (keeps ISR pages static) and
 * the get_partner_public_contact() RPC, which returns public items only.
 * null = no saved profile (or migration not applied yet): the caller then
 * uses the listing's own existing columns (legacyListingToProfile).
 */
export async function getPublicPartnerContact(listingType: PartnerListingType, listingId: string): Promise<PartnerContactProfile | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const supabase = createPublicClient();
    const { data, error } = await supabase.rpc("get_partner_public_contact" as never, { p_listing_type: listingType, p_listing_id: listingId } as never);
    if (error || !data) return null;
    return publicPartnerContact(storedRowToProfile(data as Parameters<typeof storedRowToProfile>[0]));
  } catch {
    return null;
  }
}

export interface PartnerOption {
  key: string; // `${listingType}:${listingId}`
  listingType: PartnerListingType;
  listingId: string;
  name: string;
}

/**
 * The partners an admin can pick — the same roster rule as /admin/partners
 * (owner assigned OR promoted to Official), across all five partner tables.
 * RLS-bound client: an admin only ever sees what they are allowed to see.
 */
export async function listPartnerOptions(): Promise<PartnerOption[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();
  const types = Object.keys(PARTNER_LISTING_TABLE) as PartnerListingType[];
  const results = await Promise.all(
    types.map((t) => supabase.from(PARTNER_LISTING_TABLE[t]).select("id, name").or("owner_id.not.is.null,partner_status.eq.official"))
  );
  const out: PartnerOption[] = [];
  results.forEach((r, i) => {
    for (const row of (r.data ?? []) as { id: string; name: string }[]) {
      out.push({ key: `${types[i]}:${row.id}`, listingType: types[i], listingId: row.id, name: row.name });
    }
  });
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

type LegacyRow = Record<string, unknown>;
const s = (v: unknown) => (typeof v === "string" ? v : null);

/** The listing's existing contact columns as a profile (columns differ per table; missing ones are simply absent). */
export function legacyRowToProfile(row: LegacyRow): PartnerContactProfile {
  return legacyListingToProfile({
    phone: s(row.phone),
    whatsapp: s(row.whatsapp),
    email: s(row.email),
    website: s(row.website),
    mapsUrl: s(row.maps_url) ?? s(row.google_maps_url),
    address: s(row.address),
    openingHoursStructured: Array.isArray(row.opening_hours_structured) ? (row.opening_hours_structured as OpeningHoursGroup[]) : null,
    socialInstagram: s(row.social_instagram),
    socialFacebook: s(row.social_facebook),
    socialTiktok: s(row.social_tiktok),
    socialSnapchat: s(row.social_snapchat),
    socialX: s(row.social_x),
    socialYoutube: s(row.social_youtube),
    socialTelegram: s(row.social_telegram),
  });
}

export type AdminContactLoad =
  | { status: "not_found" }
  | { status: "ok"; profile: PartnerContactProfile; source: "saved" | "listing"; ready: boolean; updatedAt: string | null };

/**
 * Admin view of ONE partner: its saved profile, or — when it has none yet —
 * a prefill from its listing's existing columns (source "listing").
 * `ready` is false while a required migration is not applied (the table, or
 * the address_public / notes_public columns of 20261221000003).
 */
export async function getPartnerContactForAdmin(listingType: PartnerListingType, listingId: string): Promise<AdminContactLoad> {
  if (!isSupabaseConfigured()) return { status: "not_found" };
  const supabase = await createClient();
  const [{ data: listing }, saved, flags] = await Promise.all([
    supabase.from(PARTNER_LISTING_TABLE[listingType]).select("*").eq("id", listingId).maybeSingle(),
    supabase
      .from("partner_contact_profiles" as never)
      // "*" (not a column list): works before and after migration 20261221000003 adds address_public / notes_public.
      .select("*")
      .eq("listing_type", listingType)
      .eq("listing_id", listingId)
      .maybeSingle(),
    // Zero-row probe: errors only if the visibility columns do not exist yet.
    supabase.from("partner_contact_profiles" as never).select("address_public, notes_public").limit(0),
  ]);
  if (!listing) return { status: "not_found" };
  const ready = !isNotReady(saved.error?.code) && !isNotReady(flags.error?.code) && !isPartnerContactColumnMissing(flags.error?.code);
  const row = saved.data as (Parameters<typeof storedRowToProfile>[0] & { updated_at: string }) | null;
  if (row) return { status: "ok", profile: storedRowToProfile(row), source: "saved", ready, updatedAt: row.updated_at };
  return { status: "ok", profile: legacyRowToProfile(listing as LegacyRow), source: "listing", ready, updatedAt: null };
}

export { isNotReady as isPartnerContactNotReady };
