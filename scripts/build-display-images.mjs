// Builds smaller display copies of EXISTING, already-approved images, sized for how large they are
// actually shown (2-3x the CSS size for sharp high-DPI screens). Same pictures, same crop, no new
// imagery. The originals are read only — never modified, moved or deleted — and stay the source of truth:
// if an original is replaced (e.g. a brand-logo revision), re-run this script.
// Needed because next.config.mjs sets images.unoptimized (see the comment there), so next/image ships
// the original files as-is.
// Usage: node scripts/build-display-images.mjs
import sharp from "sharp";
import { existsSync, statSync } from "node:fs";

const JOBS = [
  // Partner/homepage card photos: cards render at most ~400 CSS px wide.
  { from: "public/images/homepage/cards/excellence-cafe-terrace.jpg", to: "public/images/homepage/cards/excellence-cafe-terrace.webp", width: 960, webp: { quality: 80 } },
  { from: "public/images/homepage/cards/the-village-dining-terrace.jpg", to: "public/images/homepage/cards/the-village-dining-terrace.webp", width: 960, webp: { quality: 80 } },
  // Flormar card on /partners (16:10 box, ~400 CSS px wide); the storefront hero keeps the full original.
  { from: "public/images/partners/flormar/hero.png", to: "public/images/partners/flormar/hero-card.webp", width: 1100, webp: { quality: 80 } },
  // Partner logos on /partners: a 72x72 box, object-contain.
  { from: "public/images/partners/excellence-cafe/logo.png", to: "public/images/partners/excellence-cafe/logo-240.webp", width: 240, webp: { quality: 90, alphaQuality: 100 } },
  { from: "public/images/partners/flormar/logo-v2.png", to: "public/images/partners/flormar/logo-v2-240.webp", width: 240, webp: { quality: 90, alphaQuality: 100 } },
  // Go Hargeisa wordmark: largest use is 96 CSS px tall (header / join hero) = 144 px wide; 480 covers 3x.
  { from: "public/images/logo-web.png", to: "public/images/logo-web-480.webp", width: 480, webp: { quality: 90, alphaQuality: 100 } },
  { from: "public/images/logo-web-dark.png", to: "public/images/logo-web-dark-480.webp", width: 480, webp: { quality: 90, alphaQuality: 100 } },
  // Language flags: shown at 14-20 CSS px wide.
  { from: "public/flags/uk.png", to: "public/flags/uk-64.png", width: 64, png: true },
  { from: "public/flags/somaliland.png", to: "public/flags/somaliland-64.png", width: 64, png: true },
];

const kb = (p) => Math.round(statSync(p).size / 1024);
for (const job of JOBS) {
  if (job.to === job.from) throw new Error(`refusing to overwrite an original: ${job.from}`);
  if (!existsSync(job.from)) throw new Error(`missing original: ${job.from}`);
  const before = statSync(job.from).mtimeMs;
  let img = sharp(job.from).resize({ width: job.width, withoutEnlargement: true });
  img = job.png ? img.png({ compressionLevel: 9, palette: false }) : img.webp({ effort: 6, ...job.webp });
  const info = await img.toFile(job.to);
  if (statSync(job.from).mtimeMs !== before) throw new Error(`original changed: ${job.from}`);
  console.log(`${job.to}  ${info.width}x${info.height}  ${kb(job.from)} KB -> ${kb(job.to)} KB`);
}
