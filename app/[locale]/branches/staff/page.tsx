import type { Metadata } from "next";
import Link from "next/link";
import type { Locale } from "@/lib/i18n/config";
import { resolveCentralPage } from "@/lib/branches/central-page";
import { getBranchStaff, type BranchStaffRow } from "@/lib/data/branch-console";
import { branchConsoleText } from "@/lib/i18n/branch-console-messages";
import { branchName } from "@/lib/branches/types";
import { CentralNav } from "@/components/branches/central-nav";
import { BranchStaffManager } from "@/components/branches/branch-staff-manager";
import { InlineNotFound } from "@/components/shared/inline-not-found";
import { InlineAuthUnavailable } from "@/components/shared/inline-auth-unavailable";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "All staff", robots: { index: false, follow: false } };

/**
 * Central supervisor: the teams of every branch on one page (managers and
 * staff; add, disable). Same component and server actions as the branch
 * dashboard's Staff tab — each action re-checks the role for THAT branch.
 * Loyalty counter staff are managed on the Loyalty screen.
 */
export default async function CentralStaffPage({ params: { locale }, searchParams }: { params: { locale: Locale }; searchParams: { as?: string } }) {
  const m = (k: Parameters<typeof branchConsoleText>[0]) => branchConsoleText(k, locale);
  const path = `/${locale}/branches/staff`;
  const central = await resolveCentralPage(locale, path, searchParams.as);
  if (central === "unavailable") return <InlineAuthUnavailable locale={locale} />;
  if (!central) return <InlineNotFound locale={locale} />;
  const { scope, preview, query } = central;
  const teams: { id: string; name: string; staff: BranchStaffRow[] }[] = await Promise.all(
    scope.branches.map(async (b) => ({
      id: b.id,
      name: branchName({ name: b.name, nameAr: b.nameAr, nameSo: b.nameSo, label: b.cityLabel }, locale),
      staff: preview ? [] : await getBranchStaff(b.id),
    }))
  );

  return (
    <div className="container-px mx-auto max-w-6xl pb-10 pt-[calc(env(safe-area-inset-top)+5.5rem)]" data-testid="central-staff">
      {preview && <p className="mb-4 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900" role="note">{m("previewBanner")}</p>}
      <h1 className="font-display text-2xl font-bold">{m("centralTitle")}</h1>
      <CentralNav locale={locale} active="staff" query={query} />
      <div className="mt-6 space-y-10">
        {teams.map((t) => (
          <section key={t.id} data-staff-branch={t.id}>
            <h2 className="mb-3 text-base font-bold">{t.name}</h2>
            <BranchStaffManager
              branchId={t.id}
              staff={t.staff}
              locale={locale}
              canManageStaff
              canAppointManagers
              currentUserId={preview ? null : scope.userId}
              readOnly={preview}
              revalidate={path}
            />
          </section>
        ))}
      </div>
      <p className="mt-8 text-xs text-ink/55 dark:text-sand/55">
        {m("counterStaff")}: <Link href={`/${locale}/branches/loyalty${query}`} className="font-semibold text-primary hover:underline">{m("navLoyalty")}</Link>
      </p>
    </div>
  );
}
