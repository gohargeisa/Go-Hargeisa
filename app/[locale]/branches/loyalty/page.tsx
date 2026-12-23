import type { Metadata } from "next";
import type { Locale } from "@/lib/i18n/config";
import { createClient } from "@/lib/supabase/server";
import { getBranchPeopleNames } from "@/lib/data/profile-names";
import { resolveCentralPage } from "@/lib/branches/central-page";
import { branchConsoleText } from "@/lib/i18n/branch-console-messages";
import { formatNumber } from "@/lib/i18n/format-number";
import { branchName, type PartnerBranch } from "@/lib/branches/types";
import { CentralNav } from "@/components/branches/central-nav";
import { LoyaltyCounterStaff, type CounterStaffRow } from "@/components/branches/loyalty-counter-staff";
import { InlineNotFound } from "@/components/shared/inline-not-found";
import { InlineAuthUnavailable } from "@/components/shared/inline-auth-unavailable";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Loyalty", robots: { index: false, follow: false } };

interface Metrics {
  total_members: number;
  active_members: number;
  points_issued: number;
  points_redeemed: number;
  points_outstanding: number;
  purchases_recorded: number;
  rewards_redeemed: number;
  top_members: { name: string | null; membership_number: string; current_points: number; lifetime_points: number }[];
}

/**
 * Central supervisor: the business's ONE shared rewards program — program
 * figures (loyalty_program_metrics: full detail for supervisor / platform
 * owner only, database-enforced), counter activity per branch, and counter
 * staff with their branch. Points rules, rewards and tiers are not editable
 * here (unchanged; platform owner's loyalty admin).
 */
export default async function CentralLoyaltyPage({ params: { locale }, searchParams }: { params: { locale: Locale }; searchParams: { as?: string } }) {
  const m = (k: Parameters<typeof branchConsoleText>[0], v?: Record<string, string | number>) => branchConsoleText(k, locale, v);
  const path = `/${locale}/branches/loyalty`;
  const central = await resolveCentralPage(locale, path, searchParams.as);
  if (central === "unavailable") return <InlineAuthUnavailable locale={locale} />;
  if (!central) return <InlineNotFound locale={locale} />;
  const { scope, preview, query } = central;
  const nameOf = (b: PartnerBranch) => branchName({ name: b.name, nameAr: b.nameAr, nameSo: b.nameSo, label: b.cityLabel }, locale);

  type Section = { programId: string; programName: string; branches: PartnerBranch[]; metrics: Metrics | null; perBranch: Map<string, { purchases: number; points: number; redemptions: number }>; staff: CounterStaffRow[] };
  const sections: Section[] = [];
  if (!preview) {
    const supabase = await createClient();
    for (const l of scope.listings) {
      const { data: programs } = await supabase.from("loyalty_programs").select("id, name").eq("listing_type", l.listingType).eq("listing_id", l.listingId);
      for (const p of (programs ?? []) as { id: string; name: string }[]) {
        const [{ data: metrics }, { data: tx }, { data: red }, { data: staffRows }] = await Promise.all([
          supabase.rpc("loyalty_program_metrics", { p_program_id: p.id }),
          supabase.from("loyalty_transactions").select("branch_id, type, points").eq("program_id", p.id).limit(20000),
          supabase.from("loyalty_redemptions").select("redeemed_branch_id, status").eq("program_id", p.id).eq("status", "redeemed").limit(20000),
          supabase.from("loyalty_staff").select("id, user_id, role, active, branch_id").eq("program_id", p.id).order("created_at"),
        ]);
        const perBranch = new Map<string, { purchases: number; points: number; redemptions: number }>();
        const bump = (k: string) => perBranch.get(k) ?? perBranch.set(k, { purchases: 0, points: 0, redemptions: 0 }).get(k)!;
        for (const t of (tx ?? []) as { branch_id: string | null; type: string; points: number }[]) {
          const row = bump(t.branch_id ?? "");
          if (t.type === "PURCHASE_EARN") {
            row.purchases += 1;
            row.points += Number(t.points) || 0;
          }
        }
        for (const r of (red ?? []) as { redeemed_branch_id: string | null }[]) bump(r.redeemed_branch_id ?? "").redemptions += 1;
        const sRows = (staffRows ?? []) as { id: string; user_id: string; role: "staff" | "manager"; active: boolean; branch_id: string | null }[];
        // Names via branch_people_names() (security review H4): whole-business
        // scope, allowed for the supervisor / platform owner only (database-checked).
        const nameById = await getBranchPeopleNames(supabase, { listingType: l.listingType, listingId: l.listingId, branchId: null }, sRows.map((s) => s.user_id));
        sections.push({
          programId: p.id,
          programName: p.name,
          branches: l.branches,
          metrics: (metrics as Metrics | null) ?? null,
          perBranch,
          staff: sRows.map((s) => ({ id: s.id, name: nameById.get(s.user_id) ?? "—", role: s.role, active: s.active, branchId: s.branch_id })),
        });
      }
    }
  }

  return (
    <div className="container-px mx-auto max-w-6xl pb-10 pt-[calc(env(safe-area-inset-top)+5.5rem)]" data-testid="central-loyalty">
      {preview && <p className="mb-4 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900" role="note">{m("previewBanner")}</p>}
      <h1 className="font-display text-2xl font-bold">{m("centralTitle")}</h1>
      <CentralNav locale={locale} active="loyalty" query={query} />
      <p className="mt-4 max-w-3xl text-sm text-ink/60 dark:text-sand/60">{m("loyaltyHint")}</p>
      {sections.length === 0 && <p className="mt-6 text-sm text-ink/55 dark:text-sand/55">{m("noProgram")}</p>}

      {sections.map((s) => (
        <div key={s.programId} className="mt-6 space-y-8" data-program={s.programId}>
          <h2 className="text-lg font-bold">{s.programName}</h2>
          {s.metrics && (
            <dl className="grid gap-3 sm:grid-cols-3 lg:grid-cols-7">
              {(
                [
                  ["members", s.metrics.total_members],
                  ["activeMembers", s.metrics.active_members],
                  ["pointsIssued", s.metrics.points_issued],
                  ["pointsRedeemed", s.metrics.points_redeemed],
                  ["pointsOutstanding", s.metrics.points_outstanding],
                  ["purchasesRecorded", s.metrics.purchases_recorded],
                  ["rewardsRedeemed", s.metrics.rewards_redeemed],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="rounded-xl2 border border-ink/8 p-3 dark:border-white/10">
                  <dt className="text-[11px] text-ink/50 dark:text-sand/50">{m(k)}</dt>
                  <dd className="mt-1 text-lg font-bold tabular-nums">{formatNumber(Number(v) || 0, locale)}</dd>
                </div>
              ))}
            </dl>
          )}

          <section>
            <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink/50 dark:text-sand/50">{m("byBranch")}</h3>
            <div className="overflow-x-auto rounded-xl2 border border-ink/8 dark:border-white/10">
              <table className="w-full min-w-[480px] text-sm">
                <thead className="bg-ink/[0.03] text-xs text-ink/55 dark:bg-white/5 dark:text-sand/55">
                  <tr>
                    <th scope="col" className="px-4 py-2 text-start">{m("filterBranch")}</th>
                    <th scope="col" className="px-4 py-2 text-end">{m("purchasesRecorded")}</th>
                    <th scope="col" className="px-4 py-2 text-end">{m("pointsIssued")}</th>
                    <th scope="col" className="px-4 py-2 text-end">{m("rewardsRedeemed")}</th>
                  </tr>
                </thead>
                <tbody>
                  {[...s.branches.map((b) => ({ key: b.id, label: nameOf(b) })), { key: "", label: m("noBranchRecorded") }].map((row) => {
                    const v = s.perBranch.get(row.key) ?? { purchases: 0, points: 0, redemptions: 0 };
                    return (
                      <tr key={row.key || "none"} className="border-t border-ink/6 dark:border-white/8">
                        <th scope="row" className="px-4 py-2 text-start font-medium">{row.label}</th>
                        <td className="px-4 py-2 text-end tabular-nums">{formatNumber(v.purchases, locale)}</td>
                        <td className="px-4 py-2 text-end tabular-nums">{formatNumber(v.points, locale)}</td>
                        <td className="px-4 py-2 text-end tabular-nums">{formatNumber(v.redemptions, locale)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {s.metrics && s.metrics.top_members.length > 0 && (
            <section>
              <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink/50 dark:text-sand/50">{m("topMembers")}</h3>
              <ol className="space-y-1 text-sm">
                {s.metrics.top_members.map((t) => (
                  <li key={t.membership_number} className="flex justify-between gap-3 rounded-lg px-3 py-1.5 odd:bg-ink/[0.03] dark:odd:bg-white/5">
                    <span>{t.name || "—"} <span className="text-xs text-ink/50 dark:text-sand/50">{t.membership_number}</span></span>
                    <span className="tabular-nums">{formatNumber(t.current_points, locale)}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <section>
            <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink/50 dark:text-sand/50">{m("counterStaff")}</h3>
            <LoyaltyCounterStaff programId={s.programId} rows={s.staff} branches={s.branches.map((b) => ({ id: b.id, name: nameOf(b) }))} locale={locale} revalidate={path} />
          </section>
        </div>
      ))}
    </div>
  );
}
