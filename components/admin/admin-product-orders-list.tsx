"use client";
import { formatTime } from "@/lib/i18n/format-date";

import { Fragment, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations, useLocale } from "next-intl";
import { ChevronDown, Download, Loader2, Search, Trash2 } from "lucide-react";
import { OrderItemThumb } from "@/components/shared/order-item-thumb";
import { ToastViewport, useToast } from "@/components/shared/toast";
import { updateProductOrderStatus, deleteProductOrder, getProductOrderDeletion } from "@/lib/actions/product-orders";
import { useVerifiedDelete } from "@/lib/hooks/use-verified-delete";
import { useBusinessNames } from "@/lib/hooks/use-business-names";
import { LoadFailed } from "@/components/shared/load-failed";
import { fulfillmentCityLabel } from "@/lib/config/flormar-branches";
import { orderDeleteErrorMessage, orderStatusErrorMessage } from "@/lib/utils/order-status-error";
import { useOrderStatusChange } from "@/lib/hooks/use-order-status-change";
import { branchConsoleText } from "@/lib/i18n/branch-console-messages";
import type { AdminProductOrder } from "@/lib/data/product-orders";
import type { ProductOrder } from "@/types";

const STATUS_FILTERS: (ProductOrder["status"] | "all")[] = [
  "all", "pending", "confirmed", "preparing", "ready", "out_for_delivery", "completed", "cancelled",
];

const STATUS_STYLES: Record<ProductOrder["status"], string> = {
  pending: "bg-amber-100 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300",
  confirmed: "bg-accent/10 text-accent-700 dark:bg-accent/15 dark:text-accent-400",
  preparing: "bg-blue-100 text-blue-700 dark:bg-blue-400/15 dark:text-blue-300",
  ready: "bg-purple-100 text-purple-700 dark:bg-purple-400/15 dark:text-purple-300",
  out_for_delivery: "bg-indigo-100 text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-300",
  cancelled: "bg-red-100 text-red-700 dark:bg-red-400/15 dark:text-red-300",
  completed: "bg-secondary/15 text-secondary-700 dark:bg-white/10 dark:text-sand/70",
};

const MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Explicit locale (not `undefined`) so the AM/PM designator always matches
// the page's own language instead of whatever locale the server process
// happens to default to (seen live: an English admin page rendering the
// Arabic "ص" marker because the host's default ICU locale is Arabic).
function formatDateTime(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const datePart = `${MONTH_ABBR[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
  const timePart = formatTime(date, locale, { hour: "numeric", minute: "2-digit" });
  return `${datePart} · ${timePart}`;
}

function formatDate(iso?: string): string | undefined {
  if (!iso) return undefined;
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${MONTH_ABBR[m - 1]} ${d}, ${y}`;
}

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function exportCsv(orders: AdminProductOrder[]) {
  const header = ["Reference", "Business", "Customer", "Phone", "Items", "Total", "Status", "Created"];
  const rows = orders.map((o) => [
    o.orderReference,
    o.businessName,
    o.customerName,
    o.customerPhone,
    o.items
      .map((i) => {
        const config = i.selectedOptions?.length ? ` [${i.selectedOptions.map((so) => `${so.label}: ${so.valueLabel}`).join(", ")}]` : "";
        return `${i.productName}${i.variantName ? ` (${i.variantName})` : ""} x${i.quantity}${config}`;
      })
      .join("; "),
    o.total != null ? o.total.toFixed(2) : "",
    o.status,
    o.createdAt,
  ]);
  const csv = [header, ...rows].map((row) => row.map((cell) => csvCell(String(cell))).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `product-orders-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Platform-wide product orders — same search/filter/status-change shape as
 * AdminBookingsList, generalized: "hotel" filter becomes "business" (any
 * OrderableListingType), "dates" column becomes the line-item basket.
 */
export function AdminProductOrdersList({ orders: rows }: { orders: AdminProductOrder[] }) {
  const orders = useBusinessNames(rows);
  const t = useTranslations("admin");
  const tp = useTranslations("productOrder");
  const locale = useLocale();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_FILTERS)[number]>("all");
  const [businessFilter, setBusinessFilter] = useState("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const { toast, showToast, dismiss } = useToast();

  // The select shows the chosen status while it saves (no flash back to the old one), one request
  // per order, success only when the server confirmed the row changed, previous status + translated
  // message on failure, then the list is refreshed to show what is really stored.
  const byId = useMemo(() => new Map(orders.map((o) => [o.id, o])), [orders]);
  const statusChange = useOrderStatusChange({
    orders,
    send: (orderId, status) => {
      const order = byId.get(orderId);
      if (!order) return Promise.resolve({ ok: false, code: "invalid" } as const);
      return updateProductOrderStatus(order.id, order.listingType, order.listingId, status, [window.location.pathname]);
    },
    onResult: (result) => {
      if (result?.ok) showToast("success", tp("statusUpdateSaved"));
      else showToast("error", orderStatusErrorMessage(tp, result));
    },
    refresh: () => router.refresh(),
  });
  const { displayStatus, isSaving } = statusChange;

  function onChangeStatus(order: AdminProductOrder, status: ProductOrder["status"]) {
    if (order.branchesUnknown) return;
    void statusChange.change(order, status);
  }

  // Delete: one at a time; an unknown outcome is verified before anything is said, and the order
  // stays locked ("Check again") until it is known whether the delete went through.
  const del = useVerifiedDelete({
    send: (orderId) => {
      const order = byId.get(orderId);
      if (!order) return Promise.resolve({ ok: false, code: "failed" } as const);
      return deleteProductOrder(order.id, order.listingType, order.listingId, [window.location.pathname]);
    },
    verify: (orderId) => {
      const order = byId.get(orderId);
      return order ? getProductOrderDeletion(order.id, order.listingType, order.listingId) : Promise.resolve("unknown" as const);
    },
    messages: { deleted: tp("orderDeleted"), notDone: tp("deleteNotDone"), blocked: tp("deleteBlocked"), refused: (r) => orderDeleteErrorMessage(tp, r) },
    notify: showToast,
    refresh: () => router.refresh(),
    onDeleted: (orderId) => {
      if (expandedId === orderId) setExpandedId(null);
    },
  });
  const deletingId = del.busyId;

  function onDeleteOrder(order: AdminProductOrder) {
    if (order.keptAsRecord || order.branchesUnknown || deletingId || isSaving(order.id)) return;
    if (del.blockedIds.has(order.id)) {
      void del.recheck(order.id); // settle the unknown outcome first; never a second delete
      return;
    }
    if (!confirm(t("confirmDeleteProductOrder", { reference: order.orderReference }))) return;
    void del.remove(order.id);
  }

  const businesses = useMemo(() => {
    const map = new Map<string, string>();
    for (const o of orders) map.set(o.listingId, o.businessName);
    return Array.from(map.entries());
  }, [orders]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== "all" && o.status !== statusFilter) return false;
      if (businessFilter !== "all" && o.listingId !== businessFilter) return false;
      if (!needle) return true;
      return (
        o.customerName.toLowerCase().includes(needle) ||
        o.orderReference.toLowerCase().includes(needle) ||
        o.customerPhone.toLowerCase().includes(needle) ||
        o.businessName.toLowerCase().includes(needle)
      );
    });
  }, [orders, query, statusFilter, businessFilter]);

  return (
    <div>
      {orders.some((o) => o.branchesUnknown) && <LoadFailed what="orderActions" compact />}
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 items-center gap-2 rounded-full border border-ink/12 bg-white px-4 py-2.5 dark:border-white/15 dark:bg-white/5 sm:max-w-sm">
          <Search size={16} className="shrink-0 text-ink/40 dark:text-sand/40" aria-hidden="true" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("productOrdersSearchPlaceholder")}
            className="w-full bg-transparent text-sm outline-none placeholder:text-ink/40 dark:placeholder:text-sand/40"
          />
        </div>
        <button
          type="button"
          onClick={() => exportCsv(filtered)}
          disabled={filtered.length === 0}
          className="inline-flex items-center justify-center gap-1.5 rounded-full border border-ink/12 px-4 py-2.5 text-sm font-semibold transition-colors hover:border-primary hover:text-primary disabled:opacity-50 dark:border-white/15"
        >
          <Download size={14} aria-hidden="true" /> {t("exportCsv")}
        </button>
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-2">
        {STATUS_FILTERS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatusFilter(s)}
            className={`inline-flex items-center rounded-full border px-3.5 py-1.5 text-xs font-semibold capitalize transition-colors ${
              statusFilter === s
                ? "border-transparent bg-primary text-white"
                : "border-ink/10 text-ink/60 hover:border-primary/40 dark:border-white/15 dark:text-sand/60"
            }`}
          >
            {s === "all" ? t("allStatuses") : t(`bookingStatus_${s}` as "bookingStatus_pending")}
          </button>
        ))}
        {businesses.length > 1 && (
          <select
            value={businessFilter}
            onChange={(e) => setBusinessFilter(e.target.value)}
            className="h-8 rounded-full border border-ink/10 bg-transparent px-3 text-xs font-semibold outline-none dark:border-white/15"
          >
            <option value="all">{t("allBusinesses")}</option>
            {businesses.map(([id, name]) => (
              <option key={id} value={id}>{name}</option>
            ))}
          </select>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl2 border border-dashed border-ink/15 p-10 text-center dark:border-white/15">
          <p className="font-semibold">{t("noProductOrdersMatch")}</p>
        </div>
      ) : (
        <>
          {/* Mobile: card stack (< sm) — the desktop table below has 6 dense
              columns plus an image-heavy items list, unworkable at phone
              width even scrolled; a card per order keeps every control
              reachable. */}
          <div className="flex flex-col gap-3 sm:hidden">
            {filtered.map((o) => {
              const isExpanded = expandedId === o.id;
              const shown = displayStatus(o);
              const saving = isSaving(o.id);
              return (
                <div key={o.id} className="rounded-xl2 border border-ink/8 bg-white p-4 dark:border-white/10 dark:bg-white/[0.03]">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{o.customerName}</p>
                      <p className="truncate text-xs text-ink/50 dark:text-sand/50">{o.businessName}</p>
                      {o.keptAsRecord && !o.branchId && (
                        <a href={`/${locale}/branches/unassigned`} className="mt-0.5 inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 hover:underline dark:bg-amber-400/15 dark:text-amber-300" data-testid="order-no-branch">
                          {branchConsoleText("noBranchYet", locale)}
                        </a>
                      )}
                      <p className="mt-0.5 font-mono text-[11px] text-ink/40 dark:text-sand/40">{o.orderReference}</p>
                    </div>
                    <p className="shrink-0 font-semibold">{o.total != null ? <bdi dir="ltr">${o.total.toFixed(2)}</bdi> : "—"}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : o.id)}
                    aria-expanded={isExpanded}
                    className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-ink/60 hover:text-primary dark:text-sand/60"
                  >
                    <ChevronDown size={13} aria-hidden="true" className={`shrink-0 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                    {isExpanded ? t("productOrdersHideDetails") : t("productOrdersViewDetails")} ({o.items.length})
                  </button>

                  {isExpanded && (
                    <div className="mt-2.5 space-y-1.5 border-t border-ink/8 pt-2.5 text-xs dark:border-white/10">
                      {o.items.map((i) => (
                        <div key={i.id} className="flex items-center gap-2">
                          <OrderItemThumb src={i.productImage} alt={i.productName} size={32} />
                          <span className="min-w-0 flex-1 text-ink/70 dark:text-sand/70">
                            {i.productName}{i.variantName ? ` (${i.variantName})` : ""} ×{i.quantity}
                          </span>
                        </div>
                      ))}
                      <p className="text-ink/60 dark:text-sand/60">
                        {t("productOrdersCreatedAtLabel")}: {formatDateTime(o.createdAt, locale)}
                      </p>
                      <p className="break-words text-ink/60 dark:text-sand/60"><bdi dir="ltr">{o.customerPhone}</bdi></p>
                      {o.branchesUnknown ? null : o.keptAsRecord ? (
                      <span className="text-xs text-ink/45 dark:text-sand/45">{tp("deleteKeptRecord")}</span>
                      ) : (
                      <button
                        type="button"
                        onClick={() => onDeleteOrder(o)}
                        disabled={!!deletingId || saving || (!del.blockedIds.has(o.id) && o.status !== "completed" && o.status !== "cancelled")}
                        className="mt-1.5 inline-flex items-center gap-1.5 rounded-full border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 disabled:opacity-40 dark:border-red-400/30 dark:text-red-300"
                      >
                        {deletingId === o.id ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <Trash2 size={13} aria-hidden="true" />}
                        {del.blockedIds.has(o.id) ? tp("checkAgain") : t("productOrdersDeleteAction")}
                      </button>
                      )}
                    </div>
                  )}

                  <div className="mt-2.5 flex items-center gap-2 border-t border-ink/8 pt-2.5 dark:border-white/10">
                    {o.branchesUnknown ? (
                      <span className={`rounded-full px-2.5 py-1.5 text-xs font-bold ${STATUS_STYLES[shown]}`}>{t(`bookingStatus_${shown}` as "bookingStatus_pending")}</span>
                    ) : (
                    <select
                      value={shown}
                      disabled={saving}
                      aria-busy={saving}
                      onChange={(e) => onChangeStatus(o, e.target.value as ProductOrder["status"])}
                      className={`w-full rounded-full border-0 px-2.5 py-1.5 text-xs font-bold capitalize outline-none disabled:opacity-60 ${STATUS_STYLES[shown]}`}
                    >
                      {(["pending", "confirmed", "preparing", "ready", "out_for_delivery", "completed", "cancelled"] as const).map((s) => (
                        <option key={s} value={s}>
                          {t(`bookingStatus_${s}` as "bookingStatus_pending")}
                        </option>
                      ))}
                    </select>
                    )}
                    {saving && (
                      <span role="status" className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-ink/50 dark:text-sand/50">
                        <Loader2 size={14} className="animate-spin" aria-hidden="true" /> {tp("statusSaving")}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop/tablet: table (>= sm) */}
          <div className="hidden overflow-x-auto rounded-xl2 border border-ink/8 dark:border-white/10 sm:block">
          <table className="w-full text-start text-sm">
            <thead className="border-b border-ink/8 bg-ink/[0.02] text-xs uppercase tracking-wide text-ink/50 dark:border-white/10 dark:bg-white/[0.03] dark:text-sand/50">
              <tr>
                <th className="px-4 py-3 text-start font-semibold">{t("productOrdersColReference")}</th>
                <th className="px-4 py-3 text-start font-semibold">{t("productOrdersColBusiness")}</th>
                <th className="px-4 py-3 text-start font-semibold">{t("productOrdersColCustomer")}</th>
                <th className="px-4 py-3 text-start font-semibold">{t("productOrdersColItems")}</th>
                <th className="px-4 py-3 text-start font-semibold">{t("productOrdersColTotal")}</th>
                <th className="px-4 py-3 text-start font-semibold">{t("productOrdersColStatus")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink/5 dark:divide-white/5">
              {filtered.map((o) => {
                const isExpanded = expandedId === o.id;
                const shown = displayStatus(o);
                const saving = isSaving(o.id);
                return (
                <Fragment key={o.id}>
                  <tr>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : o.id)}
                        aria-expanded={isExpanded}
                        aria-label={isExpanded ? t("productOrdersHideDetails") : t("productOrdersViewDetails")}
                        className="flex items-center gap-1.5 font-mono text-xs hover:text-primary"
                      >
                        <ChevronDown size={13} aria-hidden="true" className={`shrink-0 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                        {o.orderReference}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{o.businessName}</p>
                      {o.keptAsRecord && !o.branchId && (
                        <a href={`/${locale}/branches/unassigned`} className="mt-0.5 inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 hover:underline dark:bg-amber-400/15 dark:text-amber-300" data-testid="order-no-branch">
                          {branchConsoleText("noBranchYet", locale)}
                        </a>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{o.customerName}</p>
                      <p className="text-xs text-ink/50 dark:text-sand/50"><bdi dir="ltr">{o.customerPhone}</bdi></p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {o.items.map((i) => (
                        <div key={i.id} className="mb-1.5 flex items-center gap-2 last:mb-0">
                          <OrderItemThumb src={i.productImage} alt={i.productName} size={28} />
                          <div>
                            <span>
                              {i.productName}
                              {i.variantName ? ` (${i.variantName})` : ""} ×{i.quantity}
                            </span>
                            {i.selectedOptions && i.selectedOptions.length > 0 && (
                              <span className="block text-ink/45 dark:text-sand/45">
                                {i.selectedOptions.map((so) => `${so.label}: ${so.valueLabel}`).join(" · ")}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </td>
                    <td className="px-4 py-3 font-semibold">{o.total != null ? <bdi dir="ltr">${o.total.toFixed(2)}</bdi> : "—"}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {o.branchesUnknown ? (
                          <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${STATUS_STYLES[shown]}`}>{t(`bookingStatus_${shown}` as "bookingStatus_pending")}</span>
                        ) : (
                        <select
                          value={shown}
                          disabled={saving}
                      aria-busy={saving}
                          onChange={(e) => onChangeStatus(o, e.target.value as ProductOrder["status"])}
                          className={`rounded-full border-0 px-2.5 py-1 text-[11px] font-bold capitalize outline-none disabled:opacity-60 ${STATUS_STYLES[shown]}`}
                        >
                          {(["pending", "confirmed", "preparing", "ready", "out_for_delivery", "completed", "cancelled"] as const).map((s) => (
                            <option key={s} value={s}>
                              {t(`bookingStatus_${s}` as "bookingStatus_pending")}
                            </option>
                          ))}
                        </select>
                        )}
                        {saving && (
                          <span role="status" className="flex items-center gap-1 text-[11px] font-semibold text-ink/50 dark:text-sand/50">
                            <Loader2 size={12} className="animate-spin" aria-hidden="true" /> {tp("statusSaving")}
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                  {isExpanded && (
                    <tr>
                      <td colSpan={6} className="border-t border-ink/8 bg-ink/[0.015] px-4 py-4 dark:border-white/10 dark:bg-white/[0.02]">
                        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                          <div className="space-y-1.5 text-xs">
                            {o.items.map((i) => (
                              <div key={i.id} className="flex items-center gap-2.5">
                                <OrderItemThumb src={i.productImage} alt={i.productName} size={40} />
                                <span className="min-w-0 flex-1 text-ink/70 dark:text-sand/70">
                                  {i.productName}{i.variantName ? ` (${i.variantName})` : ""} × {i.quantity}
                                  <span className="text-ink/40 dark:text-sand/40"> (<bdi dir="ltr">${i.unitPrice.toFixed(2)}</bdi> {tp("unitPriceLabel").toLowerCase()})</span>
                                  {i.addons.length > 0 && <span className="text-ink/40 dark:text-sand/40"> ({i.addons.map((a) => a.name).join(", ")})</span>}
                                </span>
                                <span className="shrink-0 font-semibold"><bdi dir="ltr">${i.lineTotal.toFixed(2)}</bdi></span>
                              </div>
                            ))}
                            <div className="flex items-center justify-between border-t border-ink/8 pt-1 dark:border-white/10">
                              <span className="text-ink/60 dark:text-sand/60">{tp("subtotalLabel")}</span>
                              <span><bdi dir="ltr">${o.subtotal.toFixed(2)}</bdi></span>
                            </div>
                            {!!o.taxAmount && (
                              <div className="flex items-center justify-between text-ink/60 dark:text-sand/60">
                                <span>{o.taxRate ? tp("taxLabel", { rate: (o.taxRate * 100).toFixed(o.taxRate * 100 % 1 === 0 ? 0 : 1) }) : tp("taxLabelZero")}</span>
                                <span><bdi dir="ltr">${o.taxAmount.toFixed(2)}</bdi></span>
                              </div>
                            )}
                            {/* No delivery-fee column exists on product_orders today — subtotal
                                and total are currently always equal. Both are still shown as
                                distinct rows (rather than collapsing one into the other) so this
                                keeps working correctly the moment a delivery fee is introduced. */}
                            <div className="flex items-center justify-between font-bold">
                              <span>{tp("totalLabel")}</span>
                              <span><bdi dir="ltr">${(o.total ?? o.subtotal).toFixed(2)}</bdi></span>
                            </div>
                          </div>
                          <div className="space-y-1 text-xs text-ink/60 dark:text-sand/60">
                            <p>{t("productOrdersStatusLabel")}: {t(`bookingStatus_${shown}` as "bookingStatus_pending")}</p>
                            <p>{t("productOrdersCreatedAtLabel")}: {formatDateTime(o.createdAt, locale)}</p>
                            <p>{tp("fulfillmentLabel")}: {o.fulfillmentType === "delivery" ? tp("fulfillmentDelivery") : tp("fulfillmentPickup")}</p>
                            {o.deliveryAddress && <p>{tp("deliveryAddressLabel")}: {o.deliveryAddress}</p>}
                            {o.fulfillmentCity && <p className="font-semibold">{tp("fulfillmentCityLabel")}: {fulfillmentCityLabel(o.fulfillmentCity)}</p>}
                            {formatDate(o.preferredDate) && <p>{tp("preferredDateLabel")}: {formatDate(o.preferredDate)}</p>}
                            {o.preferredTime && <p>{tp("preferredTimeLabel")}: {o.preferredTime}</p>}
                          </div>
                          {(o.recipientName || o.recipientPhone || o.occasion || o.messageNote || o.notes) && (
                            <div className="space-y-1 text-xs text-ink/60 dark:text-sand/60">
                              {o.recipientName && <p>{tp("recipientNameLabel")}: {o.recipientName}</p>}
                              {o.recipientPhone && <p>{tp("recipientPhoneLabel")}: <bdi dir="ltr">{o.recipientPhone}</bdi></p>}
                              {o.occasion && <p>{tp("occasionLabel")}: {o.occasion}</p>}
                              {o.messageNote && <p>{tp("messageNoteLabel")}: {o.messageNote}</p>}
                              {o.notes && <p>{t("productOrdersNotesLabel")}: {o.notes}</p>}
                            </div>
                          )}
                        </div>

                        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-ink/8 pt-3 dark:border-white/10">
                          {o.branchesUnknown ? null : o.keptAsRecord ? (
                          <span className="text-xs text-ink/45 dark:text-sand/45">{tp("deleteKeptRecord")}</span>
                          ) : (
                          <button
                            type="button"
                            onClick={() => onDeleteOrder(o)}
                            disabled={!!deletingId || saving || (!del.blockedIds.has(o.id) && o.status !== "completed" && o.status !== "cancelled")}
                            className="inline-flex items-center gap-1.5 rounded-full border border-red-200 px-3.5 py-2 text-xs font-semibold text-red-600 transition-colors hover:border-red-400 hover:bg-red-50 disabled:opacity-40 dark:border-red-400/30 dark:text-red-300 dark:hover:bg-red-400/10"
                          >
                            {deletingId === o.id ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <Trash2 size={13} aria-hidden="true" />}
                            {del.blockedIds.has(o.id) ? tp("checkAgain") : t("productOrdersDeleteAction")}
                          </button>
                          )}
                          {!o.branchesUnknown && !o.keptAsRecord && o.status !== "completed" && o.status !== "cancelled" && (
                            <span className="text-xs text-ink/40 dark:text-sand/40">{t("productOrdersDeleteHint")}</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
                );
              })}
            </tbody>
          </table>
          </div>
        </>
      )}
      <ToastViewport toast={toast} onDismiss={dismiss} />
    </div>
  );
}
