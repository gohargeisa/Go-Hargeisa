import { isPlainInternalPath } from "@/lib/auth/safe-next";

/**
 * Where a link that opened the mobile app (https://gohargeisa.com/… or gohargeisa://gohargeisa.com/…)
 * leads INSIDE the app, or null to ignore it. Links come from anywhere (messages, QR codes, other
 * apps). Only this site's own pages are ever opened from one: checking the host is not enough, since
 * "https://gohargeisa.com//evil.example" has the right host and the path "//evil.example", which the
 * router reads as another website. Other websites are never opened from a deep link; what the
 * WebView itself may load is the separate allow-list in capacitor.config.ts.
 */
export function deepLinkPath(link: string): string | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "gohargeisa:") return null;
  if (url.hostname !== "gohargeisa.com" && !url.hostname.endsWith(".gohargeisa.com")) return null;
  if (url.port || url.username || url.password) return null;
  const path = (url.pathname || "/") + url.search + url.hash;
  return isPlainInternalPath(path) ? path : null;
}
