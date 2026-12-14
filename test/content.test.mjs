import test from 'node:test';
import assert from 'node:assert/strict';
import { loadContent, ordered } from '../src/content.mjs';
import { checkContent, checkFolder, caseDescription, DESCRIPTION_MAX } from '../src/check.mjs';
import { firstSentences } from '../src/markdown.mjs';
import { build } from '../src/build.mjs';
import { tempDir } from './helpers.mjs';
import { rm } from 'node:fs/promises';

const fresh = async () => loadContent();
const errorsOf = (content, photos) => checkContent(content, { photos }).errors;

test('the content passes the check, with the five draft marks of PROMPT 01 (5.7) and no TODO', async () => {
  const { result } = await checkFolder();
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.todos, []);
  assert.deepEqual([...result.drafts].sort(), [
    'content/cases/angela.md short',
    'content/cases/rimma.md full',
    'content/cases/rimma.md quote',
    'content/cases/rimma.md short',
    'content/site.yaml labels.closing_text',
  ]);
});

test('the cases come in the order Julia set: Rimma, Kateryna, Anna, Angela, Dorottya', async () => {
  const { cases } = await fresh();
  assert.deepEqual(ordered(cases).map((entry) => entry.name), ['Rimma', 'Kateryna', 'Anna', 'Angela', 'Dorottya']);
});

test('with published: true a draft mark stops the build with a clear message', async () => {
  const dir = await tempDir();
  try {
    await assert.rejects(build({ distDir: dir, quiet: true, patch: (content) => { content.site.published = true; } }), /Content check failed/);
    const { site, cases } = await fresh();
    site.published = true;
    const errors = checkContent({ site, cases }).errors;
    assert.ok(errors.some((e) => e.includes('rimma.md full') && e.includes('still marked draft')), errors.join('\n'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('with published: true and no marks left the build goes through: indexable, with a sitemap', async () => {
  const dir = await tempDir();
  try {
    const { files } = await build({
      distDir: dir,
      quiet: true,
      patch: (content) => {
        content.site.published = true;
        content.site.draft = [];
        for (const entry of content.cases) entry.draft = [];
      },
    });
    assert.ok(!files['index.html'].includes('noindex'));
    assert.ok(!files['index.html'].includes('tag--draft'));
    assert.ok(files['sitemap.xml'].includes('<loc>https://case-studies.juliakrylova.com/rimma/</loc>'));
    assert.ok(files['robots.txt'].includes('Sitemap: https://case-studies.juliakrylova.com/sitemap.xml'));
    assert.equal(files.CNAME, 'case-studies.juliakrylova.com\n', 'CNAME in the published mode too');
    assert.ok(files['404.html'].includes('noindex'), 'the 404 page is never indexed');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('with published: true the word TODO stops the build', async () => {
  const { site, cases } = await fresh();
  site.published = true;
  site.draft = [];
  for (const entry of cases) entry.draft = [];
  const kateryna = cases.find((entry) => entry.slug === 'kateryna');
  kateryna.short.result = `${kateryna.short.result} TODO`;
  const errors = checkContent({ site, cases }).errors;
  assert.equal(errors.length, 1);
  assert.match(errors[0], /kateryna\.md short\.result: still contains TODO/);
});

test('the check finds every forbidden character and link', async () => {
  const cases = [
    ['a long dash', (c) => { c.cases[0].short.result += ' a \u2014 b'; }, /long dash/],
    ['an en dash', (c) => { c.cases[0].body += '\n1990\u20132000\n'; }, /long dash/],
    ['Cyrillic', (c) => { c.cases[0].short.quote += ' \u0442\u0435\u0441\u0442'; }, /Cyrillic/],
    ['U+2011', (c) => { c.cases[0].title = 'six\u2011figure'; }, /non-breaking hyphen/],
    ['U+200B', (c) => { c.cases[0].body += '\n- item\u200B\n'; }, /invisible character/],
    ['a straight quote', (c) => { c.site.labels.more = 'More "case" studies'; }, /straight quote/],
    // the forbidden hosts are put together here, so the repository itself holds no such address
    ['a Google Docs link', (c) => { c.cases[0].profile.url = `https://${['docs', 'google', 'com'].join('.')}/document/d/x`; }, /Google Docs or Gamma/],
    ['a Gamma link', (c) => { c.cases[0].short.result += ` ${['gamma', 'app'].join('.')}/docs/x`; }, /Google Docs or Gamma/],
    ['an http link', (c) => { c.cases[0].profile.url = 'http://www.linkedin.com/in/x'; }, /https:\/\//],
    ['HTML in the text', (c) => { c.cases[0].body += '\n<b>bold</b>\n'; }, /contains HTML/],
    ['a link in the text', (c) => { c.cases[0].body += '\n[here](https://example.com)\n'; }, /contains a link/],
    ['a quote the wrong way round', (c) => { c.cases[0].short.result += ' word\u201C'; }, /opening quote/],
  ];
  for (const [what, change, pattern] of cases) {
    const content = await fresh();
    change(content);
    const errors = errorsOf(content);
    assert.ok(errors.some((e) => pattern.test(e)), `${what}: ${errors.join(' | ') || 'no error'}`);
  }
});

test('the check finds missing fields, double addresses and orders, a missing photo and a crop outside the photo', async () => {
  const { photos } = await checkFolder();
  const runs = [
    ['missing title', (c) => { delete c.cases[0].title; }, /title: must be a non-empty text/],
    ['double slug', (c) => { c.cases[1].slug = 'rimma'; }, /slug/],
    ['double order', (c) => { c.cases[1].order = c.cases[0].order; }, /order: .* is already used/],
    ['missing photo', (c) => { c.cases[0].photo = 'nobody.jpg'; }, /not in content\/photos/],
    ['crop outside', (c) => { c.cases[0].crop = { left: 500, top: 0, size: 600 }; }, /does not fit in the photo/],
    ['unknown draft part', (c) => { c.cases[0].draft = ['everything']; }, /is not one of short, quote, full/],
    ['no testimonial line', (c) => { c.cases[0].body = c.cases[0].body.replace('***', ''); }, /exactly one \*\*\* line/],
    ['a # heading', (c) => { c.cases[0].body = `# Big\n\n${c.cases[0].body}`; }, /only ## and ### are allowed/],
    ['a reserved address', (c) => { c.cases[0].slug = 'img'; }, /folder of the site/],
  ];
  for (const [what, change, pattern] of runs) {
    const content = await fresh();
    change(content);
    const errors = errorsOf(content, photos);
    assert.ok(errors.some((e) => pattern.test(e)), `${what}: ${errors.join(' | ') || 'no error'}`);
  }
});

test('the description of a case page: the first sentences of The Challenge, up to 160 characters, never cut inside a sentence', async () => {
  const { cases } = await fresh();
  for (const entry of cases) {
    const description = caseDescription(entry);
    assert.ok(description.length > 40 && description.length <= DESCRIPTION_MAX, `${entry.slug}: ${description.length}`);
    assert.match(description, /[.!?\u201D]$/, `${entry.slug} ends with a full sentence`);
    assert.ok(!description.includes('*'), 'no Markdown marks');
  }
  assert.equal(firstSentences('One. Two two. Three three three.', 14), 'One. Two two.');
  assert.equal(firstSentences('A very long first sentence.', 10), '');
});
