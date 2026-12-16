"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { createShade, updateShade, type ShadeInput } from "@/lib/actions/branches";
import { branchConsoleText } from "@/lib/i18n/branch-console-messages";
import type { ProductManagerVariant } from "@/components/business/products-manager";

export interface ShadeEditorProduct {
  id: string;
  name: string;
  price?: number;
  shades: ProductManagerVariant[];
}

/**
 * Central supervisor: add shades and edit their name, colour, SHARED price and
 * catalogue availability. No delete (platform owner only). The server action
 * re-checks the central role; the database re-checks every column.
 */
export function ShadeEditor({ products, locale, readOnly = false, revalidate }: { products: ShadeEditorProduct[]; locale: string; readOnly?: boolean; revalidate: string }) {
  const m = (k: Parameters<typeof branchConsoleText>[0]) => branchConsoleText(k, locale);
  const [filter, setFilter] = useState("");
  const [productId, setProductId] = useState<string>("");
  const list = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return (f ? products.filter((p) => p.name.toLowerCase().includes(f)) : products).slice(0, 200);
  }, [filter, products]);
  const product = products.find((p) => p.id === productId);

  return (
    <div className="rounded-xl2 border border-ink/8 p-4 dark:border-white/10" data-testid="shade-editor">
      <p className="text-sm text-ink/60 dark:text-sand/60">{m("shadesHint")}</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={m("search")}
          aria-label={m("search")}
          className="rounded-lg border border-ink/12 px-3 py-2 text-sm dark:border-white/15 dark:bg-ink"
        />
        <select value={productId} onChange={(e) => setProductId(e.target.value)} aria-label={m("chooseProduct")} className="rounded-lg border border-ink/12 px-3 py-2 text-sm dark:border-white/15 dark:bg-ink">
          <option value="">{m("chooseProduct")}</option>
          {list.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.shades.length})
            </option>
          ))}
        </select>
      </div>

      {product && (
        <div className="mt-4 space-y-2" data-shades-of={product.id}>
          {product.shades.length === 0 && <p className="text-sm text-ink/55 dark:text-sand/55">{m("noShades")}</p>}
          {product.shades.map((s) => (
            <ShadeRow key={s.id} shade={s} locale={locale} readOnly={readOnly} revalidate={revalidate} />
          ))}
          {!readOnly && <ShadeRow productId={product.id} locale={locale} revalidate={revalidate} />}
        </div>
      )}
    </div>
  );
}

function ShadeRow({ shade, productId, locale, readOnly = false, revalidate }: { shade?: ProductManagerVariant; productId?: string; locale: string; readOnly?: boolean; revalidate: string }) {
  const m = (k: Parameters<typeof branchConsoleText>[0]) => branchConsoleText(k, locale);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [name, setName] = useState(shade?.shadeName || shade?.name || "");
  const [hex, setHex] = useState(shade?.hexColor ?? "");
  const [price, setPrice] = useState(shade?.price != null ? String(shade.price) : "");
  const [available, setAvailable] = useState(shade?.isAvailable ?? true);
  const isNew = !shade;

  function save() {
    const input: ShadeInput = { name, shadeName: name, hexColor: hex || undefined, price: price.trim() === "" ? null : Number(price), isAvailable: available };
    setMsg(null);
    start(async () => {
      const r = isNew ? await createShade(productId!, input, [revalidate]) : await updateShade(shade!.id, input, [revalidate]);
      if (r.ok) {
        setMsg({ ok: true, text: m("saved") });
        if (isNew) {
          setName("");
          setHex("");
          setPrice("");
        }
        router.refresh();
      } else setMsg({ ok: false, text: r.error });
    });
  }

  const cls = "rounded-lg border border-ink/12 px-2.5 py-1.5 text-sm dark:border-white/15 dark:bg-ink";
  return (
    <div className={`flex flex-wrap items-center gap-2 rounded-xl border p-2.5 ${isNew ? "border-dashed border-primary/30" : "border-ink/8 dark:border-white/10"}`} data-shade-row={shade?.id ?? "new"}>
      <span className="h-6 w-6 shrink-0 rounded-full border border-ink/15" style={{ backgroundColor: /^#[0-9a-f]{6}$/i.test(hex) ? hex : "transparent" }} aria-hidden />
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder={m("shadeName")} aria-label={m("shadeName")} disabled={readOnly} className={`${cls} min-w-[9rem] flex-1`} />
      <input value={hex} onChange={(e) => setHex(e.target.value)} placeholder="#RRGGBB" aria-label={m("hexColor")} disabled={readOnly} className={`${cls} w-28`} />
      <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" placeholder={m("priceInherit")} aria-label={m("sharedPrice")} disabled={readOnly} className={`${cls} w-48`} />
      <label className="flex items-center gap-1.5 text-xs font-semibold">
        <input type="checkbox" checked={available} onChange={(e) => setAvailable(e.target.checked)} disabled={readOnly} />
        {m("availableInCatalogue")}
      </label>
      {!readOnly && (
        <button type="button" onClick={save} disabled={pending || !name.trim()} className="inline-flex items-center gap-1 rounded-full bg-primary px-3.5 py-1.5 text-xs font-bold text-white disabled:opacity-50">
          {pending ? <Loader2 size={13} className="animate-spin" /> : isNew ? <Plus size={13} /> : null}
          {isNew ? m("addShade") : m("save")}
        </button>
      )}
      {msg && <span className={`text-xs ${msg.ok ? "text-emerald-700" : "text-red-600"}`} role="status">{msg.text}</span>}
    </div>
  );
}
