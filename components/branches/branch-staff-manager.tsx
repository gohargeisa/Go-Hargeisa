"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, UserPlus } from "lucide-react";
import { addBranchStaff, searchProfilesForBranch, setBranchStaffActive } from "@/lib/actions/branches";
import { branchConsoleText } from "@/lib/i18n/branch-console-messages";
import type { BranchStaffRow } from "@/lib/data/branch-console";

/**
 * Branch team. A branch manager can add/disable branch STAFF of their own
 * branch; managers are appointed by the central supervisor or platform owner.
 * Every rule is re-enforced in the database (RLS + guard trigger): nobody can
 * edit their own row, move people between branches or create supervisors.
 */
export function BranchStaffManager({
  branchId,
  staff,
  locale,
  canManageStaff,
  canAppointManagers,
  currentUserId,
  readOnly = false,
  revalidate,
}: {
  branchId: string;
  staff: BranchStaffRow[];
  locale: string;
  canManageStaff: boolean;
  canAppointManagers: boolean;
  currentUserId: string | null;
  readOnly?: boolean;
  revalidate: string;
}) {
  const m = (k: Parameters<typeof branchConsoleText>[0]) => branchConsoleText(k, locale);
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ id: string; name: string }[]>([]);
  const [role, setRole] = useState<"branch_staff" | "branch_manager">("branch_staff");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const editable = canManageStaff && !readOnly;

  function search(q: string) {
    setQuery(q);
    if (q.trim().length < 2) return setResults([]);
    startTransition(async () => setResults(await searchProfilesForBranch(branchId, q)));
  }

  function act(fn: () => Promise<{ ok: boolean; error?: string }>) {
    setError(null);
    startTransition(async () => {
      const r = await fn();
      if (!r.ok) setError(r.error ?? "Error");
      else {
        setQuery("");
        setResults([]);
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-4">
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
      {staff.length === 0 ? (
        <p className="text-sm text-ink/55 dark:text-sand/55">{m("noStaff")}</p>
      ) : (
        <ul className="divide-y divide-ink/8 rounded-xl2 border border-ink/8 dark:divide-white/10 dark:border-white/10">
          {staff.map((s) => {
            const mayToggle = editable && s.userId !== currentUserId && (s.role === "branch_staff" || canAppointManagers);
            return (
              <li key={s.id} className="flex flex-wrap items-center gap-3 px-3.5 py-2.5 text-sm" data-staff-row={s.id}>
                <span className="min-w-0 flex-1 font-semibold">{s.name}</span>
                <span className="rounded-full bg-ink/5 px-2 py-0.5 text-[11px] font-semibold dark:bg-white/10">{m(`role${s.role}`)}</span>
                <span className={`text-[11px] font-semibold ${s.isActive ? "text-emerald-700" : "text-ink/45"}`}>{s.isActive ? m("staffActive") : m("staffDisabled")}</span>
                {mayToggle && (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => act(() => setBranchStaffActive(branchId, s.id, !s.isActive, [revalidate]))}
                    className="rounded-full border border-ink/15 px-3 py-1 text-[11px] font-semibold dark:border-white/20"
                  >
                    {s.isActive ? m("disable") : m("enable")}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {editable && (
        <div className="rounded-xl2 border border-dashed border-ink/15 p-3.5 dark:border-white/15">
          <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
            <UserPlus size={15} /> {m("staffAdd")}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={query}
              onChange={(e) => search(e.target.value)}
              placeholder={m("staffSearch")}
              className="h-9 min-w-[200px] flex-1 rounded-xl border border-ink/12 bg-transparent px-3 text-sm dark:border-white/15"
            />
            {canAppointManagers && (
              <label className="flex items-center gap-1.5 text-xs font-semibold">
                {m("staffAddAs")}
                <select value={role} onChange={(e) => setRole(e.target.value as typeof role)} className="h-9 rounded-xl border border-ink/12 bg-transparent px-2 text-sm dark:border-white/15">
                  <option value="branch_staff">{m("rolebranch_staff")}</option>
                  <option value="branch_manager">{m("rolebranch_manager")}</option>
                </select>
              </label>
            )}
            {pending && <Loader2 size={14} className="animate-spin text-primary" />}
          </div>
          {results.length > 0 && (
            <ul className="mt-2 space-y-1">
              {results.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => act(() => addBranchStaff(branchId, p.id, canAppointManagers ? role : "branch_staff", [revalidate]))}
                    className="w-full rounded-lg px-2.5 py-1.5 text-start text-sm hover:bg-primary/8"
                  >
                    {p.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!canAppointManagers && <p className="mt-2 text-xs text-ink/50 dark:text-sand/50">{m("staffManagersNote")}</p>}
        </div>
      )}
    </div>
  );
}
