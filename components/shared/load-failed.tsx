"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CloudOff, Loader2, RefreshCcw } from "lucide-react";

export type LoadFailedSubject = "orders" | "reservations" | "notifications" | "messages" | "message" | "profile" | "preferences" | "orderActions" | "productTools";

/**
 * "Could not load" — the counterpart of <EmptyState>, for a list whose read FAILED. Never says
 * there is nothing there. Retry asks the server for the page again (router.refresh keeps the URL,
 * the open tab and the rest of the page), or runs `onRetry` where the data is loaded in the browser.
 */
export function LoadFailed({ what, onRetry, compact = false }: { what: LoadFailedSubject; onRetry?: () => Promise<void>; compact?: boolean }) {
  const t = useTranslations("errors");
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [retrying, setRetrying] = useState(false);
  const busy = refreshing || retrying;

  async function retry() {
    if (!onRetry) return startRefresh(() => router.refresh());
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
    }
  }

  return (
    <div
      role="alert"
      data-testid="load-failed"
      className={
        compact
          ? "flex flex-col items-center px-4 py-8 text-center"
          : "flex min-h-56 flex-col items-center justify-center rounded-xl3 border border-dashed border-amber-400/50 bg-amber-50/60 px-6 py-8 text-center dark:border-amber-400/25 dark:bg-amber-400/5"
      }
    >
      <CloudOff size={compact ? 22 : 28} className="text-amber-600 dark:text-amber-300" aria-hidden="true" />
      <p className={compact ? "mt-3 text-sm font-semibold" : "mt-4 font-display text-xl font-semibold"}>{t(`loadFailed_${what}`)}</p>
      <p className={compact ? "mt-1 text-xs text-ink/60 dark:text-sand/60" : "mt-2 max-w-sm text-sm leading-6 text-ink/65 dark:text-sand/65"}>
        {t(what === "orderActions" ? "orderActionsDescription" : what === "productTools" ? "productToolsDescription" : "loadFailedDescription")}
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={() => void retry()}
        className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-white transition-colors hover:bg-primary-700 disabled:opacity-60"
      >
        {busy ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <RefreshCcw size={15} aria-hidden="true" />}
        {t("tryAgain")}
      </button>
    </div>
  );
}
