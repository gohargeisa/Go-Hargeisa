import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { toHeaderUser, type HeaderUser } from "@/lib/supabase/header-user";
import { readPlatformPermission } from "@/lib/data/access-control";
import { getRequestAuth, getRequestUser } from "@/lib/supabase/request-user";
import { AuthUnavailableError } from "@/lib/auth/unavailable-error";
import { REQUESTED_PATH_HEADER, loginPath, returnPath } from "@/lib/auth/requested-path";
import { isAccessCheckUnavailable } from "@/lib/utils/supabase-errors";
import { withTimeout } from "@/lib/utils/with-timeout";
import type { Locale } from "@/lib/i18n/config";
import type { PlatformPermissionKey } from "@/types";

/**
 * Resolves the signed-in user's header info (name, role, avatar) server-side
 * for app/[locale]/layout.tsx to pass into <SiteHeader> as its initial
 * state. Never redirects — every page, signed in or not, renders this
 * layout, so it just returns null for a signed-out visitor.
 *
 * app/[locale]/layout.tsx already sets `export const dynamic =
 * "force-dynamic"` (next-intl's request-based APIs require it), so the
 * whole route tree is dynamically rendered on every request regardless —
 * resolving auth here costs nothing extra and removes the client-only
 * "signed out" flash on first paint that a purely client-side check has.
 * A client-side subscription (components/layout/use-header-user.ts) still
 * keeps the header live after sign-in/sign-out without a full reload.
 */
export async function getHeaderUser(): Promise<HeaderUser | null> {
  if (!isSupabaseConfigured()) return null;
  // The layout awaits this BEFORE the page's loading shell can stream, so a
  // slow Supabase Auth response used to hold every page (measured ~25 s on a
  // cold test backend). Capped like middleware's own check. Fails closed: an auth
  // error or timeout shows the signed-OUT header (unexpected exceptions propagate) — display only, never used
  // for authorization; pages still enforce access via requireUser & co., and
  // the client hook (use-header-user.ts) re-checks the session after mount.
  return withTimeout(resolveHeaderUser(), HEADER_AUTH_TIMEOUT_MS, null);
}

/** Same budget middleware uses for its own auth check (lib/supabase/middleware.ts). */
export const HEADER_AUTH_TIMEOUT_MS = 5000;

async function resolveHeaderUser(): Promise<HeaderUser | null> {
  // Shared, request-scoped lookup (see request-user.ts): the page's own
  // requireUser()/branch checks reuse this same call instead of repeating it.
  const authUser = await getRequestUser();
  if (!authUser) return null;

  const supabase = await createClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, role, avatar_url")
    .eq("id", authUser.id)
    .single();

  return toHeaderUser(authUser, profile);
}

/**
 * The signed-in user, or nothing past this line: a definite "no session" redirects to sign-in,
 * returning to the exact page asked for (query string included); "could not check" throws
 * AuthUnavailableError (translated message + retry, see app/[locale]/error.tsx).
 */
async function requireSignedIn(locale: Locale, redirectTo: string): Promise<User> {
  // Request-scoped shared lookup: the layout's and the page's guards ask Auth once.
  const auth = await getRequestAuth();
  if (auth.status === "unavailable") throw new AuthUnavailableError();
  if (auth.status === "signed_out") {
    redirect(loginPath(locale, returnPath(redirectTo, headers().get(REQUESTED_PATH_HEADER))));
  }
  return auth.user;
}

/**
 * profiles.role. A failed lookup is not "no role": it throws instead of reading as "not allowed".
 * Read once per request: the /admin and /business LAYOUTS check first and render the "could not verify"
 * view themselves when this fails; their pages then reuse the same answer instead of a second read that
 * could fail on its own and be thrown from the page body (which crashes production builds, React #310).
 */
const getRole = cache(async function _getRole(userId: string): Promise<string | null> {
  const supabase = await createClient();
  const { data, error, status } = await supabase.from("profiles").select("role").eq("id", userId).single();
  if (isAccessCheckUnavailable(error, status)) throw new AuthUnavailableError();
  return data?.role ?? null;
});

/** Active rows of a grant table for this user (team members). Read once per request, like getRole. */
const activeGrantCount = cache(async function _activeGrantCount(table: "business_access_grants" | "team_platform_permissions", userId: string): Promise<number> {
  const supabase = await createClient();
  const { count, error, status } = await supabase.from(table).select("id", { count: "exact", head: true }).eq("user_id", userId).eq("is_active", true);
  if (isAccessCheckUnavailable(error, status)) throw new AuthUnavailableError();
  return count ?? 0;
});

/**
 * Requires a signed-in user. Redirects to /auth/login (preserving a
 * `next` redirect target) if there's no session.
 *
 * When Supabase isn't configured yet, this intentionally does NOT block
 * access — it lets you preview /dashboard and /admin with mock data while
 * building, but every real deployment must have Supabase connected before
 * going live, at which point this guard becomes authoritative.
 */
export async function requireUser(locale: Locale, redirectTo: string) {
  if (!isSupabaseConfigured()) return null;

  return requireSignedIn(locale, redirectTo);
}

/**
 * Requires a signed-in user with role = 'owner' in `profiles`. Redirects
 * non-owners to the homepage and signed-out visitors to /auth/login.
 */
export async function requireOwner(locale: Locale, redirectTo: string) {
  if (!isSupabaseConfigured()) return null;

  const user = await requireSignedIn(locale, redirectTo);
  const role = await getRole(user.id);

  if (role !== "owner") {
    redirect(`/${locale}`);
  }

  return user;
}

/**
 * @deprecated Use requireOwner instead. Admin role has been renamed to owner.
 */
export async function requireAdmin(locale: Locale, redirectTo: string) {
  return requireOwner(locale, redirectTo);
}

/**
 * Requires a signed-in user with role = 'owner' OR 'business_owner'.
 * Used only by the hotels/restaurants/cafes admin sections, where
 * business owners may manage their own listings (see the "Owners manage
 * their {hotels,restaurants,cafes}" RLS policies in supabase/schema.sql,
 * which only grant business owners UPDATE on rows where owner_id matches
 * their own id — no insert/delete). Callers must still scope any list
 * query and hide create/delete UI for business_owner themselves; this
 * guard only decides who gets past the door.
 *
 * Redirects non-owners/non-business-owners to the homepage and
 * signed-out visitors to /auth/login.
 */
export async function requireListingsAccess(
  locale: Locale,
  redirectTo: string
): Promise<{ userId: string; role: "owner" | "business_owner" } | null> {
  if (!isSupabaseConfigured()) return null;

  const user = await requireSignedIn(locale, redirectTo);
  const role = await getRole(user.id);

  if (role !== "owner" && role !== "business_owner") {
    redirect(`/${locale}`);
  }

  return { userId: user.id, role };
}

/**
 * Same door as requireListingsAccess, widened for the /business dashboard
 * specifically: also lets in a Team Member (role = 'user') who holds at
 * least one active business_access_grants row, so they can reach the
 * dashboard shell without needing role = 'business_owner'. Kept as its own
 * function (not a change to requireListingsAccess) since that guard is
 * also used by /admin/{hotels,restaurants,cafes,city-services}/[id]/edit,
 * which are unaffected by this — a team member's grant is dashboard access,
 * not full listing-editor access.
 */
export async function requireBusinessAccess(
  locale: Locale,
  redirectTo: string
): Promise<{ userId: string; role: "owner" | "business_owner" | "team_member" } | null> {
  if (!isSupabaseConfigured()) return null;

  const user = await requireSignedIn(locale, redirectTo);
  const role = await getRole(user.id);

  if (role === "owner" || role === "business_owner") {
    return { userId: user.id, role };
  }

  const count = await activeGrantCount("business_access_grants", user.id);

  if (!count) {
    redirect(`/${locale}`);
  }

  return { userId: user.id, role: "team_member" };
}

/**
 * Guards one platform-wide admin section (Partners, Content, Reports,
 * Analytics, join Requests) for a Team Member: role = 'owner' always
 * passes; anyone else needs an active team_platform_permissions row with
 * this exact permission true. Used in place of requireAdmin/requireOwner
 * on the specific admin pages a team member's platform permission should
 * unlock — every other /admin page (Users, Settings, Categories, ...)
 * still requires requireOwner unchanged.
 */
export async function requirePlatformPermission(locale: Locale, redirectTo: string, permission: PlatformPermissionKey) {
  if (!isSupabaseConfigured()) return null;

  const user = await requireSignedIn(locale, redirectTo);
  if ((await getRole(user.id)) === "owner") return user;

  const granted = await readPlatformPermission(user.id, permission);
  if (granted === "allowed") return user;
  if (granted === "unavailable") throw new AuthUnavailableError();

  redirect(`/${locale}`);
}

/**
 * Same "get past the door" role as requireListingsAccess, widened for
 * app/[locale]/admin/layout.tsx specifically: also lets in a Team Member
 * (role = 'user') who holds an active team_platform_permissions row with
 * ANY permission granted — the shell itself doesn't care which one, each
 * individual page still enforces its own exact requirement via
 * requirePlatformPermission (Partners/Requests/Content) or requireOwner
 * (everything else). Fixes the gap where a team member granted e.g.
 * partners_view could never reach /admin/partners at all, because this
 * layout's own gate — previously plain requireListingsAccess — redirected
 * them home before their page-level check ever ran.
 */
export async function requireAdminAreaAccess(
  locale: Locale,
  redirectTo: string
): Promise<{ userId: string; role: "owner" | "business_owner" | "team_member" } | null> {
  if (!isSupabaseConfigured()) return null;

  const user = await requireSignedIn(locale, redirectTo);
  const role = await getRole(user.id);

  if (role === "owner" || role === "business_owner") {
    return { userId: user.id, role };
  }

  const count = await activeGrantCount("team_platform_permissions", user.id);

  if (!count) {
    redirect(`/${locale}`);
  }

  return { userId: user.id, role: "team_member" };
}
