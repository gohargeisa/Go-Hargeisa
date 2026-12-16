"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { productLocalizedDescription, productLocalizedName } from "@/lib/utils/product-i18n";
import { fmtMenuPrice, localizedAddonName, localizedChoiceLabel, shortSizeLabel } from "@/lib/utils/restaurant-menu";
import { restaurantMenuText } from "@/lib/i18n/restaurant-menu-messages";
import type { Product } from "@/types";

const CHOICE_KEYS = ["flavor", "protein", "preparation", "side"];

/**
 * One dish in a text-only restaurant menu: name + price first (easy to scan), then description,
 * size/price chips, choices and add-ons with their prices, and an "Add" action that opens the shared
 * ProductDetailModal (where size/choices/add-ons/quantity are picked and the dish goes to the cart).
 * Never renders a dish photo or an empty image slot. RTL: dir="auto" keeps Latin names reading LTR
 * (cut at their end), rtl:text-right keeps them on the Arabic start side; prices stay LTR.
 */
export function RestaurantMenuItem({
  product,
  locale,
  onOpen,
}: {
  product: Product;
  locale: string;
  onOpen: (product: Product) => void;
}) {
  const t = useTranslations("products");
  const name = productLocalizedName(product, locale);
  const description = productLocalizedDescription(product, locale);
  const sizeOpt = product.options?.find((o) => o.key === "size");
  const choiceOpt = product.options?.find((o) => CHOICE_KEYS.includes(o.key));
  const addons = product.addons ?? [];
  const hasPrice = product.price != null;
  const sizeChips =
    sizeOpt && hasPrice
      ? sizeOpt.choices.map((c) => ({ key: c.value, label: shortSizeLabel(c.label), price: fmtMenuPrice(product.price! + (c.priceDelta ?? 0)) }))
      : null;
  const orderable = product.isAvailable && hasPrice;
  // Name + price only (no description/sizes/choices/add-ons): one compact line, Add inline.
  const minimal = !description && !sizeChips && !choiceOpt && addons.length === 0;
  const addButton = (
    <button
      type="button"
      data-menu-add
      onClick={(e) => {
        e.stopPropagation();
        onOpen(product);
      }}
      aria-label={orderable ? restaurantMenuText("addAria", locale, { name }) : t("viewDetails")}
      className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[13px] font-bold transition-all duration-200 ease-premium active:scale-95 ${
        orderable
          ? "bg-primary-700 text-white shadow-sm hover:bg-primary-800"
          : "border border-ink/15 text-ink/70 hover:border-primary hover:text-primary-700 dark:border-white/15 dark:text-sand/70"
      }`}
    >
      {orderable && <Plus size={15} aria-hidden="true" />}
      {orderable ? restaurantMenuText("add", locale) : t("viewDetails")}
    </button>
  );

  return (
    <article
      data-menu-item
      onClick={() => onOpen(product)}
      className="group flex cursor-pointer flex-col rounded-2xl border border-ink/8 bg-white p-4 transition-all duration-200 ease-premium hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-soft dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-primary/40 sm:p-5"
    >
      <div className={`flex gap-3 ${minimal ? "items-center" : "items-start"}`}>
        <h4 dir="auto" className="min-w-0 flex-1 text-[15px] font-semibold leading-snug rtl:text-right text-ink transition-colors group-hover:text-primary-700 dark:text-sand dark:group-hover:text-primary-300">
          {name}
        </h4>
        {!sizeChips && (
          <span
            data-menu-price
            dir="ltr"
            className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-sm font-bold tabular-nums ${
              hasPrice ? "bg-primary/8 text-primary-800 dark:bg-primary/15 dark:text-primary-200" : "text-ink/50 dark:text-sand/50"
            }`}
          >
            {hasPrice ? fmtMenuPrice(product.price!) : t("priceOnRequest")}
          </span>
        )}
        {minimal && addButton}
      </div>

      {description && (
        <p dir="auto" className="mt-1.5 text-[13px] leading-relaxed rtl:text-right text-ink/60 dark:text-sand/60">
          {description}
        </p>
      )}

      {sizeChips && (
        <ul data-menu-sizes dir="ltr" className="mt-2.5 flex flex-wrap gap-1.5 rtl:justify-end" aria-label={sizeOpt!.label}>
          {sizeChips.map((c) => (
            <li key={c.key} className="inline-flex items-baseline gap-1 rounded-full bg-primary/8 px-2.5 py-1 text-[13px] tabular-nums text-primary-800 dark:bg-primary/15 dark:text-primary-200">
              <span className="font-semibold">{c.label}</span>
              <span className="font-bold">{c.price}</span>
            </li>
          ))}
        </ul>
      )}

      {choiceOpt && (
        <p dir="auto" className="mt-2 text-xs italic rtl:text-right text-ink/50 dark:text-sand/50">
          {t("menuChoiceOf", {
            choices: (() => {
              const items = choiceOpt.choices.map((c) => localizedChoiceLabel(c, locale).toLowerCase());
              return items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} ${t("menuOr")} ${items[items.length - 1]}`;
            })(),
          })}
        </p>
      )}

      {addons.length > 0 && (
        <div data-menu-addons className="mt-3 rounded-xl bg-ink/[0.03] p-2.5 dark:bg-white/[0.04]">
          <p className="mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-ink/45 dark:text-sand/45">{t("menuAddonsLabel")}</p>
          <ul className="flex flex-wrap gap-1.5">
            {addons.map((a) => (
              <li key={a.id} className="inline-flex items-baseline gap-1.5 rounded-full border border-ink/8 bg-white px-2.5 py-1 text-xs text-ink/70 dark:border-white/10 dark:bg-white/[0.04] dark:text-sand/70">
                <span dir="auto">{localizedAddonName(a, locale)}</span>
                <span dir="ltr" className="font-semibold tabular-nums text-ink/55 dark:text-sand/55">+{fmtMenuPrice(a.price)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {!minimal && <div className="mt-auto flex justify-end pt-3">{addButton}</div>}
    </article>
  );
}
