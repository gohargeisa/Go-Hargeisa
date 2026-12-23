import "server-only";
import { cache } from "react";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { toAuthResult, type AuthResult } from "@/lib/auth/auth-result";
import { withTimeout } from "@/lib/utils/with-timeout";

/**
 * Upper bound for a page's own sign-in check. Without one, a hung Auth call left the page on its
 * loading skeleton with no way out; when it is reached the answer is "unavailable" (message + retry),
 * never "signed out". It is a ceiling, not a delay: a normal answer is used as soon as it arrives.
 */
export const PAGE_AUTH_TIMEOUT_MS = 15_000;

/**
 * The signed-in user for THIS request — one `auth.getUser()` (a network call
 * to Supabase Auth that verifies the session) shared by every caller in the
 * same server render: the [locale] layout's header (getHeaderUser),
 * requireUser() and getMyAccessibleBranches(). Previously each made its own
 * identical call.
 *
 * Request-scoped, never shared: React's cache() stores results in the cache
 * of the request currently being rendered (Next.js gives every request its
 * own), keyed by this function — so one visitor's user can never be returned
 * to another request. Outside a render (e.g. some Server Action paths) there
 * is no request cache and every call simply performs its own lookup.
 *
 * Fails closed: only `signed_in` carries a user. A missing or refused session
 * is `signed_out`; Auth unreachable, 5xx or too slow is `unavailable` — the
 * guards (requireUser & co.) send the first to sign-in and show "could not
 * verify, try again" for the second. Neither ever renders a private page.
 * Unexpected exceptions are NOT caught: they
 * propagate exactly as they did before this shared lookup existed (error
 * boundary — still no access), and Next.js's own control-flow errors are
 * never swallowed. Middleware keeps its own separate check (other runtime).
 */
export const getRequestAuth = cache(async function _getRequestAuth(): Promise<AuthResult> {
  if (!isSupabaseConfigured()) return { status: "signed_out" };
  const supabase = await createClient();
  return withTimeout(
    supabase.auth.getUser().then(({ data, error }) => toAuthResult(data.user, error)),
    PAGE_AUTH_TIMEOUT_MS,
    { status: "unavailable" } as const
  );
});

/**
 * The user only, for callers where "no user" is simply the safe display answer (the header) or an
 * extra restriction behind requireUser (branch access). Do NOT use it to decide on a sign-in
 * redirect: null here also covers "could not check".
 */
export async function getRequestUser(): Promise<User | null> {
  const auth = await getRequestAuth();
  return auth.status === "signed_in" ? auth.user : null;
}
