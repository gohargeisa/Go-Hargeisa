/**
 * Edge-safe "does this public restaurant / cafe / event page exist?" check for middleware.ts, so a
 * URL whose listing is missing, unpublished or suspended gets a genuine HTTP 404 before rendering
 * starts. (A page-level notFound() streams behind app/[locale]/loading.tsx with a 200 status — a
 * "soft 404".)
 *
 * The rule is exactly the page's own: lib/data/{restaurants,cafes,events}.ts look the slug up with
 * the anonymous client and render the page iff a row comes back, so visibility is decided by RLS
 * (published, and for restaurants/cafes not suspended). This helper asks the same anonymous REST
 * question and adds NO filters of its own, so it can never hide a page a visitor can see today.
 *
 * - Cached per instance for CACHE_MS (a newly published listing can 404 for up to that long).
 * - Returns null ("unknown") whenever it can't be sure: Supabase not configured (the pages then use
 *   mock data), an unusual slug, a failed or slow lookup. The middleware then lets the page decide,
 *   so a database hiccup can never take a public page down.
 * - Mirrors lib/data/public-hotel-exists.ts (hotels keep their own helper).
 */
import { getPublicSupabaseAnonKey } from "@/lib/supabase/is-configured";

export type PublicListingTable = "restaurants" | "cafes" | "events";

/** First URL segment after the locale -> table whose rows back that detail page (or undefined). */
export function publicListingTableFor(section: string | undefined): PublicListingTable | undefined {
  switch (section) {
    case "restaurants":
    case "cafes":
    case "events":
      return section;
    default:
      return undefined;
  }
}

export const CACHE_MS = 60_000;
const MAX_ENTRIES = 500;
const LOOKUP_TIMEOUT_MS = 2_000;
const cache = new Map<string, { exists: boolean; at: number }>();

export function clearPublicListingExistsCache() {
  cache.clear();
}

export async function publicListingExists(
  table: PublicListingTable,
  slug: string,
  opts: { fetchImpl?: typeof fetch; now?: number; url?: string; anonKey?: string } = {}
): Promise<boolean | null> {
  const url = opts.url ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  let key = opts.anonKey;
  if (key === undefined) {
    try {
      key = getPublicSupabaseAnonKey();
    } catch {
      return null;
    }
  }
  if (!url || !key) return null;
  // Only plain slugs are checked. Anything else (encoded characters, unusual casing) is left to
  // the page, so an existing listing with an unusual slug is never wrongly 404'd here.
  if (!/^[a-z0-9-]{1,160}$/.test(slug)) return null;

  const now = opts.now ?? Date.now();
  const cacheKey = `${table}:${slug}`;
  const hit = cache.get(cacheKey);
  if (hit && now - hit.at < CACHE_MS) return hit.exists;

  try {
    const res = await (opts.fetchImpl ?? fetch)(
      `${url}/rest/v1/${table}?select=id&slug=eq.${encodeURIComponent(slug)}&limit=1`,
      { headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS), cache: "no-store" }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as unknown;
    if (!Array.isArray(rows)) return null;
    const exists = rows.length > 0;
    if (cache.size >= MAX_ENTRIES) cache.clear();
    cache.set(cacheKey, { exists, at: now });
    return exists;
  } catch {
    return null;
  }
}
