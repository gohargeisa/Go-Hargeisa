import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/lib/i18n/config";
import { requirePlatformPermission } from "@/lib/supabase/guards";
import { createClient } from "@/lib/supabase/server";
import { hasPlatformPermission } from "@/lib/data/access-control";
import { getPartnerContactForAdmin, listPartnerOptions } from "@/lib/data/partner-contact";
import { PartnerContactPicker } from "@/components/admin/partner-contact-picker";
import { PartnerContactEditor } from "@/components/admin/partner-contact-editor";
import { InlineNotFound } from "@/components/shared/inline-not-found";

export const metadata: Metadata = { title: "Contact Information & Working Hours — Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * Universal partner contact & working-hours management. ONE screen for every
 * partner of every listing type: pick a partner (?partner=<type>:<id>), then
 * edit that partner's profile only. The selectable set is the same roster
 * /admin/partners shows; anything else in ?partner= is refused.
 */
export default async function AdminPartnerContactPage({
  params: { locale },
  searchParams,
}: {
  params: { locale: Locale };
  searchParams: { partner?: string };
}) {
  const path = `/${locale}/admin/partners/contact`;
  const user = await requirePlatformPermission(locale, path, "partners_view");
  const t = await getTranslations({ locale, namespace: "partnerContactAdmin" });
  const ta = await getTranslations({ locale, namespace: "admin" });

  let canEdit = false;
  if (user) {
    const supabase = await createClient();
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    canEdit = profile?.role === "owner" || (await hasPlatformPermission(user.id, "partners_edit"));
  }

  const partners = await listPartnerOptions();
  const selected = searchParams.partner ? partners.find((p) => p.key === searchParams.partner) ?? null : null;
  const load = selected ? await getPartnerContactForAdmin(selected.listingType, selected.listingId) : null;

  return (
    <section className="container-px mx-auto max-w-4xl py-14" data-testid="admin-partner-contact">
      <Link href={`/${locale}/admin/partners`} className="text-xs font-semibold text-primary hover:underline">
        {ta("partnersTitle")}
      </Link>
      <h1 className="mt-1 font-display text-2xl font-semibold">{t("title")}</h1>
      <p className="mt-1 text-sm text-ink/60 dark:text-sand/60">{t("subtitle")}</p>

      <div className="mt-6">
        <PartnerContactPicker
          locale={locale}
          options={partners.map((p) => ({ key: p.key, name: p.name, typeLabel: t(`type_${p.listingType}`) }))}
          selectedKey={selected?.key ?? ""}
        />
      </div>

      {partners.length === 0 && <p className="mt-6 text-sm text-ink/55 dark:text-sand/55">{t("noPartners")}</p>}
      {partners.length > 0 && !searchParams.partner && <p className="mt-6 text-sm text-ink/55 dark:text-sand/55">{t("choosePrompt")}</p>}
      {searchParams.partner && (!selected || !load || load.status === "not_found") && <InlineNotFound locale={locale} />}

      {selected && load?.status === "ok" && (
        <PartnerContactEditor
          // A new key per partner remounts the editor: no state can carry over between partners.
          key={selected.key}
          listingType={selected.listingType}
          listingId={selected.listingId}
          partnerName={selected.name}
          initialProfile={load.profile}
          source={load.source}
          ready={load.ready}
          canEdit={canEdit}
          updatedAt={load.updatedAt}
          locale={locale}
        />
      )}
    </section>
  );
}
