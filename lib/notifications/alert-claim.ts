/**
 * Several open tabs each run their own notification store, so each would alert the same new
 * notification. The first tab to claim an id in localStorage plays the sound; the others stay
 * quiet. (The native notification is also tagged with the id, which the browser itself collapses.)
 * Best-effort: with storage unavailable (private mode, blocked) every tab simply alerts as before.
 */
const PREFIX = "gh:notif-alerted:";
const KEEP_MS = 24 * 60 * 60 * 1000;

export function claimNotificationAlert(id: string, storage: Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length"> | null = safeStorage(), now = Date.now()): boolean {
  if (!storage) return true;
  try {
    const key = PREFIX + id;
    if (storage.getItem(key)) return false;
    storage.setItem(key, String(now));
    prune(storage, now);
    return true;
  } catch {
    return true;
  }
}

function prune(storage: Pick<Storage, "getItem" | "removeItem" | "key" | "length">, now: number) {
  const stale: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key || !key.startsWith(PREFIX)) continue;
    const at = Number(storage.getItem(key));
    if (!Number.isFinite(at) || now - at > KEEP_MS) stale.push(key);
  }
  stale.forEach((key) => storage.removeItem(key));
}

function safeStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}
