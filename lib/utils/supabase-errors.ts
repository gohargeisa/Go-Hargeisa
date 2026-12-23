/**
 * Telling a TEMPORARY failure (network down, Supabase slow or restarting, a timeout) apart from a
 * real answer ("no such row", "not allowed"). The difference matters to the people using the
 * dashboard: "you are not allowed" makes them stop, "could not reach the server, try again" makes
 * them retry. Before this, a slow Supabase response during the access check was reported as
 * "Not authorized." (order-status investigation, 2026-12-21).
 *
 * Plain module (no server-only imports): used by server actions and their tests.
 */

/** Shape shared by PostgREST errors ({ code, message }) and supabase-js auth errors ({ name, status }). */
export interface SupabaseLikeError {
  code?: string | null;
  message?: string | null;
  name?: string | null;
  status?: number | null;
}

/** PostgreSQL / PostgREST codes that mean "try again", not "no". */
const TRANSIENT_CODES = new Set([
  "57014", // statement timeout / query cancelled
  "57P01", "57P02", "57P03", // server shutting down / cannot connect now
  "53300", // too many connections
  "40001", "40P01", // serialization failure / deadlock — safe to retry
  "PGRST000", "PGRST001", "PGRST002", "PGRST003", // PostgREST: database unreachable / schema cache / pool timeout
]);

const NETWORK_MESSAGE = /fetch failed|failed to fetch|network|timed? ?out|timeout|ECONN|ENOTFOUND|EAI_AGAIN|socket hang up|aborted/i;

/** Any database/PostgREST error (pass the response `status` when available). */
export function isTransientDbError(error: SupabaseLikeError | null | undefined, httpStatus?: number | null): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  if (TRANSIENT_CODES.has(code) || code.startsWith("08")) return true; // 08xxx = connection exceptions
  const status = httpStatus ?? error.status ?? null;
  if (status === 0 || (typeof status === "number" && status >= 500)) return true;
  // supabase-js reports a failed fetch as { code: "", message: "TypeError: fetch failed" }
  return !code && NETWORK_MESSAGE.test(error.message ?? "");
}

/**
 * For reads that decide what someone may see or do (role, ownership, grants): could the answer not be
 * obtained? Besides temporary failures this covers 429 / 408 (busy) and 401 (the session token
 * expired or was refused between the sign-in check and this read) — none of them says "not allowed".
 * A real refusal (403 / 42501) or "no such row" is still an answer. Callers must never grant access.
 */
export function isAccessCheckUnavailable(error: SupabaseLikeError | null | undefined, httpStatus?: number | null): boolean {
  if (!error) return false;
  if (isTransientDbError(error, httpStatus)) return true;
  const status = httpStatus ?? error.status ?? null;
  return status === 401 || status === 408 || status === 429 || /^PGRST30[0-3]$/.test(error.code ?? "");
}

/** supabase.auth.getUser() error: retryable (network / 5xx / rate limit) vs. "no valid session". */
export function isTransientAuthError(error: SupabaseLikeError | null | undefined): boolean {
  if (!error) return false;
  if (error.name === "AuthRetryableFetchError") return true;
  // An answer that was not Auth's own JSON (a proxy / gateway page) says nothing about the session.
  if (error.name === "AuthUnknownError") return true;
  if (error.name === "AuthSessionMissingError") return false;
  const status = error.status ?? null;
  if (status === 0 || (typeof status === "number" && status >= 500)) return true;
  if (status === 408 || status === 429) return true; // request timeout / rate limited
  if (typeof status === "number" && status >= 400) return false;
  return NETWORK_MESSAGE.test(error.message ?? "");
}
