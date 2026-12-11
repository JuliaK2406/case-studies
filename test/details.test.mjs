import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from '../src/content.mjs';
import { FIELDS, field, COLOURS } from '../src/render/mosaic.mjs';
import { legalParts, legalHtml, LEGAL_SEPARATOR } from '../src/render/parts.mjs';
import { buildInto, decode } from './helpers.mjs';

// The three details of PROMPT 03: the tiles of the closing band, the legal line of the footer,
// the hyphenated words in the cards of More case studies.

let built;
before(async () => {
  built = await buildInto();
});
after(() => built.cleanup());

const DOT = String.fromCharCode(0xb7);
const LEGAL = `Mastermind Global B.V.${LEGAL_SEPARATOR}KVK 88166473${LEGAL_SEPARATOR}Amsterdam`;

test('the legal line is cut into its parts at the separator; without one it stays whole', () => {
  assert.equal(LEGAL_SEPARATOR, ` ${DOT} `);
  assert.deepEqual(legalParts(LEGAL), ['Mastermind Global B.V.', 'KVK 88166473', 'Amsterdam']);
  assert.deepEqual(legalParts('Mastermind Global B.V.'), ['Mastermind Global B.V.']);
  assert.equal(legalHtml('Mastermind Global B.V.'), '<p>Mastermind Global B.V.</p>');
});

test('the footer line stands once: its parts in order, a real separator before every part but the first, hidden from screen readers', () => {
  const dot = '<span class="legal__dot" aria-hidden="true"> ' + DOT + ' </span>';
  const wanted = `<p class="legal"><span class="legal__row"><span class="legal__part">Mastermind Global B.V.</span><span class="legal__part">${dot}KVK 88166473</span><span class="legal__part">${dot}Amsterdam</span></span></p>`;
  for (const name of ['index.html', 'rimma/index.html', '404.html']) assert.ok(built.pages[name].includes(wanted), name);
});

test('the text of the footer line appears exactly once on every page, the same text as before the third round', () => {
  for (const [name, html] of Object.entries(built.pages)) {
    const text = decode(html.replace(/<[^>]+>/g, ''));
    assert.equal(text.split(LEGAL).length - 1, 1, `${name}: the whole line once`);
    assert.equal(text.split('Mastermind Global B.V.').length - 1, 1, `${name}: the company once`);
  }
});

test('a legal line without a separator stands whole in one paragraph', async () => {
  const one = await buildInto({ patch: (c) => { c.site.footer.legal = 'Mastermind Global B.V.'; } });
  try {
    assert.ok(one.pages['index.html'].includes('<p>Mastermind Global B.V.</p>'));
    assert.ok(!one.pages['index.html'].includes('class="legal'));
  } finally {
    await one.cleanup();
  }
});

// No feature in the styles without which a layout breaks in a browser that does not know it
// (Safari 15 and the like): container units and queries, the lh unit, :has(), overflow: clip.
// text-wrap: balance and pretty may stay: without them text simply wraps as usual.
test('site.css uses no container units or queries, no lh, no :has() and no overflow: clip', async () => {
  const css = (await readFile(path.join(ROOT, 'src', 'styles', 'site.css'), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
  const found = [
    [/[\d.](?:cqw|cqh|cqi|cqb|cqmin|cqmax)\b/, 'a container unit'],
    [/[\d.]r?lh\b/, 'the lh unit'],
    [/container-type|container-name|\bcontainer\s*:/, 'a size container'],
    [/@container/, 'a container query'],
    [/:has\(/, ':has()'],
    [/overflow(?:-x|-y|-inline|-block)?\s*:\s*clip/, 'overflow: clip'],
  ].filter(([pattern]) => pattern.test(css)).map(([, what]) => what);
  assert.deepEqual(found, []);
});

test('the cards of More case studies keep a hyphenated word of a title on one line; the tab and the link preview stay plain', () => {
  const kateryna = built.pages['kateryna/index.html'];
  const card = kateryna.slice(kateryna.indexOf('<a class="more-card" href="../rimma/">'));
  assert.ok(card.includes('and a solid <span class="nowrap">six-figure</span> contract</span>'));
  const dorottyaCard = built.pages['rimma/index.html'].slice(built.pages['rimma/index.html'].indexOf('<a class="more-card" href="../dorottya/">'));
  assert.ok(dorottyaCard.includes('From <span class="nowrap">self-doubt</span> and feeling small'));
  for (const [name, html] of Object.entries(built.pages)) {
    const headPart = html.slice(0, html.indexOf('</head>'));
    assert.ok(!headPart.includes('nowrap'), `${name}: the head is plain`);
  }
});

// The drawings that must not move (PROMPT 03: the first screen and the closing band from
// 1280 px stay as they are), by the fingerprints of the second round.
const fingerprint = (kind, name, light) => createHash('sha1').update(field(kind, name, light).body).digest('hex').slice(0, 12);
const shown = (f) => f.tiles.filter((t) => t.opacity >= 0.015);

test('the drawings of the first screen and of the closing band from 1280 px are those of the second round', () => {
  assert.equal(fingerprint('hero', 'tablet'), '9b8f421d519c');
  assert.equal(fingerprint('hero', 'desk'), 'eac287753ecf');
  assert.equal(fingerprint('hero', 'wide'), '38602c285247');
  assert.equal(fingerprint('closing', 'wide', COLOURS.onAubergine), '92f7ddd7f518');
  assert.equal(fingerprint('closing', 'wide', COLOURS.porcelain), '56b71bc5d0de');
});

test('the closing band has no tiles under 768 px; every variant left is a group of three columns or more that keeps clear of the text', async () => {
  assert.deepEqual(Object.keys(FIELDS.closing), ['tablet', 'desk', 'wide']);
  for (const variants of Object.values(FIELDS)) assert.ok(!('phone' in variants), 'no variant for the phone');
  const css = await readFile(path.join(ROOT, 'src', 'styles', 'site.css'), 'utf8');
  assert.ok(/@media \(max-width: 767px\) \{\s*\.closing \.mosaic \{\s*display: none;/.test(css), 'the closing band hides its tiles under 768 px');
  // the inner edge of each group at most the free field at the narrowest width of its variant
  // less 32 px (the widest text of the band is 19em of the closing size: 114 px from each window
  // edge at 768 px, 214 px at 1024 px, 314 px at 1280 px)
  const limits = { tablet: 114 - 32, desk: 214 - 32, wide: 314 - 32 };
  for (const [name, limit] of Object.entries(limits)) {
    for (const light of [COLOURS.onAubergine, COLOURS.porcelain]) {
      const tiles = shown(field('closing', name, light));
      const columns = new Set(tiles.map((t) => t.x));
      assert.ok(columns.size >= 3, `${name}: ${columns.size} columns`);
      for (const x of columns) assert.ok(tiles.filter((t) => t.x === x).length >= 2 || x === Math.max(...columns), `${name}: column ${x} holds more than one tile`);
      const inner = Math.max(...tiles.map((t) => t.x + t.w));
      assert.ok(inner <= limit, `${name}: inner edge ${inner} px, at most ${limit}`);
      assert.ok(tiles.every((t) => t.x >= 0 && t.y >= 0 && t.x + t.w <= FIELDS.closing[name].width && t.y + t.h <= FIELDS.closing[name].height), `${name}: every tile whole`);
    }
  }
});
