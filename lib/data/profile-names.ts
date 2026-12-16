import type { createClient } from "@/lib/supabase/server";
import type { createPublicClient } from "@/lib/supabase/public";

/**
 * Display names WITHOUT reading `profiles` directly (security review H4,
 * 2026-12-06). Profiles are not publicly readable once
 * 20261206000002_profiles_read_lockdown.sql is applied; these helpers go
 * through the two narrow database functions instead:
 *
 *  - public_display_names(ids)  — anyone; id + full_name of review/article
 *    authors only. Used for reviewer names and article bylines.
 *  - branch_people_names(...)   — branch screens; the database checks the
 *    caller's role for that business/branch and returns names of that
 *    scope's staff/actors only.
 *
 * Both return names only (never phone, role or preferences). Both also work
 * before the lockdown, so this code can ship first. A failed lookup returns
 * an empty map — callers keep their existing "Guest" / "—" fallbacks.
 */

type NamesClient = Awaited<ReturnType<typeof createClient>> | ReturnType<typeof createPublicClient>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Matches the database limit in both functions. */
export const NAME_LOOKUP_BATCH = 200;

export function uniqueIds(ids: readonly (string | null | undefined)[]): string[] {
  return [...new Set(ids.filter((x): x is string => typeof x === "string" && UUID_RE.test(x)))];
}

async function lookup(ids: readonly (string | null | undefined)[], call: (chunk: string[]) => PromiseLike<{ data: unknown; error: { message: string } | null }>, label: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = uniqueIds(ids);
  for (let i = 0; i < unique.length; i += NAME_LOOKUP_BATCH) {
    const { data, error } = await call(unique.slice(i, i + NAME_LOOKUP_BATCH));
    if (error) {
      if (process.env.NODE_ENV === "development") console.error(`${label}:`, error.message);
      continue;
    }
    for (const row of (data ?? []) as { id: string; full_name: string | null }[]) {
      if (row.full_name) out.set(row.id, row.full_name);
    }
  }
  return out;
}

/** Public names of review / article authors, keyed by user id (absent = no public name). */
export function getPublicDisplayNames(supabase: NamesClient, ids: readonly (string | null | undefined)[]): Promise<Map<string, string>> {
  return lookup(ids, (chunk) => supabase.rpc("public_display_names" as never, { p_ids: chunk } as never), "public_display_names");
}

/**
 * Names of people with a role in (or recorded actions at) one business's
 * branches. `branchId` null = the whole business (platform owner /
 * supervisor only); otherwise that branch only (also its manager).
 */
export function getBranchPeopleNames(
  supabase: Awaited<ReturnType<typeof createClient>>,
  scope: { listingType: string; listingId: string; branchId: string | null },
  ids: readonly (string | null | undefined)[]
): Promise<Map<string, string>> {
  return lookup(
    ids,
    (chunk) =>
      supabase.rpc("branch_people_names" as never, {
        p_listing_type: scope.listingType,
        p_listing_id: scope.listingId,
        p_branch_id: scope.branchId,
        p_ids: chunk,
      } as never),
    "branch_people_names"
  );
}
