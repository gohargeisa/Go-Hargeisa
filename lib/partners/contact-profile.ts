import type { OpeningHoursGroup, WeeklyHoursDay } from "@/types";
import { WEEK_DAYS_SAT_FIRST, weeklyHoursToGroups } from "@/lib/utils/weekly-hours";

/**
 * Universal partner contact profile — ONE shape for every partner of every
 * listing type (hotel / restaurant / cafe / city_service / service), keyed by
 * (listingType, listingId) exactly like partner_branches. Pure module (no
 * server or browser APIs): the admin editor, the server action, the data
 * layer and the public Contact Us dialog all share these types, the same
 * validator and the same conversions, so the rules can never drift apart.
 *
 * Storage: table partner_contact_profiles (proposed migration in
 * supabase/proposed/). Until a partner has a saved profile, its profile is
 * DERIVED from the listing's existing columns (phone, whatsapp, email,
 * website, maps_url, opening_hours_structured, social_*) — nothing is
 * invented and nothing existing is lost. Once saved, the stored profile is
 * that partner's single source of truth.
 */

export const PARTNER_LISTING_TYPES = ["hotel", "restaurant", "cafe", "city_service", "service"] as const;
export type PartnerListingType = (typeof PARTNER_LISTING_TYPES)[number];

export const PARTNER_LISTING_TABLE: Record<PartnerListingType, "hotels" | "restaurants" | "cafes" | "city_services" | "services"> = {
  hotel: "hotels",
  restaurant: "restaurants",
  cafe: "cafes",
  city_service: "city_services",
  service: "services",
};

export const CONTACT_KINDS = ["phone", "whatsapp", "email", "website", "custom"] as const;
export type ContactKind = (typeof CONTACT_KINDS)[number];

export const SOCIAL_PLATFORM_KEYS = ["instagram", "facebook", "snapchat", "tiktok", "youtube", "x", "telegram", "other"] as const;
export type PartnerSocialPlatform = (typeof SOCIAL_PLATFORM_KEYS)[number];

export interface PartnerContactItem {
  id: string;
  kind: ContactKind;
  /** Optional display label (e.g. "Hargeisa branch", "Orders"). Required for `custom`. */
  label: string;
  /** Phone/WhatsApp number, email address, website URL, or the custom value (text or URL). */
  value: string;
  isPublic: boolean;
}

export interface PartnerSocialAccount {
  id: string;
  platform: PartnerSocialPlatform;
  username: string;
  url: string;
  /** Platform name for `other` (required there); optional caption otherwise. */
  label: string;
  isPublic: boolean;
}

export interface PartnerContactProfile {
  contacts: PartnerContactItem[];
  socials: PartnerSocialAccount[];
  /** Same OpeningHoursGroup[] shape as every listing's opening_hours_structured. Closed days are simply absent. */
  weeklyHours: OpeningHoursGroup[];
  address: string;
  /** Show the address to customers. Default ON (a business address is normally public). */
  addressPublic: boolean;
  /** Always public (customer-facing): Maps link, delivery information, weekly hours. */
  mapsUrl: string;
  deliveryInfo: string;
  notes: string;
  /** Show the notes to customers. Default OFF — notes are private unless the admin opts in. */
  notesPublic: boolean;
}

export const LIMITS = { items: 20, label: 60, value: 200, username: 60, url: 500, address: 300, text: 1000 } as const;

/** Visibility defaults: address public, notes private. */
export const DEFAULT_ADDRESS_PUBLIC = true;
export const DEFAULT_NOTES_PUBLIC = false;

export function emptyPartnerContactProfile(): PartnerContactProfile {
  return { contacts: [], socials: [], weeklyHours: [], address: "", addressPublic: DEFAULT_ADDRESS_PUBLIC, mapsUrl: "", deliveryInfo: "", notes: "", notesPublic: DEFAULT_NOTES_PUBLIC };
}

export function newItemId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

// ─── Social URLs ────────────────────────────────────────────────────────────

const PLATFORM_HOSTS: Record<Exclude<PartnerSocialPlatform, "other">, RegExp> = {
  instagram: /(^|\.)instagram\.com$/i,
  facebook: /(^|\.)(facebook\.com|fb\.com|fb\.me)$/i,
  snapchat: /(^|\.)snapchat\.com$/i,
  tiktok: /(^|\.)tiktok\.com$/i,
  youtube: /(^|\.)(youtube\.com|youtu\.be)$/i,
  x: /(^|\.)(x\.com|twitter\.com)$/i,
  telegram: /(^|\.)(t\.me|telegram\.me)$/i,
};

const PROFILE_URL: Record<Exclude<PartnerSocialPlatform, "other">, (u: string) => string> = {
  instagram: (u) => `https://www.instagram.com/${u}/`,
  facebook: (u) => `https://www.facebook.com/${u}`,
  snapchat: (u) => `https://www.snapchat.com/add/${u}`,
  tiktok: (u) => `https://www.tiktok.com/@${u}`,
  youtube: (u) => `https://www.youtube.com/@${u}`,
  x: (u) => `https://x.com/${u}`,
  telegram: (u) => `https://t.me/${u}`,
};

function cleanUsername(u: string): string {
  return u.trim().replace(/^@+/, "");
}

function parseHttpUrl(raw: string): URL | null {
  try {
    const u = new URL(raw.trim());
    return u.protocol === "http:" || u.protocol === "https:" ? u : null;
  } catch {
    return null;
  }
}

/** The link to open for an account: the saved URL, else one built from the username (never for `other`). */
export function socialProfileUrl(a: Pick<PartnerSocialAccount, "platform" | "username" | "url">): string | null {
  if (a.url.trim() && parseHttpUrl(a.url)) return a.url.trim();
  const u = cleanUsername(a.username);
  if (!u || a.platform === "other") return null;
  return PROFILE_URL[a.platform](encodeURIComponent(u));
}

/** Best-effort username from a known platform's profile URL ("" when it can't be read). */
export function usernameFromUrl(platform: PartnerSocialPlatform, url: string): string {
  const u = parseHttpUrl(url);
  if (!u || platform === "other") return "";
  const parts = u.pathname.split("/").filter(Boolean);
  if (platform === "facebook" && u.searchParams.get("id")) return "";
  const first = platform === "snapchat" && (parts[0] === "add" || parts[0] === "@") ? parts[1] : parts[0];
  return first ? decodeURIComponent(first).replace(/^@/, "") : "";
}

// ─── Legacy listing → profile (prefill + fallback; nothing invented) ─────────

export interface LegacyContactSource {
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  website?: string | null;
  mapsUrl?: string | null;
  address?: string | null;
  openingHoursStructured?: OpeningHoursGroup[] | null;
  socialInstagram?: string | null;
  socialFacebook?: string | null;
  socialTiktok?: string | null;
  socialSnapchat?: string | null;
  socialX?: string | null;
  socialYoutube?: string | null;
  socialTelegram?: string | null;
}

/** Builds a profile from a listing's existing single-value columns. Every item is public (they are already public today). */
export function legacyListingToProfile(src: LegacyContactSource): PartnerContactProfile {
  const contacts: PartnerContactItem[] = [];
  const add = (kind: ContactKind, value: string | null | undefined) => {
    const v = value?.trim();
    if (v) contacts.push({ id: `legacy-${kind}`, kind, label: "", value: v, isPublic: true });
  };
  add("phone", src.phone);
  add("whatsapp", src.whatsapp);
  add("email", src.email);
  add("website", src.website);

  const socials: PartnerSocialAccount[] = [];
  const pairs: [PartnerSocialPlatform, string | null | undefined][] = [
    ["instagram", src.socialInstagram],
    ["facebook", src.socialFacebook],
    ["snapchat", src.socialSnapchat],
    ["tiktok", src.socialTiktok],
    ["youtube", src.socialYoutube],
    ["x", src.socialX],
    ["telegram", src.socialTelegram],
  ];
  for (const [platform, raw] of pairs) {
    const v = raw?.trim();
    if (!v) continue;
    const isUrl = !!parseHttpUrl(v);
    socials.push({
      id: `legacy-${platform}`,
      platform,
      username: isUrl ? usernameFromUrl(platform, v) : cleanUsername(v),
      url: isUrl ? v : "",
      label: "",
      isPublic: true,
    });
  }

  return {
    contacts,
    socials,
    weeklyHours: Array.isArray(src.openingHoursStructured) ? src.openingHoursStructured : [],
    address: src.address?.trim() ?? "",
    // The listing's own address column is already public today.
    addressPublic: true,
    mapsUrl: src.mapsUrl?.trim() ?? "",
    deliveryInfo: "",
    notes: "",
    notesPublic: DEFAULT_NOTES_PUBLIC,
  };
}

/**
 * What visitors may see: hidden contact methods and social accounts removed,
 * and the address / notes removed unless their visibility flag is on. (The
 * database function applies the same rule; this is the in-app safety net.)
 */
export function publicPartnerContact(p: PartnerContactProfile): PartnerContactProfile {
  return {
    ...p,
    contacts: p.contacts.filter((c) => c.isPublic),
    socials: p.socials.filter((s) => s.isPublic),
    address: p.addressPublic ? p.address : "",
    notes: p.notesPublic ? p.notes : "",
  };
}

export function isPartnerContactEmpty(p: PartnerContactProfile): boolean {
  return !p.contacts.length && !p.socials.length && !p.weeklyHours.length && !p.address && !p.mapsUrl && !p.deliveryInfo && !p.notes;
}

// ─── Weekly hours (per-day editor ⇄ stored groups) ──────────────────────────

/** Stored groups → one row per day (Saturday first). Days in no group are closed. */
export function groupsToWeeklyHours(groups: OpeningHoursGroup[]): WeeklyHoursDay[] {
  return WEEK_DAYS_SAT_FIRST.map((day) => {
    const g = groups.find((x) => x.days.includes(day));
    return g ? { day, open: g.open, close: g.close, closed: false } : { day, open: "09:00", close: "18:00", closed: true };
  });
}

export { weeklyHoursToGroups };

/** Hours for one day ([] = closed or not set). */
export function hoursForDay(groups: OpeningHoursGroup[], day: WeeklyHoursDay["day"]): { open: string; close: string }[] {
  return groups.filter((g) => g.days.includes(day)).map((g) => ({ open: g.open, close: g.close }));
}

// ─── Validation (shared by the editor and the server action) ────────────────

export type ContactErrorCode =
  | "required"
  | "too_long"
  | "too_many"
  | "invalid_phone"
  | "invalid_email"
  | "invalid_url"
  | "url_platform_mismatch"
  | "invalid_time"
  | "same_open_close"
  | "duplicate_day"
  | "invalid_value";

export interface ContactFieldError {
  /** e.g. "contacts.2.value", "socials.0.url", "hours.monday", "mapsUrl" */
  path: string;
  code: ContactErrorCode;
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function phoneOk(v: string): boolean {
  if (!/^\+?[\d\s().-]+$/.test(v)) return false;
  const digits = v.replace(/\D/g, "").length;
  return digits >= 6 && digits <= 15;
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

/**
 * Validates AND normalizes untrusted input (trims, drops unknown keys,
 * re-issues bad ids). The server action never trusts the browser's copy.
 */
export function validatePartnerContactProfile(input: unknown): { ok: true; profile: PartnerContactProfile } | { ok: false; errors: ContactFieldError[] } {
  const errors: ContactFieldError[] = [];
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const rawContacts = Array.isArray(raw.contacts) ? raw.contacts : [];
  const rawSocials = Array.isArray(raw.socials) ? raw.socials : [];
  const rawHours = Array.isArray(raw.weeklyHours) ? raw.weeklyHours : [];
  if (rawContacts.length > LIMITS.items) errors.push({ path: "contacts", code: "too_many" });
  if (rawSocials.length > LIMITS.items) errors.push({ path: "socials", code: "too_many" });

  const id = (v: unknown) => (typeof v === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(v) ? v : newItemId());
  const len = (path: string, v: string, max: number) => {
    if (v.length > max) errors.push({ path, code: "too_long" });
  };

  const contacts: PartnerContactItem[] = rawContacts.slice(0, LIMITS.items).map((c, i) => {
    const o = (c ?? {}) as Record<string, unknown>;
    const kind = (CONTACT_KINDS as readonly string[]).includes(str(o.kind)) ? (str(o.kind) as ContactKind) : null;
    const item: PartnerContactItem = { id: id(o.id), kind: kind ?? "custom", label: str(o.label).trim(), value: str(o.value).trim(), isPublic: o.isPublic !== false };
    const p = `contacts.${i}`;
    if (!kind) errors.push({ path: `${p}.kind`, code: "invalid_value" });
    len(`${p}.label`, item.label, LIMITS.label);
    len(`${p}.value`, item.value, LIMITS.value);
    if (!item.value) errors.push({ path: `${p}.value`, code: "required" });
    else if ((kind === "phone" || kind === "whatsapp") && !phoneOk(item.value)) errors.push({ path: `${p}.value`, code: "invalid_phone" });
    else if (kind === "email" && !EMAIL.test(item.value)) errors.push({ path: `${p}.value`, code: "invalid_email" });
    else if (kind === "website" && !parseHttpUrl(item.value)) errors.push({ path: `${p}.value`, code: "invalid_url" });
    if (kind === "custom" && !item.label) errors.push({ path: `${p}.label`, code: "required" });
    return item;
  });

  const socials: PartnerSocialAccount[] = rawSocials.slice(0, LIMITS.items).map((s, i) => {
    const o = (s ?? {}) as Record<string, unknown>;
    const platform = (SOCIAL_PLATFORM_KEYS as readonly string[]).includes(str(o.platform)) ? (str(o.platform) as PartnerSocialPlatform) : null;
    const item: PartnerSocialAccount = {
      id: id(o.id),
      platform: platform ?? "other",
      username: cleanUsername(str(o.username)),
      url: str(o.url).trim(),
      label: str(o.label).trim(),
      isPublic: o.isPublic !== false,
    };
    const p = `socials.${i}`;
    if (!platform) errors.push({ path: `${p}.platform`, code: "invalid_value" });
    len(`${p}.username`, item.username, LIMITS.username);
    len(`${p}.url`, item.url, LIMITS.url);
    len(`${p}.label`, item.label, LIMITS.label);
    if (item.username && !/^[\p{L}\p{N}._-]+$/u.test(item.username)) errors.push({ path: `${p}.username`, code: "invalid_value" });
    if (item.url) {
      const u = parseHttpUrl(item.url);
      if (!u) errors.push({ path: `${p}.url`, code: "invalid_url" });
      else if (platform && platform !== "other" && !PLATFORM_HOSTS[platform].test(u.hostname)) errors.push({ path: `${p}.url`, code: "url_platform_mismatch" });
    }
    if (platform === "other") {
      if (!item.label) errors.push({ path: `${p}.label`, code: "required" });
      if (!item.url) errors.push({ path: `${p}.url`, code: "required" });
    } else if (!item.username && !item.url) {
      errors.push({ path: `${p}.username`, code: "required" });
    }
    return item;
  });

  const seen = new Set<string>();
  const weeklyHours: OpeningHoursGroup[] = [];
  rawHours.slice(0, 7).forEach((g) => {
    const o = (g ?? {}) as Record<string, unknown>;
    const days = (Array.isArray(o.days) ? o.days : []).filter((d): d is WeeklyHoursDay["day"] => (WEEK_DAYS_SAT_FIRST as string[]).includes(d as string));
    const open = str(o.open), close = str(o.close);
    for (const d of days) {
      if (seen.has(d)) errors.push({ path: `hours.${d}`, code: "duplicate_day" });
      seen.add(d);
      if (!TIME.test(open) || !TIME.test(close)) errors.push({ path: `hours.${d}`, code: "invalid_time" });
      else if (open === close) errors.push({ path: `hours.${d}`, code: "same_open_close" });
    }
    if (days.length) weeklyHours.push({ days, open, close });
  });

  const address = str(raw.address).trim();
  const mapsUrl = str(raw.mapsUrl).trim();
  const deliveryInfo = str(raw.deliveryInfo).trim();
  const notes = str(raw.notes).trim();
  len("address", address, LIMITS.address);
  len("mapsUrl", mapsUrl, LIMITS.url);
  len("deliveryInfo", deliveryInfo, LIMITS.text);
  len("notes", notes, LIMITS.text);
  if (mapsUrl && !parseHttpUrl(mapsUrl)) errors.push({ path: "mapsUrl", code: "invalid_url" });

  // Visibility flags: address public unless explicitly turned off; notes private unless explicitly turned on.
  const addressPublic = raw.addressPublic === undefined ? DEFAULT_ADDRESS_PUBLIC : raw.addressPublic !== false;
  const notesPublic = raw.notesPublic === true;

  if (errors.length) return { ok: false, errors };
  return { ok: true, profile: { contacts, socials, weeklyHours, address, addressPublic, mapsUrl, deliveryInfo, notes, notesPublic } };
}

/**
 * Lenient reader for a stored row (never throws; drops anything malformed).
 * Flags: taken from address_public / notes_public when the row has them (the
 * table, once migration 20261221000003 is applied). Without them — the public
 * function's output (which only includes address/notes when they are public),
 * or a row from before that migration — the CURRENTLY EFFECTIVE visibility is
 * used: a returned note is a visible note.
 */
export function storedRowToProfile(row: {
  contacts?: unknown;
  socials?: unknown;
  weekly_hours?: unknown;
  address?: string | null;
  address_public?: boolean | null;
  maps_url?: string | null;
  delivery_info?: string | null;
  notes?: string | null;
  notes_public?: boolean | null;
}): PartnerContactProfile {
  const addressPublic = typeof row.address_public === "boolean" ? row.address_public : DEFAULT_ADDRESS_PUBLIC;
  const notesPublic = typeof row.notes_public === "boolean" ? row.notes_public : !!row.notes?.trim();
  const r = validatePartnerContactProfile({
    contacts: row.contacts,
    socials: row.socials,
    weeklyHours: row.weekly_hours,
    address: row.address ?? "",
    addressPublic,
    mapsUrl: row.maps_url ?? "",
    deliveryInfo: row.delivery_info ?? "",
    notes: row.notes ?? "",
    notesPublic,
  });
  if (r.ok) return r.profile;
  // Keep every well-formed piece rather than dropping the whole profile.
  const bad = new Set(r.errors.map((e) => e.path.split(".").slice(0, 2).join(".")));
  const base = emptyPartnerContactProfile();
  const pick = <T>(arr: unknown, key: string) => (Array.isArray(arr) ? (arr as T[]).filter((_, i) => !bad.has(`${key}.${i}`)) : []);
  const again = validatePartnerContactProfile({
    contacts: pick(row.contacts, "contacts"),
    socials: pick(row.socials, "socials"),
    weeklyHours: [],
    address: row.address ?? "",
    addressPublic,
    mapsUrl: bad.has("mapsUrl") ? "" : row.maps_url ?? "",
    deliveryInfo: row.delivery_info ?? "",
    notes: row.notes ?? "",
    notesPublic,
  });
  return again.ok ? again.profile : base;
}
