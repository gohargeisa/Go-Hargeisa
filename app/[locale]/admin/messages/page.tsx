import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Mail } from "lucide-react";
import type { Locale } from "@/lib/i18n/config";
import { requireAdmin } from "@/lib/supabase/guards";
import { getContactMessagesForAdmin } from "@/lib/data/contact-messages";
import { formatDate } from "@/lib/i18n/format-date";
import { LoadFailed } from "@/components/shared/load-failed";

export const metadata: Metadata = { title: "Messages — Admin", robots: { index: false, follow: false } };

// New messages must show up on the next visit.
export const dynamic = "force-dynamic";

/** Platform owner's inbox for the website contact form (read-only). */
export default async function AdminMessagesPage({ params: { locale } }: { params: { locale: Locale } }) {
  await requireAdmin(locale, `/${locale}/admin/messages`);
  const t = await getTranslations({ locale, namespace: "admin" });
  const result = await getContactMessagesForAdmin();
  const messages = result.ok ? result.data : [];
  // Explicit fields (not dateStyle/timeStyle): formatDate's Somali path supports these only.
  const when = (iso: string) =>
    formatDate(iso, locale, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Africa/Mogadishu" });

  return (
    <section className="container-px mx-auto py-14" data-testid="admin-messages">
      <h1 className="font-display text-2xl font-semibold">{t("contactMessagesTitle")}</h1>
      <p className="mt-1 text-sm text-ink/60 dark:text-sand/60">
        {t("contactMessagesSubtitle")}
        {result.ok && <> · {t("contactMessagesCount", { count: messages.length })}</>}
      </p>

      {!result.ok ? (
        <div className="mt-8">
          <LoadFailed what="messages" />
        </div>
      ) : messages.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-dashed border-ink/15 p-10 text-center text-sm text-ink/55 dark:border-white/15 dark:text-sand/55">
          {t("contactMessagesEmpty")}
        </div>
      ) : (
        <ul className="mt-8 divide-y divide-ink/5 overflow-hidden rounded-2xl border border-ink/8 dark:divide-white/5 dark:border-white/10">
          {messages.map((m) => (
            <li key={m.id}>
              <Link
                href={`/${locale}/admin/messages/${m.id}`}
                className="flex items-start gap-3 px-5 py-4 text-start transition-colors hover:bg-primary/5"
                data-message-id={m.id}
              >
                <Mail size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  {/* dir="auto" on visitor-written text: an English message in the Arabic UI (or the
                      reverse) keeps its own reading direction and punctuation. Alignment follows the
                      PAGE direction (text-left rtl:text-right), not the text's, so the column stays
                      straight whatever language each message is written in. */}
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span dir="auto" className="text-left font-semibold rtl:text-right">{m.name}</span>
                    <span className="text-xs text-ink/50 dark:text-sand/50">{when(m.createdAt)}</span>
                  </span>
                  <span dir="auto" className="block truncate text-left text-sm font-medium text-ink/80 rtl:text-right dark:text-sand/80">
                    {m.subject?.trim() || t("contactMessageNoSubject")}
                  </span>
                  <span dir="auto" className="block truncate text-left text-sm text-ink/55 rtl:text-right dark:text-sand/55">{m.message}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
