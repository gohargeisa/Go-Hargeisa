"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { Loader2, Pencil, Plus, Trash2, X, Star, EyeOff, Search, ChevronDown, Check } from "lucide-react";
import {
  createProduct,
  deleteProduct,
  updateProduct,
  quickUpdateProduct,
  setVariantAvailability,
  updateProductContent,
  type ProductContentPatch,
  type ProductInput,
  type ProductListingType,
  type ProductQuickPatch,
} from "@/lib/actions/products";
import { ImageUploader } from "@/components/shared/image-uploader";
import { GalleryManager } from "@/components/admin/gallery-manager-lazy";
import { Field, inputClass } from "@/components/admin/form-shared";
import { ProductOptionsManager } from "@/components/business/product-options-manager";
import { PRODUCT_CATEGORY_ORDER, PRODUCT_CATEGORY_LABELS, PRODUCT_GENDER_ORDER, PRODUCT_GENDER_LABELS } from "@/lib/config/product-categories";
import { productManagerText } from "@/lib/i18n/product-manager-messages";
import type { GalleryImage, ProductCategory, ProductGender, ProductOption } from "@/types";

export interface ProductManagerRow extends ProductInput {
  id: string;
  /** Configured only for an already-saved product — see
   * ProductOptionsManager. Absent/empty for every product before this
   * system existed. */
  options?: ProductOption[];
}

/** One shade/variant as the list shows it — never carries a SKU. */
export interface ProductManagerVariant {
  id: string;
  name: string;
  shadeName?: string;
  shadeCode?: string;
  hexColor?: string;
  image?: string;
  price?: number;
  isAvailable: boolean;
}

/** The quick-edit operations the list performs. Defaults to the database server actions; the
 * local Flormar preview passes its own (file-backed, development-only) implementations. */
export interface ProductsManagerActions {
  quickUpdate: (
    productId: string,
    listingId: string,
    patch: ProductQuickPatch,
    revalidatePaths: string[],
    listingType: ProductListingType
  ) => Promise<{ ok: boolean; error?: string }>;
  setVariantAvailability: (
    variantId: string,
    productId: string,
    listingId: string,
    isAvailable: boolean,
    revalidatePaths: string[],
    listingType: ProductListingType
  ) => Promise<{ ok: boolean; error?: string }>;
}

const DB_ACTIONS: ProductsManagerActions = { quickUpdate: quickUpdateProduct, setVariantAvailability };
const PAGE = 40;

const BLANK: ProductInput = {
  name: "",
  nameAr: "",
  nameSo: "",
  description: "",
  descriptionAr: "",
  descriptionSo: "",
  brand: "",
  category: undefined,
  gender: undefined,
  price: undefined,
  currency: "USD",
  image: "",
  gallery: [],
  isAvailable: true,
  isFeatured: false,
  isHidden: false,
  size: "",
};

function categoryLabel(category: string | undefined, locale: string): string {
  if (!category) return "";
  const known = PRODUCT_CATEGORY_LABELS[category as ProductCategory];
  return known ? (known[locale as "en" | "ar" | "so"] ?? known.en) : category;
}

/**
 * Inline CRUD for a Perfume & Cosmetics shop's products — mirrors
 * components/admin/hotel-rooms-manager.tsx's structure (client-mutation +
 * router.refresh() pattern), reused as-is from both /business/products (an
 * owner managing their own shop) and the admin city-services edit page.
 * Products authorize via the parent city_services listing's owner_id — see
 * lib/actions/products.ts's assertCanManageProduct.
 *
 * List tools (2026-12): search, category + status filters, quick retail-price / availability /
 * visibility edits, and per-shade availability — without opening the full form and without
 * touching images (photos are displayed exactly as stored, never re-matched).
 */
export function ProductsManager({
  listingId,
  initialProducts,
  revalidatePaths,
  locale,
  listingType = "city_service",
  variantsByProduct,
  actions = DB_ACTIONS,
  allowFullEditing: allowFullEditingProp = true,
  canEditPrices: canEditPricesProp = true,
  catalogueMode = "full",
  canDelete = true,
}: {
  listingId: string;
  initialProducts: ProductManagerRow[];
  revalidatePaths: string[];
  locale: string;
  listingType?: ProductListingType;
  /** Shades per product id (product_variants), when the listing has any. */
  variantsByProduct?: Record<string, ProductManagerVariant[]>;
  actions?: ProductsManagerActions;
  /** false = quick edits only (no add / full edit / delete) — used by the local preview. */
  allowFullEditing?: boolean;
  /** false = prices are read-only here: a multi-branch business's shared prices are set only by
   * its central supervisor or the platform owner (enforced in the database; this just avoids
   * offering an edit that would be refused). */
  canEditPrices?: boolean;
  /** Multi-branch business (database-enforced as well):
   *  "full" — platform owner / central supervisor (or any single-branch business);
   *  "content" — the business owner: names, descriptions, image and featured only;
   *  "readonly" — anyone else. */
  catalogueMode?: "full" | "content" | "readonly";
  /** false = no delete button. Multi-branch businesses: permanent product deletion is
   * platform-owner only (database-enforced); the central supervisor uses Hidden / Off instead. */
  canDelete?: boolean;
}) {
  const allowFullEditing = allowFullEditingProp && catalogueMode === "full";
  const canEditPrices = canEditPricesProp && catalogueMode === "full";
  const quickToggles = catalogueMode === "full";
  const t = useTranslations("products");
  const m = (key: Parameters<typeof productManagerText>[0], vars?: Record<string, string | number>) => productManagerText(key, locale, vars);
  const [products, setProducts] = useState(initialProducts);
  useEffect(() => setProducts(initialProducts), [initialProducts]);
  const [variants, setVariants] = useState<Record<string, ProductManagerVariant[]>>(variantsByProduct ?? {});
  useEffect(() => setVariants(variantsByProduct ?? {}), [variantsByProduct]);

  const [editingId, setEditingId] = useState<string | "new" | null>(null);
  const [draft, setDraft] = useState<ProductInput>(BLANK);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  // List tools
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("__all");
  const [status, setStatus] = useState<"all" | "available" | "unavailable" | "hidden" | "visible">("all");
  const [limit, setLimit] = useState(PAGE);
  const [openShades, setOpenShades] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ id: string; message: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) if (p.category) set.add(p.category);
    return [...set].sort((a, b) => categoryLabel(a, locale).localeCompare(categoryLabel(b, locale)));
  }, [products, locale]);
  const hasUncategorized = products.some((p) => !p.category);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      if (q && ![p.name, p.nameAr, p.nameSo].some((n) => n && n.toLowerCase().includes(q))) return false;
      if (category === "__none" && p.category) return false;
      if (category !== "__all" && category !== "__none" && p.category !== category) return false;
      if (status === "available" && !p.isAvailable) return false;
      if (status === "unavailable" && p.isAvailable) return false;
      if (status === "hidden" && !p.isHidden) return false;
      if (status === "visible" && p.isHidden) return false;
      return true;
    });
  }, [products, query, category, status]);
  useEffect(() => setLimit(PAGE), [query, category, status]);
  const shown = filtered.slice(0, limit);

  function startEdit(product?: ProductManagerRow) {
    setError(null);
    if (product) {
      setEditingId(product.id);
      setDraft({ ...product });
    } else {
      setEditingId("new");
      setDraft(BLANK);
    }
  }

  function save() {
    if (!draft.name.trim()) {
      setError(t("nameRequired"));
      return;
    }
    setError(null);
    startTransition(async () => {
      const result =
        editingId && editingId !== "new"
          ? await updateProduct(editingId, listingId, draft, revalidatePaths, listingType)
          : await createProduct(listingId, draft, revalidatePaths, listingType);
      if (result.ok) {
        setEditingId(null);
        router.refresh();
      } else {
        setError(result.error ?? t("somethingWentWrong"));
      }
    });
  }

  function remove(id: string) {
    if (!confirm(t("confirmDelete"))) return;
    startTransition(async () => {
      const result = await deleteProduct(id, listingId, revalidatePaths, listingType);
      if (result.ok) router.refresh();
      else alert(result.error ?? t("deleteFailed"));
    });
  }

  async function quick(product: ProductManagerRow, patch: ProductQuickPatch) {
    setRowError(null);
    setBusy(product.id);
    try {
      const result = await actions.quickUpdate(product.id, listingId, patch, revalidatePaths, listingType);
      if (!result.ok) {
        setRowError({ id: product.id, message: result.error ?? t("somethingWentWrong") });
        return false;
      }
      setProducts((list) =>
        list.map((p) =>
          p.id === product.id
            ? {
                ...p,
                ...(patch.price !== undefined ? { price: patch.price ?? undefined } : null),
                ...(patch.isAvailable !== undefined ? { isAvailable: patch.isAvailable } : null),
                ...(patch.isHidden !== undefined ? { isHidden: patch.isHidden } : null),
              }
            : p
        )
      );
      router.refresh();
      return true;
    } catch {
      setRowError({ id: product.id, message: t("somethingWentWrong") });
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function toggleShade(product: ProductManagerRow, variant: ProductManagerVariant) {
    setRowError(null);
    setBusy(variant.id);
    try {
      const result = await actions.setVariantAvailability(variant.id, product.id, listingId, !variant.isAvailable, revalidatePaths, listingType);
      if (!result.ok) {
        setRowError({ id: product.id, message: result.error ?? t("somethingWentWrong") });
        return;
      }
      setVariants((all) => ({
        ...all,
        [product.id]: (all[product.id] ?? []).map((v) => (v.id === variant.id ? { ...v, isAvailable: !v.isAvailable } : v)),
      }));
      router.refresh();
    } catch {
      setRowError({ id: product.id, message: t("somethingWentWrong") });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4 rounded-xl2 border border-ink/8 p-5 dark:border-white/10" data-products-manager>
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">{t("title")}</h3>
        {editingId === null && allowFullEditing && (
          <button
            type="button"
            onClick={() => startEdit()}
            className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 px-3 py-1.5 text-xs font-semibold transition-colors hover:border-primary hover:text-primary dark:border-white/20"
          >
            <Plus size={13} /> {t("addProduct")}
          </button>
        )}
      </div>

      {products.length === 0 && editingId === null && (
        <p className="text-sm text-ink/50 dark:text-sand/50">{t("noProductsYet")}</p>
      )}

      {products.length > 0 && (
        <div className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
            <label className="relative block">
              <span className="sr-only">{m("search")}</span>
              <Search size={14} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-ink/40" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={m("search")}
                className={`${inputClass} ps-9`}
                data-manager-search
              />
            </label>
            <label className="block">
              <span className="sr-only">{t("categoryLabel")}</span>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputClass} data-manager-category>
                <option value="__all">{m("allCategories")}</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {categoryLabel(c, locale)}
                  </option>
                ))}
                {hasUncategorized && <option value="__none">{m("noCategory")}</option>}
              </select>
            </label>
            <label className="block">
              <span className="sr-only">{t("availabilityLabel")}</span>
              <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className={inputClass} data-manager-status>
                <option value="all">{m("statusAll")}</option>
                <option value="available">{m("statusAvailable")}</option>
                <option value="unavailable">{m("statusUnavailable")}</option>
                <option value="visible">{m("statusVisible")}</option>
                <option value="hidden">{m("statusHidden")}</option>
              </select>
            </label>
          </div>
          <p className="text-xs text-ink/50 dark:text-sand/50" data-manager-count>
            {m("showing", { shown: Math.min(shown.length, filtered.length), total: filtered.length })} · {m("imagesNote")}
          </p>
        </div>
      )}

      <div className="space-y-2">
        {products.length > 0 && filtered.length === 0 && <p className="text-sm text-ink/50 dark:text-sand/50">{m("noMatches")}</p>}
        {shown.map((product) =>
          editingId === product.id && catalogueMode === "content" ? (
            <ProductContentForm
              key={product.id}
              product={product}
              listingId={listingId}
              listingType={listingType}
              revalidatePaths={revalidatePaths}
              locale={locale}
              t={t}
              onDone={(saved) => {
                setEditingId(null);
                if (saved) setProducts((list) => list.map((p) => (p.id === saved.id ? { ...p, ...saved } : p)));
              }}
            />
          ) : editingId === product.id ? (
            <ProductForm
              key={product.id}
              draft={draft}
              setDraft={setDraft}
              onSave={save}
              onCancel={() => setEditingId(null)}
              isPending={isPending}
              error={error}
              t={t}
              locale={locale}
              productId={product.id}
              options={product.options ?? []}
              revalidatePaths={revalidatePaths}
              listingType={listingType}
              canEditPrices={canEditPrices}
            />
          ) : (
            <ProductRow
              key={product.id}
              product={product}
              variants={variants[product.id] ?? []}
              locale={locale}
              t={t}
              m={m}
              busy={busy}
              error={rowError?.id === product.id ? rowError.message : null}
              shadesOpen={openShades === product.id}
              onToggleShades={() => setOpenShades((id) => (id === product.id ? null : product.id))}
              onQuick={(patch) => quick(product, patch)}
              onToggleShade={(v) => toggleShade(product, v)}
              onEdit={allowFullEditing ? () => startEdit(product) : catalogueMode === "content" ? () => setEditingId(product.id) : undefined}
              onDelete={allowFullEditing && canDelete ? () => remove(product.id) : undefined}
              isPending={isPending}
              canEditPrices={canEditPrices}
              quickToggles={quickToggles}
            />
          )
        )}

        {filtered.length > shown.length && (
          <button
            type="button"
            onClick={() => setLimit((n) => n + PAGE)}
            className="w-full rounded-xl2 border border-ink/10 py-2 text-xs font-semibold hover:border-primary hover:text-primary dark:border-white/15"
            data-manager-more
          >
            {m("showMore")}
          </button>
        )}

        {editingId === "new" && (
          <ProductForm
            draft={draft}
            setDraft={setDraft}
            onSave={save}
            onCancel={() => setEditingId(null)}
            isPending={isPending}
            error={error}
            t={t}
            locale={locale}
            canEditPrices={canEditPrices}
          />
        )}
      </div>
    </div>
  );
}

function Toggle({ checked, onChange, label, disabled, testId }: { checked: boolean; onChange: () => void; label: string; disabled?: boolean; testId?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      data-testid={testId}
      className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink/65 disabled:opacity-50 dark:text-sand/65"
    >
      <span className={`relative inline-flex h-4 w-7 shrink-0 rounded-full transition-colors ${checked ? "bg-primary" : "bg-ink/20 dark:bg-white/20"}`}>
        <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white shadow transition-all ${checked ? "start-3.5" : "start-0.5"}`} />
      </span>
      {label}
    </button>
  );
}

function ProductRow({
  product,
  variants,
  locale,
  t,
  m,
  busy,
  error,
  shadesOpen,
  onToggleShades,
  onQuick,
  onToggleShade,
  onEdit,
  onDelete,
  isPending,
  canEditPrices = true,
  quickToggles = true,
}: {
  product: ProductManagerRow;
  variants: ProductManagerVariant[];
  locale: string;
  t: ReturnType<typeof useTranslations>;
  m: (key: Parameters<typeof productManagerText>[0], vars?: Record<string, string | number>) => string;
  busy: string | null;
  error: string | null;
  shadesOpen: boolean;
  onToggleShades: () => void;
  onQuick: (patch: ProductQuickPatch) => Promise<boolean>;
  onToggleShade: (v: ProductManagerVariant) => void;
  onEdit?: () => void;
  onDelete?: () => void;
  isPending: boolean;
  canEditPrices?: boolean;
  quickToggles?: boolean;
}) {
  const [price, setPrice] = useState(product.price != null ? String(product.price) : "");
  const [justSaved, setJustSaved] = useState(false);
  useEffect(() => setPrice(product.price != null ? String(product.price) : ""), [product.price]);
  const rowBusy = busy === product.id;
  const priceChanged = price.trim() !== (product.price != null ? String(product.price) : "");
  const availableShades = variants.filter((v) => v.isAvailable).length;

  async function savePrice() {
    const value = price.trim() === "" ? null : Number(price);
    if (await onQuick({ price: value })) {
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 1500);
    }
  }

  return (
    <div className="rounded-xl2 border border-ink/8 p-3 dark:border-white/10" data-manager-row={product.id}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-ink/5 dark:bg-white/5">
          {product.image && <Image src={product.image} alt={product.name} fill sizes="56px" className="object-cover" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="truncate text-sm font-semibold" data-manager-name>
              {product.name}
            </p>
            {product.isFeatured && <Star size={13} className="shrink-0 text-amber-500" aria-label={t("featured")} />}
            {product.isHidden && <EyeOff size={13} className="shrink-0 text-ink/40" aria-label={t("hidden")} />}
            <span
              className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-bold ${
                product.isAvailable
                  ? "bg-accent/10 text-accent-700 dark:bg-accent/15 dark:text-accent-400"
                  : "bg-red-100 text-red-700 dark:bg-red-400/15 dark:text-red-300"
              }`}
            >
              {product.isAvailable ? t("available") : t("unavailable")}
            </span>
          </div>
          <p className="text-xs text-ink/50 dark:text-sand/50">
            {categoryLabel(product.category, locale)}
            {product.brand ? ` • ${product.brand}` : ""}
            {product.size ? ` • ${product.size}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {!canEditPrices ? (
            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-ink/65 dark:text-sand/65" title={m("pricesCentral")} data-manager-price-readonly>
              <span>{m("price")}</span>
              <span className="text-sm text-ink dark:text-sand">{product.price != null ? product.price.toFixed(2) : m("priceNotSet")}</span>
              <span className="text-ink/45">{product.currency}</span>
            </span>
          ) : (
          <label className="flex items-center gap-1.5 text-[11px] font-semibold text-ink/65 dark:text-sand/65">
            <span>{m("price")}</span>
            <input
              type="number"
              min={0}
              step="0.01"
              inputMode="decimal"
              value={price}
              placeholder={m("priceNotSet")}
              onChange={(e) => setPrice(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && priceChanged) void savePrice();
              }}
              className="h-8 w-20 rounded-lg border border-ink/15 bg-white px-2 text-sm dark:border-white/15 dark:bg-white/5"
              data-manager-price
            />
            <span className="text-ink/45">{product.currency}</span>
          </label>
          )}
          {canEditPrices && priceChanged && (
            <button
              type="button"
              onClick={savePrice}
              disabled={rowBusy}
              className="inline-flex h-8 items-center gap-1 rounded-full bg-primary px-3 text-[11px] font-semibold text-white disabled:opacity-60"
              data-manager-save-price
            >
              {rowBusy ? <Loader2 size={12} className="animate-spin" /> : null}
              {m("savePrice")}
            </button>
          )}
          {justSaved && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-700" role="status">
              <Check size={12} /> {m("saved")}
            </span>
          )}
          {quickToggles && <Toggle checked={product.isAvailable} onChange={() => onQuick({ isAvailable: !product.isAvailable })} label={m("available")} disabled={rowBusy} testId="manager-available" />}
          {quickToggles && <Toggle checked={!product.isHidden} onChange={() => onQuick({ isHidden: !product.isHidden })} label={m("visible")} disabled={rowBusy} testId="manager-visible" />}
          {variants.length > 0 && (
            <button
              type="button"
              onClick={onToggleShades}
              aria-expanded={shadesOpen}
              className="inline-flex h-8 items-center gap-1 rounded-full border border-ink/15 px-3 text-[11px] font-semibold hover:border-primary hover:text-primary dark:border-white/20"
              data-manager-shades-toggle
            >
              {m("shades", { count: variants.length })}
              <ChevronDown size={12} className={`transition-transform ${shadesOpen ? "rotate-180" : ""}`} />
            </button>
          )}
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              aria-label={`${t("edit")} ${product.name}`}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink/10 hover:border-primary hover:text-primary dark:border-white/15"
            >
              <Pencil size={13} />
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={onDelete}
              disabled={isPending}
              aria-label={`${t("delete")} ${product.name}`}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink/10 hover:border-red-500 hover:text-red-500 dark:border-white/15"
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </div>

      {error && <p className="mt-2 text-xs text-red-600" role="alert">{error}</p>}

      {shadesOpen && variants.length > 0 && (
        <div className="mt-3 border-t border-ink/8 pt-3 dark:border-white/10" data-manager-shades>
          <p className="mb-2 text-[11px] font-semibold text-ink/55 dark:text-sand/55">
            {m("shadesAvailable", { available: availableShades, count: variants.length })}
          </p>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {variants.map((v) => (
              <li key={v.id} className="flex items-center gap-2 rounded-lg border border-ink/8 p-2 dark:border-white/10" data-manager-shade>
                <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-md bg-ink/5 dark:bg-white/5">
                  {v.image ? (
                    <Image src={v.image} alt={v.name} fill sizes="40px" className="object-cover" />
                  ) : v.hexColor ? (
                    <span className="absolute inset-1.5 rounded-full" style={{ backgroundColor: v.hexColor }} aria-hidden="true" />
                  ) : null}
                </div>
                <span className="min-w-0 flex-1 truncate text-xs font-medium">{v.name}</span>
                {quickToggles && <Toggle checked={v.isAvailable} onChange={() => onToggleShade(v)} label={m("shadeAvailable")} disabled={busy === v.id} testId="manager-shade-available" />}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function ProductForm({
  draft,
  setDraft,
  onSave,
  onCancel,
  isPending,
  error,
  t,
  locale,
  productId,
  options,
  revalidatePaths,
  listingType,
  canEditPrices = true,
}: {
  draft: ProductInput;
  setDraft: (d: ProductInput) => void;
  onSave: () => void;
  onCancel: () => void;
  isPending: boolean;
  error: string | null;
  t: ReturnType<typeof useTranslations>;
  locale: string;
  /** Undefined while creating a brand-new product (no id yet to attach
   * options to) — the options section only renders once the product has
   * been saved at least once. */
  productId?: string;
  options?: ProductOption[];
  revalidatePaths?: string[];
  listingType?: ProductListingType;
  canEditPrices?: boolean;
}) {
  function update<K extends keyof ProductInput>(key: K, value: ProductInput[K]) {
    setDraft({ ...draft, [key]: value });
  }

  return (
    <div className="space-y-3 rounded-xl2 border border-primary/30 bg-primary/5 p-4">
      <ImageUploader folder="products" value={draft.image ?? ""} onChange={(url) => update("image", url)} label={t("mainImage")} />

      <div>
        <label className="mb-1.5 block text-xs font-semibold text-ink/60 dark:text-sand/60">{t("additionalPhotos")}</label>
        <GalleryManager
          folder="products/gallery"
          value={draft.gallery}
          onChange={(v: GalleryImage[]) => update("gallery", v)}
          categories={[]}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t("nameLabel")}>
          <input value={draft.name} onChange={(e) => update("name", e.target.value)} className={inputClass} placeholder={t("namePlaceholder")} />
        </Field>
        <Field label={t("nameArLabel")}>
          <input dir="rtl" value={draft.nameAr ?? ""} onChange={(e) => update("nameAr", e.target.value)} className={inputClass} />
        </Field>
        <Field label={t("nameSoLabel")}>
          <input value={draft.nameSo ?? ""} onChange={(e) => update("nameSo", e.target.value)} className={inputClass} />
        </Field>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t("descriptionLabel")}>
          <textarea rows={2} value={draft.description ?? ""} onChange={(e) => update("description", e.target.value)} className={inputClass} />
        </Field>
        <Field label={t("descriptionArLabel")}>
          <textarea dir="rtl" rows={2} value={draft.descriptionAr ?? ""} onChange={(e) => update("descriptionAr", e.target.value)} className={inputClass} />
        </Field>
        <Field label={t("descriptionSoLabel")}>
          <textarea rows={2} value={draft.descriptionSo ?? ""} onChange={(e) => update("descriptionSo", e.target.value)} className={inputClass} />
        </Field>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("brandLabel")}>
          <input value={draft.brand ?? ""} onChange={(e) => update("brand", e.target.value)} className={inputClass} />
        </Field>
        <Field label={t("categoryLabel")}>
          {/* Free text (see 20260823000002_universal_cart_orders.sql — the
              category CHECK constraint was dropped) with a datalist of known
              categories for quick-pick — any business can type its own
              vocabulary (e.g. a café's "Hot Coffee"/"Brunch & Bites") instead
              of being limited to the Perfume/Flower list below. */}
          <input
            list="product-category-options"
            value={draft.category ?? ""}
            onChange={(e) => update("category", (e.target.value || undefined) as ProductCategory | undefined)}
            placeholder={t("selectCategory")}
            className={inputClass}
          />
          <datalist id="product-category-options">
            {PRODUCT_CATEGORY_ORDER.map((c) => (
              <option key={c} value={c}>
                {PRODUCT_CATEGORY_LABELS[c][locale as "en" | "ar" | "so"] ?? PRODUCT_CATEGORY_LABELS[c].en}
              </option>
            ))}
          </datalist>
        </Field>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <Field label={t("genderLabel")}>
          <select
            value={draft.gender ?? ""}
            onChange={(e) => update("gender", (e.target.value || undefined) as ProductGender | undefined)}
            className={inputClass}
          >
            <option value="">{t("selectGender")}</option>
            {PRODUCT_GENDER_ORDER.map((g) => (
              <option key={g} value={g}>
                {PRODUCT_GENDER_LABELS[g][locale as "en" | "ar" | "so"] ?? PRODUCT_GENDER_LABELS[g].en}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("priceLabel")} hint={canEditPrices ? t("priceOptionalHint") : productManagerText("pricesCentral", locale)}>
          <input
            type="number"
            disabled={!canEditPrices}
            value={draft.price ?? ""}
            onChange={(e) => update("price", e.target.value ? Number(e.target.value) : undefined)}
            className={inputClass}
          />
        </Field>
        <Field label={t("currencyLabel")}>
          <input value={draft.currency} onChange={(e) => update("currency", e.target.value || "USD")} className={inputClass} />
        </Field>
        <Field label={t("sizeLabel")} hint={t("sizeOptionalHint")}>
          <input value={draft.size ?? ""} onChange={(e) => update("size", e.target.value)} className={inputClass} placeholder="50ml" />
        </Field>
        <Field label={t("availabilityLabel")}>
          <select
            value={draft.isAvailable ? "available" : "unavailable"}
            onChange={(e) => update("isAvailable", e.target.value === "available")}
            className={inputClass}
          >
            <option value="available">{t("available")}</option>
            <option value="unavailable">{t("unavailable")}</option>
          </select>
        </Field>
      </div>

      <div className="flex flex-wrap gap-4">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={draft.isFeatured} onChange={(e) => update("isFeatured", e.target.checked)} />
          {t("featuredCheckbox")}
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={draft.isHidden} onChange={(e) => update("isHidden", e.target.checked)} />
          {t("hiddenCheckbox")}
        </label>
      </div>

      {productId ? (
        <ProductOptionsManager
          productId={productId}
          initialOptions={options ?? []}
          revalidatePaths={revalidatePaths ?? []}
          category={draft.category}
          listingType={listingType}
          locale={locale}
          t={t}
        />
      ) : (
        <p className="text-xs text-ink/45 dark:text-sand/45">{t("saveProductFirstForOptions")}</p>
      )}

      {error && <p className="text-xs text-red-600">{error}</p>}

      <div className="flex gap-2">
        <button
          type="button"
          onClick={onSave}
          disabled={isPending}
          className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-primary-700 disabled:opacity-70"
        >
          {isPending && <Loader2 size={12} className="animate-spin" />}
          {t("saveProduct")}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1 rounded-full border border-ink/15 px-4 py-2 text-xs font-semibold dark:border-white/20"
        >
          <X size={12} /> {t("cancel")}
        </button>
      </div>
    </div>
  );
}

/**
 * Descriptive-content editor for a multi-branch business's owner: names,
 * descriptions, main image and featured status only. Sends nothing else
 * (updateProductContent), and the database refuses anything else anyway.
 */
function ProductContentForm({
  product,
  listingId,
  listingType,
  revalidatePaths,
  locale,
  t,
  onDone,
}: {
  product: ProductManagerRow;
  listingId: string;
  listingType: ProductListingType;
  revalidatePaths: string[];
  locale: string;
  t: ReturnType<typeof useTranslations>;
  onDone: (saved: Partial<ProductManagerRow> & { id: string } | null) => void;
}) {
  const [c, setC] = useState<ProductContentPatch>({
    name: product.name ?? "",
    nameAr: product.nameAr ?? "",
    nameSo: product.nameSo ?? "",
    description: product.description ?? "",
    descriptionAr: product.descriptionAr ?? "",
    descriptionSo: product.descriptionSo ?? "",
    image: product.image ?? "",
    isFeatured: product.isFeatured,
  });
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const set = <K extends keyof ProductContentPatch>(k: K, v: ProductContentPatch[K]) => setC((prev) => ({ ...prev, [k]: v }));

  return (
    <div className="space-y-3 rounded-xl2 border border-primary/30 p-4" data-manager-content-form={product.id}>
      <p className="text-xs text-ink/55 dark:text-sand/55">{productManagerText("contentOnly", locale)}</p>
      <ImageUploader folder="products" value={c.image ?? ""} onChange={(url) => set("image", url)} label={t("mainImage")} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t("nameLabel")}>
          <input value={c.name} onChange={(e) => set("name", e.target.value)} className={inputClass} />
        </Field>
        <Field label={t("nameArLabel")}>
          <input dir="rtl" value={c.nameAr ?? ""} onChange={(e) => set("nameAr", e.target.value)} className={inputClass} />
        </Field>
        <Field label={t("nameSoLabel")}>
          <input value={c.nameSo ?? ""} onChange={(e) => set("nameSo", e.target.value)} className={inputClass} />
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t("descriptionLabel")}>
          <textarea rows={2} value={c.description ?? ""} onChange={(e) => set("description", e.target.value)} className={inputClass} />
        </Field>
        <Field label={t("descriptionArLabel")}>
          <textarea dir="rtl" rows={2} value={c.descriptionAr ?? ""} onChange={(e) => set("descriptionAr", e.target.value)} className={inputClass} />
        </Field>
        <Field label={t("descriptionSoLabel")}>
          <textarea rows={2} value={c.descriptionSo ?? ""} onChange={(e) => set("descriptionSo", e.target.value)} className={inputClass} />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={!!c.isFeatured} onChange={(e) => set("isFeatured", e.target.checked)} />
        {t("featuredCheckbox")}
      </label>
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={isPending}
          onClick={() =>
            startTransition(async () => {
              setError(null);
              const r = await updateProductContent(product.id, listingId, c, revalidatePaths, listingType);
              if (!r.ok) setError(r.error ?? "Error");
              else onDone({ id: product.id, name: c.name, nameAr: c.nameAr, nameSo: c.nameSo, description: c.description, descriptionAr: c.descriptionAr, descriptionSo: c.descriptionSo, image: c.image, isFeatured: !!c.isFeatured });
            })
          }
          className="inline-flex items-center gap-1 rounded-full bg-primary px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
        >
          {isPending && <Loader2 size={13} className="animate-spin" />}
          {t("saveProduct")}
        </button>
        <button type="button" onClick={() => onDone(null)} className="rounded-full border border-ink/15 px-4 py-2 text-xs font-semibold dark:border-white/20">
          {t("cancel")}
        </button>
      </div>
    </div>
  );
}
