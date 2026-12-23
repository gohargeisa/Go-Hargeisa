"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { mapNotification } from "@/lib/data/mappers";
import {
  getNotificationSnapshot,
  getMoreNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  deleteNotification,
} from "@/lib/actions/notifications";
import { createNotificationStore, SNAPSHOT_LIMIT, type AlertHandler, type NotificationState } from "@/lib/notifications/notification-store";
import type { Notification } from "@/types";
import type { Database } from "@/types/database";

type NotificationRow = Database["public"]["Tables"]["notifications"]["Row"];

/**
 * How new notifications reach an open page:
 *  1. Supabase Realtime (INSERT on public.notifications, own rows only via RLS) — instant, but ONLY
 *     once the table is in the `supabase_realtime` publication. It is not on TEST (checked
 *     2026-12-21) and no migration adds it: see supabase/held-migrations/*_notifications_realtime.sql.
 *  2. A light poll of one server action (newest 20 + unread count, one auth check), only while the
 *     tab is visible, plus an immediate check when the tab regains focus / comes back online.
 *     Every 60 s until a Realtime event has actually arrived in this tab; then every 5 min as a
 *     safety net (Realtime proved itself).
 * Both feed the same store, which drops duplicates by id.
 */
const POLL_MS = 60_000;
const POLL_MS_WITH_REALTIME = 300_000;
const FOCUS_REFRESH_MIN_GAP_MS = 15_000;

const store = createNotificationStore({
  fetchSnapshot: (limit) => getNotificationSnapshot(limit),
  fetchOlder: (before, limit) => getMoreNotifications(before, limit),
  markRead: (id) => markNotificationAsRead(id),
  markAllRead: () => markAllNotificationsAsRead(),
  remove: (id) => deleteNotification(id),
});

// ---- sign-out / account switch: signing out is a client-side navigation here (no full reload), so
// the store would otherwise still hold the previous user's notifications when someone else signs in
// on the same tab. Cleared the moment the session's user is no longer the store's user.
let authWatched = false;
function watchAuth() {
  if (authWatched || !isSupabaseConfigured()) return;
  authWatched = true;
  createClient().auth.onAuthStateChange((_event, session) => {
    const owner = store.getState().userId;
    if (owner !== null && owner !== (session?.user?.id ?? null)) store.clear();
  });
}

// ---- live connection: one per tab, kept while at least one "live" view is mounted ----
let liveUsers = 0;
let stopLive: (() => void) | null = null;

function startLive(): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let realtimeConfirmed = false;
  let channel: RealtimeChannel | null = null;
  let channelUser: string | null = null;

  const visible = () => typeof document === "undefined" || document.visibilityState === "visible";
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(tick, realtimeConfirmed ? POLL_MS_WITH_REALTIME : POLL_MS);
  };
  const tick = () => {
    if (visible()) void store.refresh();
    schedule();
  };
  const onWake = () => {
    if (visible() && store.msSinceLastRefresh() > FOCUS_REFRESH_MIN_GAP_MS) void store.refresh();
  };

  const syncChannel = () => {
    const userId = store.getState().userId;
    if (userId === channelUser || !isSupabaseConfigured()) return;
    if (channel) void createClient().removeChannel(channel);
    channel = null;
    channelUser = userId;
    if (!userId) return;
    channel = createClient()
      .channel(`notifications-${userId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, (payload) => {
        realtimeConfirmed = true;
        store.receive(mapNotification(payload.new as NotificationRow));
      })
      .subscribe((status) => {
        // (re)connected: catch anything that arrived while the socket was down
        if (status === "SUBSCRIBED" && store.getState().ready) void store.refresh();
      });
  };

  const unsubscribeStore = store.subscribe(syncChannel);
  syncChannel();
  void store.ensureLoaded();
  schedule();
  document.addEventListener("visibilitychange", onWake);
  window.addEventListener("focus", onWake);
  window.addEventListener("online", onWake);

  return () => {
    if (timer) clearTimeout(timer);
    unsubscribeStore();
    document.removeEventListener("visibilitychange", onWake);
    window.removeEventListener("focus", onWake);
    window.removeEventListener("online", onWake);
    if (channel) void createClient().removeChannel(channel);
    channel = null;
    channelUser = null;
  };
}

function useLiveConnection(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    liveUsers += 1;
    if (liveUsers === 1) stopLive = startLive();
    return () => {
      liveUsers -= 1;
      if (liveUsers === 0) {
        stopLive?.();
        stopLive = null;
      }
    };
  }, [enabled]);
}

const getState = () => store.getState();
const EMPTY_SERVER_STATE: NotificationState = { userId: null, items: [], unread: 0, ready: false, loadFailed: false, olderExhausted: false, loadingMore: false };
const getServerState = () => EMPTY_SERVER_STATE;

function useStoreState(): NotificationState {
  return useSyncExternalStore(store.subscribe, getState, getServerState);
}

/**
 * The signed-in user's notifications, shared by every view in the tab (header bells, the
 * notification pages, the dashboard badge). Pass the server-rendered first page as `seed`
 * where a page has one; the header bell passes none and the store loads once for everyone.
 *
 * Until the store holds THIS user's data, a seeded view shows its own seed (so the server HTML
 * and the first client render match, and nothing flashes empty).
 */
export function useLiveNotifications(options: {
  seed?: { userId: string; items: Notification[]; unread: number } | null;
  pageSize?: number;
  /** Keep the live connection (polling / Realtime) open while mounted. */
  live?: boolean;
} = {}) {
  const { seed = null, pageSize = SNAPSHOT_LIMIT, live = true } = options;
  const state = useStoreState();
  useLiveConnection(live);
  useEffect(watchAuth, []);

  const seeded = useRef<unknown>(null);
  useEffect(() => {
    if (!seed || seeded.current === seed.items) return;
    seeded.current = seed.items;
    store.seed({ userId: seed.userId, items: seed.items, unread: seed.unread, limit: pageSize });
  }, [seed, pageSize]);

  const useStore = state.ready && (!seed || state.userId === seed.userId);
  const items = useStore ? state.items : seed?.items ?? [];
  const unreadCount = useStore ? state.unread : seed?.unread ?? 0;
  const hasMore = useStore ? !state.olderExhausted : (seed?.items.length ?? 0) >= pageSize;

  return {
    items,
    unreadCount,
    ready: useStore,
    /** The store has an answer for a signed-in user (not "signed out", not "still loading"). */
    loaded: state.ready && state.userId !== null,
    /** Nothing could be loaded yet — show the failure, not an empty list. */
    loadFailed: !useStore && !seed && state.loadFailed,
    retry: useCallback(() => store.refresh(), []),
    hasMore,
    isLoadingMore: state.loadingMore,
    markOneRead: useCallback((id: string) => store.markRead(id), []),
    markAllRead: useCallback(() => store.markAllRead(), []),
    deleteOne: useCallback((id: string) => store.remove(id), []),
    loadMore: useCallback(() => store.loadMore(pageSize), [pageSize]),
  };
}

/** Unread count for a badge rendered next to server data (dashboard tab badge). */
export function useUnreadNotificationCount(userId: string | null | undefined, fallback: number): number {
  const state = useStoreState();
  return state.ready && userId && state.userId === userId ? state.unread : fallback;
}

/**
 * Registers the tab's single "new notification" alert (sound + native notification). Several
 * views may register; only the most recently mounted one is called, once per notification.
 */
export function useNotificationAlert(handler: AlertHandler) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => store.registerAlertHandler((n) => ref.current(n)), []);
}
