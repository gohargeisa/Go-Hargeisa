import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowRight } from "lucide-react";
import { PremiumPageHero } from "@/components/shared/premium-page-hero";
import { Reveal } from "@/components/home/reveal";
import { localeAlternates } from "@/lib/i18n/alternates";
import { homeNavText } from "@/lib/i18n/home-nav-messages";
import { getPartnersPageEntries, type PartnersPageEntry } from "@/lib/config/partners-page";
import type { Locale } from "@/lib/i18n/config";

const PARTNERS_HERO_IMAGE = "/images/hero-bg.webp";

export async function generateMetadata({ params: { locale } }: { params: { locale: Locale } }): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: "home" });
  return {
    title: t("featuredPartnersTitle"),
    description: t("featuredPartnersSubtitle"),
    alternates: localeAlternates(locale, "/partners"),
  };
}

/**
 * Partners page — the approved partners only (lib/config/partners-page.ts reads
 * APPROVED_PARTNERS), each linking to its existing individual page. No data fetch: every value
 * is an existing asset or translation, so the page is identical locally and in production.
 * The homepage keeps its own Partners section unchanged.
 */
export default async function PartnersPage({ params: { locale } }: { params: { locale: Locale } }) {
  const t = await getTranslations({ locale, namespace: "home" });
  const tNav = await getTranslations({ locale, namespace: "nav" });
  const entries = getPartnersPageEntries();
  const cards = await Promise.all(
    entries.map(async (entry) => {
      const tDesc = await getTranslations({ locale, namespace: entry.description.namespace });
      return {
        entry,
        description: tDesc(entry.description.key),
        category: "navKey" in entry.category ? tNav(entry.category.navKey) : entry.category.names[locale] ?? entry.category.names.en,
      };
    })
  );

  return (
    <>
      <PremiumPageHero
        image={PARTNERS_HERO_IMAGE}
        imageAlt=""
        eyebrow={t("featuredPartnersEyebrow")}
        title={t("featuredPartnersTitle")}
        subtitle={t("featuredPartnersSubtitle")}
      />
      <section className="container-px mx-auto py-14 md:py-20" aria-labelledby="partners-list-heading">
        <h2 id="partners-list-heading" className="sr-only">
          {homeNavText("partners", locale)}
        </h2>
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8" data-partners-list>
          {cards.map(({ entry, description, category }, i) => (
            <li key={`${entry.partner.table}:${entry.partner.slug}`} className="h-full">
              <Reveal delay={i * 0.08} className="h-full">
                <PartnerDirectoryCard entry={entry} locale={locale} description={description} category={category} cta={homeNavText("viewPartner", locale)} />
              </Reveal>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function PartnerDirectoryCard({
  entry,
  locale,
  description,
  category,
  cta,
}: {
  entry: PartnersPageEntry;
  locale: Locale;
  description: string;
  category: string;
  cta: string;
}) {
  const href = `/${locale}${entry.path}`;
  const { name } = entry;
  return (
    <article
      data-partner-card={entry.partner.slug}
      className="group flex h-full flex-col overflow-hidden rounded-xl3 border border-ink/8 bg-white shadow-soft transition-all duration-300 ease-premium hover:-translate-y-1 hover:border-primary/25 hover:shadow-card dark:border-white/10 dark:bg-white/[0.04]"
    >
      <Link href={href} className="relative block aspect-[16/10] overflow-hidden" aria-label={name} tabIndex={-1}>
        <Image
          src={entry.cover}
          alt=""
          fill
          sizes="(max-width: 639px) 92vw, (max-width: 1023px) 46vw, 30vw"
          className={`object-cover ${entry.coverPosition} transition-transform duration-700 ease-premium group-hover:scale-105`}
          data-partner-cover
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-black/5 to-transparent" aria-hidden="true" />
        <span className="absolute start-4 top-4 inline-flex max-w-[calc(100%-2rem)] items-center truncate rounded-full bg-white/95 px-3 py-1 text-xs font-bold text-ink shadow-sm backdrop-blur" data-partner-category>
          {category}
        </span>
      </Link>

      <div className="relative flex flex-1 flex-col px-6 pb-6 pt-12">
        <div className="absolute -top-10 start-6 flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl border-4 border-white bg-white shadow-md dark:border-ink">
          <Image src={entry.logo} alt={`${name} logo`} width={80} height={80} className="h-full w-full object-contain" data-partner-logo />
        </div>
        <h3 className="font-display text-xl font-bold text-ink dark:text-white">{name}</h3>
        <p className="mt-2 line-clamp-3 flex-1 text-sm leading-relaxed text-ink/65 dark:text-sand/65">{description}</p>
        <Link
          href={href}
          className="mt-6 inline-flex items-center justify-center gap-2 self-start rounded-full bg-primary-700 px-5 py-2.5 text-sm font-semibold text-white transition-all duration-300 ease-premium hover:-translate-y-0.5 hover:bg-primary-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          data-partner-link
        >
          {cta}
          <ArrowRight size={16} className="transition-transform group-hover:translate-x-1 rtl:rotate-180 rtl:group-hover:-translate-x-1" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}
