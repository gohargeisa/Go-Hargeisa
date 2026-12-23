"use server";

import { createClient } from "@/lib/supabase/server";
import { mapNotification } from "@/lib/data/mappers";
import { isTransientAuthError } from "@/lib/utils/supabase-errors";
import type { Notification } from "@/types";

export type NotificationType = "success" | "error" | "warning" | "info";

/** @deprecated Every notification is written by a SECURITY DEFINER DB
 * trigger now (see supabase/migrations/20260801000005_notifications_system.sql)
 * so it works regardless of who/what triggered the source row. Kept only
 * because nothing else in this file needs to change to keep it callable;
 * calling it directly still requires an INSERT policy this table doesn't
 * grant to regular sessions, so it will no-op for non-owner callers. */
export async function createNotification(
  userId: string,
  title: string,
  message?: string,
  type: NotificationType = "info",
  actionUrl?: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const supabase = await createClient();

    const { error } = await supabase.from("notifications").insert({
      user_id: userId,
      title,
      message: message || null,
      type,
      action_url: actionUrl || null,
    });

    if (error) {
      console.warn("Failed to create notification:", error.message);
      return { ok: false, error: error.message };
    }

    return { ok: true };
  } catch (err) {
    console.warn("Error creating notification:", err);
    return { ok: false, error: "Failed to create notification" };
  }
}

export interface NotificationSnapshot {
  userId: string;
  items: Notification[];
  unread: number;
  /** The page size asked for — fewer items back means the list is complete. */
  limit: number;
}

/**
 * One consistent read of the signed-in user's newest notifications AND the
 * unread count, for the shared client store (lib/notifications/). One auth
 * check instead of two, and both values come from the same moment, so the
 * badge and the list never disagree. `null` ONLY when signed out; a failed
 * read throws (the caller keeps its current state). The list query
 * is still scoped by user_id on top of RLS (select own rows only).
 */
export async function getNotificationSnapshot(limit = 20): Promise<NotificationSnapshot | null> {
  const size = Math.min(Math.max(Math.trunc(limit) || 20, 1), 50);
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    // "Could not check who is signed in" is a failure too, not a sign-out.
    if (isTransientAuthError(authError)) throw new Error("notification snapshot: auth unavailable");
    if (!user) return null;

    const [list, count] = await Promise.all([
      supabase.from("notifications").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(size),
      supabase.from("notifications").select("*", { count: "exact", head: true }).eq("user_id", user.id).eq("is_read", false),
    ]);
    // An error is NOT "signed out": throw, so the client keeps what it has instead of clearing it.
    if (list.error || count.error) throw new Error("notification snapshot failed");
    return {
      userId: user.id,
      items: (list.data ?? []).map((row) => mapNotification(row as never)),
      unread: count.count ?? 0,
      limit: size,
    };
  } catch (err) {
    console.warn("Error fetching notification snapshot:", err instanceof Error ? err.message : err);
    throw new Error("notification snapshot failed");
  }
}

/** Cursor-based pagination for the full-page notification list (infinite
 * scroll / "Load more") — keeps every page's query on the
 * idx_notifications_user_created(user_id, created_at desc) index instead of
 * an OFFSET that gets slower the deeper a user scrolls. Throws when the page
 * could not be read: an empty page means "no older notifications", and the
 * list would hide its "Load more" button for good. */
export async function getMoreNotifications(beforeCreatedAt: string, limit = 20): Promise<Notification[]> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (isTransientAuthError(authError)) throw new Error("auth unavailable");
    if (!user) return [];

    const { data, error } = await supabase
      .from("notifications")
      .select("*")
      .eq("user_id", user.id)
      .lt("created_at", beforeCreatedAt)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) throw new Error(error.message);

    return (data ?? []).map((row) => mapNotification(row as never));
  } catch (err) {
    console.warn("Error fetching more notifications:", err instanceof Error ? err.message : err);
    throw new Error("older notifications failed");
  }
}

export async function markNotificationAsRead(notificationId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return { ok: false, error: "Not authenticated" };

    const { error } = await supabase
      .from("notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("id", notificationId)
      .eq("user_id", user.id);

    if (error) {
      return { ok: false, error: error.message };
    }

    return { ok: true };
  } catch (err) {
    return { ok: false, error: "Failed to mark as read" };
  }
}

export async function markAllNotificationsAsRead(): Promise<{ ok: boolean; error?: string }> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return { ok: false, error: "Not authenticated" };

    const { error } = await supabase
      .from("notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("user_id", user.id)
      .eq("is_read", false);

    if (error) {
      return { ok: false, error: error.message };
    }

    return { ok: true };
  } catch (err) {
    return { ok: false, error: "Failed to mark all as read" };
  }
}

export async function deleteNotification(notificationId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return { ok: false, error: "Not authenticated" };

    const { error } = await supabase
      .from("notifications")
      .delete()
      .eq("id", notificationId)
      .eq("user_id", user.id);

    if (error) {
      return { ok: false, error: error.message };
    }

    return { ok: true };
  } catch (err) {
    return { ok: false, error: "Failed to delete notification" };
  }
}
