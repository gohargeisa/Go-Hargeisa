"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { setBranchOperations } from "@/lib/actions/branches";
import { branchConsoleText } from "@/lib/i18n/branch-console-messages";
import type { BranchStatus, PartnerBranch } from "@/lib/branches/types";

/**
 * Supervisor / platform owner: branch status and pickup/delivery. Nothing else (no invented details).
 * Only the platform owner (`canOpen`) may open a branch for orders or set up pickup/delivery
 * while it is not active — the server action and the database refuse it for everyone else too.
 */
export function BranchOperationsForm({
  branch,
  locale,
  readOnly = false,
  canOpen = false,
  revalidate,
}: {
  branch: PartnerBranch;
  locale: string;
  readOnly?: boolean;
  canOpen?: boolean;
  revalidate: string;
}) {
  const notOpenLocked = !canOpen && branch.status !== "active";
  const m = (k: Parameters<typeof branchConsoleText>[0]) => branchConsoleText(k, locale);
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save(patch: { status?: BranchStatus; pickupEnabled?: boolean; deliveryEnabled?: boolean }) {
    setError(null);
    startTransition(async () => {
      const r = await setBranchOperations(branch.id, patch, [revalidate]);
      if (!r.ok) setError(r.error);
      router.refresh();
    });
  }

  return (
    <div className="max-w-xl space-y-4">
      <p className="text-sm text-ink/60 dark:text-sand/60">{m("settingsHint")}</p>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
      {notOpenLocked && (
        <p className="rounded-lg bg-ink/5 px-3 py-2 text-sm text-ink/70 dark:bg-white/10 dark:text-sand/70" role="note" data-testid="open-platform-owner-only">
          {m("openPlatformOwnerOnly")}
        </p>
      )}
      <label className="flex items-center justify-between gap-3 rounded-xl2 border border-ink/8 px-3.5 py-3 text-sm dark:border-white/10">
        <span className="font-semibold">{m("status")}</span>
        <select
          value={branch.status}
          disabled={readOnly || pending}
          onChange={(e) => save({ status: e.target.value as BranchStatus })}
          className="h-9 rounded-xl border border-ink/12 bg-transparent px-2 text-sm dark:border-white/15"
          data-testid="branch-status-select"
        >
          {(["active", "coming_soon", "inactive"] as const).map((s) => (
            <option key={s} value={s} disabled={s === "active" && notOpenLocked}>
              {m(`status${s}`)}
            </option>
          ))}
        </select>
      </label>
      {(["pickupEnabled", "deliveryEnabled"] as const).map((k) => (
        <label key={k} className="flex items-center justify-between gap-3 rounded-xl2 border border-ink/8 px-3.5 py-3 text-sm dark:border-white/10">
          <span className="font-semibold">{k === "pickupEnabled" ? m("pickup") : m("delivery")}</span>
          <input type="checkbox" checked={branch[k]} disabled={readOnly || pending || notOpenLocked} onChange={(e) => save({ [k]: e.target.checked })} className="h-5 w-5 accent-[var(--color-primary,#c7005c)]" />
        </label>
      ))}
      {pending && <Loader2 size={16} className="animate-spin text-primary" />}
    </div>
  );
}
