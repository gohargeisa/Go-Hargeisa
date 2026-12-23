/**
 * Sections whose pages show one signed-in person's own data. Same list, kept by hand, in
 * public/sw.js (EXCLUDED_PATH_RE, which also excludes /auth): a scratch test checks they match.
 *
 * Used when the signed-in person changes while such a page is open in a tab: the tab is reloaded
 * from the server (which then decides: sign-in page with ?next=, or the new person's page). Next.js
 * 14.2's router.refresh() follows the server's redirect but keeps the OLD address in the address bar.
 */
export const PRIVATE_SECTIONS = ["dashboard", "admin", "business", "branches", "rewards"] as const;

const PRIVATE_PATH = new RegExp(`^/(${PRIVATE_SECTIONS.join("|")})(/|$)`);

/** "/en/dashboard?tab=orders" → true. Language prefix, case and repeated slashes do not matter. */
export function isPrivatePath(pathname: string): boolean {
  let path = pathname.split(/[?#]/, 1)[0];
  try {
    path = decodeURIComponent(path);
  } catch {
    // malformed escape: compare as it is
  }
  path = path.toLowerCase().replace(/[\\/]+/g, "/").replace(/^\/[a-z]{2}(?=\/|$)/, "");
  return PRIVATE_PATH.test(path);
}
