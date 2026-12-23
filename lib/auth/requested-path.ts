/**
 * The page (with its query string, e.g. ?tab=orders) a private-page request asked for, so sign-in
 * can return the person exactly there. middleware.ts writes it on the request as this header, always
 * overwriting whatever the browser sent; the page guards read it (a layout or page cannot see its
 * own URL). It only ever decides where to go AFTER sign-in — never whether someone may see a page.
 */
export const REQUESTED_PATH_HEADER = "x-gh-requested-path";

/** Path + query of a URL, without Next.js's internal `_rsc` cache-buster. */
export function pathWithSearch(url: { pathname: string; search: string }): string {
  const params = new URLSearchParams(url.search);
  if (!params.has("_rsc")) return url.pathname + url.search;
  params.delete("_rsc");
  const search = params.toString();
  return search ? `${url.pathname}?${search}` : url.pathname;
}

/**
 * Where to return after sign-in: the requested URL when it is the guarded page itself or a page
 * under it (a layout guards a whole section), otherwise the guard's own fixed path.
 */
export function returnPath(guardedPath: string, requested: string | null | undefined): string {
  if (!requested) return guardedPath;
  const pathname = requested.split("?")[0];
  return pathname === guardedPath || pathname.startsWith(`${guardedPath}/`) ? requested : guardedPath;
}

export function loginPath(locale: string, next: string): string {
  return `/${locale}/auth/login?next=${encodeURIComponent(next)}`;
}
