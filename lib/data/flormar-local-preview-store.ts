/**
 * LOCAL DEVELOPMENT PREVIEW ONLY — the files behind the Flormar local preview, kept in the
 * git-ignored `.local-preview/` folder of the working copy (never committed, never deployed):
 *
 *   .local-preview/flormar-official-catalogue.json  snapshot of the official flormar.com catalogue
 *                                                   (names, categories, descriptions, shade names/
 *                                                   colours, official image URLs, source URLs)
 *   .local-preview/flormar-overrides.json           local retail prices / availability / visibility /
 *                                                   shade availability edited in the local manager
 *
 * Every function is inert (returns empty / refuses to write) unless isFlormarLocalPreviewEnabled().
 * Server-only (node:fs). Nothing here talks to Supabase or any network.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DIR = join(process.cwd(), ".local-preview");
const CATALOGUE = join(DIR, "flormar-official-catalogue.json");
const OVERRIDES = join(DIR, "flormar-overrides.json");

export interface OfficialShade {
  label: string;
  hex: string | null;
  url: string;
  /** Internal matching keys only — never rendered. */
  barcode: string | null;
  code: string | null;
  images: string[];
}
export interface OfficialProduct {
  url: string;
  name: string;
  categories: string[];
  description: string | null;
  howToUse: string | null;
  attributes: Record<string, string>;
  barcode: string | null;
  code: string | null;
  images: string[];
  shades: OfficialShade[];
}
export interface OfficialCatalogue {
  source: string;
  crawledAt: string;
  siteReportedTotal: number | null;
  listingPages: number;
  products: OfficialProduct[];
}

export interface FlormarOverrides {
  products: Record<string, { price?: number | null; isAvailable?: boolean; isHidden?: boolean }>;
  shades: Record<string, { isAvailable: boolean }>;
}

let catalogueCache: { mtime: number; data: OfficialCatalogue | null } | null = null;

export function readOfficialCatalogue(): OfficialCatalogue | null {
  if (!existsSync(CATALOGUE)) return null;
  const mtime = statSync(CATALOGUE).mtimeMs;
  if (catalogueCache && catalogueCache.mtime === mtime) return catalogueCache.data;
  try {
    const data = JSON.parse(readFileSync(CATALOGUE, "utf8")) as OfficialCatalogue;
    catalogueCache = { mtime, data };
    return data;
  } catch (e) {
    console.warn(`[flormar local preview] official catalogue unreadable: ${e instanceof Error ? e.message : "parse error"}`);
    catalogueCache = { mtime, data: null };
    return null;
  }
}

export function readOverrides(): FlormarOverrides {
  if (!existsSync(OVERRIDES)) return { products: {}, shades: {} };
  try {
    const d = JSON.parse(readFileSync(OVERRIDES, "utf8")) as Partial<FlormarOverrides>;
    return { products: d.products ?? {}, shades: d.shades ?? {} };
  } catch {
    return { products: {}, shades: {} };
  }
}

export function writeOverrides(update: (o: FlormarOverrides) => void): void {
  const o = readOverrides();
  update(o);
  mkdirSync(DIR, { recursive: true });
  writeFileSync(OVERRIDES, JSON.stringify(o, null, 2));
}
