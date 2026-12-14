import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadContent, names, closingParts, NBSP } from '../src/content.mjs';
import { checkContent } from '../src/check.mjs';
import { linesHtml } from '../src/render/home.mjs';
import { buildInto, decode } from './helpers.mjs';

// Julia's edits of 14 December (PROMPT 06): the names with surnames, one sentence per line in
// the short versions, the signature of the closing band.

let built;
let content;
before(async () => {
  built = await buildInto();
  content = await loadContent();
});
after(() => built.cleanup());

const SURNAMES = { rimma: 'Dzhusupova', kateryna: 'Gryn', anna: 'Buevich', angela: 'Weigend', dorottya: 'Bársony' };
const between = (html, start, end) => {
  const a = html.indexOf(start);
  assert.ok(a >= 0, `not found: ${start}`);
  return html.slice(a, html.indexOf(end, a));
};

test('every case carries its surname; the three forms of a name', () => {
  for (const entry of content.cases) assert.equal(entry.surname, SURNAMES[entry.slug], entry.slug);
  const rimma = content.cases.find((entry) => entry.slug === 'rimma');
  assert.deepEqual(names(rimma), { first: 'Rimma', short: `Rimma${NBSP}D.`, full: 'Rimma Dzhusupova' });
  const dorottya = content.cases.find((entry) => entry.slug === 'dorottya');
  assert.deepEqual(names(dorottya), { first: 'Dorottya', short: `Dorottya${NBSP}B.`, full: 'Dorottya Bársony' });
});

test('the surname is required: without it the content check stops the build', async () => {
  const c = await loadContent();
  delete c.cases.find((entry) => entry.slug === 'kateryna').surname;
  const errors = checkContent(c).errors;
  assert.ok(errors.some((e) => /kateryna\.md surname: must be a non-empty text/.test(e)), errors.join(' | ') || 'no error');
});

test('each form of a name stands in its place', () => {
  const home = decode(built.pages['index.html']);
  for (const entry of content.cases) {
    const short = `${entry.name}${NBSP}${entry.surname[0]}.`;
    const full = `${entry.name} ${entry.surname}`;
    // the row of small faces: the first name with the initial
    assert.ok(home.includes(`<a class="face" href="#${entry.slug}">`) && home.includes(`<span class="face__name">${short}</span>`), `${entry.slug}: face`);
    // the block of a case: the full name under the portrait, in its alt and in the hidden names
    const block = between(home, `id="${entry.slug}"`, '</article>');
    assert.ok(block.includes(`<p class="who__name">${full}</p>`), `${entry.slug}: block name`);
    assert.ok(block.includes(`alt="Portrait of ${full}"`), `${entry.slug}: block alt`);
    assert.ok(block.includes(`Read the full case study<span class="sr-only">: ${full}</span>`), `${entry.slug}: button`);
    assert.ok(block.includes(`<span class="sr-only">${full} on `), `${entry.slug}: profile link`);
    // her own words keep the first name alone
    assert.ok(block.includes(`<p class="voice__says caps">${entry.name} says</p>`), `${entry.slug}: says`);
    // the head of her page, the tab and the link preview: the full name
    const page = decode(built.pages[`${entry.slug}/index.html`]);
    assert.ok(between(page, '<header class="container story__head">', '</header>').includes(`<p class="who__name">${full}</p>`), `${entry.slug}: page head`);
    assert.ok(page.match(/<title>([^<]*)<\/title>/)[1].startsWith(`${full}: `), `${entry.slug}: tab`);
    assert.ok(page.match(/<meta property="og:title" content="([^"]*)">/)[1].startsWith(`${full}: `), `${entry.slug}: og:title`);
    // the cards of More case studies on the other pages: the first name with the initial
    for (const other of content.cases.filter((o) => o.slug !== entry.slug)) {
      const card = between(decode(built.pages[`${other.slug}/index.html`]), `<a class="more-card" href="../${entry.slug}/">`, '</a>');
      assert.ok(card.includes(`<span class="more-card__name caps">${short}</span>`), `${entry.slug}: card on ${other.slug}`);
    }
  }
});

// The sentences of the three blocks, as PROMPT 06 (2.4) counts them
const SENTENCES = {
  rimma: [4, 4, 3],
  kateryna: [2, 3, 1],
  anna: [4, 3, 2],
  angela: [4, 4, 4],
  dorottya: [4, 4, 4],
};

test('in the short version every line of a block is a paragraph of its own, one sentence per line', () => {
  const home = built.pages['index.html'];
  for (const entry of content.cases) {
    const steps = between(home, `id="${entry.slug}"`, '<div class="voice">').split('<li class="path__step">').slice(1);
    assert.deepEqual(steps.map((step) => (step.match(/<p>/g) || []).length), SENTENCES[entry.slug], entry.slug);
    ['challenge', 'transformation', 'result'].forEach((part, i) => {
      const lines = entry.short[part].split('\n').filter((line) => line.trim());
      assert.equal(lines.length, SENTENCES[entry.slug][i], `${entry.slug} ${part}: lines in the file`);
    });
  }
  assert.equal(linesHtml('One.\nTwo *two*.\n\nThree.'), '<p>One.</p>\n        <p>Two <em>two</em>.</p>\n        <p>Three.</p>');
});

test('Rimma: prospects in the third block; her words on the main page are one speech without inner quotes', () => {
  const rimma = content.cases.find((entry) => entry.slug === 'rimma');
  assert.ok(rimma.short.result.includes('with several other prospects in motion'));
  assert.ok(!rimma.short.result.includes('offers'));
  assert.equal(rimma.short.quote, '**“Every month felt like six months.** The scale that once felt enormous has become normal for me. I know where I’m going. I feel supported. I’m on this path, and I’m not alone.”');
  const voice = between(built.pages['index.html'], 'id="rimma"', '</article>');
  assert.equal((between(voice, '<blockquote class="voice__text">', '</blockquote>').match(/[“”]/g) || []).length, 2, 'one opening and one closing quote');
});

test('the | mark of the closing phrase gives a signature line under it and never shows', () => {
  assert.deepEqual(closingParts(content.site.labels.closing_text), {
    phrase: 'Strategic mentoring for high-achieving women leaders who want more influence, visibility, and sustainable growth',
    sign: 'Mosaic of Life Method™',
  });
  for (const name of ['index.html', 'rimma/index.html', 'angela/index.html']) {
    const band = decode(between(built.pages[name], '<div class="closing', '</div>\n</div>'));
    assert.ok(band.replace(/<span class="nowrap">([^<]*)<\/span>/g, '$1').includes('<p class="closing__text">Strategic mentoring for high-achieving women leaders who want more influence, visibility, and sustainable growth</p>'), name);
    assert.ok(band.includes('<p class="closing__sign caps">Mosaic of Life Method™</p>'), name);
    assert.ok(!band.includes('|'), `${name}: no mark`);
  }
  assert.ok(decode(built.pages['index.html']).includes('strategic mentoring for high-achieving women leaders'), 'the description of the main page says the same');
  assert.deepEqual(closingParts('Only a phrase'), { phrase: 'Only a phrase', sign: '' });
});

test('a closing phrase without the mark stands alone; two marks stop the build', async () => {
  const one = await buildInto({ patch: (c) => { c.site.labels.closing_text = 'Strategic mentoring for high-achieving women leaders'; } });
  try {
    assert.ok(!one.pages['index.html'].includes('closing__sign'));
  } finally {
    await one.cleanup();
  }
  const c = await loadContent();
  c.site.labels.closing_text = 'A | B | C';
  assert.ok(checkContent(c).errors.some((e) => /closing_text: has 2 \| marks/.test(e)));
});
