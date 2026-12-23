import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/lib/i18n/config";
import { requireAdmin } from "@/lib/supabase/guards";
import { getNotificationSnapshot } from "@/lib/actions/notifications";
import { NotificationList } from "@/components/shared/notification-list";

export const metadata: Metadata = { title: "Notifications — Admin", robots: { index: false, follow: false } };

export default async function AdminNotificationsPage({ params: { locale } }: { params: { locale: Locale } }) {
  await requireAdmin(locale, `/${locale}/admin/notifications`);
  const t = await getTranslations({ locale, namespace: "admin" });

  // One read for list + unread count (same moment, one auth check). null = it failed: the list says
  // so (with a retry) instead of claiming there are no notifications.
  const snapshot = await getNotificationSnapshot(20).catch(() => null);

  return (
    <section className="container-px mx-auto py-14">
      <div>
        <h1 className="font-display text-2xl font-semibold">{t("notificationsNav")}</h1>
      </div>

      <div className="mt-8">
        <NotificationList locale={locale} userId={snapshot?.userId ?? ""} initialItems={snapshot?.items ?? []} initialUnread={snapshot?.unread ?? 0} loadFailed={!snapshot} />
      </div>
    </section>
  );
}
