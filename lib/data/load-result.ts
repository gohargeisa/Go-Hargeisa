/**
 * What a list loader returns, so a page can tell "loaded, nothing there" (`ok` with an empty list)
 * from "could not load" (`ok: false`). A failed read must never become an empty list: the person
 * would be told they have no orders / messages when the server simply did not answer.
 *
 * Every failure counts (network, session, server, refused by the database) — not only temporary ones.
 */
export type LoadResult<T> = { ok: true; data: T } | { ok: false };

export function loaded<T>(data: T): LoadResult<T> {
  return { ok: true, data };
}

/** Logs the real reason on the server (no row data) and returns the failure the page renders. */
export function loadFailed(what: string, error?: { code?: string | null; message?: string | null } | null): { ok: false } {
  console.error(`[load] ${what} failed:`, error?.code || "-", error?.message || "no session or no answer");
  return { ok: false };
}
