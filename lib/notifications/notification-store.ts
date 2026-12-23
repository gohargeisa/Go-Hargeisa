import type { Notification } from "@/types";

/**
 * ONE in-memory copy of the signed-in user's notifications per browser tab.
 *
 * Why: the header renders two bells (desktop + mobile, both always mounted) and the
 * notification pages render a full list. Each used to keep its own copy, so marking
 * a notification read in one left the others (and the unread badge) stale, and a new
 * notification played the sound / showed the native alert once PER copy.
 *
 * Every view now reads this store, so one change is seen everywhere, and each new
 * notification is alerted at most once. This module is framework-free (no React, no
 * network): the server calls come in through `NotificationApi`, which keeps the
 * merge / count / alert rules unit-testable on their own.
 *
 * Count rule: the unread number is only ever SET from a server count that is known to
 * be current (no local change started or finished since the read began). In between,
 * it moves by exactly the local actions (read / read-all / delete) and by live inserts
 * that were never seen before — never by older rows that simply came into view.
 */

export interface NotificationSnapshot {
  userId: string;
  items: Notification[];
  unread: number;
  /** The page size that was asked for: fewer items back means the list is complete. */
  limit: number;
}

export interface NotificationApi {
  /** `null` = signed out. Throws on failure (the store then keeps what it has). */
  fetchSnapshot(limit: number): Promise<NotificationSnapshot | null>;
  fetchOlder(beforeCreatedAt: string, limit: number): Promise<Notification[]>;
  markRead(id: string): Promise<{ ok: boolean }>;
  markAllRead(): Promise<{ ok: boolean }>;
  remove(id: string): Promise<{ ok: boolean }>;
}

export interface NotificationState {
  userId: string | null;
  /** Newest first. */
  items: Notification[];
  unread: number;
  /** A first server read (or server-rendered seed) has landed. */
  ready: boolean;
  /** The last read failed and there is nothing to show yet: say so, never "no notifications". */
  loadFailed: boolean;
  /** Every older notification is already in `items`. */
  olderExhausted: boolean;
  loadingMore: boolean;
}

export type AlertHandler = (n: Notification) => void;

export const SNAPSHOT_LIMIT = 20;
/** A server-rendered seed is not trusted for the COUNT this soon after a local change. */
const SEED_TRUST_AFTER_MUTATION_MS = 10_000;

const EMPTY: NotificationState = { userId: null, items: [], unread: 0, ready: false, loadFailed: false, olderExhausted: false, loadingMore: false };

const time = (n: Notification) => Date.parse(n.createdAt) || 0;
const newestFirst = (a: Notification, b: Notification) => time(b) - time(a) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);

export function createNotificationStore(api: NotificationApi, opts: { now?: () => number } = {}) {
  const now = opts.now ?? (() => Date.now());
  let state: NotificationState = EMPTY;
  const listeners = new Set<() => void>();
  /** Every id this tab has seen for the current user (dedupes realtime vs polling vs seeds). */
  const known = new Set<string>();
  /** Deleted here — never brought back by a read that started before the delete. */
  const deleted = new Set<string>();
  const alerted = new Set<string>();
  /** Newest created_at seen: only rows newer than this can be "new" for an alert. */
  let newestSeen = 0;
  /** Bumped by every local change; a server read is authoritative only if it did not move. */
  let epoch = 0;
  let inflight = 0;
  let lastMutationAt = -Infinity;
  let refreshing: Promise<void> | null = null;
  let lastRefreshAt = -Infinity;
  const alertHandlers: AlertHandler[] = [];

  function set(next: Partial<NotificationState>) {
    state = { ...state, ...next };
    listeners.forEach((l) => l());
  }

  function resetFor(userId: string | null) {
    known.clear();
    deleted.clear();
    alerted.clear();
    newestSeen = 0;
    epoch++;
    state = { ...EMPTY, userId };
  }

  function alert(n: Notification) {
    if (alerted.has(n.id)) return;
    alerted.add(n.id);
    const handler = alertHandlers[alertHandlers.length - 1]; // ONE handler, however many views are mounted
    try {
      handler?.(n);
    } catch {
      // an alert must never break the notification list
    }
  }

  /** Merge rows into the list. `authoritative`: the server's read/unread state wins for rows we already have. */
  function mergeItems(incoming: Notification[], authoritative: boolean): Notification[] {
    const byId = new Map(state.items.map((n) => [n.id, n]));
    for (const n of incoming) {
      if (deleted.has(n.id)) continue;
      if (!byId.has(n.id) || authoritative) byId.set(n.id, n);
    }
    return [...byId.values()].sort(newestFirst);
  }

  function ingest(snap: NotificationSnapshot, mode: { authoritative: boolean; alert: boolean }) {
    if (state.userId !== snap.userId) resetFor(snap.userId);
    const wasReady = state.ready;
    const threshold = newestSeen;
    const fresh = snap.items.filter((n) => !known.has(n.id) && !deleted.has(n.id));
    const items = mergeItems(snap.items, mode.authoritative);
    for (const n of snap.items) {
      known.add(n.id);
      newestSeen = Math.max(newestSeen, time(n));
    }
    set({
      items,
      // first load: take the server count; afterwards only a current read may set it
      unread: !wasReady || mode.authoritative ? snap.unread : state.unread,
      ready: true,
      loadFailed: false,
      olderExhausted: state.olderExhausted || snap.items.length < snap.limit,
    });
    if (mode.alert && wasReady) {
      for (const n of fresh) if (!n.isRead && time(n) > threshold) alert(n);
    }
  }

  async function refresh(limit = SNAPSHOT_LIMIT): Promise<void> {
    if (refreshing) return refreshing;
    const startEpoch = epoch;
    lastRefreshAt = now();
    refreshing = (async () => {
      try {
        const snap = await api.fetchSnapshot(limit);
        if (!snap) {
          if (state.userId !== null || !state.ready) {
            resetFor(null);
            set({ ready: true, olderExhausted: true });
          }
          return;
        }
        ingest(snap, { authoritative: epoch === startEpoch && inflight === 0, alert: true });
      } catch {
        // offline / server error: keep the current list and count
        if (!state.ready) set({ loadFailed: true });
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  }

  async function mutate(apply: () => void, call: () => Promise<{ ok: boolean }>, rollback: () => void) {
    epoch++;
    inflight++;
    apply();
    let ok = false;
    try {
      ok = (await call()).ok;
    } catch {
      ok = false;
    }
    inflight--;
    epoch++;
    lastMutationAt = now();
    if (!ok) rollback();
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** The one alert (sound + native notification) for a genuinely new notification. */
    registerAlertHandler(handler: AlertHandler) {
      alertHandlers.push(handler);
      return () => {
        const i = alertHandlers.lastIndexOf(handler);
        if (i >= 0) alertHandlers.splice(i, 1);
      };
    },
    /** Forget everything (sign-out / a different user signed in on this tab). */
    clear() {
      resetFor(null);
      listeners.forEach((l) => l());
    },
    refresh,
    msSinceLastRefresh: () => now() - lastRefreshAt,
    /** First read for views with no server-rendered data (the header bell); shared by every caller. */
    ensureLoaded() {
      if (!state.ready && !refreshing) void refresh();
      return refreshing ?? Promise.resolve();
    },
    /** Server-rendered first page (notification pages). Never alerts; trusted for the count only when no local change is recent. */
    seed(snap: NotificationSnapshot) {
      const trusted = inflight === 0 && now() - lastMutationAt > SEED_TRUST_AFTER_MUTATION_MS;
      ingest(snap, { authoritative: trusted, alert: false });
    },
    /** A row pushed by Realtime. Ignored if already known (polling may have brought it first). */
    receive(n: Notification) {
      if (!state.ready || state.userId === null || known.has(n.id) || deleted.has(n.id)) return;
      const threshold = newestSeen;
      known.add(n.id);
      newestSeen = Math.max(newestSeen, time(n));
      set({ items: mergeItems([n], false), unread: state.unread + (n.isRead ? 0 : 1) });
      if (!n.isRead && time(n) > threshold) alert(n);
    },
    markRead(id: string) {
      const target = state.items.find((n) => n.id === id);
      if (!target || target.isRead) return Promise.resolve();
      const readAt = new Date(now()).toISOString();
      return mutate(
        () => set({ items: state.items.map((n) => (n.id === id ? { ...n, isRead: true, readAt } : n)), unread: Math.max(0, state.unread - 1) }),
        () => api.markRead(id),
        () => {
          const cur = state.items.find((n) => n.id === id);
          if (!cur || !cur.isRead) return;
          set({ items: state.items.map((n) => (n.id === id ? { ...n, isRead: false, readAt: null } : n)), unread: state.unread + 1 });
        },
      );
    },
    markAllRead() {
      const wasUnread = new Set(state.items.filter((n) => !n.isRead).map((n) => n.id));
      const previousUnread = state.unread;
      if (previousUnread === 0 && wasUnread.size === 0) return Promise.resolve();
      const readAt = new Date(now()).toISOString();
      return mutate(
        () => set({ items: state.items.map((n) => (n.isRead ? n : { ...n, isRead: true, readAt })), unread: 0 }),
        () => api.markAllRead(),
        () =>
          set({
            items: state.items.map((n) => (wasUnread.has(n.id) ? { ...n, isRead: false, readAt: null } : n)),
            // anything that arrived meanwhile is already counted on top of the optimistic 0
            unread: state.unread + previousUnread,
          }),
      );
    },
    remove(id: string) {
      const target = state.items.find((n) => n.id === id);
      if (!target) return Promise.resolve();
      return mutate(
        () => {
          deleted.add(id);
          set({ items: state.items.filter((n) => n.id !== id), unread: Math.max(0, state.unread - (target.isRead ? 0 : 1)) });
        },
        () => api.remove(id),
        () => {
          deleted.delete(id);
          set({ items: mergeItems([target], false), unread: state.unread + (target.isRead ? 0 : 1) });
        },
      );
    },
    async loadMore(pageSize = SNAPSHOT_LIMIT) {
      if (state.loadingMore || state.olderExhausted || state.items.length === 0) return;
      const userId = state.userId;
      set({ loadingMore: true });
      try {
        const older = await api.fetchOlder(state.items[state.items.length - 1].createdAt, pageSize);
        if (state.userId !== userId) return;
        for (const n of older) known.add(n.id);
        // older rows are already inside the server's unread count: the count does not move
        set({ items: mergeItems(older, false), olderExhausted: older.length < pageSize });
      } catch {
        // keep the list as it is; the button stays available
      } finally {
        set({ loadingMore: false });
      }
    },
  };
}

export type NotificationStore = ReturnType<typeof createNotificationStore>;
