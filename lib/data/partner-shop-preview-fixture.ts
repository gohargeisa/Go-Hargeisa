/**
 * LOCAL VISUAL PREVIEW ONLY — real partner products from a read-only Supabase CSV export, so the
 * homepage "Shop Our Partners" section can be reviewed without connecting the site to production.
 *
 * Gate (ALL must hold; anything else = the normal data path, unchanged):
 *   - NODE_ENV === "development"           (never `next build` / `next start` / Vercel runtime)
 *   - GO_HARGEISA_USE_PRODUCT_PREVIEW_FIXTURE === "true"
 *   - GO_HARGEISA_PRODUCT_PREVIEW_CSV = absolute path of the CSV (kept OUTSIDE the repository)
 *   - not running on Vercel (VERCEL unset)
 *
 * Server-side only (node:fs). The CSV's product_id and sku are used only inside the server to clean
 * Flormar names and derive opaque keys; they are never put in the card model, props, HTML or logs.
 * Nothing here talks to Supabase or any network.
 */
import { readFileSync } from "node:fs";
import { mapProduct } from "@/lib/data/mappers";
import type { Product } from "@/types";

export const PREVIEW_FLAG_ENV = "GO_HARGEISA_USE_PRODUCT_PREVIEW_FIXTURE";
export const PREVIEW_CSV_ENV = "GO_HARGEISA_PRODUCT_PREVIEW_CSV";

export const PREVIEW_CSV_COLUMNS = [
  "partner_name", "partner_slug", "listing_table", "product_id", "name", "name_ar", "name_so", "sku",
  "price", "currency", "image", "is_available", "stock_quantity", "is_featured", "sort_order", "rank_in_partner",
] as const;

export interface PreviewProductRow {
  partnerName: string;
  partnerSlug: string;
  listingTable: string;
  productId: string;
  name: string;
  nameAr: string | null;
  nameSo: string | null;
  sku: string | null;
  price: number | null;
  currency: string;
  image: string | null;
  isAvailable: boolean;
  stockQuantity: number | null;
  isFeatured: boolean;
  sortOrder: number;
  rankInPartner: number;
}

/** The preview gate. Pure (takes the environment) so it can be tested. */
export function isProductPreviewFixtureEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return (
    env.NODE_ENV === "development" &&
    env[PREVIEW_FLAG_ENV] === "true" &&
    !env.VERCEL &&
    typeof env[PREVIEW_CSV_ENV] === "string" &&
    env[PREVIEW_CSV_ENV]!.trim().length > 0
  );
}

/** Minimal RFC 4180 parser (quoted fields, escaped quotes, CRLF/LF, BOM). */
export function parseCsv(text: string): string[][] {
  const t = text.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) {
      if (c === '"') {
        if (t[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== "" || row.length > 0) { row.push(field); rows.push(row); }
  return rows;
}

// The Supabase Dashboard CSV export writes SQL NULL as the literal text "null" (e.g. every
// name_ar / name_so in the 2026-12-02 export). Treat it as missing, so the UI's normal English
// fallback applies instead of showing the word "null".
const nullable = (v: string) => (v.trim() === "" || v.trim().toLowerCase() === "null" ? null : v);
const bool = (v: string) => v.trim().toLowerCase() === "true";
const num = (v: string): number | null => {
  if (v.trim() === "" || v.trim().toLowerCase() === "null") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Parses and validates the export. Throws (with no row contents) when the columns don't match. */
export function parsePreviewProductsCsv(text: string): PreviewProductRow[] {
  const [header, ...data] = parseCsv(text);
  if (!header) throw new Error("preview CSV is empty");
  const missing = PREVIEW_CSV_COLUMNS.filter((c) => !header.includes(c));
  if (missing.length > 0) throw new Error(`preview CSV is missing columns: ${missing.join(", ")}`);
  const at = (r: string[], c: (typeof PREVIEW_CSV_COLUMNS)[number]) => r[header.indexOf(c)] ?? "";
  return data.map((r, i) => {
    if (r.length !== header.length) throw new Error(`preview CSV row ${i + 2} has ${r.length} fields, expected ${header.length}`);
    return {
      partnerName: at(r, "partner_name"),
      partnerSlug: at(r, "partner_slug"),
      listingTable: at(r, "listing_table"),
      productId: at(r, "product_id"),
      name: at(r, "name"),
      nameAr: nullable(at(r, "name_ar")),
      nameSo: nullable(at(r, "name_so")),
      sku: nullable(at(r, "sku")),
      price: num(at(r, "price")),
      currency: at(r, "currency") || "USD",
      image: nullable(at(r, "image")),
      isAvailable: bool(at(r, "is_available")),
      stockQuantity: num(at(r, "stock_quantity")),
      isFeatured: bool(at(r, "is_featured")),
      sortOrder: num(at(r, "sort_order")) ?? 0,
      rankInPartner: num(at(r, "rank_in_partner")) ?? Number.MAX_SAFE_INTEGER,
    };
  });
}

/** Reads the CSV named by GO_HARGEISA_PRODUCT_PREVIEW_CSV. Any problem => no preview products. */
export function loadPreviewProductRows(env: NodeJS.ProcessEnv = process.env): PreviewProductRow[] {
  if (!isProductPreviewFixtureEnabled(env)) return [];
  try {
    return parsePreviewProductsCsv(readFileSync(env[PREVIEW_CSV_ENV]!, "utf8"));
  } catch (e) {
    // Message only (column names / row numbers / IO errors) — never row contents, ids or SKUs.
    console.warn(`[product preview fixture] disabled: ${e instanceof Error ? e.message : "unreadable CSV"}`);
    return [];
  }
}

/** One CSV row as the app's Product, through the real mapper (same shape as a database row). */
export function previewRowToProduct(row: PreviewProductRow): Product {
  return mapProduct({
    id: row.productId,
    listing_type: row.listingTable === "city_services" ? "city_service" : "restaurant",
    listing_id: "",
    name: row.name,
    name_ar: row.nameAr,
    name_so: row.nameSo,
    description: null,
    description_ar: null,
    description_so: null,
    brand: null,
    category: null,
    gender: null,
    price: row.price,
    currency: row.currency,
    image: row.image,
    gallery: [],
    is_available: row.isAvailable,
    is_featured: row.isFeatured,
    is_hidden: false,
    sort_order: row.sortOrder,
    created_at: "",
    updated_at: "",
    size: null,
    sku: row.sku,
    stock_quantity: row.stockQuantity,
  } as unknown as Parameters<typeof mapProduct>[0]);
}
