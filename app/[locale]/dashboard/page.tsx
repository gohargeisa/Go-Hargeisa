import type { Database } from "@/types/database";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/lib/i18n/config";
import { requireUser } from "@/lib/supabase/guards";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getFavoritesForUser } from "@/lib/data/favorites";
import { getSavedTripsForUser } from "@/lib/data/saved-trips";
import { getReviewsForUser } from "@/lib/data/reviews";
import { getMyBookings, getMyAppointments, getOwnedListings, getMyRecentMessages } from "@/lib/data/business";
import { getNotificationSnapshot } from "@/lib/actions/notifications";
import { getMyPurchaseRequests } from "@/lib/data/purchase-requests";
import { getMyEventRequests } from "@/lib/data/event-requests";
import { getMyProductOrders } from "@/lib/data/product-orders";
import { getMyTableReservations } from "@/lib/data/reservations";
import { loaded } from "@/lib/data/load-result";
import { DashboardTabs } from "@/components/dashboard/dashboard-tabs";
import { SupportCard } from "@/components/business/support-card";
import { getMyLoyaltyMemberships } from "@/lib/data/loyalty";
import { getMyAccessibleBranches } from "@/lib/auth/branch-access";
import { branchConsoleText } from "@/lib/i18n/branch-console-messages";
import { programName as loyaltyProgramName, tierName as loyaltyTierName } from "@/lib/loyalty/helpers";
import { LoyaltyEntryCard } from "@/components/loyalty/loyalty-entry-card";
import { getPartnerTheme } from "@/lib/config/partner-themes";

export const metadata: Metadata = { title: { absolute: "My Dashboard — Go Hargeisa" }, robots: { index: false } };

export default async function DashboardPage({
  params: { locale },
}: {
  params: { locale: Locale };
}) {
  const user = await requireUser(locale, `/${locale}/dashboard`);
  const t = await getTranslations({ locale, namespace: "dashboard" });

  let profile: Database["public"]["Tables"]["profiles"]["Row"] | null = null;
  // "No profile row" (PGRST116) is an answer — the fields really are empty. Any other error is not.
  let profileLoaded = true;

  if (user && isSupabaseConfigured()) {
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("profiles")
      .select("full_name, avatar_url, phone, bio, notify_activity, notify_marketing, notify_in_app, notify_categories")
      .eq("id", user.id)
      .single();

    profileLoaded = !error || error.code === "PGRST116";
    profile =
      error || !data
        ? null
        : (data as unknown as Database["public"]["Tables"]["profiles"]["Row"]);
  }

  const [favorites, trips, reviews, bookings, appointments, notificationSnapshot, ownedListings, purchaseRequests, eventRequests, productOrders, tableReservations, loyaltyMemberships] = user
    ? await Promise.all([
        getFavoritesForUser(user.id),
        getSavedTripsForUser(user.id),
        getReviewsForUser(user.id),
        getMyBookings(),
        getMyAppointments(),
        // null = could not load: the tab says so instead of showing an empty list
        getNotificationSnapshot(20).catch(() => null),
        getOwnedListings(user.id),
        getMyPurchaseRequests(),
        getMyEventRequests(),
        getMyProductOrders(),
        getMyTableReservations(),
        getMyLoyaltyMemberships(),
      ])
    : [[], [], [], [], [], null, [], [], [], loaded([]), loaded([]), []];

  // Only fetch messages once we know whether there's anything to fetch them
  // for — an unconditional getMyRecentMessages() would otherwise still run
  // getOwnedListings() a second time (it's cache()-deduped, but the
  // messages fan-out itself is real per-listing work worth skipping).
  const { messages, unreadCount: unreadMessages } =
    user && ownedListings.length > 0 ? await getMyRecentMessages(user.id) : { messages: [], unreadCount: 0 };

  const userName =
    profile?.full_name || user?.email?.split("@")[0] || "there";

  const avatarUrl = profile?.avatar_url ?? "";
  const phone = profile?.phone ?? "";
  const bio = profile?.bio ?? "";
  const notifyActivity = profile?.notify_activity ?? true;
  const notifyMarketing = profile?.notify_marketing ?? false;
  const notifyInApp = profile?.notify_in_app ?? true;
  const notifyCategories = profile?.notify_categories ?? {};
  const hasPassword = user?.identities?.some((identity) => identity.provider === "email") ?? false;
  const memberSince = user?.created_at ?? new Date().toISOString();
  // Empty when the user has no branch role or the branches table doesn't exist yet.
  const branchAccess = await getMyAccessibleBranches().catch(() => []);

  return (
    // pt- clears the fixed global <SiteHeader> (h-20 + safe-area-inset-top)
    // — py-10/md:py-14 alone (40-56px) was less than the header's ~80px+,
    // so this page's own title rendered partially behind it. Same
    // header-height expression used in AdminLayout/BusinessLayout.
    <section className="container-px mx-auto pb-10 pt-[calc(env(safe-area-inset-top)+5.5rem)] md:pb-14">
      <div className="relative overflow-hidden rounded-3xl border border-primary/10 bg-gradient-to-br from-primary/[0.12] via-white to-secondary/[0.08] px-6 py-8 shadow-[0_16px_45px_rgba(11,94,215,0.10)] dark:from-primary/20 dark:via-ink dark:to-secondary/10 md:px-10 md:py-10">
        <div className="absolute -end-16 -top-20 h-52 w-52 rounded-full bg-primary/10 blur-3xl" aria-hidden />
        <p className="relative text-sm font-semibold uppercase tracking-[0.18em] text-primary-700">{t("eyebrow")}</p>
        <h1 className="relative mt-3 font-display text-3xl font-semibold tracking-tight md:text-4xl">{t("welcomeBack", { name: userName })}</h1>
        <p className="relative mt-3 max-w-xl text-sm leading-6 text-ink/60 dark:text-sand/65 md:text-base">
          {t("subtitle")}
        </p>
      </div>

      {/* Branch management entry — only for people assigned to a branch
          (or the central supervisor / platform owner). Nothing renders for
          anyone else, and nothing renders before the branches migration. */}
      {branchAccess.length > 0 && (
        <a
          href={`/${locale}/branches`}
          className="mt-6 flex items-center justify-between rounded-2xl border border-primary/15 bg-primary/[0.04] px-5 py-4 text-sm font-semibold hover:border-primary/40"
          data-testid="branch-console-link"
        >
          <span>{branchConsoleText(branchAccess.some((a) => a.role === "supervisor" || a.role === "platform_owner") ? "centralEntry" : "title", locale)}</span>
          <span className="text-primary">{branchConsoleText("openBranch", locale)}</span>
        </a>
      )}

      {loyaltyMemberships.length > 0 && (
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          {loyaltyMemberships.map(({ member, program, listing, currentTier }) => {
            // Same curated-theme-first fallback every other loyalty surface
            // uses (see rewards/[slug]/page.tsx) — the theme's own logo is
            // deliberately maintained (and known to exist); a listing's raw
            // `logo_url` DB field can go stale (e.g. after an asset rename)
            // without this dashboard card being updated to match.
            const theme =
              program.listingType === "city_service" ? getPartnerTheme("city_service", listing.slug) : null;
            return (
              <LoyaltyEntryCard
                locale={locale}
                key={member.id}
                href={`/${locale}/rewards/${listing.slug}`}
                partnerName={listing.name}
                programName={loyaltyProgramName(program, locale)}
                mode="member"
                partnerLogo={theme?.partnerLogoLight ?? listing.logoUrl ?? theme?.partnerLogo ?? null}
                points={member.currentPoints}
                tierLabel={currentTier ? loyaltyTierName(currentTier, locale) : null}
              />
            );
          })}
        </div>
      )}

      <DashboardTabs
        locale={locale}
        userId={user?.id ?? ""}
        email={user?.email ?? ""}
        favorites={favorites}
        trips={trips}
        bookings={bookings}
        appointments={appointments}
        reviews={reviews}
        notifications={notificationSnapshot?.items ?? []}
        unreadNotifications={notificationSnapshot?.unread ?? 0}
        notificationsFailed={!notificationSnapshot}
        profileLoaded={profileLoaded}
        userName={userName}
        avatarUrl={avatarUrl}
        phone={phone}
        bio={bio}
        hasPassword={hasPassword}
        memberSince={memberSince}
        notifyActivity={notifyActivity}
        notifyMarketing={notifyMarketing}
        notifyInApp={notifyInApp}
        notifyCategories={notifyCategories}
        ownedListings={ownedListings}
        messages={messages}
        unreadMessages={unreadMessages}
        purchaseRequests={purchaseRequests}
        eventRequests={eventRequests}
        productOrders={productOrders}
        tableReservations={tableReservations}
        supportSlot={<SupportCard ownerName={userName} ownerEmail={user?.email ?? ""} />}
      />
    </section>
  );
}
