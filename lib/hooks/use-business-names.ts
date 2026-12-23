"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import type { WithBusinessName } from "@/lib/data/business-names";

/** Same rows, with a translated `businessName` where the real one is missing or could not be read. */
export function useBusinessNames<T extends WithBusinessName>(rows: T[]): T[] {
  const t = useTranslations("errors");
  return useMemo(
    () => rows.map((row) => (row.businessNameStatus ? { ...row, businessName: t(row.businessNameStatus === "not_available" ? "businessNoLongerAvailable" : "businessNameUnavailable") } : row)),
    [rows, t],
  );
}
