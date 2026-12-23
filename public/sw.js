// Go Hargeisa service worker — intelligent offline caching (not a fully
// offline app). Four cache buckets, replacing the single network-first
// "visit-hargeisa-v2" cache this file used to have:
//   - gh-shell-v2:   install-time precache, last-resort fallback only
//   - gh-content-v5: navigations + Next.js RSC differential fetches — Network-First, cache is a fallback only
//   - gh-images-v1:  /_next/image + <img>/<Image> requests — Cache-First + background revalidate
//   - gh-static-v2:  /_next/static/* hashed build assets — Cache-First
//
// This file is a static asset the Next.js build never processes, so it
// can't import lib/offline/constants.ts — the values below are kept in
// sync with that file by hand; bump every *_CACHE name there together with
// the ones here if either changes.
//
// Bumping any cache name purges it for existing visitors on the next
// `activate` (see below) — the same one-time mechanism the old v1→v2 bump
// used to clear out indefinitely-pinned auth/profile data. gh-content
// bumped v1->v2 for exactly this class of incident once already: a deploy
// changed the shape of server-rendered data for a stale-while-revalidate'd
// page (City Services' category grouping, enum string -> full category
// object) without this cache version changing, so any visitor whose
// browser served a pre-deploy cached response paired it with post-deploy
// client JS that expected the new shape, e.g. `group.category.id` reads on
// a plain string. A one-time version bump only fixes the visitors affected
// at that moment — it does nothing to prevent the same class recurring on
// the next deploy, which is exactly what happened again (reported as a
// white/blank screen on desktop browsers that self-corrected only once
// navigation hit a URL not already in this cache, e.g. switching locale).
// gh-content bumped v2->v3 here alongside the real fix: navigations/RSC
// fetches are no longer served stale-first at all (see networkFirst below)
// — an online visitor now always gets the document that matches the
// currently-deployed build, and the cache is purely an offline fallback,
// never a source of truth while online. The version bump just clears out
// every stale v2 entry already sitting in returning visitors' caches so
// they don't have to wait for that entry to individually get overwritten.
//
// gh-content bumped v3->v4 and gh-static bumped v1->v2 together: a real-
// device report of a stale/unresponsive UI (a specific button that opened
// correctly for every fresh-profile/incognito test against the live URL,
// with zero console errors or failed requests) could not be reproduced by
// any means available in-session, and the reporting device had an existing
// SW registration whose age/state couldn't be inspected remotely. Since
// this file's own history is exactly two prior real incidents of "deploy is
// correct, a returning visitor's cached entries paired with new client JS
// misbehave until the cache version changes," bumping both here purges any
// stale gh-content-v3/gh-static-v1 entries on next `activate` as a targeted,
// low-risk mitigation — not a confirmed root cause fix. If the reported
// button still doesn't work after this ships and the visitor's cache is
// cleared, the cause is something else and this bump should be treated as
// ruled out, not re-tried.
//
// gh-content bumped v4->v5 and gh-shell v1->v2 (2026-12): /branches and
// /rewards were missing from the exclusion list below, so branch orders
// (customer names, phones) and loyalty cards could sit in gh-content-v4 and be
// shown offline to whoever used the device next. The bump deletes them on
// `activate`. The shell copy of /en was fetched with the visitor's session and
// carried their name in its header; it is now always the signed-out page.

const SHELL_CACHE = "gh-shell-v2";
const CONTENT_CACHE = "gh-content-v5";
const IMAGES_CACHE = "gh-images-v1";
const STATIC_CACHE = "gh-static-v2";
const ALL_CACHES = [SHELL_CACHE, CONTENT_CACHE, IMAGES_CACHE, STATIC_CACHE];
// Names this app has ever used: only these may be deleted, never another cache on this origin.
const OWN_CACHE_RE = /^(gh-(shell|content|images|static)-v\d+|visit-hargeisa-v\d+)$/;

const OFFLINE_URLS = ["/en", "/manifest.json"];
const CACHED_AT_HEADER = "x-gh-cached-at";

// Never intercepted — Server Actions are POST (filtered before any of this
// runs), and the entire authenticated surface plus API routes are excluded
// here so a shared device can never be served another signed-in user's
// cached page body. Locale prefix (/en, /ar, /so) is stripped before
// testing so this matches /en/dashboard, /so/admin/x, /ar/business, etc.
// Every private section must be listed here (scratch test: each app route that
// asks who is signed in is checked against this list).
const EXCLUDED_PATH_RE = /^\/(dashboard|admin|business|branches|rewards|auth)(\/|$)/;
const API_PATH_RE = /^\/api\//;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(OFFLINE_URLS.map(anonymousRequest))).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => OWN_CACHE_RE.test(k) && !ALL_CACHES.includes(k)).map((k) => caches.delete(k)))
      )
      // Take over open pages only once the old copies are gone.
      .then(() => self.clients.claim())
  );
});

/** The shell is shared by everyone who uses this device: fetched without the session. */
function anonymousRequest(url) {
  return new Request(url, { credentials: "omit" });
}

function localeStrippedPathname(pathname) {
  return pathname.replace(/^\/[a-z]{2}(?=\/|$)/, "");
}

/** Compared the way the server reads the path: decoded, lower case, single slashes. */
function normalizedPathname(pathname) {
  let path = pathname;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    // malformed escape: compare as it is
  }
  return path.toLowerCase().replace(/[\\/]+/g, "/");
}

function isExcludedPath(pathname) {
  const path = normalizedPathname(pathname);
  if (API_PATH_RE.test(path)) return true;
  return EXCLUDED_PATH_RE.test(localeStrippedPathname(path));
}

/** A public link that was redirected into a private section: the answer is private. */
function endedOnPrivatePath(response) {
  return !!response.url && isExcludedPath(new URL(response.url).pathname);
}

function isImageRequest(request, url) {
  return request.destination === "image" || url.pathname.startsWith("/_next/image");
}

function isStaticAsset(url) {
  return url.pathname.startsWith("/_next/static/");
}

/** Re-wraps a response with a same-value body, stamping the header used to
 * track cache age from page context (see lib/offline/cache-maintenance.ts)
 * without a parallel IndexedDB metadata store. */
function withCachedAtHeader(response) {
  const headers = new Headers(response.headers);
  headers.set(CACHED_AT_HEADER, String(Date.now()));
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/** Cheap "did this actually change" heuristic (Content-Length/Last-Modified)
 * so open tabs only get told to silently refresh when there's a real reason
 * to, not on every background revalidation. */
function notifyClientsIfChanged(url, previousResponse, nextResponse) {
  const changed =
    !previousResponse ||
    previousResponse.headers.get("content-length") !== nextResponse.headers.get("content-length") ||
    previousResponse.headers.get("last-modified") !== nextResponse.headers.get("last-modified");
  if (!changed) return;

  self.clients.matchAll({ type: "window" }).then((clients) => {
    for (const client of clients) client.postMessage({ type: "GH_CONTENT_UPDATED", url });
  });
}

/** Navigations + RSC fetches: always try the network first, so an online
 * visitor's document always matches the currently-deployed build — never
 * served from a cache that could be one or more deploys behind. The cache
 * is written only as an offline fallback (and to feed
 * notifyClientsIfChanged, unchanged from before) and is only ever *read*
 * back when the network fetch itself fails, e.g. genuinely offline. */
function networkFirst(request, cacheName) {
  return caches.open(cacheName).then((cache) =>
    fetch(request)
      .then((response) => {
        if (!response || !response.ok || endedOnPrivatePath(response)) return response;
        const stamped = withCachedAtHeader(response.clone());
        return cache.match(request).then((previouslyCached) => {
          notifyClientsIfChanged(request.url, previouslyCached, stamped);
          cache.put(request, stamped);
          return response;
        });
      })
      .catch(() =>
        cache.match(request).then((cached) => cached || (request.mode === "navigate" ? caches.match("/en") : undefined))
      )
  );
}

function cacheFirst(request, cacheName) {
  return caches.open(cacheName).then((cache) =>
    cache.match(request).then((cached) => {
      if (cached) {
        // Serve instantly; refresh in the background so the next request
        // for this exact URL sees updated bytes — this is what "refresh
        // images on reconnect" means, with no separate reconnect-side code.
        fetch(request)
          .then((response) => {
            if (response && response.ok) cache.put(request, withCachedAtHeader(response.clone()));
          })
          .catch(() => {});
        return cached;
      }

      return fetch(request).then((response) => {
        if (response && response.ok) cache.put(request, withCachedAtHeader(response.clone()));
        return response;
      });
    })
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return; // Server Actions and any other mutation are untouched

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // Supabase/any cross-origin call — untouched
  if (isExcludedPath(url.pathname)) return; // auth-gated surface + /api/* — network-only, untouched

  if (isImageRequest(request, url)) {
    event.respondWith(cacheFirst(request, IMAGES_CACHE));
  } else if (isStaticAsset(url)) {
    event.respondWith(cacheFirst(request, STATIC_CACHE));
  } else {
    // Covers Home, Hotels, Restaurants, Cafes, Attractions, City Services,
    // and every business detail page with one rule — none of their
    // pathnames match isExcludedPath, so they all land here automatically.
    event.respondWith(networkFirst(request, CONTENT_CACHE));
  }
});

// Android/Chrome-only enhancement — the Background Sync API has no iOS
// WKWebView support, so this listener simply never fires there (a normal
// no-op, not an error). Registered from components/shared/network-sync-
// controller.tsx on reconnect when supported. Kept deliberately small and
// bounded (just the shell precache) rather than duplicating the page's own
// "refresh current route" logic here, which the SW has no reliable way to
// know regardless.
self.addEventListener("sync", (event) => {
  if (event.tag !== "gh-reconnect-sync") return;
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) =>
      Promise.all(
        OFFLINE_URLS.map((url) =>
          fetch(anonymousRequest(url))
            .then((response) => {
              if (response && response.ok) cache.put(url, withCachedAtHeader(response.clone()));
            })
            .catch(() => {})
        )
      )
    )
  );
});
