import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, Mail } from "lucide-react";
import type { Locale } from "@/lib/i18n/config";
import { requireAdmin } from "@/lib/supabase/guards";
import { getContactMessageForAdmin } from "@/lib/data/contact-messages";
import { formatDate } from "@/lib/i18n/format-date";
import { InlineNotFound } from "@/components/shared/inline-not-found";
import { LoadFailed } from "@/components/shared/load-failed";

export const metadata: Metadata = { title: "Message — Admin", robots: { index: false, follow: false } };

export const dynamic = "force-dynamic";

/**
 * One contact message, opened from the inbox or straight from its
 * "New contact message" notification. The localized not-found view when the
 * id is malformed, the message does not exist, or this account may not read
 * it (RLS) — see components/shared/inline-not-found.tsx.
 */
export default async function AdminMessagePage({ params: { locale, id } }: { params: { locale: Locale; id: string } }) {
  await requireAdmin(locale, `/${locale}/admin/messages/${id}`);
  const result = await getContactMessageForAdmin(id);
  // Could not load is not "does not exist".
  if (!result.ok) {
    return (
      <section className="container-px mx-auto max-w-3xl py-14">
        <LoadFailed what="message" />
      </section>
    );
  }
  const message = result.data;
  if (!message) return <InlineNotFound locale={locale} />;

  const t = await getTranslations({ locale, namespace: "admin" });
  // Explicit fields (not dateStyle/timeStyle): formatDate's Somali path supports these only.
  const received = formatDate(message.createdAt, locale, {
    weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Africa/Mogadishu",
  });
  const subject = message.subject?.trim() || t("contactMessageNoSubject");

  return (
    <section className="container-px mx-auto max-w-3xl py-14" data-testid="admin-message" data-message-id={message.id}>
      <Link href={`/${locale}/admin/messages`} className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
        <ArrowLeft size={16} className="rtl:rotate-180" aria-hidden="true" />
        {t("contactMessageBack")}
      </Link>

      <h1 className="mt-4 font-display text-2xl font-semibold">{subject}</h1>

      <dl className="mt-6 grid gap-x-6 gap-y-3 rounded-2xl border border-ink/8 p-5 text-sm sm:grid-cols-[auto_1fr] dark:border-white/10">
        <dt className="font-semibold text-ink/60 dark:text-sand/60">{t("contactMessageFrom")}</dt>
        <dd>{message.name}</dd>
        <dt className="font-semibold text-ink/60 dark:text-sand/60">{t("contactMessageEmail")}</dt>
        <dd dir="ltr" className="text-start">
          <a href={`mailto:${message.email}`} className="text-primary hover:underline">{message.email}</a>
        </dd>
        <dt className="font-semibold text-ink/60 dark:text-sand/60">{t("contactMessageSubject")}</dt>
        <dd>{subject}</dd>
        <dt className="font-semibold text-ink/60 dark:text-sand/60">{t("contactMessageReceived")}</dt>
        <dd>{received}</dd>
      </dl>

      <h2 className="mt-8 text-sm font-semibold text-ink/60 dark:text-sand/60">{t("contactMessageBody")}</h2>
      {/* dir="auto": the visitor may have written in a different language from the page. */}
      <div dir="auto" className="mt-2 whitespace-pre-wrap break-words rounded-2xl bg-ink/[0.03] p-5 leading-relaxed dark:bg-white/5" data-testid="admin-message-body">
        {message.message}
      </div>

      <a
        href={`mailto:${message.email}?subject=${encodeURIComponent(`Re: ${message.subject?.trim() || "Go Hargeisa"}`)}`}
        className="mt-6 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700"
      >
        <Mail size={16} aria-hidden="true" />
        {t("contactMessageReply")}
      </a>
    </section>
  );
}
