/**
 * isPlainInternalPath: is this text a plain path inside this site? The one check behind `?next=` and
 * the mobile app's deep links (lib/mobile/deep-link.ts).
 *
 * safeNextPath: the check for a `?next=` destination (sign-in form, Google sign-in, auth callback). The value
 * comes from the address bar, so anyone can put anything in it: only a plain path inside this site,
 * under the current language, is accepted. Everything else returns null and the caller uses its own
 * default destination.
 *
 * Looking at the first characters is not enough: "/en/..//evil.example" starts with "/en/" but
 * resolves to the path "//evil.example", which a browser reads as another website. So the path must
 * also contain nothing that a browser, a proxy or the server could read differently — no "..", no
 * "//", no backslash, no control characters — in plain form or percent-encoded (also repeatedly).
 * The query string is free text (?tab=orders, ?q=a//b): it can never change the destination host.
 */
const MAX_LENGTH = 2048;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;

function isPlainPath(path: string): boolean {
  if (CONTROL.test(path) || path.includes("\\") || path.includes("//")) return false;
  return !path.split("/").some((segment) => segment === "." || segment === "..");
}

export function isPlainInternalPath(value: string): boolean {
  if (value.length > MAX_LENGTH || CONTROL.test(value)) return false;

  let path = value.split(/[?#]/, 1)[0];
  if (!path.startsWith("/")) return false;

  // Check every level of percent-encoding; more than a few levels is never a real link.
  for (let level = 0; ; level++) {
    if (!isPlainPath(path)) return false;
    let decoded: string;
    try {
      decoded = decodeURIComponent(path);
    } catch {
      return false;
    }
    if (decoded === path) break;
    if (level === 3) return false;
    path = decoded;
  }

  // Last word goes to the browser's own rules: still the same site.
  const base = "https://same-site.invalid";
  try {
    return new URL(value, base).origin === base;
  } catch {
    return false;
  }
}

export function safeNextPath(locale: string, value: string | null | undefined): string | null {
  // No ".." or "//" can remain in an accepted path, so the language prefix cannot be escaped.
  return value && value.startsWith(`/${locale}/`) && isPlainInternalPath(value) ? value : null;
}
