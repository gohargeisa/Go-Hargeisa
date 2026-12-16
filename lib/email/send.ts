/**
 * Thin wrapper around the Resend HTTP API (https://resend.com) — plain
 * `fetch`, no SDK dependency. Safe no-op (logs in dev, silent in prod) when
 * RESEND_API_KEY isn't set, matching this codebase's existing
 * isSupabaseConfigured()-style graceful-degradation pattern: every email
 * call site stays a normal, non-blocking best-effort step rather than a
 * hard requirement, so nothing breaks in an environment that hasn't
 * configured email yet.
 */
const FROM_ADDRESS = process.env.RESEND_FROM_EMAIL || "Go Hargeisa <notifications@gohargeisa.com>";

export async function sendEmail(input: { to: string; subject: string; html: string }): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "development") {
      console.log(`[email:skipped, no RESEND_API_KEY] to=${input.to} subject="${input.subject}"`);
    }
    return;
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM_ADDRESS, to: input.to, subject: input.subject, html: input.html }),
    });
    if (!res.ok && process.env.NODE_ENV === "development") {
      console.warn("sendEmail failed:", res.status, await res.text());
    }
  } catch (err) {
    // Best-effort — an email failure must never block the booking/review/
    // verification/announcement action that triggered it.
    if (process.env.NODE_ENV === "development") console.warn("sendEmail error:", err);
  }
}

export type EmailDeliveryResult =
  | { status: "sent"; id?: string }
  | { status: "not_configured" }
  | { status: "failed"; error: string };

/**
 * Same request as sendEmail(), but reports what really happened, so callers
 * can record an honest delivery log (lib/booking/notifications.ts) —
 * "sent" only when Resend accepted the message.
 */
export const EMAIL_REQUEST_TIMEOUT_MS = 15_000;

/**
 * `idempotencyKey`: sent as Resend's `Idempotency-Key` header. Resend keeps it
 * for 24h: a retry with the same key and the same payload returns the original
 * result WITHOUT sending again (e.g. when the provider accepted the email but
 * the response was lost to a timeout); the same key with a different payload
 * is refused with HTTP 409. Use one stable key per logical email.
 * `timeoutMs`: the request is aborted after this long and reported as failed.
 */
export async function sendEmailWithResult(
  input: { to: string; subject: string; html: string; idempotencyKey?: string },
  opts: { timeoutMs?: number } = {}
): Promise<EmailDeliveryResult> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { status: "not_configured" };
  try {
    const headers: Record<string, string> = { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" };
    if (input.idempotencyKey) headers["Idempotency-Key"] = input.idempotencyKey.slice(0, 256);
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers,
      body: JSON.stringify({ from: FROM_ADDRESS, to: input.to, subject: input.subject, html: input.html }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? EMAIL_REQUEST_TIMEOUT_MS),
    });
    if (res.status === 409 && input.idempotencyKey) {
      return { status: "failed", error: "HTTP 409 idempotency conflict (same key, different email content)" };
    }
    if (!res.ok) return { status: "failed", error: `HTTP ${res.status}` };
    const body = (await res.json().catch(() => null)) as { id?: string } | null;
    return { status: "sent", id: body?.id };
  } catch (err) {
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
      return { status: "failed", error: `timeout after ${opts.timeoutMs ?? EMAIL_REQUEST_TIMEOUT_MS} ms (the provider may still have accepted it; the retry reuses the idempotency key)` };
    }
    return { status: "failed", error: err instanceof Error ? err.message.slice(0, 200) : "network error" };
  }
}
