"use client";

import { useMemo, useState, useTransition } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ChevronDown, Loader2 } from "lucide-react";
import { adjustBranchStock, setBranchProductAvailability, setBranchVariantAvailability, updateSharedPrice, type StockActionResult } from "@/lib/actions/branches";
import { parseStockInput, summarizeStock } from "@/lib/branches/stock";
import { branchConsoleText } from "@/lib/i18n/branch-console-messages";
import { formatNumber } from "@/lib/i18n/format-number";
import type { BranchCatalogRow } from "@/lib/data/branch-console";

const PAGE = 30;

function Switch({ on, onClick, label, disabled, testId }: { on: boolean; onClick: () => void; label: string; disabled?: boolean; testId?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      data-testid={testId}
      className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink/65 disabled:opacity-50 dark:text-sand/65"
    >
      <span className={`relative h-5 w-9 rounded-full transition-colors ${on ? "bg-primary" : "bg-ink/20 dark:bg-white/20"}`}>
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? "start-[18px]" : "start-0.5"}`} />
      </span>
      {label}
    </button>
  );
}

function PriceField({ value, onSave, disabled, testId }: { value: number | null; onSave: (v: number | null) => Promise<boolean>; disabled?: boolean; testId?: string }) {
  const initial = value != null ? String(value) : "";
  const [draft, setDraft] = useState(initial);
  const changed = draft.trim() !== initial;
  return (
    <span className="inline-flex items-center gap-1">
      <input
        type="number"
        min={0}
        step="0.01"
        inputMode="decimal"
        value={draft}
        disabled={disabled}
        onChange={(e) => setDraft(e.target.value)}
        className="h-8 w-20 rounded-lg border border-ink/15 bg-white px-2 text-sm dark:border-white/15 dark:bg-white/5"
        data-testid={testId}
      />
      {changed && (
        <button
          type="button"
          disabled={disabled}
          onClick={async () => {
            const ok = await onSave(draft.trim() === "" ? null : Number(draft));
            if (!ok) setDraft(initial);
          }}
          className="h-8 rounded-full bg-primary px-3 text-[11px] font-semibold text-white disabled:opacity-60"
        >
          ✓
        </button>
      )}
    </span>
  );
}

/**
 * This branch's counted quantity for one product or shade. Empty = not counted (availability only).
 * Saved explicitly (button), with an optional reason that goes into the stock history. Branch staff
 * see the number read-only.
 */
function StockField({
  value,
  onSave,
  disabled,
  label,
  noteLabel,
  saveLabel,
  invalidLabel,
  notTrackedLabel,
  testId,
}: {
  value: number | null;
  onSave: (v: number | null, note: string) => Promise<boolean>;
  disabled?: boolean;
  label: string;
  noteLabel: string;
  saveLabel: string;
  invalidLabel: string;
  notTrackedLabel: string;
  testId?: string;
}) {
  const initial = value != null ? String(value) : "";
  const [draft, setDraft] = useState(initial);
  const [note, setNote] = useState("");
  const [invalid, setInvalid] = useState(false);
  const changed = draft.trim() !== initial;
  if (disabled && !changed) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink/65 dark:text-sand/65" data-testid={testId ? `${testId}-readonly` : undefined}>
        {label}: <span className="text-sm tabular-nums text-ink dark:text-sand">{value != null ? value : notTrackedLabel}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink/65 dark:text-sand/65">
        {label}
        <input
          type="text"
          inputMode="numeric"
          dir="ltr"
          value={draft}
          disabled={disabled}
          placeholder="—"
          aria-invalid={invalid}
          onChange={(e) => {
            setDraft(e.target.value);
            setInvalid(false);
          }}
          className={`h-8 w-16 rounded-lg border bg-white px-2 text-sm tabular-nums dark:bg-white/5 ${invalid ? "border-red-500" : "border-ink/15 dark:border-white/15"}`}
          data-testid={testId}
        />
      </label>
      {changed && (
        <>
          <input
            type="text"
            value={note}
            maxLength={500}
            disabled={disabled}
            onChange={(e) => setNote(e.target.value)}
            placeholder={noteLabel}
            aria-label={noteLabel}
            className="h-8 w-36 rounded-lg border border-ink/15 bg-white px-2 text-xs dark:border-white/15 dark:bg-white/5"
          />
          <button
            type="button"
            disabled={disabled}
            onClick={async () => {
              const parsed = parseStockInput(draft);
              if (parsed === undefined) {
                setInvalid(true);
                return;
              }
              const ok = await onSave(parsed, note);
              if (ok) setNote("");
            }}
            className="h-8 rounded-full bg-primary px-3 text-[11px] font-semibold text-white disabled:opacity-60"
            data-testid={testId ? `${testId}-save` : undefined}
          >
            {saveLabel}
          </button>
        </>
      )}
      {invalid && <span className="w-full text-[11px] font-semibold text-red-600" role="alert">{invalidLabel}</span>}
    </span>
  );
}

/**
 * One branch's view of the shared catalogue. The price column is the SHARED
 * price (one value for every branch) — editable only when the caller is the
 * central supervisor or the platform owner; everyone else sees it read-only.
 * Availability, visibility and stock are this branch's own.
 */
export function BranchCatalogManager({
  branchId,
  rows,
  locale,
  canManage,
  canEditPrices,
  readOnly = false,
  revalidate,
}: {
  branchId: string;
  rows: BranchCatalogRow[];
  locale: string;
  canManage: boolean;
  canEditPrices: boolean;
  readOnly?: boolean;
  revalidate: string;
}) {
  const m = (k: Parameters<typeof branchConsoleText>[0], v?: Record<string, string | number>) => branchConsoleText(k, locale, v);
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "on" | "off">("all");
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const editable = canManage && !readOnly;
  const priceEditable = canEditPrices && !readOnly;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => (!q || r.name.toLowerCase().includes(q)) && (filter === "all" || (filter === "on" ? r.branchAvailable : !r.branchAvailable)));
  }, [rows, query, filter]);
  const shown = filtered.slice(0, limit);

  // Stock changes return a message KEY (EN/AR/SO); everything else keeps its existing text.
  async function runStock(key: string, fn: () => Promise<StockActionResult>): Promise<boolean> {
    setBusy(key);
    setError(null);
    const r = await fn();
    setBusy(null);
    if (!r.ok) {
      setError(m(r.error));
      return false;
    }
    startTransition(() => router.refresh());
    return true;
  }
  const stockLabels = { label: m("stock"), noteLabel: m("stockNote"), saveLabel: m("stockSave"), invalidLabel: m("stockErrInvalid"), notTrackedLabel: m("stockNotTracked") };
  const summary = useMemo(() => summarizeStock(rows.flatMap((r) => [r.stock, ...r.variants.map((v) => v.stock)])), [rows]);

  async function run(key: string, fn: () => Promise<{ ok: boolean; error?: string }>): Promise<boolean> {
    setBusy(key);
    setError(null);
    const r = await fn();
    setBusy(null);
    if (!r.ok) {
      setError(r.error ?? "Error");
      return false;
    }
    startTransition(() => router.refresh());
    return true;
  }

  return (
    <div>
      <p className="mb-3 text-sm text-ink/60 dark:text-sand/60">{m("inventoryHint")}</p>
      <dl className="gh-console-stats mb-3 grid grid-cols-3 gap-2 sm:max-w-xl" data-testid="branch-stock-summary">
        {(
          [
            ["stockTrackedItems", summary.tracked, ""],
            ["stockLowItems", summary.low, "text-amber-700 dark:text-amber-300"],
            ["stockOutItems", summary.out, "text-red-600 dark:text-red-400"],
          ] as const
        ).map(([k, n, tone]) => (
          <div key={k} className="rounded-xl2 border border-ink/8 px-3 py-2 dark:border-white/10" data-stock-stat={k}>
            <dt className="text-[11px] font-semibold text-ink/55 dark:text-sand/55">{m(k)}</dt>
            <dd className={`text-lg font-bold tabular-nums ${tone}`}>{formatNumber(n, locale)}</dd>
          </div>
        ))}
      </dl>
      <p className="mb-3 text-xs text-ink/50 dark:text-sand/50">{m("stockTrackingHint")}</p>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(PAGE);
          }}
          placeholder={m("search")}
          className="h-9 min-w-[200px] flex-1 rounded-xl border border-ink/12 bg-transparent px-3 text-sm dark:border-white/15"
          data-testid="branch-catalog-search"
        />
        {(["all", "on", "off"] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`h-9 rounded-full border px-3 text-xs font-semibold ${filter === f ? "border-primary bg-primary/8 text-primary-800" : "border-ink/12 dark:border-white/15"}`}
          >
            {f === "all" ? m("filterAll") : f === "on" ? m("filterAvailable") : m("filterUnavailable")}
          </button>
        ))}
      </div>
      <p className="mb-2 text-xs text-ink/50 dark:text-sand/50">
        {m("showing", { shown: formatNumber(shown.length, locale), total: formatNumber(filtered.length, locale) })} · {m("sharedPrice")}: {m("priceCentralNote")}
      </p>
      {error && <p className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}

      <div className="space-y-2">
        {shown.map((r) => (
          <div key={r.id} className="rounded-xl2 border border-ink/8 p-3 dark:border-white/10" data-branch-product={r.id}>
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-ink/5 dark:bg-white/5">
                {r.image && <Image src={r.image} alt="" fill sizes="48px" className="object-contain" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{r.name}</p>
                {(!r.catalogueAvailable || r.catalogueHidden) && <p className="text-[11px] text-amber-700">{m("offInCatalogue")}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink/65 dark:text-sand/65" title={m("priceCentralNote")}>
                  {m("sharedPrice")}
                  {priceEditable ? (
                    <PriceField
                      key={`${r.id}:${r.sharedPrice}`}
                      value={r.sharedPrice}
                      disabled={busy === r.id}
                      testId="shared-price-input"
                      onSave={(v) => run(r.id, () => updateSharedPrice(branchId, { kind: "product", id: r.id }, v, [revalidate]))}
                    />
                  ) : (
                    <span className="text-sm text-ink dark:text-sand" data-testid="shared-price-readonly">
                      {r.sharedPrice != null ? `$${r.sharedPrice.toFixed(2)}` : m("priceNotSet")}
                    </span>
                  )}
                </span>
                <Switch
                  on={r.branchAvailable}
                  label={m("availableHere")}
                  disabled={!editable || busy === r.id || !r.catalogueAvailable}
                  testId="branch-available-toggle"
                  onClick={() => run(r.id, () => setBranchProductAvailability(branchId, r.id, { isAvailable: !r.branchAvailable }, [revalidate]))}
                />
                <Switch
                  on={!r.branchHidden}
                  label={m("visibleHere")}
                  disabled={!editable || busy === r.id}
                  onClick={() => run(r.id, () => setBranchProductAvailability(branchId, r.id, { isHidden: !r.branchHidden }, [revalidate]))}
                />
                <StockField
                  key={`${r.id}:stock:${r.stock}`}
                  {...stockLabels}
                  value={r.stock}
                  disabled={!editable || busy === r.id}
                  testId="branch-stock-input"
                  onSave={(v, note) => runStock(r.id, () => adjustBranchStock(branchId, { productId: r.id }, v, note, [revalidate]))}
                />
                {busy === r.id && <Loader2 size={14} className="animate-spin text-primary" />}
                {r.variants.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setOpen((x) => (x === r.id ? null : r.id))}
                    className="inline-flex items-center gap-1 rounded-full border border-ink/12 px-2.5 py-1 text-[11px] font-semibold dark:border-white/15"
                    aria-expanded={open === r.id}
                  >
                    {m("shades", { count: formatNumber(r.variants.length, locale) })}
                    <ChevronDown size={12} className={open === r.id ? "rotate-180" : ""} />
                  </button>
                )}
              </div>
            </div>
            {open === r.id && (
              <div className="mt-3 grid gap-2 border-t border-ink/8 pt-3 sm:grid-cols-2 dark:border-white/10">
                {r.variants.map((v) => (
                  <div key={v.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-ink/[0.03] px-2.5 py-2 dark:bg-white/5">
                    <span className="h-4 w-4 shrink-0 rounded-full border border-black/10" style={{ background: v.hexColor || "#eee" }} aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate text-xs font-semibold">{v.name}</span>
                    {priceEditable ? (
                      <PriceField
                        key={`${v.id}:${v.sharedPrice}`}
                        value={v.sharedPrice}
                        disabled={busy === v.id}
                        onSave={(p) => run(v.id, () => updateSharedPrice(branchId, { kind: "variant", id: v.id }, p, [revalidate]))}
                      />
                    ) : (
                      v.sharedPrice != null && <span className="text-xs">${v.sharedPrice.toFixed(2)}</span>
                    )}
                    <Switch
                      on={v.branchAvailable}
                      label={m("availableHere")}
                      disabled={!editable || busy === v.id || !v.catalogueAvailable || !r.branchAvailable}
                      onClick={() => run(v.id, () => setBranchVariantAvailability(branchId, v.id, { isAvailable: !v.branchAvailable }, [revalidate]))}
                    />
                    <StockField
                      key={`${v.id}:stock:${v.stock}`}
                      {...stockLabels}
                      value={v.stock}
                      disabled={!editable || busy === v.id}
                      onSave={(s, note) => runStock(v.id, () => adjustBranchStock(branchId, { productId: r.id, variantId: v.id }, s, note, [revalidate]))}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      {filtered.length > shown.length && (
        <button type="button" onClick={() => setLimit((n) => n + PAGE)} className="mt-3 w-full rounded-xl2 border border-ink/10 py-2 text-xs font-semibold dark:border-white/15">
          {m("showMore")}
        </button>
      )}
    </div>
  );
}
