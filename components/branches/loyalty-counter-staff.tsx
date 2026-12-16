"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { addLoyaltyCounterStaff, searchProfilesForProgram, updateLoyaltyCounterStaff } from "@/lib/actions/branches";
import { branchConsoleText } from "@/lib/i18n/branch-console-messages";

export interface CounterStaffRow {
  id: string;
  name: string;
  role: "staff" | "manager";
  active: boolean;
  branchId: string | null;
}

/**
 * Central supervisor: loyalty counter staff of the shared rewards program —
 * assign each to a branch (decides where their counter transactions are
 * recorded), activate/deactivate, add new ones (a branch is required).
 * Every change is re-checked on the server and in the database.
 */
export function LoyaltyCounterStaff({
  programId,
  rows,
  branches,
  locale,
  readOnly = false,
  revalidate,
}: {
  programId: string;
  rows: CounterStaffRow[];
  branches: { id: string; name: string }[];
  locale: string;
  readOnly?: boolean;
  revalidate: string;
}) {
  const m = (k: Parameters<typeof branchConsoleText>[0]) => branchConsoleText(k, locale);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ id: string; name: string }[]>([]);
  const [pick, setPick] = useState("");
  const [role, setRole] = useState<"staff" | "manager">("staff");
  const [branch, setBranch] = useState(branches[0]?.id ?? "");

  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
    start(async () => {
      setMsg(null);
      const r = await fn();
      if (r.ok) {
        setMsg({ ok: true, text: m("saved") });
        router.refresh();
      } else setMsg({ ok: false, text: r.error });
    });

  const cls = "rounded-lg border border-ink/12 px-2.5 py-1.5 text-sm dark:border-white/15 dark:bg-ink";
  return (
    <div className="space-y-3" data-testid="counter-staff">
      <p className="text-sm text-ink/60 dark:text-sand/60">{m("counterStaffHint")}</p>
      {rows.length === 0 ? (
        <p className="text-sm text-ink/55 dark:text-sand/55">{m("noCounterStaff")}</p>
      ) : (
        <ul className="divide-y divide-ink/6 rounded-xl2 border border-ink/8 dark:divide-white/8 dark:border-white/10">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm" data-counter-staff={r.id}>
              <span className="min-w-[8rem] flex-1 font-semibold">{r.name}</span>
              <span className="text-xs text-ink/55 dark:text-sand/55">{m(`counterRole${r.role}`)}</span>
              <select
                defaultValue={r.branchId ?? ""}
                disabled={readOnly || pending}
                onChange={(e) => e.target.value && run(() => updateLoyaltyCounterStaff(programId, r.id, { branchId: e.target.value }, [revalidate]))}
                aria-label={m("filterBranch")}
                className={`${cls} ${r.branchId ? "" : "border-amber-400"}`}
              >
                {!r.branchId && <option value="">{m("noBranchYet")}</option>}
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
              <button
                type="button"
                disabled={readOnly || pending}
                onClick={() => run(() => updateLoyaltyCounterStaff(programId, r.id, { active: !r.active }, [revalidate]))}
                className="rounded-full border border-ink/12 px-3 py-1 text-xs font-semibold disabled:opacity-50 dark:border-white/15"
              >
                {r.active ? m("disable") : m("enable")}
              </button>
              <span className={`text-[11px] font-semibold ${r.active ? "text-emerald-700" : "text-ink/45"}`}>{r.active ? m("staffActive") : m("staffDisabled")}</span>
            </li>
          ))}
        </ul>
      )}

      {!readOnly && (
        <div className="flex flex-wrap items-end gap-2 rounded-xl2 border border-dashed border-primary/30 p-3">
          <label className="text-xs font-semibold text-ink/60 dark:text-sand/60">
            {m("staffSearch")}
            <input
              value={query}
              onChange={async (e) => {
                setQuery(e.target.value);
                setFound(e.target.value.trim().length >= 2 ? await searchProfilesForProgram(programId, e.target.value) : []);
              }}
              className={`${cls} mt-1 block w-56`}
            />
          </label>
          <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label={m("staffAdd")} className={cls}>
            <option value="">—</option>
            {found.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <select value={role} onChange={(e) => setRole(e.target.value as "staff" | "manager")} aria-label={m("staffAddAs")} className={cls}>
            <option value="staff">{m("counterRolestaff")}</option>
            <option value="manager">{m("counterRolemanager")}</option>
          </select>
          <select value={branch} onChange={(e) => setBranch(e.target.value)} aria-label={m("filterBranch")} className={cls}>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
          <button
            type="button"
            disabled={pending || !pick || !branch}
            onClick={() => run(() => addLoyaltyCounterStaff(programId, pick, role, branch, [revalidate]))}
            className="inline-flex items-center gap-1 rounded-full bg-primary px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
          >
            {pending && <Loader2 size={13} className="animate-spin" />}
            {m("addCounterStaff")}
          </button>
        </div>
      )}
      {msg && <p className={`text-xs ${msg.ok ? "text-emerald-700" : "text-red-600"}`} role="status">{msg.text}</p>}
    </div>
  );
}
