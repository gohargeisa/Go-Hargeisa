import type { User } from "@supabase/supabase-js";
import { isTransientAuthError, type SupabaseLikeError } from "@/lib/utils/supabase-errors";

/**
 * The three possible outcomes of asking Supabase Auth who is signed in. `unavailable` (network
 * error, 5xx, rate limit, timeout) is deliberately separate from `signed_out`: only a definite
 * answer may send someone to the sign-in page, and only `signed_in` ever grants anything.
 */
export type AuthResult = { status: "signed_in"; user: User } | { status: "signed_out" } | { status: "unavailable" };

export function toAuthResult(user: User | null | undefined, error: SupabaseLikeError | null | undefined): AuthResult {
  if (error) return { status: isTransientAuthError(error) ? "unavailable" : "signed_out" };
  return user ? { status: "signed_in", user } : { status: "signed_out" };
}
