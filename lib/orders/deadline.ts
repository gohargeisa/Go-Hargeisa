/**
 * Runs a server operation with a deadline, and knows whether the WRITE had already been sent when
 * the deadline passed. That decides what we may tell people:
 *   - deadline before the write was sent → the operation certainly did not happen ("try again");
 *   - deadline after the write was sent  → the outcome is UNKNOWN: aborting the HTTP request does
 *     NOT undo a statement the database may already have run, so the caller must verify the real
 *     state before reporting anything or allowing a retry.
 * The AbortSignal is handed to supabase-js (`.abortSignal(signal)`) so a request still waiting is
 * dropped, and any request started after the deadline fails immediately instead of running late.
 */
export type DeadlineOutcome<T> = { finished: true; value: T; writeSent: boolean } | { finished: false; writeSent: boolean };

export interface DeadlineContext {
  signal: AbortSignal;
  /** Call right before sending the write (update / delete / RPC that changes data). */
  markWriteSent: () => void;
}

export async function runWithDeadline<T>(ms: number, fn: (ctx: DeadlineContext) => Promise<T>): Promise<DeadlineOutcome<T>> {
  const controller = new AbortController();
  let writeSent = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), ms);
  });
  const work = fn({ signal: controller.signal, markWriteSent: () => { writeSent = true; } }).then((value) => ({ value }));
  // A rejection after the deadline is already observed by the race below — never unhandled.
  work.catch(() => {});
  try {
    const first = await Promise.race([work, timedOut]);
    if (first === "timeout") {
      controller.abort();
      return { finished: false, writeSent };
    }
    return { finished: true, value: first.value, writeSent };
  } finally {
    clearTimeout(timer);
  }
}
