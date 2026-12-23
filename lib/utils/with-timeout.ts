/**
 * Resolves to `promise`'s value, or to `fallback` if it has not settled
 * within `ms`. ONLY the timeout produces the fallback: if `promise` rejects
 * first, the returned promise rejects with that same error (unexpected
 * failures are not disguised as a normal answer). The timer is always
 * cleared. A rejection that arrives after the timeout is already observed by
 * Promise.race, so it never becomes an unhandled rejection.
 *
 * Use only where the fallback is the SAFE answer (e.g. `null` = "treat as
 * signed out"). A timeout must never be read as success.
 */
export function withTimeout<T, F>(promise: Promise<T>, ms: number, fallback: F): Promise<T | F> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<F>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
