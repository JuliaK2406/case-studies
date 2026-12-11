// Screenshots and browser checks through Playwright (PROMPT 01, section 11). Builds the site,
// serves dist/ at / and at /case-studies/ and checks on the way:
//   - no horizontal scroll at 360, 390, 768, 1024 and 1440 on the main page and every case page;
//   - not one request to another domain; Lora and Inter loaded from the site; every picture loaded;
//   - the site works the same from the root and from /case-studies/ (every file found);
//   - the five anchors of the row of faces lead to their cases, every Read the full case study
//     button to its page, All case studies and the cards of More case studies work;
//   - the whole main page and a case page can be walked with the keyboard, the focus always seen;
//   - the text of the pages is at least 17 px on the phone; no tile of a mosaic sits on a text
//     or leaves its band;
//   - the weight of the first load of the main page at 390 (HTML, CSS, fonts, first-screen pictures);
//   - the 404 page at a deep address, with its styles.
// Then the screenshots of section 11. Options: --out <dir> (default: the folder whose name
// starts with "screenshots 01" beside the repository), --live <url> (only the two screenshots
// of the live site and the checks of its pages), --skip-shots (checks only).

import { mkdir, copyFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { ROOT, loadContent, ordered } from '../src/content.mjs';
import { build, ASSETS } from '../src/build.mjs';
import { startServer, PREVIEW_BASE } from './serve.mjs';

const WIDTHS = [360, 390, 768, 1024, 1440];
const viewport = (width) => ({ viewport: { width, height: width < 700 ? 844 : 900 }, deviceScaleFactor: width < 1024 ? 2 : 1, isMobile: width < 700, hasTouch: width < 700 });
const results = [];
const check = (ok, what) => {
  results.push({ ok, what });
  if (!ok) console.log(`  FAIL ${what}`);
  return ok;
};

async function defaultOut() {
  const parent = path.resolve(ROOT, '..');
  const name = (await readdir(parent)).find((entry) => /^screenshots 01\b/.test(entry));
  return path.join(parent, name || 'screenshots 01');
}

// Scrolls through the page so the lazy portraits load, then back to the top.
async function loadEverything(page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += Math.round(window.innerHeight * 0.8)) {
      window.scrollTo({ top: y, behavior: 'instant' });
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
    const pending = [...document.images].filter((img) => !img.complete).map((img) => new Promise((resolve) => { img.onload = resolve; img.onerror = resolve; }));
    await Promise.race([Promise.all(pending), new Promise((resolve) => setTimeout(resolve, 8000))]);
    await document.fonts.ready;
  });
  await page.waitForTimeout(150);
}

// Facts of a loaded page: overflow, fonts, pictures, text sizes, tiles over text or out of band.
function facts(page) {
  return page.evaluate(() => {
    const loaded = (family, style = 'normal') => [...document.fonts].some((f) => f.family.replace(/"/g, '') === family && f.style === style && f.status === 'loaded');
    const imgs = [...document.images];
    const box = (node) => node.getBoundingClientRect();
    const intersects = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
    // the lines of text themselves (not the boxes of their blocks), plus buttons and faces
    const texts = [];
    const walker = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (!node.textContent.trim() || node.parentElement.closest('svg, .sr-only')) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      texts.push(...[...range.getClientRects()].filter((b) => b.width && b.height));
    }
    texts.push(...[...document.querySelectorAll('main .btn, main .face, main img')].map(box).filter((b) => b.width && b.height));
    const tileProblems = [];
    for (const svg of document.querySelectorAll('svg.mosaic')) {
      const sb = box(svg);
      if (!sb.width) continue;
      const band = box(svg.closest('.hero, .closing'));
      if (sb.top < band.top - 0.5 || sb.bottom > band.bottom + 0.5 || sb.left < band.left - 0.5 || sb.right > band.right + 0.5) tileProblems.push('a mosaic leaves its band');
      for (const rect of svg.querySelectorAll('rect')) {
        const rb = box(rect);
        if (texts.some((t) => intersects(t, rb))) tileProblems.push(`a tile at ${Math.round(rb.left)},${Math.round(rb.top)} sits on a text`);
      }
    }
    const sizes = [...document.querySelectorAll('.prose p, .prose li, .step p, .testimonial__text p')].map((n) => parseFloat(getComputedStyle(n).fontSize));
    const faces = [...document.querySelectorAll('.face')];
    const names = [...document.querySelectorAll('.face__name')].map(box);
    return {
      faceRows: new Set(faces.map((f) => Math.round(box(f).top))).size,
      faceCount: faces.length,
      namesOverlap: names.some((b, i) => i > 0 && names[i - 1].top === b.top && b.left < names[i - 1].right),
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      fonts: { lora: loaded('Lora'), inter: loaded('Inter'), loraItalic: loaded('Lora', 'italic') },
      brokenImages: imgs.filter((img) => !img.complete || img.naturalWidth === 0).map((img) => img.currentSrc || img.src),
      minText: sizes.length ? Math.min(...sizes) : null,
      tileProblems: [...new Set(tileProblems)],
    };
  });
}

async function openPage(context, url, origin) {
  const page = await context.newPage();
  const outside = [];
  const failed = [];
  page.on('request', (request) => { if (!request.url().startsWith(origin) && !request.url().startsWith('data:')) outside.push(request.url()); });
  page.on('response', (response) => { if (response.status() >= 400 && !response.url().endsWith('/nope/deeper/')) failed.push(`${response.status()} ${response.url()}`); });
  const response = await page.goto(url, { waitUntil: 'load' });
  return { page, outside, failed, status: response.status() };
}

async function walkKeyboard(page, label) {
  const stops = [];
  const total = await page.evaluate(() => [...document.querySelectorAll('a[href], button')].filter((el) => el.getClientRects().length > 0 || el.classList.contains('skip-link')).length);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  for (let i = 0; i < total + 2; i += 1) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const style = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const visibleRing = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2;
      const onScreen = r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth;
      return { text: (el.textContent || '').trim().slice(0, 40), href: el.getAttribute('href'), visibleRing, onScreen, outline: `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}` };
    });
    if (!stop) continue;
    stops.push(stop);
  }
  const unique = new Set(stops.map((s) => `${s.href}|${s.text}`));
  const bad = stops.filter((s) => !s.visibleRing || !s.onScreen);
  check(bad.length === 0, `${label}: every keyboard stop shows its focus ring on screen (${stops.length} stops)${bad.length ? `: ${bad.map((b) => b.text || b.href).join(', ')}` : ''}`);
  check(unique.size >= total, `${label}: the keyboard reaches all ${total} links (${unique.size} reached)`);
}

export async function run({ out, live = '', shots = true }) {
  await mkdir(out, { recursive: true });
  const content = await loadContent();
  const cases = ordered(content.cases);
  const slugs = cases.map((entry) => entry.slug);
  if (!live) await build({ quiet: true });
  const server = live ? null : await startServer(0);
  const origin = live ? new URL(live).origin : server.url;
  const base = live ? live.replace(/\/$/, '') : `${server.url}${PREVIEW_BASE}`;
  const browser = await chromium.launch();
  const shot = async (page, name, options = {}) => {
    if (!shots) return;
    await page.screenshot({ path: path.join(out, name), ...options });
    console.log(`  ${name}`);
  };
  try {
    if (live) {
      for (const width of [390, 1440]) {
        const context = await browser.newContext(viewport(width));
        const { page, outside, failed, status } = await openPage(context, `${base}/`, origin);
        await loadEverything(page);
        const f = await facts(page);
        check(status === 200 && failed.length === 0, `live ${width}: the main page and its files load (${failed.join(', ') || 'all 200'})`);
        check(outside.length === 0, `live ${width}: no request to another domain${outside.length ? `: ${outside.join(', ')}` : ''}`);
        check(f.fonts.lora && f.fonts.inter, `live ${width}: Lora and Inter loaded from the site`);
        check(f.brokenImages.length === 0, `live ${width}: every picture loaded`);
        await shot(page, `live-${width}-index.png`, { fullPage: false });
        await context.close();
      }
      return results;
    }

    // every page at every width: overflow, requests, fonts, pictures, text size, tiles
    for (const width of WIDTHS) {
      const context = await browser.newContext(viewport(width));
      for (const name of ['', ...slugs]) {
        const label = `${width} ${name || 'index'}`;
        const { page, outside, failed } = await openPage(context, `${base}/${name ? `${name}/` : ''}`, origin);
        await loadEverything(page);
        const f = await facts(page);
        check(f.scrollWidth <= f.clientWidth, `${label}: no horizontal scroll (${f.scrollWidth} / ${f.clientWidth})`);
        check(outside.length === 0, `${label}: no request to another domain${outside.length ? `: ${outside.join(', ')}` : ''}`);
        check(failed.length === 0, `${label}: every file found${failed.length ? `: ${failed.join(', ')}` : ''}`);
        check(f.fonts.lora && f.fonts.inter, `${label}: Lora and Inter loaded from the site`);
        check(f.brokenImages.length === 0, `${label}: every picture loaded${f.brokenImages.length ? `: ${f.brokenImages.join(', ')}` : ''}`);
        if (width <= 390 && f.minText !== null) check(f.minText >= 17, `${label}: text at least 17 px on the phone (smallest ${f.minText})`);
        check(f.tileProblems.length === 0, `${label}: tiles stay off the text and inside their band${f.tileProblems.length ? `: ${f.tileProblems.join(', ')}` : ''}`);
        if (!name && f.faceCount <= 5) check(f.faceRows === 1 && !f.namesOverlap, `${label}: the ${f.faceCount} faces stand in one row, names apart`);
        await page.close();
      }
      await context.close();
    }

    // the same from the root of a domain
    {
      const context = await browser.newContext(viewport(1440));
      for (const name of ['', ...slugs]) {
        const { page, failed, outside } = await openPage(context, `${server.url}/${name ? `${name}/` : ''}`, origin);
        await loadEverything(page);
        const f = await facts(page);
        check(failed.length === 0 && outside.length === 0 && f.brokenImages.length === 0 && f.fonts.lora, `root /${name}: every file found from the root as well`);
        await page.close();
      }
      await context.close();
    }

    // links: the anchors of the faces, the buttons, the way back and the cards
    {
      const context = await browser.newContext({ ...viewport(1440), reducedMotion: 'reduce' });
      const { page } = await openPage(context, `${base}/`, origin);
      await loadEverything(page);
      for (const slug of slugs) {
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        await page.click(`a.face[href="#${slug}"]`);
        await page.waitForTimeout(150);
        const top = await page.evaluate((id) => Math.round(document.getElementById(id).getBoundingClientRect().top), slug);
        check(Math.abs(top) <= 2 && page.url().endsWith(`#${slug}`), `the face of ${slug} leads to its case (top ${top})`);
      }
      for (const entry of cases) {
        await page.goto(`${base}/`, { waitUntil: 'load' });
        await page.click(`a.btn--secondary[href="${entry.slug}/"]`);
        await page.waitForLoadState('load');
        const h1 = await page.textContent('h1');
        check(h1.startsWith(entry.title), `Read the full case study of ${entry.name} opens her page`);
        await page.click('a.back');
        await page.waitForLoadState('load');
        check(new URL(page.url()).pathname === `${PREVIEW_BASE}/`, `All case studies on ${entry.slug} leads to the main page`);
      }
      for (const entry of cases) {
        await page.goto(`${base}/${entry.slug}/`, { waitUntil: 'load' });
        const cards = await page.$$eval('a.more-card', (links) => links.map((a) => a.getAttribute('href')));
        check(cards.length === cases.length - 1 && !cards.includes(`../${entry.slug}/`), `${entry.slug}: More case studies shows the ${cases.length - 1} other cases`);
        for (const href of cards) {
          const res = await page.request.get(new URL(href, page.url()).toString());
          check(res.status() === 200, `${entry.slug}: the card ${href} opens`);
        }
      }
      await context.close();
    }

    // the keyboard
    for (const width of [390, 1440]) {
      const context = await browser.newContext({ ...viewport(width), reducedMotion: 'reduce' });
      for (const name of ['', 'rimma']) {
        const { page } = await openPage(context, `${base}/${name ? `${name}/` : ''}`, origin);
        await loadEverything(page);
        await walkKeyboard(page, `keyboard ${width} ${name || 'index'}`);
        await page.close();
      }
      await context.close();
    }

    // the weight of the first load of the main page on the phone
    {
      const context = await browser.newContext(viewport(390));
      const page = await context.newPage();
      await page.goto(`${base}/`, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);
      const weight = await page.evaluate(() => {
        const entries = [performance.getEntriesByType('navigation')[0], ...performance.getEntriesByType('resource')];
        const pick = (e) => (e.encodedBodySize || e.transferSize || 0);
        const byKind = {};
        for (const e of entries) {
          const kind = /\.woff2/.test(e.name) ? 'fonts' : /\.css/.test(e.name) ? 'css' : /\/img\//.test(e.name) ? 'pictures' : e.entryType === 'navigation' ? 'html' : 'other';
          byKind[kind] = (byKind[kind] || 0) + pick(e);
        }
        return byKind;
      });
      const total = Object.values(weight).reduce((a, b) => a + b, 0);
      console.log(`  first load of the main page at 390: ${Math.round(total / 1024)} KB (${Object.entries(weight).map(([k, v]) => `${k} ${Math.round(v / 1024)} KB`).join(', ')})`);
      check(total <= 400 * 1024, `first load of the main page at 390 under 400 KB (${Math.round(total / 1024)} KB)`);
      await context.close();
    }

    // 404 at a deep address
    {
      const context = await browser.newContext(viewport(1440));
      const { page, status, outside } = await openPage(context, `${base}/nope/deeper/`, origin);
      await page.evaluate(() => document.fonts.ready);
      const look = await page.evaluate(() => ({ h1: document.querySelector('h1')?.textContent, font: getComputedStyle(document.querySelector('h1')).fontFamily, bg: getComputedStyle(document.body).backgroundColor }));
      check(status === 404 && look.h1 === 'Page not found' && look.font.includes('Lora') && look.bg === 'rgb(250, 248, 245)' && outside.length === 0, `404 at a deep address: our page with its styles (${status}, ${look.h1}, ${look.font.split(',')[0]})`);
      await shot(page, '1440-404.png', { fullPage: true });
      await context.close();
      const phone = await browser.newContext(viewport(390));
      const small = await openPage(phone, `${base}/nope/`, origin);
      await small.page.evaluate(() => document.fonts.ready);
      await shot(small.page, '390-404.png', { fullPage: true });
      await phone.close();
    }

    if (shots) {
      // the main page: whole at 390, 768, 1440; first screen at 390 and 1440; blocks close
      const lengths = cases.map((entry) => ({ slug: entry.slug, words: ['challenge', 'transformation', 'result'].reduce((n, k) => n + entry.short[k].split(/\s+/).length, 0) }));
      const longest = lengths.reduce((a, b) => (b.words > a.words ? b : a)).slug;
      const shortest = lengths.reduce((a, b) => (b.words < a.words ? b : a)).slug;
      for (const width of [390, 768, 1440]) {
        const context = await browser.newContext(viewport(width));
        const { page } = await openPage(context, `${base}/`, origin);
        await loadEverything(page);
        await shot(page, `${width}-index-full.png`, { fullPage: true });
        if (width !== 768) {
          await shot(page, `${width}-index-first-screen.png`, { fullPage: false });
          for (const slug of [longest, shortest]) {
            const el = await page.$(`#${slug}`);
            await el.screenshot({ path: path.join(out, `${width}-index-block-${slug}.png`) });
            console.log(`  ${width}-index-block-${slug}.png`);
          }
        }
        await context.close();
      }
      // every case page whole at 390 and 1440; the testimonial and the closing band close
      for (const width of [390, 1440]) {
        const context = await browser.newContext(viewport(width));
        for (const slug of slugs) {
          const { page } = await openPage(context, `${base}/${slug}/`, origin);
          await loadEverything(page);
          await shot(page, `${width}-case-${slug}-full.png`, { fullPage: true });
          if (slug === 'rimma' || slug === 'kateryna') {
            const area = await page.evaluate(() => {
              const a = document.querySelector('.testimonial').getBoundingClientRect();
              const b = document.querySelector('.closing').getBoundingClientRect();
              return { x: 0, y: Math.max(0, a.top + window.scrollY - 24), width: document.documentElement.clientWidth, height: b.bottom - a.top + 24 };
            });
            await shot(page, `${width}-case-${slug}-testimonial-closing.png`, { fullPage: true, clip: area });
          }
          await page.close();
        }
        await context.close();
      }
      for (const name of ['index', ...slugs]) {
        await copyFile(path.join(ASSETS, 'og', `${name}.png`), path.join(out, `og-${name}.png`));
        console.log(`  og-${name}.png`);
      }
    }
  } finally {
    await browser.close();
    if (server) server.server.close();
  }
  return results;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const value = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : '');
  const out = value('--out') || (await defaultOut());
  const done = await run({ out, live: value('--live'), shots: !args.includes('--skip-shots') });
  const failed = done.filter((r) => !r.ok);
  console.log(`\n${done.length - failed.length} of ${done.length} checks passed${failed.length ? `; failed:\n${failed.map((r) => `  ${r.what}`).join('\n')}` : ''}`);
  if (failed.length) process.exitCode = 1;
}
