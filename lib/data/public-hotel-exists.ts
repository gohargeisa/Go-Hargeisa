/**
 * Edge-safe "is this hotel published?" check for middleware.ts, so a public
 * hotel URL whose hotel is missing or unpublished gets a genuine HTTP 404
 * before any rendering starts (a page-level notFound() streams behind
 * loading.tsx with a 200 status — a "soft 404").
 *
 * - One anonymous REST lookup (published rows only — the same view any
 *   visitor has through RLS), cached per instance for CACHE_MS.
 * - Returns null ("unknown") when Supabase is not configured or the lookup
 *   fails or times out: the caller then lets the page decide (fail open), so a
 *   database hiccup can never take the public hotel page down.
 * - No mock data is ever consulted.
 */
import { getPublicSupabaseAnonKey } from "@/lib/supabase/is-configured";

export const CACHE_MS = 60_000;
const MAX_ENTRIES = 200;
const LOOKUP_TIMEOUT_MS = 2_000;
const cache = new Map<string, { exists: boolean; at: number }>();

export function clearPublicHotelExistsCache() {
  cache.clear();
}

export async function publicHotelExists(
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
  if (!/^[a-z0-9-]{1,120}$/.test(slug)) return false; // not a slug any hotel can have

  const now = opts.now ?? Date.now();
  const hit = cache.get(slug);
  if (hit && now - hit.at < CACHE_MS) return hit.exists;

  try {
    const res = await (opts.fetchImpl ?? fetch)(
      `${url}/rest/v1/hotels?select=id&slug=eq.${encodeURIComponent(slug)}&status=eq.published&limit=1`,
      { headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS), cache: "no-store" }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as unknown;
    if (!Array.isArray(rows)) return null;
    const exists = rows.length > 0;
    if (cache.size >= MAX_ENTRIES) cache.clear();
    cache.set(slug, { exists, at: now });
    return exists;
  } catch {
    return null;
  }
}
