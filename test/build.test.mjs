import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { ROOT, loadContent, ordered } from '../src/content.mjs';
import { fontFaceCss, FONTS, FONT_LICENCES, ASSETS, readToken, cnameFor } from '../src/build.mjs';
import { sitePath } from '../src/render/notfound.mjs';
import { buildInto, listFiles, tags, addresses, decode, headingLevels } from './helpers.mjs';

let built;
let content;
const SLUGS = ['rimma', 'kateryna', 'anna', 'angela', 'dorottya'];
const SITE = 'https://case-studies.juliakrylova.com';
// the address the site had before its own domain: a subfolder of a github.io project site
const SUBFOLDER_SITE = 'https://juliak2406.github.io/case-studies';

before(async () => {
  built = await buildInto();
  content = await loadContent();
});
after(() => built.cleanup());

const pageNames = () => Object.keys(built.pages);
const casePages = () => SLUGS.map((slug) => `${slug}/index.html`);
const exists = async (file) => Boolean(await stat(file).catch(() => null));

test('dist holds the main page, five case pages, 404.html, robots.txt, CNAME, the styles, the fonts with their licences, the icon, six link cards and the portraits', async () => {
  const files = await listFiles(built.dir);
  for (const name of ['index.html', ...casePages(), '404.html', 'robots.txt', 'CNAME', 'styles.css', 'favicon.svg']) assert.ok(files.includes(name), name);
  for (const font of FONTS) assert.ok(files.includes(`fonts/${font.file}`), font.file);
  for (const name of FONT_LICENCES) assert.ok(files.includes(`fonts/${name}`), name);
  for (const name of ['index', ...SLUGS]) assert.ok(files.includes(`og/${name}.png`), `og/${name}.png`);
  assert.equal(files.filter((name) => name.startsWith('img/')).length, 5 * 4 * 2 * 2, 'four places, 1x and 2x, webp and jpg per portrait');
  assert.ok(!files.some((name) => /\.(pdf|docx|avif)$/i.test(name)), 'no source document and no original photo is served');
  assert.ok(files.includes('sitemap.xml'), 'the sitemap: the site is open for search engines since 14 December 2026');
});

test('fonts: @font-face from the site itself, Inter and Lora with their real italics, latin only; the files are woff2 and the licences are OFL', async () => {
  const css = fontFaceCss();
  for (const [family, style] of [['Inter', 'normal'], ['Inter', 'italic'], ['Lora', 'normal'], ['Lora', 'italic']]) {
    assert.ok(new RegExp(`font-family: '${family}';\\s*font-style: ${style};`).test(css), `${family} ${style}`);
  }
  assert.ok(!/https?:/.test(css), 'no remote font');
  assert.ok(css.includes('font-display: swap'));
  for (const font of FONTS) assert.equal((await readFile(path.join(ASSETS, 'fonts', font.file))).slice(0, 4).toString(), 'wOF2', font.file);
  for (const name of FONT_LICENCES) assert.ok((await readFile(path.join(ASSETS, 'fonts', name), 'utf8')).includes('SIL Open Font License, Version 1.1'), name);
  for (const name of ['index.html', ...casePages()]) {
    const preloads = tags(built.pages[name], 'link').filter((l) => l.attrs.rel === 'preload');
    assert.equal(preloads.length, 2, `${name}: two fonts preloaded`);
  }
});

test('the link cards are 1200 x 630 PNG files', async () => {
  for (const name of ['index', ...SLUGS]) {
    const png = await readFile(path.join(ASSETS, 'og', `${name}.png`));
    assert.equal(png.slice(1, 4).toString(), 'PNG');
    assert.equal(png.readUInt32BE(16), 1200, name);
    assert.equal(png.readUInt32BE(20), 630, name);
  }
});

test('the main page shows the cases in Julia\'s order, in the row of faces and in the blocks', () => {
  const html = built.pages['index.html'];
  const articles = [...html.matchAll(/<article class="case[^"]*" id="([a-z0-9-]+)"/g)].map((m) => m[1]);
  assert.deepEqual(articles, SLUGS);
  const faces = [...html.matchAll(/<a class="face" href="#([a-z0-9-]+)"/g)].map((m) => m[1]);
  assert.deepEqual(faces, SLUGS);
  const buttons = [...html.matchAll(/<a class="btn btn--secondary" href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(buttons, SLUGS.map((slug) => `${slug}/`));
});

test('every page carries the labels of PROMPT 01 (section 7) and nothing else of its own', () => {
  const home = built.pages['index.html'];
  for (const text of ['Client Case Studies', 'Mosaic of Life Mentorship', 'Case study', 'The Challenge', 'The Transformation', 'The Result', 'Read the full case study', 'Rimma says', 'Kateryna says', 'Skip to content', 'Book a call', 'juliakrylova.com']) {
    assert.ok(decode(home).includes(text), text);
  }
  // the legal line of the footer: its parts are spans, the text of the page reads it whole
  assert.ok(decode(home.replace(/<[^>]+>/g, '')).includes('Mastermind Global B.V. \u00B7 KVK 88166473 \u00B7 Amsterdam'), 'the legal line');
  assert.ok(!home.includes('says:'), 'the label "{name} says" has no colon since PROMPT 02 (it stands on a line of its own)');
  for (const name of casePages()) {
    const html = decode(built.pages[name].replace(/<span class="nowrap">([^<]*)<\/span>/g, '$1'));
    for (const text of ['All case studies', 'Case study', 'More case studies', 'Strategic mentoring for high-achieving women leaders who want more influence, visibility, and sustainable growth', 'Mosaic of Life Method\u2122']) assert.ok(html.includes(text), `${name}: ${text}`);
  }
  assert.ok(decode(built.pages['404.html']).includes('Page not found'));
});

test('no long dash in the pages, the README, the content, the code, the tests and the workflow; no U+2011, U+200B or Cyrillic in the pages', async () => {
  const dash = /[\u2013\u2014]/;
  for (const [name, html] of Object.entries(built.pages)) {
    assert.ok(!dash.test(html), `${name}: long dash`);
    assert.ok(!/[\u2011\u200B]/.test(html), `${name}: U+2011 or U+200B`);
    assert.ok(!/[\u0400-\u04FF]/.test(html), `${name}: Cyrillic`);
  }
  const own = (await listFiles(ROOT)).filter((file) => !/^(node_modules|dist|\.git)\//.test(file) && !/^assets\/fonts\/OFL-/.test(file) && /\.(mjs|js|css|md|yaml|yml|json|html|txt|svg)$/.test(file));
  assert.ok(own.includes('README.md') && own.includes('.github/workflows/deploy.yml'), 'README and workflow are checked');
  for (const file of own) assert.ok(!dash.test(await readFile(path.join(ROOT, file), 'utf8')), `${file}: long dash`);
  for (const file of own) assert.ok(!dash.test(file), `${file}: long dash in the file name`);
});

test('no address starts with / (only the 404 page may), none leads to Google Docs or Gamma', () => {
  for (const [name, html] of Object.entries(built.pages)) {
    for (const { value } of addresses(html)) {
      if (name !== '404.html') assert.ok(!/^\/(?!\/)/.test(value), `${name}: ${value}`);
      assert.ok(!/docs\.google\.com|gamma\.app|gamma\.site/.test(value), `${name}: ${value}`);
    }
  }
});

// Resolves an address of a page to a file of dist/, as a browser would at the site's own path
// (the root of case-studies.juliakrylova.com now; a subfolder works the same, see serve.mjs).
function resolveLocal(page, value) {
  const root = sitePath(content.site.site_url);
  const base = new URL(`https://example.test${root}${page}`);
  const url = new URL(value, base);
  if (url.host !== 'example.test') return null;
  let rel = decodeURIComponent(url.pathname);
  if (!rel.startsWith(root)) return { rel: `outside the site: ${rel}`, hash: '' };
  rel = rel.slice(root.length);
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  return { rel, hash: url.hash.slice(1) };
}

test('every internal link and every file path leads to an existing file of dist, and every anchor to its block', async () => {
  for (const [name, html] of Object.entries(built.pages)) {
    for (const { value } of addresses(html)) {
      const local = resolveLocal(name, value);
      if (!local) continue;
      assert.ok(await exists(path.join(built.dir, local.rel)), `${name}: ${value} -> ${local.rel}`);
      if (local.hash) {
        const target = local.rel === name ? html : built.pages[local.rel];
        assert.ok(target.includes(`id="${local.hash}"`), `${name}: #${local.hash}`);
      }
    }
  }
  const css = await readFile(path.join(built.dir, 'styles.css'), 'utf8');
  for (const m of css.matchAll(/url\(([^)]+)\)/g)) assert.ok(await exists(path.join(built.dir, m[1])), `styles.css: ${m[1]}`);
});

test('nothing is loaded from another domain; outside links go only to the main site, Calendly and the five profiles', async () => {
  const allowed = [content.site.links.main_site, ...content.cases.map((entry) => entry.profile.url)];
  for (const [name, html] of Object.entries(built.pages)) {
    for (const t of [...tags(html, 'img'), ...tags(html, 'source'), ...tags(html, 'script')]) {
      for (const key of ['src', 'srcset']) if (t.attrs[key]) assert.ok(!/https?:|\/\//.test(t.attrs[key]), `${name}: ${t.raw}`);
    }
    for (const link of tags(html, 'link')) {
      if (link.attrs.rel === 'canonical') {
        assert.ok(link.attrs.href.startsWith(`${SITE}/`), `${name}: canonical ${link.attrs.href}`);
        continue;
      }
      assert.ok(!/^https?:|^\/\//.test(link.attrs.href), `${name}: ${link.raw}`);
    }
    for (const a of tags(html, 'a')) {
      const href = decode(a.attrs.href || '');
      if (!/^https?:/.test(href)) continue;
      const ok = allowed.includes(href) || href.startsWith(`${content.site.links.calendly}?`);
      assert.ok(ok, `${name}: outside link ${href}`);
    }
    assert.ok(!html.includes('<script'), `${name}: no script`);
  }
  const css = await readFile(path.join(built.dir, 'styles.css'), 'utf8');
  assert.ok(!/https?:\/\/|\/\/fonts/.test(css), 'no outside address in the styles');
});

test('the call buttons go to Calendly with the tags of the page and the place', () => {
  const places = { 'index.html': 'index', ...Object.fromEntries(SLUGS.map((slug) => [`${slug}/index.html`, slug])) };
  for (const [name, page] of Object.entries(places)) {
    const calls = tags(built.pages[name], 'a').map((a) => decode(a.attrs.href || '')).filter((href) => href.includes('calendly.com'));
    assert.deepEqual(calls.map((href) => new URL(href).searchParams.get('utm_content')), [`${page}-topbar`, `${page}-closing`], name);
    for (const href of calls) {
      const url = new URL(href);
      assert.equal(url.origin + url.pathname, 'https://calendly.com/juliakrylova/30min');
      assert.equal(url.searchParams.get('utm_source'), 'case-studies');
      assert.equal(url.searchParams.get('utm_medium'), 'page');
    }
  }
});

test('every picture has alt, width and height; portraits below the first screen load lazily', () => {
  for (const [name, html] of Object.entries(built.pages)) {
    for (const img of tags(html, 'img')) {
      for (const key of ['alt', 'width', 'height']) assert.ok(key in img.attrs, `${name}: ${key} in ${img.raw}`);
      assert.match(img.attrs.width, /^\d+$/);
    }
  }
  const home = built.pages['index.html'];
  const blockImgs = tags(home, 'img').filter((img) => img.attrs.src.includes('-block-'));
  assert.equal(blockImgs.length, 5);
  assert.ok(blockImgs.slice(1).every((img) => img.attrs.loading === 'lazy'), 'the blocks after the first load lazily');
  assert.ok(tags(home, 'img').filter((img) => img.attrs.src.includes('-block-'))[0].attrs.alt === 'Portrait of Rimma Dzhusupova');
});

test('one h1 per page and heading levels without a gap', () => {
  for (const [name, html] of Object.entries(built.pages)) {
    const levels = headingLevels(html);
    assert.equal(levels.filter((level) => level === 1).length, 1, `${name}: one h1`);
    assert.equal(levels[0], 1, `${name}: the h1 comes first`);
    for (let i = 1; i < levels.length; i += 1) assert.ok(levels[i] <= levels[i - 1] + 1, `${name}: h${levels[i - 1]} then h${levels[i]}`);
  }
});

test('links that open a new tab carry rel="noopener noreferrer" and say so to screen readers', () => {
  for (const [name, html] of Object.entries(built.pages)) {
    for (const a of tags(html, 'a').filter((t) => t.attrs.target === '_blank')) {
      assert.equal(a.attrs.rel, 'noopener noreferrer', `${name}: ${a.raw}`);
      const end = html.indexOf('</a>', a.index);
      assert.ok(html.slice(a.index, end).includes('opens in a new tab'), `${name}: ${a.raw}`);
    }
  }
});

test('each Read the full case study button names the client for screen readers', () => {
  const home = built.pages['index.html'];
  for (const entry of content.cases) assert.ok(decode(home).includes(`Read the full case study<span class="sr-only">: ${entry.name} ${entry.surname}</span>`), entry.name);
});

test('every page has its own title and description; the head carries canonical, Open Graph, twitter card, theme colour and icon', async () => {
  const titles = new Set();
  const descriptions = new Set();
  const tokens = await readFile(path.join(ROOT, 'src', 'styles', 'tokens.css'), 'utf8');
  for (const [name, html] of Object.entries(built.pages)) {
    const title = html.match(/<title>([^<]*)<\/title>/)[1];
    const description = html.match(/<meta name="description" content="([^"]*)">/)[1];
    assert.ok(title.trim() && description.trim(), name);
    titles.add(title);
    descriptions.add(description);
    assert.ok(html.includes(`<meta name="theme-color" content="${readToken(tokens, '--porcelain')}">`), `${name}: theme colour`);
    assert.ok(/<link rel="icon" type="image\/svg\+xml" href="[^"]*favicon\.svg">/.test(html), `${name}: icon`);
    assert.ok(html.includes('<html lang="en">'), `${name}: lang`);
  }
  assert.equal(titles.size, pageNames().length, 'titles differ');
  assert.equal(descriptions.size, pageNames().length, 'descriptions differ');
  assert.equal(built.pages['index.html'].match(/<title>([^<]*)<\/title>/)[1], 'Client Case Studies: Mosaic of Life Mentorship | Julia Krylova');
  assert.equal(built.pages['angela/index.html'].match(/<title>([^<]*)<\/title>/)[1], 'Angela Weigend: From credible to senior: executive presence shift | Julia Krylova');
  assert.equal(decode(built.pages['404.html'].match(/<title>([^<]*)<\/title>/)[1]), 'Page not found | Julia Krylova');
  for (const [name, slug] of [['index.html', ''], ...SLUGS.map((s) => [`${s}/index.html`, `${s}/`])]) {
    const html = built.pages[name];
    assert.ok(html.includes(`<link rel="canonical" href="${SITE}/${slug}">`), `${name}: canonical`);
    assert.ok(html.includes(`<meta property="og:url" content="${SITE}/${slug}">`), `${name}: og:url`);
    assert.ok(html.includes(`<meta property="og:image" content="${SITE}/og/${slug ? slug.slice(0, -1) : 'index'}.png">`), `${name}: og:image`);
    for (const key of ['og:title', 'og:description', 'og:type']) assert.ok(html.includes(`property="${key}"`), `${name}: ${key}`);
    assert.ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), `${name}: twitter card`);
  }
});

test('the site is open for search engines (PROMPT 06, stage B): no noindex on the six pages, the 404 page stays closed, robots.txt allows and names the sitemap, the sitemap lists the six addresses, no draft tag', async () => {
  assert.equal(content.site.published, true);
  for (const [name, html] of Object.entries(built.pages)) {
    if (name === '404.html') assert.ok(html.includes('<meta name="robots" content="noindex">'), '404: never indexed');
    else assert.ok(!html.includes('noindex'), `${name}: open for search engines`);
    assert.ok(!html.includes('tag--draft'), `${name}: no draft tag`);
  }
  assert.equal(await readFile(path.join(built.dir, 'robots.txt'), 'utf8'), `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`);
  const sitemap = await readFile(path.join(built.dir, 'sitemap.xml'), 'utf8');
  assert.deepEqual([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]), ['', ...SLUGS.map((slug) => `${slug}/`)].map((rel) => `${SITE}/${rel}`));
});

test('with published: false the same content builds as a preview: noindex on every page, Disallow in robots.txt, no sitemap', async () => {
  const preview = await buildInto({ patch: (c) => { c.site.published = false; } });
  try {
    for (const [name, html] of Object.entries(preview.pages)) assert.ok(html.includes('<meta name="robots" content="noindex">'), name);
    assert.equal(await readFile(path.join(preview.dir, 'robots.txt'), 'utf8'), 'User-agent: *\nDisallow: /\n');
    assert.ok(!(await listFiles(preview.dir)).includes('sitemap.xml'));
  } finally {
    await preview.cleanup();
  }
});

test('the site lives at the root of case-studies.juliakrylova.com: the head points there, the 404 page takes its paths from the root, dist carries CNAME', async () => {
  assert.equal(content.site.site_url, SITE);
  assert.equal(sitePath(SITE), '/');
  const html = built.pages['404.html'];
  for (const file of ['styles.css', 'favicon.svg', 'fonts/lora-latin.woff2', 'fonts/inter-latin.woff2']) assert.ok(html.includes(`href="/${file}"`), file);
  assert.ok(html.includes('<a class="back" href="/">'));
  assert.ok(!html.includes('/case-studies/'), 'no subfolder left in the 404 page');
  assert.ok(!html.includes('rel="canonical"'));
  assert.equal(await readFile(path.join(built.dir, 'CNAME'), 'utf8'), 'case-studies.juliakrylova.com\n');
  for (const [name, page] of Object.entries(built.pages)) assert.ok(!page.includes('juliak2406.github.io'), `${name}: no old address`);
});

test('a site_url in a subfolder still gives the 404 page its paths in that subfolder, and no CNAME', async () => {
  assert.equal(sitePath(SUBFOLDER_SITE), '/case-studies/');
  assert.equal(cnameFor(SUBFOLDER_SITE), null);
  assert.equal(cnameFor(SITE), 'case-studies.juliakrylova.com\n');
  const sub = await buildInto({ patch: (c) => { c.site.site_url = SUBFOLDER_SITE; } });
  try {
    const html = sub.pages['404.html'];
    assert.ok(html.includes('href="/case-studies/styles.css"'));
    assert.ok(html.includes('<a class="back" href="/case-studies/">'));
    assert.ok(sub.pages['index.html'].includes(`<link rel="canonical" href="${SUBFOLDER_SITE}/">`));
    assert.ok(!(await listFiles(sub.dir)).includes('CNAME'), 'no CNAME for a github.io address');
  } finally {
    await sub.cleanup();
  }
});

test('a case page: the head, the full text in chapters, the testimonial and the four other cases', () => {
  const html = built.pages['kateryna/index.html'];
  assert.ok(html.includes('<h1 class="story__title" id="page-title"><span class="t-from">From chaos and uncertainty</span> <span class="t-to">to a new career chapter, inner stability, and a reclaimed sense of self</span></h1>'));
  assert.ok(html.includes('<h2 class="chapter__title">The key pivot</h2>'));
  assert.ok(html.includes('<h3>Foundation and daily life</h3>'));
  assert.ok(html.includes('Kateryna, 37y.o, Houston, USA.<br>'));
  assert.ok(html.includes('<h2 class="chapter__title" id="testimonial-title">Kateryna\u2019s testimonial</h2>'));
  assert.equal((html.match(/<section class="chapter">/g) || []).length, 6, 'one chapter per ## section of the document');
  assert.ok(!html.includes('Katerina'), 'one spelling of the name');
  const more = [...html.matchAll(/<a class="more-card" href="\.\.\/([a-z0-9-]+)\/">/g)].map((m) => m[1]);
  assert.deepEqual(more, ['rimma', 'anna', 'angela', 'dorottya']);
  const rimma = built.pages['rimma/index.html'];
  const quotes = rimma.slice(rimma.indexOf('<blockquote class="testimonial">')).match(/<p>\u201C[^<]*\u201D<\/p>/g);
  assert.equal(quotes.length, 8, 'Rimma says: eight quotes, each a line of its own');
  for (const name of casePages()) assert.ok(!/<hr>/.test(built.pages[name]), `${name}: the *** line is a block, not a rule`);
});

test('the order of the cases comes from their order field, not from the file names', () => {
  assert.deepEqual(ordered([{ order: 3, slug: 'a' }, { order: 1, slug: 'z' }, { order: 2, slug: 'm' }]).map((e) => e.slug), ['z', 'm', 'a']);
});
