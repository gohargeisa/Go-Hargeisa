"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2 } from "lucide-react";

/**
 * Sends a single-branch user from /branches to their own branch AFTER
 * hydration, instead of a server `redirect()`.
 *
 * Why not `redirect()`: /branches renders behind app/[locale]/loading.tsx, so
 * a page-level redirect() is streamed inside a 200 response. Next 14.2 then
 * runs two navigations at once (client replace + a 1s <meta refresh>), and on
 * a full page load the client replace collides with mount-time Server Actions
 * (e.g. the notification bell) inside the app router → React error #310.
 * An in-app replace after mount does not collide (verified 0/4).
 *
 * The target is decided on the server (getMyAccessibleBranches) and passed in;
 * this component makes no access decision. The branch page still runs its own
 * access checks. The link is a fallback if script is slow or disabled.
 */
export function BranchAutoRedirect({ href, message, linkLabel }: { href: string; message: string; linkLabel: string }) {
  const router = useRouter();

  useEffect(() => {
    router.replace(href);
  }, [router, href]);

  return (
    <section
      className="container-px mx-auto flex min-h-[50vh] items-center justify-center pb-10 pt-[calc(env(safe-area-inset-top)+5.5rem)]"
      data-testid="branch-auto-redirect"
      aria-live="polite"
    >
      <div className="flex max-w-md flex-col items-center text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Building2 size={24} aria-hidden="true" />
        </span>
        <p className="mt-4 text-base font-semibold">{message}</p>
        <Link href={href} replace className="mt-3 text-sm font-semibold text-primary underline-offset-4 hover:underline">
          {linkLabel}
        </Link>
      </div>
    </section>
  );
}
