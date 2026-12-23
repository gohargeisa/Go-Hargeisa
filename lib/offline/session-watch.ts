import { isTransientAuthError, type SupabaseLikeError } from "@/lib/utils/supabase-errors";
import { OFFLINE_OWNER_STORAGE_KEY } from "@/lib/offline/constants";
import { getOfflineOwner, syncOfflineOwner } from "@/lib/offline/private-data";

/**
 * Notices, in EVERY open tab, that the signed-in person is no longer the one this page was made for:
 * signed out here or in another tab, session expired, revoked from another device, or another account
 * signed in. supabase-js alone is not enough — when the server ends the session it removes the
 * cookies, and the browser then just starts up "with no session": no SIGNED_OUT event is ever sent.
 *
 * "No session" must be a definite answer. A failed token refresh (offline, Supabase slow) proves
 * nothing and changes nothing: the person keeps their page and their offline copies.
 */
type Session = { user?: { id: string } | null } | null;
export interface SessionSource {
  onAuthStateChange(callback: (event: string, session: Session) => void): { data: { subscription: { unsubscribe(): void } } };
  getSession(): Promise<{ data: { session: Session }; error: SupabaseLikeError | null }>;
}

/** The page was rendered for somebody, but the server does not say who (the header has a name only). */
const SOMEBODY = Symbol("somebody");

const LOCAL_SIGN_OUT_MS = 15_000;
let localSignOutUntil = 0;
/** The sign-out buttons navigate by themselves; without this the same tab would also be refreshed.
 * It lapses by itself, so a sign-out that failed never hides a later one from this tab. */
export function expectLocalSignOut(): void {
  localSignOutUntil = Date.now() + LOCAL_SIGN_OUT_MS;
}

export function watchSession(
  auth: SessionSource,
  options: {
    /** The page was rendered with a signed-in header. */
    renderedSignedIn: boolean;
    /** The person changed; the stored copies of the previous one are already gone. `null` = nobody. */
    onChange(userId: string | null, change: { startedHere: boolean }): void;
  },
): () => void {
  let known: string | null | typeof SOMEBODY = options.renderedSignedIn ? SOMEBODY : null;
  let stopped = false;

  async function settle(userId: string | null) {
    const previous = known;
    const owner = getOfflineOwner();
    const startedHere = userId === null && Date.now() < localSignOutUntil;
    known = userId;
    // A visitor who was never signed in keeps their offline copies: nothing to clear.
    await syncOfflineOwner(userId, userId === null && (previous !== null || owner !== null));
    if (stopped || previous === null || previous === userId) return;
    // Rendered for "somebody" and somebody is signed in: the same person, unless this device's copies
    // (this page may be one of them) were made for another account.
    if (previous === SOMEBODY && userId !== null && (owner === null || owner === userId)) return;
    options.onChange(userId, { startedHere });
  }

  async function check() {
    try {
      const { data, error } = await auth.getSession();
      if (stopped) return;
      const userId = data.session?.user?.id ?? null;
      if (userId === null && isTransientAuthError(error)) return; // could not find out
      // Also when this page was already rendered signed out: copies of the last person may remain.
      if (userId !== known || (userId === null && getOfflineOwner() !== null)) await settle(userId);
    } catch {
      // could not find out
    }
  }

  const { data } = auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") void settle(null);
    else if (session?.user) void settle(session.user.id);
    // Start-up without a session: ask once more, outside this callback (supabase-js holds a lock here).
    else setTimeout(() => void check(), 0);
  });

  // Another tab may have ended the session while this one was in the background or restored from history.
  const onVisible = () => {
    if (document.visibilityState === "visible") void check();
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === OFFLINE_OWNER_STORAGE_KEY || event.key === null) void check();
  };
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("pageshow", onVisible);
  window.addEventListener("storage", onStorage);

  return () => {
    stopped = true;
    data.subscription.unsubscribe();
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("pageshow", onVisible);
    window.removeEventListener("storage", onStorage);
  };
}
