import Link from "next/link";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { SOCIAL_ICON } from "@/lib/config/social-links";
import { BRAND_LOGO } from "@/lib/config/brand";
import { CITY_SERVICES_PUBLIC_ENABLED } from "@/lib/config/features";
import { homeNavText } from "@/lib/i18n/home-nav-messages";
import type { Locale } from "@/lib/i18n/config";

export function SiteFooter({
  locale,
  footerText,
  contactEmail,
  contactPhone,
  whatsappNumber,
  socialFacebook,
  socialInstagram,
  socialTwitter,
  socialYoutube,
  socialTiktok,
}: {
  locale: Locale;
  /** All of these are admin-editable overrides from site_settings — each falls back to the existing hardcoded default when unset, so an empty settings row changes nothing. (The Go Hargeisa logo is deliberately NOT one of these — it is the version-controlled brand asset below.) */
  footerText?: string;
  contactEmail?: string;
  contactPhone?: string;
  whatsappNumber?: string;
  socialFacebook?: string;
  socialInstagram?: string;
  socialTwitter?: string;
  socialYoutube?: string;
  socialTiktok?: string;
}) {
  const t = useTranslations("footer");
  const nav = useTranslations("nav");

  // Unified homepage (2026-11-30): the header no longer links each section, so the footer keeps the
  // section pages reachable (and linked for search engines) alongside the homepage Partners section.
  const exploreLinks: FooterLink[] = [
    { key: "partners", label: homeNavText("partners", locale), href: `/${locale}/partners` },
    { key: "restaurants", label: nav("restaurants"), href: `/${locale}/restaurants` },
    { key: "cafes", label: nav("cafes"), href: `/${locale}/cafes` },
    { key: "hotels", label: nav("hotels"), href: `/${locale}/hotels` },
    ...(CITY_SERVICES_PUBLIC_ENABLED ? [{ key: "services", label: nav("services"), href: `/${locale}/city-services` }] : []),
  ];

  const companyLinks: FooterLink[] = [
    { key: "about", label: nav("about"), href: `/${locale}/about` },
    { key: "blog", label: nav("blog"), href: `/${locale}/blog` },
    { key: "contact", label: nav("contact"), href: `/${locale}/contact` },
    { key: "listYourBusiness", label: nav("listYourBusiness"), href: `/${locale}/join` },
  ];

  const supportLinks: FooterLink[] = [
    { key: "travelGuide", label: nav("travelGuide"), href: `/${locale}/travel-guide` },
    { key: "transportation", label: nav("transportation"), href: `/${locale}/transportation` },
  ];

  const socialLinks = [
    {
      icon: SOCIAL_ICON.whatsapp,
      href: whatsappNumber ? `https://wa.me/${whatsappNumber.replace(/[^\d]/g, "")}` : "https://wa.me/252656156752",
      label: "WhatsApp",
      // Official WhatsApp brand green for the resting icon color only —
      // `:not(:hover)` (rather than a plain `text-[#25D366]`) sidesteps
      // Tailwind's undefined same-specificity cascade order between it and
      // the shared `hover:text-white` below, which otherwise risks the
      // arbitrary-color class silently losing and leaving the icon white
      // on white in the resting state.
      iconClassName: "[&:not(:hover)]:text-[#25D366]",
    },
    { icon: SOCIAL_ICON.facebook, href: socialFacebook || "https://facebook.com/Go.Hargeisa", label: "Facebook" },
    { icon: SOCIAL_ICON.instagram, href: socialInstagram || "https://instagram.com/go.hargeisa", label: "Instagram" },
    { icon: SOCIAL_ICON.x, href: socialTwitter || "https://x.com/go_hargeisa", label: "X" },
    { icon: SOCIAL_ICON.tiktok, href: socialTiktok || "https://www.tiktok.com/@gohargeisa", label: "TikTok" },
    { icon: SOCIAL_ICON.youtube, href: socialYoutube || "https://youtube.com/@go.hargeisa", label: "YouTube" },
    { icon: SOCIAL_ICON.snapchat, href: "https://www.snapchat.com/add/gohargeisa", label: "Snapchat" },
  ];

  return (
    <footer className="mt-24 border-t border-ink/10 bg-gradient-to-b from-white to-slate-50 pb-[max(6rem,calc(4.5rem+env(safe-area-inset-bottom)))] dark:border-white/10 dark:from-[#071321] dark:to-[#020817] lg:pb-0">
      <div className="container-px mx-auto grid grid-cols-2 gap-x-8 gap-y-12 py-16 md:grid-cols-5 md:gap-x-10 lg:gap-x-12 lg:py-20">
        <div className="col-span-2">
          {/* Pin the rendered width. The brand asset (public/images/logo-web.png)
              is 700×467 and `images.unoptimized` is on, so next/image emits a
              plain <img> whose `width`/`height` attributes are only
              presentational hints — `h-auto w-auto` here let Tailwind override
              them and the logo fell back to its full 700px intrinsic size,
              overflowing the viewport on mobile. `w-40 h-auto` keeps the
              intended ~160px lockup and scales the height by the real ratio. */}
          <Image
            src={BRAND_LOGO.light}
            alt="Go Hargeisa"
            width={165}
            height={110}
            loading="lazy"
            className="mb-6 h-auto w-40 max-w-full transition-transform duration-300 ease-premium hover:scale-105"
          />
          <p className="max-w-sm text-sm leading-7 text-ink/60 dark:text-sand/60">{footerText || t("tagline")}</p>
          <div className="mt-6 flex flex-wrap gap-2.5">
            {socialLinks.map(({ icon: Icon, href, label, iconClassName }) => (
              <a
                key={label}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={label}
                className={`flex h-11 w-11 items-center justify-center rounded-full border border-ink/10 bg-white shadow-soft transition-all duration-300 ease-premium hover:-translate-y-1 hover:border-primary hover:bg-primary hover:text-white hover:shadow-[0_10px_20px_rgba(245,158,11,0.3)] active:scale-90 dark:border-white/10 dark:bg-white/5${iconClassName ? ` ${iconClassName}` : ""}`}
              >
                <Icon size={17} aria-hidden="true" />
              </a>
            ))}
          </div>
        </div>

        <FooterCol title={t("explore")} links={exploreLinks} />
        <FooterCol title={t("company")} links={companyLinks} />
        <FooterCol title={t("support")} links={supportLinks} />
      </div>

      <div className="border-t border-ink/10 dark:border-white/10">
        <div className="container-px mx-auto flex flex-col items-center gap-4 py-7 md:flex-row md:justify-between">
          <p className="text-xs text-ink/50 dark:text-sand/50">
            &copy; {new Date().getFullYear()} Go Hargeisa. {t("rights")}
          </p>

          <div className="flex gap-6 text-xs text-ink/50 dark:text-sand/50">
            <Link href={`/${locale}/privacy`} className="transition-colors hover:text-primary">
              {t("privacy")}
            </Link>
            <Link href={`/${locale}/terms`} className="transition-colors hover:text-primary">
              {t("terms")}
            </Link>
          </div>
        </div>

        <div className="border-t border-ink/10 py-6 text-center dark:border-white/10">
          <p className="text-sm text-ink/60 dark:text-sand/60">
            Made with <span className="text-red-500">❤</span> by{" "}
            <span className="font-semibold text-primary hover:underline">Yaseen</span>
          </p>
        </div>
      </div>
    </footer>
  );
}

interface FooterLink {
  key: string;
  label: string;
  href: string;
}

function FooterCol({ title, links }: { title: string; links: readonly FooterLink[] }) {
  return (
    <div>
      {/* Not a heading — the footer is rendered on every page with a
          different heading outline, so a fixed level here would always
          risk skipping levels somewhere (axe heading-order). The `<footer>`
          landmark + this column's own link list already make it navigable
          without needing a heading role. */}
      <p className="font-display text-sm font-bold uppercase tracking-[0.1em] text-ink/80 dark:text-sand/80">{title}</p>
      <ul className="mt-5 space-y-3">
        {links.map(({ key, label, href }) => (
          <li key={key}>
            <Link
              href={href}
              className="text-sm text-ink/60 transition-all duration-300 ease-premium hover:translate-x-1 hover:text-primary dark:text-sand/60"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
