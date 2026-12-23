/**
 * Why assertCanManageListing() refused. It still THROWS (26 callers rely on that), and the
 * messages for the two existing cases are unchanged ("Not signed in." / "Not authorized."), so
 * every caller that shows error.message keeps working. Callers that need to react differently
 * (order status changes) read `kind`:
 *   signed_out   no valid session
 *   forbidden    signed in, but this account may not manage this listing
 *   unavailable  the access check itself could not complete (network / Supabase slow) — the
 *                person may well be allowed; they should try again
 */
export type ListingAccessFailure = "signed_out" | "forbidden" | "unavailable";

export class ListingAccessError extends Error {
  readonly kind: ListingAccessFailure;
  constructor(kind: ListingAccessFailure, message: string) {
    super(message);
    this.name = "ListingAccessError";
    this.kind = kind;
  }
}

export const LISTING_ACCESS_MESSAGES: Record<ListingAccessFailure, string> = {
  signed_out: "Not signed in.",
  forbidden: "Not authorized.",
  unavailable: "Could not check your access right now. Please try again.",
};

export function listingAccessError(kind: ListingAccessFailure): ListingAccessError {
  return new ListingAccessError(kind, LISTING_ACCESS_MESSAGES[kind]);
}

/** Works across module copies (instanceof can fail when a class is bundled twice). */
export function listingAccessFailureOf(e: unknown): ListingAccessFailure | null {
  if (e instanceof ListingAccessError) return e.kind;
  if (e && typeof e === "object" && (e as { name?: unknown }).name === "ListingAccessError") {
    const kind = (e as { kind?: unknown }).kind;
    if (kind === "signed_out" || kind === "forbidden" || kind === "unavailable") return kind;
  }
  return null;
}
