import "server-only";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/supabase/guards";
import { getCentralScope, type CentralScope } from "@/lib/auth/branch-access";
import { previewCentralScope } from "@/lib/branches/console-context";
import type { Locale } from "@/lib/i18n/config";

/**
 * Gate for every central supervisor page. Real use: signed-in user whose
 * central role (supervisor / platform owner) comes from the database; anyone
 * else gets a plain 404 (no hint the page exists). Local preview (dev only, no
 * database): the "supervisor" persona, read-only.
 */
export async function resolveCentralPage(locale: Locale, path: string, as: string | undefined): Promise<{ scope: CentralScope; preview: boolean; query: string }> {
  const pv = previewCentralScope(as);
  if (pv === null) notFound();
  if (pv) return { scope: pv, preview: true, query: pv.isPlatformOwner ? "?as=platform" : "?as=supervisor" };
  const user = await requireUser(locale, path);
  if (!user) notFound();
  const scope = await getCentralScope();
  if (!scope) notFound();
  return { scope, preview: false, query: "" };
}
