// The link cards (og:image) for LinkedIn, Telegram and WhatsApp: 1200 x 630 PNG, one for the
// main page and one per case, made only from what the pages already show. Main page: the
// aubergine band with "Mosaic of Life Mentorship", "Client Case Studies" and Julia's name, tiles
// at the right edge. A case: the aubergine panel with the round portrait, then the name, the
// title of the case (its size chosen so up to 100 characters fit whole) and Julia's name on
// porcelain. Fonts come from assets/fonts, the portrait from the original and its crop.
// Writes assets/og/<name>.png, which the build copies into dist/og. Run: npm run og

import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { chromium } from 'playwright';
import { ROOT, loadContent, ordered } from '../src/content.mjs';
import { STYLES_DIR, ASSETS, FONTS, readToken } from '../src/build.mjs';
import { OG_WIDTH, OG_HEIGHT, esc } from '../src/render/parts.mjs';
import { field } from '../src/render/mosaic.mjs';
import { startServer } from './serve.mjs';

export const OG_DIR = path.join(ASSETS, 'og');

function fontFaces(base) {
  return FONTS.map((font) => `@font-face { font-family: '${font.family}'; font-style: ${font.style}; font-weight: 400 600; src: url(${base}/assets/fonts/${font.file}) format('woff2'); }`).join('\n');
}

function css(tokens, base) {
  const t = (name) => readToken(tokens, name);
  return `${fontFaces(base)}
html, body { margin: 0; }
.card { position: relative; box-sizing: border-box; width: ${OG_WIDTH}px; height: ${OG_HEIGHT}px; overflow: hidden; background: ${t('--porcelain')}; color: ${t('--navy')}; font-family: 'Inter', sans-serif; }
.caps { margin: 0; font-family: 'Inter', sans-serif; font-size: 22px; font-weight: 500; letter-spacing: 0.14em; text-transform: uppercase; }
.brand { position: absolute; margin: 0; font-family: 'Lora', serif; font-size: 30px; font-weight: 600; line-height: 1.2; }
.home { background: ${t('--aubergine')}; color: ${t('--porcelain')}; padding: 0 96px; display: flex; flex-direction: column; justify-content: center; }
.home .caps { color: ${t('--champagne')}; margin-bottom: 18px; }
.home h1 { margin: 0; font-family: 'Lora', serif; font-weight: 500; font-size: 104px; line-height: 1.04; color: ${t('--porcelain')}; max-width: 760px; }
.home .brand { left: 96px; bottom: 64px; color: ${t('--on-aubergine')}; }
.home .tiles { position: absolute; top: 0; right: 0; }
.case { display: grid; grid-template-columns: 430px 1fr; }
.panel { position: relative; background: ${t('--aubergine')}; display: flex; align-items: center; justify-content: center; }
.panel .tiles { position: absolute; top: 0; left: 0; }
.photo { position: relative; width: 300px; height: 300px; padding: 8px; border-radius: 50%; background: ${t('--porcelain')}; }
.photo img { display: block; width: 300px; height: 300px; border-radius: 50%; }
.text { position: relative; padding: 76px 80px 150px 72px; display: flex; flex-direction: column; justify-content: center; }
.text .caps { color: ${t('--aubergine')}; margin-bottom: 20px; }
.title { margin: 0; font-family: 'Lora', serif; font-weight: 500; line-height: 1.16; color: ${t('--navy')}; text-wrap: balance; }
.case .brand { left: 72px; bottom: 64px; color: ${t('--navy')}; }
.case .rule { position: absolute; left: 72px; bottom: 124px; width: 64px; height: 2px; background: ${t('--gold')}; }
`;
}

function tilesSvg(kind, name, light, mirror) {
  const f = field(kind, name, light);
  const flip = mirror ? ` transform="translate(${f.width} 0) scale(-1 1)"` : '';
  return `<svg class="tiles" viewBox="0 0 ${f.width} ${f.height}" width="${f.width}" height="${f.height}"><g${flip}>${f.body}</g></svg>`;
}

export function homeHtml(site, styles) {
  const L = site.labels;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${styles}</style></head><body>
<div class="card home">
  ${tilesSvg('hero', 'wide', '#F3E9EF', true)}
  <p class="caps">${esc(L.home_line)}</p>
  <h1>${esc(L.home_title)}</h1>
  <p class="brand">${esc(L.brand)}</p>
</div></body></html>`;
}

export function caseHtml(site, entry, photo, styles) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${styles}</style></head><body>
<div class="card case">
  <div class="panel">${tilesSvg('hero', 'desk', '#F3E9EF', false)}<div class="photo"><img src="${photo}" alt=""></div></div>
  <div class="text">
    <p class="caps">${esc(entry.name)}</p>
    <h1 class="title">${esc(entry.title)}</h1>
    <span class="rule"></span>
    <p class="brand">${esc(site.labels.brand)}</p>
  </div>
</div></body></html>`;
}

// The portrait as a data address: the crop of the case file at 600 px, for the 300 px circle.
async function portraitData(content, entry) {
  const { left, top, size } = entry.crop;
  const px = Math.min(600, size);
  const jpg = await sharp(path.join(content.paths.photos, entry.photo)).rotate().extract({ left, top, width: size, height: size }).resize(px, px).flatten({ background: '#FAF8F5' }).jpeg({ quality: 88 }).toBuffer();
  return `data:image/jpeg;base64,${jpg.toString('base64')}`;
}

// The largest title size (from 60 px down) at which the title fits its box without cutting.
async function fitTitle(page) {
  return page.evaluate(() => {
    const title = document.querySelector('.title');
    const text = document.querySelector('.text');
    for (let size = 60; size >= 30; size -= 1) {
      title.style.fontSize = `${size}px`;
      const lines = Math.round(title.getBoundingClientRect().height / (size * 1.16));
      if (text.scrollHeight <= text.clientHeight && lines <= 5) return { size, lines };
    }
    return { size: 30, lines: -1 };
  });
}

export async function makeCards() {
  const content = await loadContent();
  const tokens = await readFile(path.join(STYLES_DIR, 'tokens.css'), 'utf8');
  await mkdir(OG_DIR, { recursive: true });
  const { server, url } = await startServer(0, ROOT);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: OG_WIDTH, height: OG_HEIGHT }, deviceScaleFactor: 1 });
    const styles = css(tokens, url);
    const jobs = [['index', homeHtml(content.site, styles)]];
    for (const entry of ordered(content.cases)) jobs.push([entry.slug, caseHtml(content.site, entry, await portraitData(content, entry), styles), entry]);
    for (const [name, html, entry] of jobs) {
      await page.setContent(html, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      const loaded = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family} ${f.style}`));
      if (!loaded.some((f) => f.startsWith('Lora'))) throw new Error(`${name}: Lora did not load for the card (loaded: ${loaded.join(', ') || 'none'})`);
      const fit = entry ? await fitTitle(page) : null;
      if (fit && fit.lines < 0) throw new Error(`${name}: the title does not fit the card even at 30 px`);
      const out = path.join(OG_DIR, `${name}.png`);
      await page.screenshot({ path: out, type: 'png', clip: { x: 0, y: 0, width: OG_WIDTH, height: OG_HEIGHT } });
      console.log(`${path.relative(ROOT, out)}  ${OG_WIDTH} x ${OG_HEIGHT}${fit ? `  title ${fit.size} px, ${fit.lines} lines` : ''}`);
    }
  } finally {
    await browser.close();
    server.close();
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) await makeCards();
