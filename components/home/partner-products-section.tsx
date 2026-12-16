import Link from "next/link";
import Image from "next/image";
import { ArrowRight, Sparkles } from "lucide-react";
import { Reveal } from "@/components/home/reveal";
import { ProductImage } from "@/components/shared/product-image";
import { formatDisplayPrice } from "@/lib/utils/product-pricing";
import { homeNavText } from "@/lib/i18n/home-nav-messages";
import { FLORMAR_BRAND_EDITORIAL } from "@/lib/config/flormar-editorial-media";
import type { Locale } from "@/lib/i18n/config";
import { shopSectionsCount, type PartnerShopProduct, type PartnerShopSections } from "@/lib/data/partner-shop-products";

/**
 * Homepage "Shop Our Partners": real products of the approved catalogue partner (Flormar Hargeisa —
 * see lib/data/partner-shop-products.ts), as a premium beauty block:
 *  - an editorial column with the business's own campaign model photo — as "Shop the look" (photo +
 *    that product's pack shot, name, price, Shop Now) when a product with a confirmed photo is on
 *    show, otherwise as a campaign cover for the whole shop (never presented as a specific product);
 *  - pack-shot product cards with name, price and Shop Now.
 * Restaurant dishes are not shown on the homepage. Every card opens the partner's own page at its
 * catalogue, where the existing product dialog, cart and ordering take over. Renders nothing when
 * there are no qualifying products.
 */
export function PartnerProductsSection({ id, sections, locale }: { id: string; sections: PartnerShopSections; locale: Locale }) {
  if (shopSectionsCount(sections) === 0) return null;

  return (
    <section id={id} className="scroll-mt-36 bg-white py-16 dark:bg-white/[0.03] md:py-20">
      <div className="container-px mx-auto">
        <Reveal>
          <div className="mx-auto mb-8 max-w-2xl text-center md:mb-10">
            <span className="inline-flex items-center rounded-full bg-primary/10 px-3 py-1 text-xs font-bold uppercase tracking-[0.2em] text-primary-800">
              {homeNavText("shopEyebrow", locale)}
            </span>
            <h2 className="mt-3 text-balance font-display text-3xl font-extrabold tracking-tight md:text-4xl">{homeNavText("shopTitle", locale)}</h2>
            <p className="mt-2 text-ink/60 dark:text-sand/60">{homeNavText("shopSubtitle", locale)}</p>
          </div>
        </Reveal>
        <Reveal delay={0.05}>
          <BeautyBlock looks={sections.looks} catalog={sections.catalog} locale={locale} />
        </Reveal>
      </div>
    </section>
  );
}

/** "$3.50" for US dollars, "12 ETB" for anything else. */
function formatPrice(p: Pick<PartnerShopProduct, "price" | "currency">): string {
  if (p.currency === "USD") return Number.isInteger(p.price) ? `$${p.price}` : `$${p.price.toFixed(2)}`;
  return `${formatDisplayPrice(p.price)} ${p.currency}`;
}

function Price({ product, className = "" }: { product: PartnerShopProduct; className?: string }) {
  // the amount keeps its own left-to-right order inside Arabic text
  return (
    <span dir="ltr" data-shop-price="" className={`inline-block whitespace-nowrap tabular-nums ${className}`}>
      {formatPrice(product)}
    </span>
  );
}

function Arrow({ className = "" }: { className?: string }) {
  return <ArrowRight size={15} aria-hidden="true" className={`transition-transform duration-300 rtl:rotate-180 ${className}`} />;
}

function BeautyBlock({ looks, catalog, locale }: { looks: PartnerShopProduct[]; catalog: PartnerShopProduct[]; locale: Locale }) {
  const first = looks[0] ?? catalog[0];
  const partnerName = first.partnerName;
  const shopAllHref = first.href;
  const isFlormar = first.partnerSlug === "flormar-hargeisa";
  return (
    <div
      data-shop-block="beauty"
      className="relative overflow-clip rounded-[28px] bg-[#FBF4F2] px-4 py-8 ring-1 ring-[#EBD9D4] dark:bg-white/[0.04] dark:ring-white/10 sm:px-8 md:px-10 md:py-12"
    >
      <div aria-hidden="true" className="pointer-events-none absolute -end-24 -top-24 h-72 w-72 rounded-full bg-[#F3D5CF]/60 blur-3xl dark:bg-white/5" />

      <div className="relative mb-7 flex flex-wrap items-end justify-between gap-4 md:mb-9">
        <div className="max-w-xl">
          <p className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.28em] text-[#9B5B53] dark:text-[#E7B8B0]">
            <Sparkles size={13} aria-hidden="true" />
            {partnerName}
          </p>
          <h3 className="mt-2 font-display text-[1.85rem] font-bold leading-tight tracking-tight text-ink dark:text-white md:text-4xl">
            {homeNavText("beautyTitle", locale)}
          </h3>
          <p className="mt-2 text-[15px] leading-relaxed text-ink/60 dark:text-sand/60">{homeNavText("beautySubtitle", locale)}</p>
        </div>
        <Link
          href={shopAllHref}
          data-shop-all=""
          className="group inline-flex items-center gap-2 rounded-full border border-ink/15 bg-white/70 px-4 py-2 text-sm font-semibold text-ink backdrop-blur transition-colors hover:border-ink hover:bg-ink hover:text-white dark:border-white/20 dark:bg-white/5 dark:text-white"
        >
          {homeNavText("shopAllAt", locale).replace("{partner}", partnerName)}
          <Arrow className="group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5" />
        </Link>
      </div>

      <div className="relative grid gap-4 sm:gap-5 lg:grid-cols-12 lg:gap-6">
        {(looks.length > 0 || isFlormar) && (
          <div className="lg:col-span-5">
            {looks.length > 0 ? (
              <LookCard product={looks[0]} locale={locale} />
            ) : (
              <CampaignCard href={shopAllHref} partnerName={partnerName} locale={locale} />
            )}
          </div>
        )}
        {catalog.length > 0 && (
          <div className={`grid grid-cols-2 gap-3 sm:gap-4 ${looks.length > 0 || isFlormar ? "lg:col-span-7" : "lg:col-span-12 lg:grid-cols-4"}`}>
            {catalog.map((p) => (
              <BeautyProductCard key={p.key} product={p} locale={locale} />
            ))}
          </div>
        )}
      </div>

      <p className="relative mt-6 text-end text-[11px] text-ink/40 dark:text-sand/40">{homeNavText("photoCredit", locale)}</p>
    </div>
  );
}

const EDITORIAL_FRAME =
  "group relative block h-full min-h-[420px] overflow-hidden rounded-2xl bg-ink shadow-soft ring-1 ring-black/5 transition-shadow duration-300 hover:shadow-card sm:min-h-[520px] lg:min-h-0";

/** "Shop the look": the business's own model photo for THIS product, with its pack shot inset. */
function LookCard({ product: p, locale }: { product: PartnerShopProduct; locale: Locale }) {
  const look = p.look!;
  return (
    <Link href={p.href} data-shop-card="" data-shop-look="model" className={EDITORIAL_FRAME}>
      <Image src={look.src} alt={look.alt} fill sizes="(min-width: 1024px) 40vw, 92vw" className="object-cover object-[50%_25%] transition-transform duration-700 ease-premium group-hover:scale-[1.03]" />
      <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 flex items-end gap-3 p-4 sm:p-5">
        <span className="relative h-[84px] w-[66px] shrink-0 overflow-hidden rounded-xl bg-white shadow-md ring-1 ring-black/5">
          {/* Flormar pack shots carry wide white margins: zoom onto the product itself. */}
          <ProductImage src={p.image} alt="" sizes="132px" fit="contain" className="scale-[1.7]" />
        </span>
        <div className="min-w-0 flex-1 text-white">
          <span className="mb-1.5 inline-block rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ring-1 ring-white/30 backdrop-blur">
            {homeNavText("shopTheLook", locale)}
          </span>
          <h4 dir="auto" className="line-clamp-2 font-display text-lg font-bold leading-snug rtl:text-right">{p.name}</h4>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <Price product={p} className="text-base font-bold" />
            <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-ink transition-colors group-hover:bg-[#F3D5CF]">
              {homeNavText("shopNow", locale)}
              <Arrow className="group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5" />
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}

/** Campaign cover for the whole shop (no product with a confirmed model photo is on show). */
function CampaignCard({ href, partnerName, locale }: { href: string; partnerName: string; locale: Locale }) {
  const photo = FLORMAR_BRAND_EDITORIAL;
  return (
    <Link href={href} data-shop-campaign="" className={EDITORIAL_FRAME}>
      <Image src={photo.src} alt={photo.alt[locale] ?? photo.alt.en} fill sizes="(min-width: 1024px) 40vw, 92vw" className="object-cover object-[50%_25%] transition-transform duration-700 ease-premium group-hover:scale-[1.03]" />
      <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 p-5 text-white sm:p-6">
        <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-white/75">{partnerName}</p>
        <p className="mt-1.5 font-display text-2xl font-bold leading-tight">{homeNavText("campaignTitle", locale)}</p>
        <span className="mt-4 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-4 py-2 text-[13px] font-bold text-ink transition-colors group-hover:bg-[#F3D5CF]">
          {homeNavText("exploreCollection", locale)}
          <Arrow className="group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5" />
        </span>
      </div>
    </Link>
  );
}

/** Product card: the genuine pack shot, shown whole on a soft studio tone. */
function BeautyProductCard({ product: p, locale }: { product: PartnerShopProduct; locale: Locale }) {
  return (
    <Link
      href={p.href}
      data-shop-card=""
      className="group flex flex-col overflow-hidden rounded-2xl bg-white shadow-soft ring-1 ring-black/5 transition-all duration-300 ease-premium hover:-translate-y-0.5 hover:shadow-card dark:bg-white/[0.06] dark:ring-white/10"
    >
      <div className="relative aspect-[10/9] overflow-hidden bg-[#F6ECE9] dark:bg-white/10">
        <ProductImage
          src={p.image}
          alt={p.name}
          sizes="(min-width: 1024px) 22vw, 45vw"
          fit="contain"
          className="p-4 mix-blend-multiply transition-transform duration-500 ease-premium group-hover:scale-[1.05] dark:mix-blend-normal sm:p-6"
        />
      </div>
      <div className="flex flex-1 flex-col p-3.5 sm:p-4">
        <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-[#9B5B53] dark:text-[#E7B8B0]">
          {p.partnerSlug === "flormar-hargeisa" ? "Flormar" : p.partnerName}
        </p>
        <h4 dir="auto" className="mt-1 line-clamp-2 min-h-[2.6rem] text-[14px] font-semibold leading-snug text-ink rtl:text-right dark:text-white sm:text-[15px]">
          {p.name}
        </h4>
        <Price product={p} className="mt-1.5 self-start font-display text-base font-bold text-ink dark:text-white" />
        <div className="mt-auto pt-3">
          <span className="flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-ink text-[13px] font-bold text-white transition-colors group-hover:bg-[#9B5B53] dark:bg-white dark:text-ink">
            {homeNavText("shopNow", locale)}
            <Arrow className="group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5" />
          </span>
        </div>
      </div>
    </Link>
  );
}
