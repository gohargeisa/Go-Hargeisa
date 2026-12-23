import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { locales, defaultLocale, isLocale } from "./lib/i18n/config";
import { refreshSupabaseSession } from "./lib/supabase/middleware";
import { CITY_SERVICES_PUBLIC_ENABLED, isHotelSlugPublic, isPublicCityServiceSlug } from "./lib/config/features";
import { publicHotelExists } from "./lib/data/public-hotel-exists";
import { publicListingExists, publicListingTableFor } from "./lib/data/public-listing-exists";
import { REQUESTED_PATH_HEADER, loginPath, pathWithSearch } from "./lib/auth/requested-path";
import { isAccessCheckUnavailable } from "./lib/utils/supabase-errors";

const intlMiddleware = createMiddleware({
  locales,
  defaultLocale,
  localePrefix: "always",
});

// Admin sub-sections business owners may also manage (their own listings
// only — see the "Owners manage their {hotels,restaurants,cafes,city
// services}" RLS policies in supabase/schema.sql and
// supabase/migrations/20260809000001_city_services_owner_id.sql). Every
// other /admin section (users, articles, attractions, events, the dashboard
// index) is owner-only.
const BUSINESS_OWNER_ADMIN_SECTIONS = new Set(["hotels", "restaurants", "cafes", "city-services"]);

export default async function middleware(request: NextRequest) {
  // Locale routing runs first and produces the response we'll actually
  // return — including the correct /en, /ar, /so rewrite/redirect.
  // The requested page + query (?tab=orders) travels on the request, so a page guard that has to
  // send someone to sign-in can return them exactly there (next-intl forwards request headers).
  request.headers.set(REQUESTED_PATH_HEADER, pathWithSearch(request.nextUrl));
  const response = intlMiddleware(request);

  // Gated here, before any rendering starts, for the same reason the auth
  // checks below are: every route under app/[locale] streams behind
  // app/[locale]/loading.tsx's Suspense boundary, so a page-level
  // `redirect()` call doesn't reliably produce a real HTTP redirect (the
  // 200 response has often already started streaming by the time it runs,
  // so Next falls back to a client-side <meta refresh> that curl/bots/
  // crawlers without JS never follow). This one needs no Supabase session,
  // so it runs unconditionally, ahead of the Supabase-gated block below.
  {
    const segments = request.nextUrl.pathname.split("/").filter(Boolean);

    // /services (the bare index only, never /services/[category]) has no
    // content of its own — it used to duplicate-render the exact same
    // city_services data /city-services already shows. /city-services is
    // now the one canonical URL for that content; this keeps any existing
    // bookmark/search-engine link to /services working. As explained
    // above, a page-level redirect() here wouldn't reliably produce a real
    // HTTP redirect behind loading.tsx's Suspense boundary, so this has to
    // happen in middleware to guarantee one.
    // City Services directory shut down (CITY_SERVICES_PUBLIC_ENABLED, lib/config/features.ts):
    // /services[/...], /city-services, /city-services/<slug>[/...] and /supermarkets/<slug>[/...]
    // answer a genuine HTTP 404, except approved partners (Flormar Hargeisa). Same technique as the
    // hotel 404s: behind loading.tsx a page-level notFound() would stream with a 200 status (a "soft
    // 404"), so the status is set here, before rendering; the pages' own notFound() renders the
    // normal not-found page. The URL in the browser does not change. Nothing is deleted.
    if (!CITY_SERVICES_PUBLIC_ENABLED && isLocale(segments[0])) {
      const section = segments[1];
      const hidden =
        section === "services" ||
        (section === "city-services" && !isPublicCityServiceSlug(segments[2])) ||
        (section === "supermarkets" && !!segments[2] && !isPublicCityServiceSlug(segments[2]));
      if (hidden) {
        // This response replaces next-intl's, so the locale header it would have added to the
        // request is passed on here; without it every server/client translation (not-found card,
        // header, footer) falls back to English on /ar and /so.
        const headers = new Headers(request.headers);
        headers.set("X-NEXT-INTL-LOCALE", segments[0]);
        return NextResponse.rewrite(request.nextUrl, { status: 404, request: { headers } });
      }
    }

    // Hidden hotels (presentation allowlist empty) and permanently excluded ones (Grand Haadi):
    // /hotels/<slug>[/...] answers a genuine HTTP 404 in the visitor's language, same technique and
    // reason as above. The pages' own notFound() renders the not-found page. Nothing is deleted.
    // An allowed slug whose hotel is missing or unpublished gets the same 404 (publicHotelExists,
    // only consulted for allowed slugs); unknown (lookup failed, null) -> the page decides.
    if (
      isLocale(segments[0]) &&
      segments[1] === "hotels" &&
      segments[2] &&
      (!isHotelSlugPublic(segments[2]) || (await publicHotelExists(segments[2])) === false)
    ) {
      const headers = new Headers(request.headers);
      headers.set("X-NEXT-INTL-LOCALE", segments[0]);
      return NextResponse.rewrite(request.nextUrl, { status: 404, request: { headers } });
    }

    if (isLocale(segments[0]) && segments[1] === "services" && !segments[2]) {
      const target = new URL(`/${segments[0]}/city-services`, request.url);
      target.search = request.nextUrl.search;
      return NextResponse.redirect(target);
    }

    // /hotels/<slug> (and its sub-pages) for a slug that hotel presentation
    // mode hides — every draft, every unknown slug, and old mock-data slugs.
    // The page itself also 404s and its metadata stays empty, but behind
    // loading.tsx that 404 would stream with a 200 status (a "soft 404").
    // Rewriting to a path no route matches gives a genuine HTTP 404 with the
    // normal not-found page, before any hotel lookup runs. The URL in the
    // browser does not change.
    if (isLocale(segments[0]) && segments[1] === "hotels" && segments[2]) {
      if (!isHotelSlugPublic(segments[2])) {
        return NextResponse.rewrite(request.nextUrl, { status: 404 });
      }
      // Allowed slug (e.g. the presentation hotel) whose hotel is missing or
      // unpublished: same genuine 404. Unknown (lookup failed) -> the page decides.
      if ((await publicHotelExists(segments[2])) === false) {
        return NextResponse.rewrite(request.nextUrl, { status: 404 });
      }
    }

    // /restaurants/<slug>, /cafes/<slug>, /events/<slug> whose listing doesn't exist for a visitor
    // (missing, unpublished, suspended): the same soft-404 problem, same fix. The lookup is the
    // page's own anonymous query, so it never hides a page that renders today; when it can't be
    // sure (null) the page decides, exactly as before.
    const listingTable = isLocale(segments[0]) && segments.length === 3 ? publicListingTableFor(segments[1]) : undefined;
    if (listingTable && (await publicListingExists(listingTable, segments[2])) === false) {
      return NextResponse.rewrite(request.nextUrl, { status: 404 });
    }
  }

  // Supabase session refresh writes its cookies onto that SAME response
  // object (see lib/supabase/middleware.ts) so nothing gets dropped. It's
  // skipped until env vars are configured, so the app still runs before a
  // Supabase project is connected (see README).
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    const { auth, supabase } = await refreshSupabaseSession(request, response);

    // /dashboard and /admin are also gated by lib/supabase/guards.ts on the
    // page itself (defense-in-depth). But every route under app/[locale]
    // streams behind app/[locale]/loading.tsx's Suspense boundary, so by the
    // time a page-level `redirect()` runs, the 200 response has often
    // already started — Next falls back to a client-side <meta refresh>
    // instead of a real HTTP redirect, which a bot, crawler, or anything
    // without JS will simply never follow. Gating here, before any
    // rendering starts, guarantees a genuine HTTP 307 every time.
    //
    // Only a DEFINITE answer redirects. When Supabase Auth (or the role
    // lookup) is slow or unreachable the request continues to the page,
    // whose own guard asks again and is authoritative: it renders the page
    // only after a real "signed in, allowed" answer, and otherwise redirects
    // or shows the "could not verify, try again" screen. Every page under
    // these three sections has its own guard — keep it that way.
    const segments = request.nextUrl.pathname.split("/").filter(Boolean);
    if (isLocale(segments[0])) {
      const locale = segments[0];
      const section = segments[1];

      if (section === "dashboard" || section === "admin" || section === "business") {
        if (auth.status === "signed_out") {
          return NextResponse.redirect(new URL(loginPath(locale, pathWithSearch(request.nextUrl)), request.url));
        }
        if (auth.status === "unavailable") return response;
        const { user } = auth;

        if (section === "admin") {
          const { data: profile, error, status } = await supabase
            .from("profiles")
            .select("role")
            .eq("id", user.id)
            .single();
          if (isAccessCheckUnavailable(error, status)) return response; // the page's guard decides

          const role = profile?.role;
          // Business owners may only edit/list their own listings, never
          // create new ones (see requireAdmin vs requireListingsAccess on
          // the .../new pages — RLS grants them UPDATE only, no INSERT).
          const isBusinessSection =
            BUSINESS_OWNER_ADMIN_SECTIONS.has(segments[2] ?? "") && segments[3] !== "new";
          const allowed = role === "owner" || (isBusinessSection && role === "business_owner");

          if (!allowed) {
            return NextResponse.redirect(new URL(`/${locale}`, request.url));
          }
        }

        // /business is the dedicated business-owner dashboard — same
        // owner-or-business_owner door as the admin listings sections,
        // just without the per-section allowlist (every /business/* page
        // is available to both roles; ownership of individual data is
        // still scoped by RLS + lib/data/business.ts's owner_id filters).
        if (section === "business") {
          const { data: profile, error, status } = await supabase
            .from("profiles")
            .select("role")
            .eq("id", user.id)
            .single();
          if (isAccessCheckUnavailable(error, status)) return response; // the page's guard decides

          const role = profile?.role;
          if (role !== "owner" && role !== "business_owner") {
            return NextResponse.redirect(new URL(`/${locale}`, request.url));
          }
        }
      }
    }
  }

  return response;
}

export const config = {
  // Skip api, static files, images, and _next internals
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
