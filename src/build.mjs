// Build: the content check, the portrait versions, then dist/ with the main page (index.html),
// one folder per case (rimma/index.html and so on), 404.html, styles.css (the @font-face rules,
// tokens.css and site.css in one file), the fonts and their licences, favicon.svg, the link
// cards of og/, robots.txt, the CNAME file of the domain and, once published, sitemap.xml.
// Run with npm run build.

import { readFile, writeFile, mkdir, rm, readdir, copyFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, CONTENT_DIR, loadContent, ordered } from './content.mjs';
import { checkContent, photoSizes, report } from './check.mjs';
import { buildImages } from './images.mjs';
import { renderHome } from './render/home.mjs';
import { renderCase } from './render/case.mjs';
import { renderNotFound, sitePath } from './render/notfound.mjs';

export const DIST = path.join(ROOT, 'dist');
export const ASSETS = path.join(ROOT, 'assets');
export const STYLES_DIR = path.join(ROOT, 'src', 'styles');
// Fonts served by the site itself, so no request leaves for Google: the latin woff2 files Google
// Fonts serves (variable weight, one file per family and style). Inter and Lora are the files of
// the program page; the two italics come from the same source, so the client's words in italic
// are drawn by a real italic, not slanted by the browser. The OFL licences live beside them.
export const FONTS = [
  { family: 'Inter', style: 'normal', file: 'inter-latin.woff2', weights: [400, 500, 600] },
  { family: 'Inter', style: 'italic', file: 'inter-italic-latin.woff2', weights: [400, 500, 600] },
  { family: 'Lora', style: 'normal', file: 'lora-latin.woff2', weights: [400, 500, 600] },
  { family: 'Lora', style: 'italic', file: 'lora-italic-latin.woff2', weights: [400, 500, 600] },
];
export const FONT_LICENCES = ['OFL-Inter.txt', 'OFL-Lora.txt'];
const LATIN_RANGE = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';
export const ROBOTS_CLOSED = 'User-agent: *\nDisallow: /\n';

// One @font-face per weight, as Google Fonts declares them, all pointing at the same file.
export function fontFaceCss() {
  const rules = [];
  for (const font of FONTS) {
    for (const weight of font.weights) {
      rules.push(`@font-face {\n  font-family: '${font.family}';\n  font-style: ${font.style};\n  font-weight: ${weight};\n  font-display: swap;\n  src: url(fonts/${font.file}) format('woff2');\n  unicode-range: ${LATIN_RANGE};\n}`);
    }
  }
  return `/* Fonts served by the site itself (assets/fonts, SIL Open Font License) */\n${rules.join('\n')}\n\n`;
}

// Reads one colour token (#rrggbb) from tokens.css, so no colour is written twice.
export function readToken(css, name) {
  const match = css.match(new RegExp(`${name}\\s*:\\s*(#[0-9A-Fa-f]{6})`));
  if (!match) throw new Error(`tokens.css: ${name} not found`);
  return match[1];
}

// The CNAME file of GitHub Pages: the host name of site_url when the site lives on a domain of
// its own (case-studies.juliakrylova.com: a CNAME record in the DNS of juliakrylova.com points
// at juliak2406.github.io). Written to dist/ in both modes. The domain is held by the Pages
// setting of the repository; the file is a spare and a reminder. The name is written in one
// place only, site_url. An address on github.io needs no CNAME file: null.
export function cnameFor(siteUrl) {
  const host = new URL(siteUrl).hostname;
  return host.endsWith('.github.io') ? null : `${host}\n`;
}

export function sitemap(siteUrl, cases) {
  const site = siteUrl.replace(/\/$/, '');
  const urls = [`${site}/`, ...cases.map((entry) => `${site}/${entry.slug}/`)];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((url) => `  <url><loc>${url}</loc></url>`).join('\n')}\n</urlset>\n`;
}

// options.contentDir: another content folder (tests); options.distDir: where to write;
// options.patch: changes the loaded content before the check (tests only); options.quiet.
export async function build(options = {}) {
  const contentDir = options.contentDir || CONTENT_DIR;
  const distDir = options.distDir || DIST;
  const log = options.quiet ? () => {} : console.log;
  const content = await loadContent(contentDir);
  if (typeof options.patch === 'function') options.patch(content);
  const result = checkContent(content, { photos: await photoSizes(content.paths.photos) });
  const published = content.site.published === true;
  const checked = report(result, { published });
  log(checked.lines.join('\n'));
  if (!checked.ok) throw new Error('Content check failed, nothing was built');

  const { site } = content;
  const cases = ordered(content.cases);
  // dist/ is written afresh; dist/img keeps the photo versions between builds.
  await mkdir(distDir, { recursive: true });
  for (const name of await readdir(distDir)) if (name !== 'img') await rm(path.join(distDir, name), { recursive: true, force: true });
  const manifest = await buildImages({ cases, photosDir: content.paths.photos, distDir, log });

  const tokens = await readFile(path.join(STYLES_DIR, 'tokens.css'), 'utf8');
  const css = await readFile(path.join(STYLES_DIR, 'site.css'), 'utf8');
  const drafts = new Set([...(site.draft || []), ...cases.flatMap((entry) => (entry.draft || []).map((part) => `${entry.file} ${part}`))]);
  const base = { site, published, drafts, manifest, themeColor: readToken(tokens, '--porcelain') };

  const files = {
    'index.html': renderHome({ ...base, root: '', page: 'index' }, cases),
    '404.html': renderNotFound({ ...base, root: sitePath(site.site_url), page: '404' }),
    'styles.css': `${fontFaceCss()}/* ---- tokens.css ---- */\n${tokens}\n/* ---- site.css ---- */\n${css}`,
    'robots.txt': published ? `User-agent: *\nAllow: /\nSitemap: ${site.site_url.replace(/\/$/, '')}/sitemap.xml\n` : ROBOTS_CLOSED,
  };
  for (const entry of cases) files[`${entry.slug}/index.html`] = renderCase({ ...base, root: '../', page: entry.slug }, entry, cases);
  if (published) files['sitemap.xml'] = sitemap(site.site_url, cases);
  const cname = cnameFor(site.site_url);
  if (cname) files.CNAME = cname;
  for (const [name, body] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(distDir, name)), { recursive: true });
    await writeFile(path.join(distDir, name), body, 'utf8');
  }

  const copies = [
    ...FONTS.map((font) => [path.join(ASSETS, 'fonts', font.file), path.join('fonts', font.file)]),
    ...FONT_LICENCES.map((name) => [path.join(ASSETS, 'fonts', name), path.join('fonts', name)]),
    [path.join(ASSETS, 'favicon.svg'), 'favicon.svg'],
  ];
  for (const name of ['index', ...cases.map((entry) => entry.slug)]) {
    const card = path.join(ASSETS, 'og', `${name}.png`);
    if (await stat(card).catch(() => null)) copies.push([card, path.join('og', `${name}.png`)]);
    else log(`  WARNING: assets/og/${name}.png is missing, run npm run og (the page links to it)`);
  }
  const written = Object.keys(files);
  for (const [from, to] of copies) {
    await mkdir(path.dirname(path.join(distDir, to)), { recursive: true });
    await copyFile(from, path.join(distDir, to));
    written.push(to);
  }
  log(`  ${written.length} files written to ${path.relative(ROOT, distDir) || distDir}, ${cases.length} cases: ${cases.map((entry) => entry.slug).join(', ')}`);
  log(published ? 'Published: open to search engines, sitemap.xml, no draft tags' : 'Preview: noindex, robots.txt with Disallow, draft tags visible');
  return { files, manifest, content, cases, written };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    await build();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
