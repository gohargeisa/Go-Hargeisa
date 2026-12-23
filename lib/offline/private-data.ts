import { idbClear } from "@/lib/offline/db";
import { CONTENT_CACHE, FAVORITES_STORE, OFFLINE_OWNER_STORAGE_KEY, RECENTLY_VIEWED_STORE } from "@/lib/offline/constants";

/**
 * What one signed-in person leaves on a (possibly shared) device, and when it is removed.
 *
 * Private pages are never cached at all (see isExcludedPath in public/sw.js). But every cached PUBLIC
 * page also carries the visitor's own name in its header, a partner page may show their points, and
 * the offline sheet lists their saved and recently viewed places. All of it goes when they sign out
 * or when somebody else is signed in on this browser.
 *
 * Browser-only; every step is independent and never throws (private mode, storage disabled).
 */
async function attempt(step: () => unknown): Promise<void> {
  try {
    await step();
  } catch {
    // best effort: one unavailable store must not keep the others from being cleared
  }
}

export async function clearPreviousUserData(): Promise<void> {
  await Promise.all([
    // Only this app's page cache. A page still being fetched writes into the deleted cache, not a new one.
    attempt(() => (typeof caches === "undefined" ? undefined : caches.delete(CONTENT_CACHE))),
    attempt(() => idbClear(FAVORITES_STORE)),
    attempt(() => idbClear(RECENTLY_VIEWED_STORE)),
    attempt(() => window.localStorage.removeItem(OFFLINE_OWNER_STORAGE_KEY)),
  ]);
}

/** The account this device's offline copies were made for, if any. */
export function getOfflineOwner(): string | null {
  try {
    return window.localStorage.getItem(OFFLINE_OWNER_STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * Call whenever it is known who is signed in (see session-watch.ts). Clears when the person changed, however that
 * happened (sign-out in another tab, an expired session, a different account signing in).
 * `signedOut` = definitely nobody any more; a missing user on its own can also mean "offline".
 */
export async function syncOfflineOwner(userId: string | null, signedOut: boolean): Promise<void> {
  const previous = getOfflineOwner();
  if (signedOut || (userId && previous && previous !== userId)) await clearPreviousUserData();
  if (userId) await attempt(() => window.localStorage.setItem(OFFLINE_OWNER_STORAGE_KEY, userId));
}
