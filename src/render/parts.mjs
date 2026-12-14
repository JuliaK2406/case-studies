// The pieces every page shares: escaping, the hidden parts of link names, the arrows, the
// portraits, the head, the top bar, the closing band and the footer. Plain template strings,
// no framework and no script on the pages. No word is written here: every text comes from
// content/site.yaml or from the case files.

import { fill, titleParts, names, closingParts } from '../content.mjs';
import { fieldSvgs, COLOURS } from './mosaic.mjs';

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;
// Tracking tags of the Calendly link, as on the program page: Julia sees in Calendly which
// page and which button a booking came from (utm_content: index-topbar, rimma-closing and so on).
export const UTM = { utm_source: 'case-studies', utm_medium: 'page' };
export const NEW_TAB = 'target="_blank" rel="noopener noreferrer"';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Arrows drawn as inline svg (our font files are a latin set without arrow glyphs).
const svg = (className, paths) => `<svg class="icon ${className}" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
export const ARROW_RIGHT = svg('icon--right', '<path d="M4 12h15"/><path d="m13 6 6 6-6 6"/>');
export const ARROW_LEFT = svg('icon--left', '<path d="M20 12H5"/><path d="m11 6-6 6 6 6"/>');
export const ARROW_OUT = svg('icon--out', '<path d="M7 17 17 7"/><path d="M8 7h9v9"/>');

// A link name with a visible part and hidden words around it for screen readers: the full
// name is the label of site.yaml (for example "Read the full case study: Rimma"), the
// visible part is what the button says. If the visible words are not inside the full name,
// the full name goes to aria-label.
export function hiddenAround(visible, full) {
  const at = full.indexOf(visible);
  if (at < 0) return { html: esc(visible), aria: ` aria-label="${esc(full)}"` };
  const before = full.slice(0, at);
  const after = full.slice(at + visible.length);
  const html = `${before ? `<span class="sr-only">${esc(before)}</span>` : ''}${esc(visible)}${after ? `<span class="sr-only">${esc(after)}</span>` : ''}`;
  return { html, aria: '' };
}

export function draftTag(ctx, key) {
  return !ctx.published && ctx.drafts.has(key) ? ` <span class="tag tag--draft">${esc(ctx.site.labels.draft_tag)}</span>` : '';
}

// The Calendly address with the tags of the page and the place of the button.
export function callUrl(ctx, place) {
  const url = new URL(ctx.site.links.calendly);
  for (const [key, value] of Object.entries(UTM)) url.searchParams.set(key, value);
  url.searchParams.set('utm_content', `${ctx.page}-${place}`);
  return url.toString();
}

export function callButton(ctx, place, className = '') {
  const L = ctx.site.labels;
  const name = hiddenAround(L.book_call, L.book_call_hidden);
  return `<a class="btn${className ? ` ${className}` : ''}" href="${esc(callUrl(ctx, place))}" ${NEW_TAB}${name.aria}>${name.html}</a>`;
}

// The profile link of a client: the word LinkedIn or Instagram and a small arrow out.
export function profileLink(ctx, entry, className = 'profile') {
  const full = fill(ctx.site.labels.profile_hidden, { name: names(entry).full, network: entry.profile.network });
  const name = hiddenAround(entry.profile.network, full);
  return `<a class="${className}" href="${esc(entry.profile.url)}" ${NEW_TAB}${name.aria}>${name.html}${ARROW_OUT}</a>`;
}

// A round portrait from the photo versions: webp with a jpg fallback, 1x and 2x, explicit
// width and height. alt: the description, or '' when the link around it already names the
// person. eager: only for the portraits of the first screen.
export function portrait(ctx, entry, place, { alt = '', eager = false, className = '' } = {}) {
  const m = ctx.manifest[entry.slug]?.[place];
  if (!m) throw new Error(`${entry.slug}: no ${place} versions of the photo were built`);
  const set = (format) => m.versions.map((v) => `${ctx.root}${v[format]} ${v.density}x`).join(', ');
  const first = m.versions[0];
  const loading = eager ? 'decoding="async"' : 'loading="lazy" decoding="async"';
  return `<picture class="portrait${className ? ` ${className}` : ''}"><source type="image/webp" srcset="${set('webp')}"><img src="${ctx.root}${first.jpg}" srcset="${set('jpg')}" width="${m.size}" height="${m.size}" alt="${esc(alt)}" ${loading}></picture>`;
}

// The number of a case: its place in Julia's order, two digits (01, 02, ... 10).
export const caseNumber = (index) => String(index + 1).padStart(2, '0');

// The label over a case title: the number, a short gold line, "Case study" in capitals.
// draftKey: the draft mark whose tag stands at the end of the label (Rimma's full page).
export function caseLabel(ctx, index, draftKey = '') {
  return `<p class="case__label caps"><span class="case__num">${caseNumber(index)}</span><span class="case__rule" aria-hidden="true"></span>${esc(ctx.site.labels.case_label)}${draftKey ? draftTag(ctx, draftKey) : ''}</p>`;
}

// In a title a word joined by hyphens stays on one line ("six-figure", "self-doubt"): a large
// line that ends in "six-" reads badly. The words do not change; only a span around them.
export const keepWords = (text) => esc(text).replace(/[A-Za-z0-9]+(?:-[A-Za-z0-9]+)+/g, (word) => `<span class="nowrap">${word}</span>`);

// A case title in two tones (src/content.mjs, titleParts): the part before the | mark in its
// own line, quiet; the part after it in full voice. An ordinary space stands between the two
// lines, so a screen reader reads one title. Without the mark: the whole title in full voice.
export function titleHtml(title) {
  const { from, to } = titleParts(title);
  return from ? `<span class="t-from">${keepWords(from)}</span> <span class="t-to">${keepWords(to)}</span>` : keepWords(to);
}

// The portrait in a thin gold ring with the name in Lora and the profile link: beside each
// other on the phone, the name and the link under the portrait from 900 px.
export function who(ctx, entry, place, { eager = false, className = '' } = {}) {
  const { full } = names(entry);
  const alt = fill(ctx.site.labels.portrait_alt, { name: full });
  return `<div class="who${className ? ` ${className}` : ''}">
        ${portrait(ctx, entry, place, { alt, eager, className: 'medallion' })}
        <p class="who__name">${esc(full)}</p>
        ${profileLink(ctx, entry)}
      </div>`;
}

// The head of a page. canonical: the address of the page under site_url ('' for the main page,
// 'rimma/' for a case); index: false for pages that never go to search engines (404).
export function head(ctx, { title, description, canonical = null, ogImage = null, ogAlt = '', ogType = 'website', index = true }) {
  const site = ctx.site.site_url.replace(/\/$/, '');
  const lines = [
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
  ];
  if (!ctx.published || !index) lines.push('<meta name="robots" content="noindex">');
  if (canonical !== null) {
    lines.push(
      `<link rel="canonical" href="${esc(`${site}/${canonical}`)}">`,
      `<meta property="og:title" content="${esc(title)}">`,
      `<meta property="og:description" content="${esc(description)}">`,
      `<meta property="og:url" content="${esc(`${site}/${canonical}`)}">`,
      `<meta property="og:type" content="${ogType}">`,
      `<meta property="og:image" content="${esc(`${site}/${ogImage}`)}">`,
      `<meta property="og:image:width" content="${OG_WIDTH}">`,
      `<meta property="og:image:height" content="${OG_HEIGHT}">`,
      `<meta property="og:image:alt" content="${esc(ogAlt)}">`,
      '<meta name="twitter:card" content="summary_large_image">',
    );
  }
  lines.push(
    `<meta name="theme-color" content="${ctx.themeColor}">`,
    `<link rel="icon" type="image/svg+xml" href="${ctx.root}favicon.svg">`,
    `<link rel="preload" href="${ctx.root}fonts/lora-latin.woff2" as="font" type="font/woff2" crossorigin>`,
    `<link rel="preload" href="${ctx.root}fonts/inter-latin.woff2" as="font" type="font/woff2" crossorigin>`,
    `<link rel="stylesheet" href="${ctx.root}styles.css">`,
  );
  return lines.map((line) => `  ${line}`).join('\n');
}

export function skipLink(ctx) {
  return `<a class="skip-link" href="#main">${esc(ctx.site.labels.skip)}</a>`;
}

// The top bar: Julia's name on the left (a link to her main site), the call button on the
// right at every width (the main page has no other call until its end). Not sticky.
export function topbar(ctx) {
  return `<header class="topbar">
  <div class="container topbar__inner">
    <a class="brand" href="${esc(ctx.site.links.main_site)}">${esc(ctx.site.labels.brand)}</a>
    <div class="topbar__cta">${callButton(ctx, 'topbar', 'btn--small')}</div>
  </div>
</header>`;
}

// The closing band: one phrase in Lora in the middle, under it its signature line (the part of
// closing_text after the | mark, in capitals under a short gold line), the call button, tiles
// at both edges. Navy on the main page, aubergine on the case pages.
export function closing(ctx, tone) {
  const light = tone === 'navy' ? COLOURS.porcelain : COLOURS.onAubergine;
  const closing = closingParts(ctx.site.labels.closing_text);
  return `<div class="closing closing--${tone}">
  ${fieldSvgs('closing', { light })}
  <div class="container closing__inner">
    <p class="closing__text">${keepWords(closing.phrase)}${draftTag(ctx, 'closing_text')}</p>${closing.sign ? `
    <p class="closing__sign caps">${esc(closing.sign)}</p>` : ''}
    <div class="closing__cta">${callButton(ctx, 'closing')}</div>
  </div>
</div>`;
}

// The legal line of the footer, cut into its parts at its separators (a middle dot between two
// spaces) by the build; content/site.yaml keeps it as one line. It stands on the page once, as
// before: every part but the first begins with its separator, a real character hidden from
// screen readers. site.css lets the row wrap only between the parts and hides the separator of
// the first part of each line, so no line starts or ends with a dot. Without a separator the
// line stands whole as one paragraph.
export const LEGAL_SEPARATOR = ` ${String.fromCharCode(0xb7)} `;
export const legalParts = (text) => String(text ?? '').split(LEGAL_SEPARATOR).map((part) => part.trim()).filter(Boolean);

export function legalHtml(text) {
  const parts = legalParts(text);
  if (parts.length < 2) return `<p>${esc(text)}</p>`;
  const dot = `<span class="legal__dot" aria-hidden="true">${esc(LEGAL_SEPARATOR)}</span>`;
  return `<p class="legal"><span class="legal__row">${parts.map((part, i) => `<span class="legal__part">${i ? dot : ''}${esc(part)}</span>`).join('')}</span></p>`;
}

export function footer(ctx) {
  const f = ctx.site.footer;
  return `<footer class="footer">
  <div class="container footer__inner">
    ${legalHtml(f.legal)}
    <a href="${esc(ctx.site.links.main_site)}">${esc(f.main_site_label)}</a>
  </div>
</footer>`;
}

export function page(ctx, headHtml, mainHtml, { bodyClass = '' } = {}) {
  return `<!doctype html>
<html lang="en">
<head>
${headHtml}
</head>
<body${bodyClass ? ` class="${bodyClass}"` : ''}>
${skipLink(ctx)}
${topbar(ctx)}
<main id="main">
${mainHtml}
</main>
${footer(ctx)}
</body>
</html>
`;
}
