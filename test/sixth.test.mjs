import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { buildInto, contentCopy, listFiles } from './helpers.mjs';

// A sixth case added the way README tells Julia: one Markdown file and one photo, no code.
// It lives only in a temporary copy of content/ and never reaches the repository.
test('a sixth case file appears on the main page, gets its own page and a card in More case studies', async () => {
  const copy = await contentCopy();
  let built;
  try {
    const dorottya = await readFile(path.join(copy.dir, 'cases', 'dorottya.md'), 'utf8');
    const sixth = dorottya
      .replace(/^order: 5$/m, 'order: 6')
      .replace(/^slug: dorottya$/m, 'slug: test-sixth')
      .replace(/^name: Dorottya$/m, 'name: Testcase')
      .replace(/^title: .*$/m, 'title: A temporary sixth case, only for this test');
    await copy.write('cases/test-sixth.md', sixth);
    built = await buildInto({ contentDir: copy.dir });
    const home = built.pages['index.html'];
    const articles = [...home.matchAll(/<article class="case[^"]*" id="([a-z0-9-]+)"/g)].map((m) => m[1]);
    assert.deepEqual(articles, ['rimma', 'kateryna', 'anna', 'angela', 'dorottya', 'test-sixth']);
    assert.equal((home.match(/<a class="face"/g) || []).length, 6, 'six faces in the row');
    assert.deepEqual([...home.matchAll(/<span class="case__num">(\d+)<\/span>/g)].map((m) => m[1]), ['01', '02', '03', '04', '05', '06'], 'numbered 01 to 06');
    assert.ok(built.pages['test-sixth/index.html'].includes('<span class="case__num">06</span>'), 'its page carries 06');
    assert.ok(built.pages['test-sixth/index.html'].includes('A temporary sixth case, only for this test'));
    const more = [...built.pages['rimma/index.html'].matchAll(/<a class="more-card" href="\.\.\/([a-z0-9-]+)\/">/g)].map((m) => m[1]);
    assert.deepEqual(more, ['kateryna', 'anna', 'angela', 'dorottya', 'test-sixth']);
    const files = await listFiles(built.dir);
    assert.equal(files.filter((name) => name.startsWith('img/test-sixth-')).length, 16, 'its portraits are made');
  } finally {
    if (built) await built.cleanup();
    await copy.cleanup();
  }
});
