import "server-only";
import { requireUser } from "@/lib/supabase/guards";
import { getCentralScope, type CentralScope } from "@/lib/auth/branch-access";
import { previewCentralScope } from "@/lib/branches/console-context";
import type { Locale } from "@/lib/i18n/config";
import { AUTH_UNAVAILABLE, unlessUnavailable } from "@/lib/auth/unavailable-error";

/**
 * Gate for every central supervisor page. Real use: signed-in user whose
 * central role (supervisor / platform owner) comes from the database; anyone
 * else gets null and the page renders the localized not-found view (no hint the
 * page exists; a thrown notFound() crashed into the error page — see
 * components/shared/inline-not-found.tsx). Local preview (dev only, no
 * database): the "supervisor" persona, read-only.
 */
export async function resolveCentralPage(locale: Locale, path: string, as: string | undefined): Promise<{ scope: CentralScope; preview: boolean; query: string } | null | "unavailable"> {
  const pv = previewCentralScope(as);
  if (pv === null) return null;
  if (pv) return { scope: pv, preview: true, query: pv.isPlatformOwner ? "?as=platform" : "?as=supervisor" };
  const user = await requireUser(locale, path);
  if (!user) return null;
  // "unavailable": the role read could not be answered → the page renders InlineAuthUnavailable.
  const scope = await unlessUnavailable(getCentralScope());
  if (scope === AUTH_UNAVAILABLE) return "unavailable";
  if (!scope) return null;
  return { scope, preview: false, query: "" };
}
