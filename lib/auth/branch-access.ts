import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { getRequestAuth } from "@/lib/supabase/request-user";
import { AuthUnavailableError } from "@/lib/auth/unavailable-error";
import { isAccessCheckUnavailable, type SupabaseLikeError } from "@/lib/utils/supabase-errors";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { mapBranchRow } from "@/lib/data/branches";
import type { BranchRole, PartnerBranch } from "@/lib/branches/types";

/**
 * Server-side branch authorization. Every branch page and action goes through
 * here; the role always comes from the database (my_branch_access(), the same
 * function the RLS policies use) — never from anything the browser sends.
 * RLS + triggers enforce the same rules again on every query, so this layer
 * exists to fail early with a clear answer, not as the only barrier.
 *
 * A read that could not be answered (network, 5xx, busy, expired token) throws AuthUnavailableError —
 * "could not verify, try again" — instead of looking like "no access / page not found". It grants
 * nothing. Every other error still means "no", as before.
 */
function assertAnswered(...reads: { error?: SupabaseLikeError | null; status?: number }[]): void {
  if (reads.some((r) => isAccessCheckUnavailable(r.error, r.status))) throw new AuthUnavailableError();
}

// business_owner is read-only: below branch_staff, so it never passes a write check.
const RANK: Record<BranchRole, number> = { business_owner: 0, branch_staff: 1, branch_manager: 2, supervisor: 3, platform_owner: 4 };

export function roleAtLeast(role: BranchRole | null | undefined, minimum: BranchRole): boolean {
  return !!role && RANK[role] >= RANK[minimum];
}

export interface BranchAccess {
  branch: PartnerBranch;
  role: BranchRole;
  userId: string;
}

/** Branches the signed-in user may open, with their role in each. */
export const getMyAccessibleBranches = cache(async function _getMyAccessibleBranches(): Promise<BranchAccess[]> {
  if (!isSupabaseConfigured()) return [];
  // Request-scoped shared lookup (lib/supabase/request-user.ts): same check as
  // before, without repeating the layout's/requireUser's identical Auth call.
  // No user → no branches (fail closed); a lookup that failed → throws.
  const auth = await getRequestAuth();
  if (auth.status === "unavailable") throw new AuthUnavailableError();
  if (auth.status === "signed_out") return [];
  const { user } = auth;
  const supabase = await createClient();

  const reads = await Promise.all([
    supabase.from("profiles").select("role").eq("id", user.id).single(),
    supabase.from("brand_supervisors" as never).select("listing_type, listing_id").eq("user_id", user.id).eq("is_active", true),
    supabase.from("branch_staff" as never).select("branch_id, role").eq("user_id", user.id).eq("is_active", true),
    // Business owner of a multi-branch business: read-only access (role decided by the database below).
    supabase.from("city_services").select("id").eq("owner_id", user.id),
    supabase.from("services").select("id").eq("owner_id", user.id),
  ]);
  assertAnswered(...reads);
  const [{ data: profile }, { data: supervised }, { data: memberships }, { data: ownedCs }, { data: ownedSv }] = reads;

  const isOwner = (profile as { role?: string } | null)?.role === "owner";
  let query = supabase.from("partner_branches" as never).select("*").order("sort_order");
  if (!isOwner) {
    const sup = [
      ...((supervised ?? []) as unknown as { listing_type: string; listing_id: string }[]),
      ...((ownedCs ?? []) as { id: string }[]).map((r) => ({ listing_type: "city_service", listing_id: r.id })),
      ...((ownedSv ?? []) as { id: string }[]).map((r) => ({ listing_type: "service", listing_id: r.id })),
    ];
    const mem = (memberships ?? []) as unknown as { branch_id: string; role: BranchRole }[];
    if (sup.length === 0 && mem.length === 0) return [];
    const ors = [
      ...sup.map((s) => `and(listing_type.eq.${s.listing_type},listing_id.eq.${s.listing_id})`),
      ...(mem.length ? [`id.in.(${mem.map((m) => m.branch_id).join(",")})`] : []),
    ];
    query = query.or(ors.join(","));
  }
  const { data: rows, error, status } = await query;
  assertAnswered({ error, status });
  if (error || !rows) return [];

  // One role check per branch — independent, so run together (was one after
  // another). Same database answer per branch; same order (sort_order); a
  // branch whose check returns null or is refused is left out (fail closed).
  const branches = (rows as unknown as Parameters<typeof mapBranchRow>[0][]).map(mapBranchRow);
  const roles = await Promise.all(branches.map((b) => getBranchRole(b.id)));
  const out: BranchAccess[] = [];
  branches.forEach((branch, i) => {
    const role = roles[i];
    if (role) out.push({ branch, role, userId: user.id });
  });
  return out;
});

/** The signed-in user's role in one branch, straight from the database. */
export const getBranchRole = cache(async function _getBranchRole(branchId: string): Promise<BranchRole | null> {
  if (!isSupabaseConfigured() || !/^[0-9a-f-]{36}$/i.test(branchId)) return null;
  const supabase = await createClient();
  const { data, error, status } = await supabase.rpc("my_branch_access" as never, { p_branch_id: branchId } as never);
  assertAnswered({ error, status });
  if (error || !data) return null;
  return data as unknown as BranchRole;
});

/** A business the caller manages centrally (supervisor or platform owner), with its branches. */
export interface CentralListing {
  listingType: "city_service" | "service";
  listingId: string;
  branches: PartnerBranch[];
}

export interface CentralScope {
  listings: CentralListing[];
  branches: PartnerBranch[];
  isPlatformOwner: boolean;
  userId: string;
}

/**
 * The central supervisor screens' scope: ONLY the branches where the database
 * says the caller is supervisor (or platform owner). A supervisor therefore
 * sees exactly the one business they were appointed to — never another
 * business and never platform settings. null = no central role.
 */
export const getCentralScope = cache(async function _getCentralScope(): Promise<CentralScope | null> {
  const access = (await getMyAccessibleBranches()).filter((a) => roleAtLeast(a.role, "supervisor"));
  if (access.length === 0) return null;
  const byListing = new Map<string, CentralListing>();
  for (const a of access) {
    const key = `${a.branch.listingType}:${a.branch.listingId}`;
    const l = byListing.get(key) ?? { listingType: a.branch.listingType, listingId: a.branch.listingId, branches: [] };
    l.branches.push(a.branch);
    byListing.set(key, l);
  }
  return {
    listings: [...byListing.values()],
    branches: access.map((a) => a.branch),
    isPlatformOwner: access.some((a) => a.role === "platform_owner"),
    userId: access[0].userId,
  };
});

/** Throws unless the caller manages this business centrally. Returns the RLS-bound client. */
export async function requireCentralForListing(listingType: string, listingId: string) {
  const scope = await getCentralScope();
  const listing = scope?.listings.find((l) => l.listingType === listingType && l.listingId === listingId);
  if (!scope || !listing) throw new Error("You do not manage this business");
  return { supabase: await createClient(), scope, listing };
}

/**
 * Throws unless the signed-in user has at least `minimum` in this branch.
 * Returns the RLS-bound client to use for the actual query.
 */
export async function requireBranchAccess(branchId: string, minimum: BranchRole) {
  const role = await getBranchRole(branchId);
  if (!roleAtLeast(role, minimum)) throw new Error("You do not have access to this branch");
  const supabase = await createClient();
  const { data } = await supabase.from("partner_branches" as never).select("*").eq("id", branchId).single();
  if (!data) throw new Error("Branch not found");
  return { supabase, role: role as BranchRole, branch: mapBranchRow(data as unknown as Parameters<typeof mapBranchRow>[0]) };
}
