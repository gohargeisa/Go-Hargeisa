/**
 * The business name shown next to an order / reservation. Three different situations that used to
 * look the same ("Removed listing"): the name was found; the read worked but the
 * listing is not visible to this person — deleted, unpublished or suspended, the database does not
 * say which, so the text must not either; the read FAILED, so nothing is known about the business. The text for the last
 * two is chosen on screen, in the person's language (lib/hooks/use-business-names.ts).
 */
export interface WithBusinessName {
  /** Empty when `businessNameStatus` is set. */
  businessName: string;
  businessNameStatus?: "not_available" | "unavailable";
}

type NameRows = { data?: unknown; error?: unknown };
export interface NameLookup {
  names: Map<string, string>;
  /** Listing types whose names could not be read. */
  failed: Set<string>;
}

export function buildNameLookup(byType: Record<string, NameRows>): NameLookup {
  const names = new Map<string, string>();
  const failed = new Set<string>();
  for (const [type, { data, error }] of Object.entries(byType)) {
    if (error || !data) failed.add(type);
    else for (const row of data as { id: string; name: string }[]) names.set(row.id, row.name);
  }
  return { names, failed };
}

export function businessNameOf(lookup: NameLookup, listingType: string, listingId: string): WithBusinessName {
  const businessName = lookup.names.get(listingId);
  if (businessName) return { businessName };
  return { businessName: "", businessNameStatus: lookup.failed.has(listingType) ? "unavailable" : "not_available" };
}
