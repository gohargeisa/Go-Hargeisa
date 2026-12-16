/**
 * Payment architecture for hotel booking requests.
 *
 * Stage 4 supports ONLY offline methods — nothing is charged online, and no
 * card / mobile-money data is ever collected. Online providers (card
 * gateways, Zaad, eDahab, …) will plug in later through the PaymentProvider
 * interface below; the database already reserves bookings.payment_provider
 * and bookings.payment_reference (unused today), and payment_status stays
 * 'unpaid' for every request.
 */
export const OFFLINE_PAYMENT_METHODS = ["pay_at_hotel", "pay_on_arrival", "hotel_arrangement"] as const;
export type OfflinePaymentMethod = (typeof OFFLINE_PAYMENT_METHODS)[number];

/** Kept false until a provider is integrated, reviewed and approved. */
export const ONLINE_PAYMENTS_ENABLED = false;

export function isOfflinePaymentMethod(v: unknown): v is OfflinePaymentMethod {
  return typeof v === "string" && (OFFLINE_PAYMENT_METHODS as readonly string[]).includes(v);
}

/** Future online providers implement this. Nothing implements it yet. */
export interface PaymentProvider {
  id: string;
  /** Creates a payment session for a CONFIRMED booking with a hotel-confirmed total. */
  createPayment(input: { bookingId: string; amount: number; currency: string; returnUrl: string }): Promise<{ redirectUrl: string; providerReference: string }>;
  /** Verifies a provider callback/webhook before any status is changed. */
  verifyCallback(payload: unknown, signature: string | null): Promise<{ providerReference: string; status: "paid" | "failed" }>;
}

export const PAYMENT_PROVIDERS: PaymentProvider[] = [];
