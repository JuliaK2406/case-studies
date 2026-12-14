import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import { loadContent, ordered, titleParts } from '../src/content.mjs';
import { checkContent } from '../src/check.mjs';
import { plainText } from '../src/markdown.mjs';
import { build } from '../src/build.mjs';
import { esc } from '../src/render/parts.mjs';
import { buildInto, tempDir, decode } from './helpers.mjs';

// The layout of PROMPT 02 and its two marks in the case files: the | of a title (where she
// started, where she arrived) and the ** of the large line of a quote. Neither mark ever
// reaches a page.

let built;
let content;
const SLUGS = ['rimma', 'kateryna', 'anna', 'angela', 'dorottya'];

before(async () => {
  built = await buildInto();
  content = await loadContent();
});
after(() => built.cleanup());

const between = (html, start, end) => {
  const a = html.indexOf(start);
  assert.ok(a >= 0, `not found: ${start}`);
  return html.slice(a, html.indexOf(end, a));
};
const text = (html) => decode(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
// the spans that keep a hyphenated word or a number on one line, taken away
const plain = (html) => html.replace(/<span class="nowrap">([^<]*)<\/span>/g, '$1');

// A build that must stop on the content check; its temporary folder is removed either way.
async function buildFails(patch) {
  const dir = await tempDir();
  try {
    await assert.rejects(build({ distDir: dir, quiet: true, patch }), /Content check failed/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('a title with the | mark: two parts in their own elements on the page; whole and without the mark in the tab, the link preview and the cards', () => {
  for (const entry of ordered(content.cases)) {
    const { from, to, full } = titleParts(entry.title);
    assert.ok(from && to, `${entry.slug}: the title carries the mark`);
    const two = `<span class="t-from">${esc(from)}</span> <span class="t-to">${esc(to)}</span>`;
    assert.ok(plain(built.pages['index.html']).includes(`id="${entry.slug}-title">${two}</h2>`), `${entry.slug}: main page`);
    const page = built.pages[`${entry.slug}/index.html`];
    assert.ok(plain(page).includes(`id="page-title">${two}</h1>`), `${entry.slug}: case page`);
    const tab = `${entry.name} ${entry.surname}: ${full}`;
    assert.equal(decode(page.match(/<title>([^<]*)<\/title>/)[1]), `${tab} | Julia Krylova`);
    assert.equal(decode(page.match(/<meta property="og:title" content="([^"]*)">/)[1]), `${tab} | Julia Krylova`);
    assert.equal(decode(page.match(/<meta property="og:image:alt" content="([^"]*)">/)[1]), tab);
    for (const other of SLUGS.filter((slug) => slug !== entry.slug)) {
      const card = between(built.pages[`${other}/index.html`], `<a class="more-card" href="../${entry.slug}/">`, '</a>');
      assert.ok(decode(plain(card)).includes(`<span class="more-card__title">${full}</span>`), `${entry.slug}: its card on the page of ${other}`);
    }
  }
  for (const [name, html] of Object.entries(built.pages)) assert.ok(!/\s\|\s+to\s/.test(decode(html)), `${name}: no | mark of a title left`);
});

test('a title without the mark builds and stands whole in full voice', async () => {
  const one = await buildInto({
    patch: (c) => {
      const entry = c.cases.find((e) => e.slug === 'kateryna');
      entry.title = titleParts(entry.title).full;
    },
  });
  try {
    const plain = 'From chaos and uncertainty to a new career chapter, inner stability, and a reclaimed sense of self';
    assert.ok(one.pages['index.html'].includes(`id="kateryna-title">${plain}</h2>`));
    assert.ok(one.pages['kateryna/index.html'].includes(`id="page-title">${plain}</h1>`));
    assert.ok(!one.pages['kateryna/index.html'].includes('t-from'));
  } finally {
    await one.cleanup();
  }
});

test('two | marks or an empty part stop the build with a clear message', async () => {
  for (const [title, pattern] of [
    ['From a | to b | to c', /title: has 2 \| marks/],
    [' | to somewhere new', /title: needs words on both sides of the \| mark/],
    ['From somewhere old | ', /title: needs words on both sides of the \| mark/],
  ]) {
    const c = await loadContent();
    c.cases[0].title = title;
    const errors = checkContent(c).errors;
    assert.ok(errors.some((e) => pattern.test(e)), `${title}: ${errors.join(' | ') || 'no error'}`);
  }
  await buildFails((c) => { c.cases[0].title = 'From a | to b | to c'; });
});

// The large lines of PROMPT 02 (4.5), the first sentence of each quote, character for character.
const LEADS = {
  rimma: '“Every month felt like six months.',
  kateryna: '“In just a few weeks, I secured a new job, clarified my role in a startup, initiated my divorce, and defined my path in relationships.',
  anna: '“Julia helped me build a system for both career realization and life resilience.',
  angela: '“Working with Julia helped me become more intentional in how I show up, without changing who I am as a leader.',
  dorottya: '“I really feel like a different person.',
};

test('a quote with the mark: the large line, then the rest; the words and their order are those of the file', () => {
  for (const entry of ordered(content.cases)) {
    const quote = between(between(built.pages['index.html'], `id="${entry.slug}"`, '</article>'), '<blockquote class="voice__text">', '</blockquote>');
    const lead = quote.match(/<p class="voice__lead">([^<]*)<\/p>/);
    assert.ok(lead, `${entry.slug}: a large line`);
    assert.equal(decode(lead[1]), LEADS[entry.slug], `${entry.slug}: the large line`);
    assert.equal((quote.match(/<p class="voice__lead">/g) || []).length, 1, `${entry.slug}: one large line`);
    assert.equal(text(quote), plainText(entry.short.quote.replace(/\*\*/g, '')), `${entry.slug}: the same words in the same order`);
  }
  for (const [name, html] of Object.entries(built.pages)) assert.ok(!html.includes('**'), `${name}: no ** mark on the page`);
});

test('a quote without the mark has no large line: the whole quote in smaller type', async () => {
  const one = await buildInto({
    patch: (c) => {
      const entry = c.cases.find((e) => e.slug === 'anna');
      entry.short.quote = entry.short.quote.replace(/\*\*/g, '');
    },
  });
  try {
    const quote = between(between(one.pages['index.html'], 'id="anna"', '</article>'), '<blockquote class="voice__text">', '</blockquote>');
    assert.ok(!quote.includes('voice__lead'));
    assert.ok(quote.includes('<p>“Julia helped me build a system for both career realization and life resilience. I moved'));
  } finally {
    await one.cleanup();
  }
});

test('a mark that is not at the start of the quote, or more than one, stops the build with a clear message', async () => {
  const runs = [
    ['“Every month felt like **six months.**”', /may stand only at the very start of the quote/],
    ['**“One.** “Two.” **“Three.”**', /one pair of \*\*, found 4/],
    ['**“One.” “Two.”', /one pair of \*\*, found 1/],
    ['****“One.”', /is empty/],
    ['**“One.\n\nTwo.”** Three.', /must end inside the first paragraph/],
  ];
  for (const [quote, pattern] of runs) {
    const c = await loadContent();
    c.cases[1].short.quote = quote;
    const errors = checkContent(c).errors;
    assert.ok(errors.some((e) => e.includes('short.quote') && pattern.test(e)), `${JSON.stringify(quote)}: ${errors.join(' | ') || 'no error'}`);
  }
  await buildFails((c) => { c.cases[1].short.quote = '**“One.** “Two.” **“Three.”**'; });
});

test('the cases are numbered in Julia\'s order, 01 to 05, on the main page and on their own pages', () => {
  const numbers = [...built.pages['index.html'].matchAll(/<span class="case__num">(\d+)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(numbers, ['01', '02', '03', '04', '05']);
  SLUGS.forEach((slug, i) => {
    const page = built.pages[`${slug}/index.html`];
    assert.deepEqual([...page.matchAll(/<span class="case__num">(\d+)<\/span>/g)].map((m) => m[1]), [`0${i + 1}`], slug);
  });
});

test('the path: an ordered list of the three steps, each named by a h3; the numbers in the dots are for the eye only', () => {
  const home = built.pages['index.html'];
  assert.equal((home.match(/<ol class="path" role="list">/g) || []).length, 5);
  assert.equal((home.match(/<li class="path__step"><span class="path__dot" aria-hidden="true">[123]<\/span><h3 class="path__title caps">The (?:Challenge|Transformation|Result)/g) || []).length, 15);
  assert.equal((home.match(/<span class="voice__mark" aria-hidden="true">/g) || []).length, 5);
});

test('the portraits in the gold ring: 208 px on the main page, 240 px in the head of a case page, 2x never larger than the crop', () => {
  const home = built.pages['index.html'];
  assert.equal((home.match(/<picture class="portrait medallion">/g) || []).length, 5);
  for (const entry of content.cases) {
    const m = built.result.manifest[entry.slug];
    assert.deepEqual(m.block.versions.map((v) => v.px), [208, Math.min(416, entry.crop.size)], `${entry.slug}: block`);
    assert.deepEqual(m.head.versions.map((v) => v.px), [240, Math.min(480, entry.crop.size)], `${entry.slug}: head`);
    const page = built.pages[`${entry.slug}/index.html`];
    assert.equal((page.match(/<picture class="portrait medallion">/g) || []).length, 1, entry.slug);
    assert.ok(page.includes(`width="240" height="240" alt="Portrait of ${entry.name} ${entry.surname}"`), `${entry.slug}: head portrait`);
  }
  assert.deepEqual(content.cases.find((e) => e.slug === 'anna').crop, { left: 350, top: 215, size: 430 }, 'the crop of Anna of PROMPT 02 (3)');
});

test('Rimma\'s last paragraph closes the chapter, not its last subsection (PROMPT 02, 5.4); no other page has one', () => {
  const rimma = built.pages['rimma/index.html'];
  assert.equal((rimma.match(/class="chapter__close"/g) || []).length, 1);
  assert.ok(rimma.includes('<p class="chapter__close">At the close of the three-month track, Rimma signed up for a further six months of mentorship.'));
  for (const slug of SLUGS.filter((s) => s !== 'rimma')) assert.ok(!built.pages[`${slug}/index.html`].includes('chapter__close'), slug);
});

test('a number and the word joined to it by a hyphen stay together, and so does a hyphenated word of a title; the words do not change', () => {
  const home = built.pages['index.html'];
  assert.ok(home.includes('a signed <span class="nowrap">12-month</span> contract'));
  assert.ok(built.pages['kateryna/index.html'].includes('Mother to a <span class="nowrap">12-year-old</span> son.'));
  assert.ok(built.pages['rimma/index.html'].includes('and a solid <span class="nowrap">six-figure</span> contract</span></h1>'));
  assert.ok(built.pages['dorottya/index.html'].includes('<span class="t-from">From <span class="nowrap">self-doubt</span> and feeling small</span>'));
  assert.ok(!/<title>[^<]*nowrap/.test(built.pages['rimma/index.html']), 'never in the tab title');
});
