import { createClient } from "@/lib/supabase/server";
import { loaded, loadFailed, type LoadResult } from "./load-result";

/**
 * Contact-form messages for the platform owner's inbox (/admin/messages).
 *
 * Always read with the signed-in user's own client — never the service role:
 * the "Platform owner reads contact messages" policy (migration
 * 20261219000001) is what decides who may read them, so any other account
 * simply gets nothing back. There is deliberately no update or delete here.
 */
export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  subject: string | null;
  message: string;
  createdAt: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Row = { id: string; name: string; email: string; subject: string | null; message: string; created_at: string };

function map(row: Row): ContactMessage {
  return { id: row.id, name: row.name, email: row.email, subject: row.subject, message: row.message, createdAt: row.created_at };
}

export async function getContactMessagesForAdmin(limit = 200): Promise<LoadResult<ContactMessage[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("contact_messages" as never)
    .select("id, name, email, subject, message, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error || !data) return loadFailed("contact messages", error);
  return loaded((data as Row[]).map(map));
}

/** One message; `data: null` when the id is malformed, missing, or not readable by this account. */
export async function getContactMessageForAdmin(id: string): Promise<LoadResult<ContactMessage | null>> {
  if (!UUID.test(id)) return loaded(null);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("contact_messages" as never)
    .select("id, name, email, subject, message, created_at")
    .eq("id", id)
    .maybeSingle();
  if (error) return loadFailed("contact message", error);
  return loaded(data ? map(data as Row) : null);
}
