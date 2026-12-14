// Screenshots and browser checks through Playwright (PROMPT 01, section 11, and PROMPT 02,
// section 9). Builds the site, serves dist/ at / and at /case-studies/ and checks on the way:
//   - no horizontal scroll at 360, 390, 768, 1024, 1280 and 1440 on the main page and every
//     case page (and on the main page between those widths: 600, 700, 900, 1100);
//   - not one request to another domain; Lora and Inter loaded from the site; every picture loaded;
//   - the site works the same from the root and from /case-studies/ (every file found);
//   - the five anchors of the row of faces lead to their cases, every Read the full case study
//     button to its page, All case studies and the cards of More case studies work;
//   - every page can be walked with the keyboard, the focus always seen;
//   - the text of the pages is at least 17 px on the phone; no tile of a mosaic sits on a text
//     or leaves its band;
//   - the five faces stand in one row; the gold ring of every portrait is whole and round; the
//     line of the path never runs through a text and the dots sit on it; a draft tag never
//     breaks the line of a step name; at 360 the call button stands beside Julia's name, on
//     one line; from 1000 px the heading of a chapter stays at the top while its chapter is
//     read and never leaves it;
//   - the closing band (PROMPT 03): no tile under 768 px; from 768 px a group of three columns
//     or more at each edge, at least 32 px from the widest text and from the button, every tile
//     whole; the footer line never starts or ends with its dot, its parts never broken; the
//     hyphenated words of the cards of More case studies stay inside their card;
//   - the weight of the first load of the main page at 390 (HTML, CSS, fonts, first-screen pictures);
//   - the 404 page at a deep address, with its styles.
// Then the screenshots. Options: --out <dir> (default: the "screenshots NN" folder with the
// highest number beside the repository), --set pages (default: the pages, blocks and link cards
// of PROMPT 02, section 12) or --set details (the closing band, the footer and the cards of
// PROMPT 03, section 6), --live <url> (only the two screenshots of the live site and the checks
// of its pages), --skip-shots (checks only).

import { mkdir, copyFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { ROOT, loadContent, ordered, titleParts } from '../src/content.mjs';
import { build, ASSETS } from '../src/build.mjs';
import { startServer, PREVIEW_BASE } from './serve.mjs';

const WIDTHS = [360, 390, 768, 1024, 1280, 1440];
const BETWEEN = [600, 700, 900, 1100];
const STICKY_WIDTHS = [1000, 1024, 1280, 1440];
const CLOSING_NONE = [360, 390, 599, 600, 767];
const CLOSING_GROUP = [768, 900, 1024, 1100, 1279, 1280, 1440];
const FOOTER_WIDTHS = [320, 360, 390, 414, 480, 600, 1440];
const viewport = (width) => ({ viewport: { width, height: width < 700 ? 844 : 900 }, deviceScaleFactor: width < 1024 ? 2 : 1, isMobile: width < 700, hasTouch: width < 700 });
const results = [];
const check = (ok, what) => {
  results.push({ ok, what });
  if (!ok) console.log(`  FAIL ${what}`);
  return ok;
};

async function defaultOut() {
  const parent = path.resolve(ROOT, '..');
  const rounds = (await readdir(parent)).map((entry) => ({ entry, n: Number((entry.match(/^screenshots (\d+)\b/) || [])[1]) })).filter((r) => r.n);
  const last = rounds.sort((a, b) => b.n - a.n)[0];
  return path.join(parent, last ? last.entry : 'screenshots');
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

// Facts of a loaded page: overflow, fonts, pictures, text sizes, tiles, the faces, the gold
// rings, the path, the step names with their tags, the top bar.
function facts(page) {
  return page.evaluate(() => {
    const loaded = (family, style = 'normal') => [...document.fonts].some((f) => f.family.replace(/"/g, '') === family && f.style === style && f.status === 'loaded');
    const imgs = [...document.images];
    const box = (node) => node.getBoundingClientRect();
    const intersects = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
    const clientWidth = document.documentElement.clientWidth;
    // the lines of text themselves (not the boxes of their blocks)
    const textRects = (root, keep = () => true) => {
      const out = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (!node.textContent.trim() || node.parentElement.closest('svg, .sr-only') || !keep(node)) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        out.push(...[...range.getClientRects()].filter((b) => b.width && b.height));
      }
      return out;
    };
    const texts = textRects(document.querySelector('main'));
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
    const sizes = [...document.querySelectorAll('.prose p, .prose li, .path__step p, .voice__text p, .testimonial p')].map((n) => parseFloat(getComputedStyle(n).fontSize));
    const faces = [...document.querySelectorAll('.face')];
    const names = [...document.querySelectorAll('.face__name')].map(box);
    // the portraits in the gold ring: round, whole, the photo in the middle of its ring
    const rings = [...document.querySelectorAll('.medallion')].map((ring) => {
      const r = box(ring);
      const img = ring.querySelector('img');
      const i = box(img);
      const style = getComputedStyle(ring);
      return {
        round: Math.abs(r.width - r.height) <= 0.5 && Math.abs(i.width - i.height) <= 0.5 && style.borderTopLeftRadius === '50%' && getComputedStyle(img).borderTopLeftRadius === '50%',
        whole: r.left >= -0.5 && r.right <= clientWidth + 0.5,
        centred: Math.abs((i.left - r.left) - (r.right - i.right)) <= 0.6 && Math.abs((i.top - r.top) - (r.bottom - i.bottom)) <= 0.6,
        gold: style.borderTopWidth === '1px' && style.borderTopStyle === 'solid' && style.borderTopColor === 'rgb(184, 155, 94)',
        size: Math.round(i.width),
      };
    });
    // the path: the gold line (the ::before of the list) and the dots on it; no text on the line
    const paths = [...document.querySelectorAll('ol.path')].map((ol) => {
      const o = box(ol);
      const cs = getComputedStyle(ol, '::before');
      const vertical = cs.width === '1px';
      const line = vertical
        ? { left: o.left + parseFloat(cs.left), right: o.left + parseFloat(cs.left) + 1, top: o.top + parseFloat(cs.top), bottom: o.bottom - parseFloat(cs.bottom) }
        : { left: o.left + parseFloat(cs.left), right: o.right - parseFloat(cs.right), top: o.top + parseFloat(cs.top), bottom: o.top + parseFloat(cs.top) + 1 };
      const middle = vertical ? (line.left + line.right) / 2 : (line.top + line.bottom) / 2;
      const dots = [...ol.querySelectorAll('.path__dot')].map(box);
      const onLine = dots.length === 3 && dots.every((d) => Math.abs((vertical ? (d.left + d.right) / 2 : (d.top + d.bottom) / 2) - middle) <= 1);
      const words = [...textRects(ol, (node) => !node.parentElement.closest('.path__dot')), ...[...ol.querySelectorAll('.tag')].map(box)];
      return { vertical, onLine, crossed: words.some((t) => intersects(t, line)), spans: vertical ? line.bottom - line.top : line.right - line.left };
    });
    // the name of a step and its draft tag on one line
    const steps = [...document.querySelectorAll('.path__title')].map((h) => {
      const hb = box(h);
      const tag = h.querySelector('.tag');
      return hb.height <= parseFloat(getComputedStyle(h).lineHeight) * 1.5 && (!tag || (box(tag).top >= hb.top - 1 && box(tag).bottom <= hb.bottom + 1));
    });
    // the cards of More case studies: a hyphenated word kept on one line stays inside its card
    const cardWords = [...document.querySelectorAll('.more-card__title .nowrap')].map((span) => span.getBoundingClientRect().right <= span.closest('.more-card__text').getBoundingClientRect().right + 0.5);
    // the top bar: Julia's name and the call button in one row, apart, the button on one line
    const brand = document.querySelector('.topbar .brand');
    const call = document.querySelector('.topbar .btn');
    let topbar = null;
    if (brand && call) {
      const b = box(brand);
      const c = box(call);
      const range = document.createRange();
      range.selectNodeContents(call.firstChild);
      topbar = { shown: c.width > 0 && c.height > 0, oneRow: Math.abs((b.top + b.bottom) / 2 - (c.top + c.bottom) / 2) <= 2, apart: c.left >= b.right + 8, oneLine: range.getClientRects().length === 1, inside: c.right <= clientWidth + 0.5, height: Math.round(c.height) };
    }
    return {
      faceRows: new Set(faces.map((f) => Math.round(box(f).top))).size,
      faceCount: faces.length,
      namesOverlap: names.some((b, i) => i > 0 && names[i - 1].top === b.top && b.left < names[i - 1].right),
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth,
      fonts: { lora: loaded('Lora'), inter: loaded('Inter'), loraItalic: loaded('Lora', 'italic') },
      brokenImages: imgs.filter((img) => !img.complete || img.naturalWidth === 0).map((img) => img.currentSrc || img.src),
      minText: sizes.length ? Math.min(...sizes) : null,
      tileProblems: [...new Set(tileProblems)],
      rings,
      paths,
      steps,
      topbar,
      cardWords,
    };
  });
}

// The closing band: the groups of tiles shown at each edge, their columns, their distance
// to the widest text of the band (its box at 19em) and to the button, and whether every tile
// lies whole inside the band and the window.
function closingTiles(page) {
  return page.evaluate(() => {
    const band = document.querySelector('.closing');
    const b = band.getBoundingClientRect();
    const text = document.querySelector('.closing__text').getBoundingClientRect();
    const button = document.querySelector('.closing__cta .btn').getBoundingClientRect();
    const clientWidth = document.documentElement.clientWidth;
    return [...band.querySelectorAll('svg.mosaic')].filter((svg) => svg.getBoundingClientRect().width > 0).map((svg) => {
      const rects = [...svg.querySelectorAll('rect')].map((rect) => rect.getBoundingClientRect());
      const left = svg.classList.contains('mosaic--left');
      const inner = left ? Math.max(...rects.map((r) => r.right)) : Math.min(...rects.map((r) => r.left));
      return {
        side: left ? 'left' : 'right',
        tiles: rects.length,
        columns: new Set(rects.map((r) => Math.round(r.left))).size,
        gapText: Math.round(left ? text.left - inner : inner - text.right),
        gapButton: Math.round(left ? button.left - inner : inner - button.right),
        whole: rects.every((r) => r.left >= Math.max(b.left, 0) - 0.5 && r.right <= Math.min(b.right, clientWidth) + 0.5 && r.top >= b.top - 0.5 && r.bottom <= b.bottom + 0.5),
      };
    });
  });
}

// The footer line as the eye sees it: the visible lines of its text, character by character
// (the separator that the clip of .legal hides is not seen), its parts without their
// separators, and the height of the footer.
function footerLines(page) {
  return page.evaluate(() => {
    const legal = document.querySelector('.footer .legal') || document.querySelector('.footer p');
    const clip = legal.getBoundingClientRect();
    const lines = new Map();
    const walker = document.createTreeWalker(legal, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      for (let i = 0; i < node.length; i += 1) {
        const range = document.createRange();
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const r = range.getBoundingClientRect();
        if (!r.width || !r.height || r.top < clip.top - 0.5 || r.bottom > clip.bottom + 0.5 || r.left < clip.left - 0.5 || r.right > clip.right + 0.5) continue;
        const key = Math.round(r.top);
        lines.set(key, (lines.get(key) || '') + node.data[i]);
      }
    }
    const parts = [...document.querySelectorAll('.footer .legal__part')].map((part) => [...part.childNodes].filter((node) => !(node.nodeType === 1 && node.classList.contains('legal__dot'))).map((node) => node.textContent).join('').trim());
    return { lines: [...lines.values()].map((text) => text.trim()), parts, height: Math.round(document.querySelector('.footer').getBoundingClientRect().height) };
  });
}

// From 1000 px: scrolls through a case page and watches the heading of every chapter. It must
// never leave its chapter (so it never covers the text of the next one), and while its chapter
// fills the top of the window it stays at its place at the top.
function stickyChapters(page) {
  return page.evaluate(async () => {
    const chapters = [...document.querySelectorAll('.chapter')];
    const problems = [];
    let stuck = 0;
    const height = document.documentElement.scrollHeight;
    for (let y = 0; y < height; y += 120) {
      window.scrollTo({ top: y, behavior: 'instant' });
      await new Promise((resolve) => requestAnimationFrame(() => resolve()));
      for (const chapter of chapters) {
        const title = chapter.querySelector('.chapter__title');
        if (!title) continue;
        const c = chapter.getBoundingClientRect();
        const t = title.getBoundingClientRect();
        const name = title.textContent.trim();
        if (t.top < c.top - 0.5 || t.bottom > c.bottom + 0.5) problems.push(`"${name}" leaves its chapter`);
        // the heading sticks once its own place (the top of the chapter and its padding) has
        // gone above the window top, and as long as the chapter still has room under it
        const top = parseFloat(getComputedStyle(title).top);
        const pad = getComputedStyle(chapter);
        const own = c.top + parseFloat(pad.paddingTop);
        const room = c.bottom - parseFloat(pad.paddingBottom) - t.height;
        if (Number.isFinite(top) && own < top - 1 && room > top + 1) {
          if (Math.abs(t.top - top) > 1) problems.push(`"${name}" does not stay at the top (${Math.round(t.top)} px)`);
          else stuck += 1;
        }
      }
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
    return { problems: [...new Set(problems)], stuck };
  });
}

async function openPage(context, url, origin) {
  const page = await context.newPage();
  const outside = [];
  const failed = [];
  const errors = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('request', (request) => { if (!request.url().startsWith(origin) && !request.url().startsWith('data:')) outside.push(request.url()); });
  page.on('response', (response) => { if (response.status() >= 400 && !response.url().endsWith('/nope/deeper/')) failed.push(`${response.status()} ${response.url()}`); });
  const response = await page.goto(url, { waitUntil: 'load' });
  return { page, outside, failed, errors, status: response.status() };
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

// A screenshot of one element of the page.
async function shotOf(page, selector, out, name) {
  const el = await page.$(selector);
  await el.screenshot({ path: path.join(out, name) });
  console.log(`  ${name}`);
}

export async function run({ out, live = '', shots = true, set = 'pages' }) {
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

    // every page at every width: overflow, requests, fonts, pictures, text size, tiles, faces,
    // rings, the path, the step names, the top bar
    for (const width of WIDTHS) {
      const context = await browser.newContext(viewport(width));
      for (const name of ['', ...slugs]) {
        const label = `${width} ${name || 'index'}`;
        const { page, outside, failed, errors } = await openPage(context, `${base}/${name ? `${name}/` : ''}`, origin);
        await loadEverything(page);
        const f = await facts(page);
        check(f.scrollWidth <= f.clientWidth, `${label}: no horizontal scroll (${f.scrollWidth} / ${f.clientWidth})`);
        check(errors.length === 0, `${label}: no error in the console${errors.length ? `: ${errors.join('; ')}` : ''}`);
        check(outside.length === 0, `${label}: no request to another domain${outside.length ? `: ${outside.join(', ')}` : ''}`);
        check(failed.length === 0, `${label}: every file found${failed.length ? `: ${failed.join(', ')}` : ''}`);
        check(f.fonts.lora && f.fonts.inter, `${label}: Lora and Inter loaded from the site`);
        check(f.brokenImages.length === 0, `${label}: every picture loaded${f.brokenImages.length ? `: ${f.brokenImages.join(', ')}` : ''}`);
        if (width <= 390 && f.minText !== null) check(f.minText >= 17, `${label}: text at least 17 px on the phone (smallest ${f.minText})`);
        check(f.tileProblems.length === 0, `${label}: tiles stay off the text and inside their band${f.tileProblems.length ? `: ${f.tileProblems.join(', ')}` : ''}`);
        if (!name && f.faceCount <= 5) check(f.faceRows === 1 && !f.namesOverlap, `${label}: the ${f.faceCount} faces stand in one row, names apart`);
        const expected = name ? (width >= 900 ? 240 : width >= 600 ? 160 : 120) : (width >= 1024 ? 208 : width >= 600 ? 160 : 120);
        const ringsOk = f.rings.length === (name ? 1 : cases.length) && f.rings.every((r) => r.round && r.whole && r.centred && r.gold && r.size === expected);
        check(ringsOk, `${label}: the gold rings of the portraits are whole and round, ${expected} px (${f.rings.map((r) => `${r.size}${r.round && r.whole && r.centred && r.gold ? '' : ' bad'}`).join(', ')})`);
        if (!name) {
          const pathsOk = f.paths.length === cases.length && f.paths.every((p) => p.onLine && !p.crossed && p.spans > 100 && p.vertical === width < 1024);
          check(pathsOk, `${label}: the dots sit on the gold line of each path and the line runs through no text (${width < 1024 ? 'down the left' : 'across'})`);
          check(f.steps.length === 3 * cases.length && f.steps.every(Boolean), `${label}: every step name stands on one line with its draft tag`);
        }
        if (name) check(f.cardWords.length > 0 && f.cardWords.every(Boolean), `${label}: the hyphenated words of the More case studies cards stay inside their card (${f.cardWords.length})`);
        const t = f.topbar;
        check(t && t.shown && t.oneRow && t.apart && t.oneLine && t.inside, `${label}: the call button stands in the top bar beside Julia's name, on one line (${t ? `${t.height} px high` : 'missing'})`);
        await page.close();
      }
      await context.close();
    }

    // the main page between the widths above: no scroll, no tile on a text
    for (const width of BETWEEN) {
      const context = await browser.newContext(viewport(width));
      const { page } = await openPage(context, `${base}/`, origin);
      await loadEverything(page);
      const f = await facts(page);
      const ok = f.scrollWidth <= f.clientWidth && f.tileProblems.length === 0 && f.paths.every((p) => p.onLine && !p.crossed) && f.steps.every(Boolean) && f.faceRows === 1;
      check(ok, `${width} index: no scroll, tiles off the text, the faces in one row, the path and the step names in order${f.tileProblems.length ? `: ${f.tileProblems.join(', ')}` : ''}`);
      await context.close();
    }

    // the headings of the chapters from 1000 px
    for (const width of STICKY_WIDTHS) {
      const context = await browser.newContext({ ...viewport(width), reducedMotion: 'reduce' });
      for (const slug of slugs) {
        const { page } = await openPage(context, `${base}/${slug}/`, origin);
        await page.evaluate(() => document.fonts.ready);
        const s = await stickyChapters(page);
        check(s.problems.length === 0 && s.stuck > 0, `${width} ${slug}: the chapter headings stay at the top while their chapter is read and never leave it (${s.stuck} positions held)${s.problems.length ? `: ${s.problems.join(', ')}` : ''}`);
        await page.close();
      }
      await context.close();
    }

    // the closing band (PROMPT 03, 1): on the main page (navy) and on a case page (aubergine)
    for (const width of [...CLOSING_NONE, ...CLOSING_GROUP]) {
      const context = await browser.newContext(viewport(width));
      for (const name of ['', slugs[0]]) {
        const { page } = await openPage(context, `${base}/${name ? `${name}/` : ''}`, origin);
        await page.evaluate(() => document.fonts.ready);
        const groups = await closingTiles(page);
        const label = `${width} ${name || 'index'} closing band`;
        if (CLOSING_NONE.includes(width)) check(groups.length === 0, `${label}: no tile`);
        else check(groups.length === 2 && groups.every((g) => g.columns >= 3 && g.gapText >= 32 && g.gapButton >= 32 && g.whole), `${label}: a group at each edge, three columns or more, 32 px or more from the text and the button, every tile whole (${groups.map((g) => `${g.side} ${g.columns} columns, ${g.gapText} px to the text, ${g.gapButton} px to the button${g.whole ? '' : ', a tile cut'}`).join('; ')})`);
        await page.close();
      }
      await context.close();
    }

    // the footer line (PROMPT 03, 2, and its addendum): the parts in order, wrapped only
    // between them; never a dot at the start or the end of a line; 93 px high at 1440 as before
    for (const width of FOOTER_WIDTHS) {
      const context = await browser.newContext(viewport(width));
      for (const name of ['', slugs[0]]) {
        const { page } = await openPage(context, `${base}/${name ? `${name}/` : ''}`, origin);
        await page.evaluate(() => document.fonts.ready);
        const f = await footerLines(page);
        const dot = String.fromCharCode(0xb7);
        const noDotAtEdges = f.lines.every((text) => !text.startsWith(dot) && !text.endsWith(dot));
        const pieces = f.lines.flatMap((text) => text.split(dot).map((piece) => piece.trim()));
        const whole = JSON.stringify(pieces) === JSON.stringify(f.parts);
        const scroll = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
        const height = width === 1440 ? f.height === 93 : true;
        check(noDotAtEdges && whole && !scroll && height, `${width} ${name || 'index'} footer: ${f.lines.length} line(s), no dot at a line edge, no part broken, no scroll${width === 1440 ? `, ${f.height} px high` : ''} (${f.lines.join(' / ')})`);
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
        const h1 = (await page.textContent('h1')).replace(/\s+/g, ' ').trim();
        check(h1 === titleParts(entry.title).full, `Read the full case study of ${entry.name} opens her page`);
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

    // the keyboard on every page
    for (const width of [390, 1440]) {
      const context = await browser.newContext({ ...viewport(width), reducedMotion: 'reduce' });
      for (const name of ['', ...slugs]) {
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
      if (set === 'pages') await shot(page, '1440-404.png', { fullPage: true });
      await context.close();
    }

    if (shots && set === 'details') {
      // PROMPT 03 (section 6 and its addendum): the closing band of the main page at 390, 768,
      // 1024, 1280 and 1440 and of a case page at 390 and 1024; the footer at 320, 360, 390 and
      // 1440; the cards of More case studies at 1440
      const jobs = [
        ...[390, 768, 1024, 1280, 1440].map((width) => ({ width, name: '', selector: '.closing', file: `${width}-index-closing.png` })),
        ...[390, 1024].map((width) => ({ width, name: slugs[0], selector: '.closing', file: `${width}-case-closing.png` })),
        ...[320, 360, 390, 1440].map((width) => ({ width, name: '', selector: '.footer', file: `${width}-footer.png` })),
        { width: 1440, name: slugs[1], selector: '.more', file: '1440-more-cards.png' },
      ];
      for (const job of jobs) {
        const context = await browser.newContext(viewport(job.width));
        const { page } = await openPage(context, `${base}/${job.name ? `${job.name}/` : ''}`, origin);
        await loadEverything(page);
        await shotOf(page, job.selector, out, job.file);
        await context.close();
      }
    }

    if (shots && set === 'pages') {
      // the main page: whole at 390, 768, 1440; the first screen at 390 and 1440; every case
      // block at 1440; Rimma and Angela at 390 (four quotes and a long title; a short title and
      // a large line that is a whole paragraph); Rimma at 1024 and Kateryna at 768, as in the
      // sketch
      const blocks = { 390: ['rimma', 'angela'], 768: ['kateryna'], 1024: ['rimma'], 1440: slugs };
      for (const width of [390, 768, 1024, 1440]) {
        const context = await browser.newContext(viewport(width));
        const { page } = await openPage(context, `${base}/`, origin);
        await loadEverything(page);
        if (width !== 1024) await shot(page, `${width}-index-full.png`, { fullPage: true });
        if (width === 390 || width === 1440) await shot(page, `${width}-index-first-screen.png`, { fullPage: false });
        for (const slug of blocks[width]) await shotOf(page, `#${slug}`, out, `${width}-index-block-${slug}.png`);
        await context.close();
      }
      // every case page whole at 390 and 1440; the first screen and the testimonial of
      // Kateryna (as in the sketch) and Rimma's eight quotes
      for (const width of [390, 1440]) {
        const context = await browser.newContext(viewport(width));
        for (const slug of slugs) {
          const { page } = await openPage(context, `${base}/${slug}/`, origin);
          await loadEverything(page);
          await shot(page, `${width}-case-${slug}-full.png`, { fullPage: true });
          if (slug === 'kateryna') await shot(page, `${width}-case-kateryna-first-screen.png`, { fullPage: false });
          if (slug === 'kateryna' || slug === 'rimma') await shotOf(page, '.chapter--voice', out, `${width}-case-${slug}-testimonial.png`);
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
  const done = await run({ out, live: value('--live'), shots: !args.includes('--skip-shots'), set: value('--set') || 'pages' });
  const failed = done.filter((r) => !r.ok);
  console.log(`\n${done.length - failed.length} of ${done.length} checks passed${failed.length ? `; failed:\n${failed.map((r) => `  ${r.what}`).join('\n')}` : ''}`);
  if (failed.length) process.exitCode = 1;
}
