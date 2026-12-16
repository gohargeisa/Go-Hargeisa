import "server-only";
import { getPreviewBranches } from "@/lib/data/branches";
import { FLORMAR_PREVIEW_SERVICE_ID } from "@/lib/data/flormar-local-preview-fixture";
import type { BranchRole, PartnerBranch } from "@/lib/branches/types";

/**
 * LOCAL PREVIEW ONLY (dev + homepage/product preview flags + NO Supabase): lets
 * the console be viewed with the catalogue fixture as a chosen role
 * (?as=supervisor | platform | hargeisa | muqdisho | owner | staff). Read-only; there is no session, no
 * database and no write path. getPreviewBranches() returns null in every
 * deployed environment, so this never activates there.
 */
export type PreviewPersona = "supervisor" | "platform" | "hargeisa" | "muqdisho" | "owner" | "staff";

export function previewConsole(as: string | undefined): { branches: PartnerBranch[]; persona: PreviewPersona } | null {
  const branches = getPreviewBranches(FLORMAR_PREVIEW_SERVICE_ID);
  if (!branches) return null;
  const persona: PreviewPersona = as === "platform" || as === "hargeisa" || as === "muqdisho" || as === "owner" || as === "staff" ? as : "supervisor";
  return { branches, persona };
}

/** LOCAL PREVIEW ONLY: the central screens' scope for the "supervisor" and "platform" personas (null for every other persona). */
export function previewCentralScope(as: string | undefined): { listings: { listingType: "city_service" | "service"; listingId: string; branches: PartnerBranch[] }[]; branches: PartnerBranch[]; isPlatformOwner: boolean; userId: string } | null | undefined {
  const p = previewConsole(as);
  if (!p) return undefined; // not in preview mode
  if (p.persona !== "supervisor" && p.persona !== "platform") return null;
  return { listings: [{ listingType: "city_service", listingId: FLORMAR_PREVIEW_SERVICE_ID, branches: p.branches }], branches: p.branches, isPlatformOwner: p.persona === "platform", userId: "preview" };
}

export function previewRole(persona: PreviewPersona, branch: PartnerBranch): BranchRole | null {
  if (persona === "supervisor") return "supervisor";
  if (persona === "platform") return "platform_owner";
  if (persona === "owner") return "business_owner";
  if (persona === "staff") return branch.slug === "hargeisa" ? "branch_staff" : null;
  return branch.slug === persona ? "branch_manager" : null;
}
