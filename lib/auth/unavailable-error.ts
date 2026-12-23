/**
 * "We could not check" is not an answer. Thrown when Supabase did not answer in time (or answered
 * with a network / 5xx error), so the caller must neither send the person to sign-in, nor tell them
 * they are not allowed, nor show them an empty screen.
 *
 * It fails CLOSED: throwing stops the page from rendering anything; app/[locale]/error.tsx shows a
 * translated message with a retry. `digest` is the only field Next.js passes to the browser in
 * production, and it keeps a digest that is already set — that is how error.tsx tells them apart.
 *
 * Plain module (no server-only imports): shared by the guards, the data layer and error.tsx.
 */
export const AUTH_UNAVAILABLE_DIGEST = "GH_AUTH_UNAVAILABLE";
export const DATA_UNAVAILABLE_DIGEST = "GH_DATA_UNAVAILABLE";

export class AuthUnavailableError extends Error {
  readonly digest = AUTH_UNAVAILABLE_DIGEST;
  constructor() {
    super("Could not verify the session or the account's access right now.");
    this.name = "AuthUnavailableError";
  }
}

/** True for AuthUnavailableError, also across separately bundled copies of this module (digest only). */
export function isAuthUnavailable(error: unknown): boolean {
  return !!error && typeof error === "object" && (error as { digest?: unknown }).digest === AUTH_UNAVAILABLE_DIGEST;
}

/** True for DataUnavailableError (digest only, works across module copies). */
export function isDataUnavailable(error: unknown): boolean {
  return !!error && typeof error === "object" && (error as { digest?: unknown }).digest === DATA_UNAVAILABLE_DIGEST;
}

/** Marker returned by unlessUnavailable when the access check could not be answered. */
export const AUTH_UNAVAILABLE = Symbol("auth-unavailable");

/**
 * The result of `work`, or AUTH_UNAVAILABLE when it threw AuthUnavailableError. Every other error
 * (including Next.js redirects) is re-thrown unchanged. For pages that must RENDER the
 * "could not verify" view instead of throwing (see components/shared/inline-auth-unavailable.tsx).
 */
export async function unlessUnavailable<T>(work: Promise<T>): Promise<T | typeof AUTH_UNAVAILABLE> {
  try {
    return await work;
  } catch (error) {
    if (isAuthUnavailable(error)) return AUTH_UNAVAILABLE;
    throw error;
  }
}

export class DataUnavailableError extends Error {
  readonly digest = DATA_UNAVAILABLE_DIGEST;
  constructor(what: string) {
    super(`Could not load ${what} right now.`);
    this.name = "DataUnavailableError";
  }
}
