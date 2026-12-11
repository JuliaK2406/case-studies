// Portrait versions through sharp. The originals in content/photos are never served: every
// place on the site gets a square cut from the crop of the case file, at 1x and 2x, in webp and
// jpg, without metadata, never larger than the crop itself. The file names carry a short hash
// of the photo, the crop and these settings, so a new photo or a new crop gets a new address
// and no browser cache can show the old picture.

import { createHash } from 'node:crypto';
import { readFile, readdir, stat, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

// The places of a portrait and their size on the page, in CSS pixels (the largest the layout
// draws them): the row of faces under the title, the portrait in the gold ring of a case on the
// main page (120 px on the phone, 160 px from 600 px, 208 px from 1024 px), the one in the head
// of a case page (240 px from 900 px) and the cards of More case studies.
export const PLACES = { strip: 96, block: 208, head: 240, card: 72 };
export const QUALITY = 82;
// Transparent pixels (the edges of rimma.png) are laid on the page colour, never on black.
export const BACKGROUND = '#FAF8F5';
const SETTINGS_VERSION = 1;

// The pixel sizes of one place: 1x and 2x, capped at the side of the crop.
export function sizesFor(place, cropSize) {
  const base = PLACES[place];
  return [...new Set([Math.min(base, cropSize), Math.min(2 * base, cropSize)])];
}

async function photoHash(file, crop) {
  const hash = createHash('sha1');
  hash.update(await readFile(file));
  hash.update(JSON.stringify({ crop, QUALITY, BACKGROUND, SETTINGS_VERSION }));
  return hash.digest('hex').slice(0, 8);
}

// cases: the checked cases. Returns { slug: { place: { size1, versions: [{ px, density, webp, jpg }] } } }
// with paths relative to the site root. Versions that exist are kept; files of earlier
// photos or crops are removed from dist/img.
export async function buildImages({ cases, photosDir, distDir, log = console.log }) {
  const imgDir = path.join(distDir, 'img');
  await mkdir(imgDir, { recursive: true });
  const manifest = {};
  const keep = new Set();
  for (const entry of cases) {
    const src = path.join(photosDir, entry.photo);
    const hash = await photoHash(src, entry.crop);
    const { left, top, size } = entry.crop;
    manifest[entry.slug] = {};
    let made = 0;
    for (const place of Object.keys(PLACES)) {
      const versions = [];
      for (const px of sizesFor(place, size)) {
        const name = `${entry.slug}-${place}-${px}-${hash}`;
        const files = { webp: `img/${name}.webp`, jpg: `img/${name}.jpg` };
        for (const [format, rel] of Object.entries(files)) {
          keep.add(path.basename(rel));
          const out = path.join(distDir, rel);
          if (await stat(out).catch(() => null)) continue;
          let image = sharp(src).rotate().extract({ left, top, width: size, height: size }).resize(px, px, { kernel: 'lanczos3' }).flatten({ background: BACKGROUND });
          image = format === 'webp' ? image.webp({ quality: QUALITY }) : image.jpeg({ quality: QUALITY, mozjpeg: true });
          await image.toFile(out);
          made += 1;
        }
        versions.push({ px, density: Math.round((px / PLACES[place]) * 100) / 100, ...files });
      }
      manifest[entry.slug][place] = { size: PLACES[place], versions };
    }
    log(`  img/${entry.slug}-*  ${made ? `${made} files made` : 'up to date'}`);
  }
  for (const name of await readdir(imgDir)) if (!keep.has(name)) await rm(path.join(imgDir, name), { force: true });
  return manifest;
}
