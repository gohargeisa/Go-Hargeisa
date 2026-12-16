"use client";

import { useMemo, useState } from "react";
import { ProductDetailModal } from "@/components/shared/product-detail-modal";
import { RestaurantMenuItem } from "@/components/shared/restaurant-menu-item";
import type { AddToCartBusiness } from "@/lib/cart/cart-context";
import { withoutDishImages } from "@/lib/utils/restaurant-menu";
import type { Product } from "@/types";

/**
 * The Village Hargeisa — "Signature Selection". The same curated dishes the parent picks (see the
 * filter in the-village-experience.tsx), shown as text-only dish cards: restaurant menus never show
 * individual dish photos (lib/utils/restaurant-menu.ts). Each card opens the shared
 * ProductDetailModal (options, add-ons, quantity, Add to Cart).
 */
export function VillageSignatureSelection({
  products,
  business,
  locale,
  storeName,
}: {
  products: Product[];
  business: AddToCartBusiness;
  locale: string;
  storeName: string;
}) {
  const [selected, setSelected] = useState<Product | null>(null);
  const dishes = useMemo(() => products.map(withoutDishImages), [products]);

  if (dishes.length === 0) return null;

  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
        {dishes.map((product) => (
          <RestaurantMenuItem key={product.id} product={product} locale={locale} onOpen={setSelected} />
        ))}
      </div>

      {selected && (
        <ProductDetailModal
          product={selected}
          storeName={storeName}
          business={business}
          locale={locale}
          layout="compact"
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}
