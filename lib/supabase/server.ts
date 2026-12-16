import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getPublicSupabaseAnonKey } from "@/lib/supabase/is-configured";

export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    getPublicSupabaseAnonKey(),
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          // Server Components cannot write cookies (Next throws there). A token
          // refresh during rendering then simply isn't persisted on this request;
          // middleware.ts refreshes the session and writes the cookies on every
          // page request, so this is safe to ignore. Server Actions and Route
          // Handlers can write, and do so normally.
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Called from a Server Component — see above.
          }
        },
      },
    }
  );
}
