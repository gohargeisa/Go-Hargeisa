import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/lib/i18n/config";
import { requireBusinessAccess } from "@/lib/supabase/guards";
import { getNotificationSnapshot } from "@/lib/actions/notifications";
import { NotificationList } from "@/components/shared/notification-list";

export const metadata: Metadata = { title: "Notifications — Business", robots: { index: false, follow: false } };

export default async function BusinessNotificationsPage({ params: { locale } }: { params: { locale: Locale } }) {
  // Own guard, like every other /business page: the layout and the page render in parallel.
  await requireBusinessAccess(locale, `/${locale}/business/notifications`);
  const t = await getTranslations({ locale, namespace: "businessDashboard" });

  // One read for list + unread count (same moment, one auth check). null = it failed: the list says
  // so (with a retry) instead of claiming there are no notifications.
  const snapshot = await getNotificationSnapshot(20).catch(() => null);

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold">{t("navNotifications")}</h1>

      <div className="mt-6">
        <NotificationList locale={locale} userId={snapshot?.userId ?? ""} initialItems={snapshot?.items ?? []} initialUnread={snapshot?.unread ?? 0} loadFailed={!snapshot} />
      </div>
    </div>
  );
}
