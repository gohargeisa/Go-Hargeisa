"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { toHeaderUser, type HeaderUser } from "@/lib/supabase/header-user";
import { watchSession } from "@/lib/offline/session-watch";
import { isPrivatePath } from "@/lib/auth/private-sections";

export type { HeaderUser };

/**
 * Resolves the signed-in user's header info, seeded from `initialUser` —
 * resolved server-side by lib/supabase/guards.ts#getHeaderUser() in
 * app/[locale]/layout.tsx, using the same cookie-based session that gates
 * /dashboard and /admin, so the header is correct on first paint (no
 * "signed out" flash, no client/server mismatch).
 *
 * A live subscription still re-resolves on sign-in/sign-out/token refresh
 * so the header updates immediately without a page reload.
 */
export function useHeaderUser(initialUser: HeaderUser | null): { user: HeaderUser | null; loading: boolean } {
  const [user, setUser] = useState<HeaderUser | null>(initialUser);
  const renderedSignedIn = useRef(initialUser !== null);
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;

  useEffect(() => {
    if (!isSupabaseConfigured()) return;

    const supabase = createClient();
    let active = true;

    async function load() {
      const {
        data: { user: authUser },
      } = await supabase.auth.getUser();

      if (!authUser) {
        if (active) setUser(null);
        return;
      }

      const { data } = await supabase
        .from("profiles")
        .select("full_name, role, avatar_url")
        .eq("id", authUser.id)
        .single();

      if (active) setUser(toHeaderUser(authUser, data));
    }

    // The initial session is already reflected in `initialUser` (resolved
    // server-side), so skip re-fetching on the INITIAL_SESSION event and
    // only react to actual changes.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "INITIAL_SESSION") return;
      load();
    });

    // The header is on every page, so this is where a change of person is noticed — also when no auth
    // event says so (session expired or revoked, page restored from an offline copy).
    const stopWatching = watchSession(supabase.auth, {
      renderedSignedIn: renderedSignedIn.current,
      onChange(userId, { startedHere }) {
        if (!active) return;
        setUser(null); // never the previous person's name, not even while the new one loads
        if (userId !== null) void load();
        // The page body was made for the previous person too, so the server is asked again. The tab
        // where "Sign out" was pressed navigates by itself.
        if (startedHere) return;
        // A private page is loaded again in full: the server then sends the sign-in page with ?next=,
        // or the new person's page. router.refresh() would show the sign-in page but keep the old
        // address (Next.js 14.2 refresh after a redirect) and ask for the old page a second time.
        if (isPrivatePath(window.location.pathname)) window.location.replace(window.location.href);
        else routerRef.current.refresh();
      },
    });

    return () => {
      active = false;
      stopWatching();
      subscription.unsubscribe();
    };
  }, []);

  return { user, loading: false };
}
