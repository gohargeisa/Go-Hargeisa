"use client";

import { useEffect, useRef } from "react";
import { trackMetricEvent } from "@/lib/actions/business";
import type { BusinessListingType } from "@/types";

/**
 * Fires a real "view" metric event once per actual browser page load.
 * Deliberately a client component: this page has `revalidate = 3600`
 * (ISR), so a tracking call embedded in the server component's data
 * fetching would only fire once per hourly regeneration, not per visitor —
 * client-side is the only way to count real per-visit traffic on a cached
 * page. Renders nothing.
 */
export function ViewTracker({ listingType, listingId }: { listingType: BusinessListingType; listingId: string }) {
  const fired = useRef(false);

  useEffect(() => {
    // Local development only (`next dev`): never write view events. The
    // local site reads the LIVE database (.env.local), so browsing it during
    // review would otherwise inflate partners' real view statistics. Next.js
    // inlines process.env.NODE_ENV at build time — it is "production" in every
    // deployed build, so production view tracking is unchanged.
    if (process.env.NODE_ENV === "development") return;
    if (fired.current) return;
    fired.current = true;
    void trackMetricEvent(listingType, listingId, "view");
  }, [listingType, listingId]);

  return null;
}
