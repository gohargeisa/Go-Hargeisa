// Builds the homepage card images (4:3, optimized JPEG) from licensed/owner-supplied sources.
// Originals are read, never modified or deleted. Sources + rights: docs/homepage-image-sources.md
// Usage: node scripts/build-homepage-card-images.mjs
import sharp from "sharp";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

const JOBS = [
  {
    // Excellence Café — owner-supplied covered garden terrace (same photo as its page hero).
    from: "public/images/partners/excellence-cafe/atmosphere/terrace-dining-wide.jpg",
    to: "public/images/homepage/cards/excellence-cafe-terrace.jpg",
    // 1600x1067 -> 4:3, right-aligned so the owner watermark (bottom-right) stays whole; trims the left edge.
    extract: { left: 177, top: 0, width: 1423, height: 1067 },
    width: 1200,
  },
  {
    // The Village Hargeisa — owner-supplied arched dining terrace.
    from: "public/images/partners/the-village/atmosphere/dining-terrace-wide.jpg",
    to: "public/images/homepage/cards/the-village-dining-terrace.jpg",
    // 960x1280 portrait -> 4:3 band from the pendant lamp down to the tables; no upscaling.
    extract: { left: 0, top: 330, width: 960, height: 720 },
    width: 960,
  },
];

for (const j of JOBS) {
  mkdirSync(dirname(j.to), { recursive: true });
  const info = await sharp(j.from)
    .rotate()
    .extract(j.extract)
    .resize({ width: j.width, withoutEnlargement: true })
    .jpeg({ quality: 82, mozjpeg: true, progressive: true }) // metadata is not copied by default
    .toFile(j.to);
  console.log(`${j.to}  ${info.width}x${info.height}  ${Math.round(info.size / 1024)} KB`);
}
