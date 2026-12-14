// The text check against Julia's documents: are the words on the site her words and her
// clients' words? Takes the text of every source PDF through pdftotext, the text of freshly
// built pages, brings both to one form by the typographic rules of PROMPT 01 (5.4: quotes,
// spaces, U+2011, invisible characters, the decimal comma) and compares them word by word.
// Every difference that remains is printed with its reason (a long dash replaced, a heading
// written in sentence case, one of the agreed edits of table 5.5); a difference without a
// reason is printed as UNEXPLAINED and makes the script fail.
//
// Long versions: the whole case page against the whole document. Short versions of Kateryna,
// Anna and Dorottya: the three blocks and the quote against the print of the Gamma page.
// Short versions of Rimma and Angela: against section 6 of PROMPT 01, character for character,
// except the colon of "{name} says:", which PROMPT 02 (4.5) takes away now that the label
// stands on a line of its own (the word list shows that difference with its reason). The
// marks of PROMPT 02 in the case files (| in a title, ** before the large line of a quote)
// never reach the page, so they never reach this check.
//
// Needs pdftotext (poppler). The PDFs are not in the repository, so this is not part of
// npm test. Run: npm run verify -- "<folder with the PDFs and PROMPT 01>"
// (default: the folder above the repository). --out <file> also writes the report there.

import { execFileSync } from 'node:child_process';
import { readFile, writeFile, mkdtemp, rm, stat, readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT } from '../src/content.mjs';
import { build } from '../src/build.mjs';

// The source documents of each case (file names as Julia sent them) and what the page head
// replaces: the first line of the document ("Case Study: Kateryna G." and the like).
export const SOURCES = {
  rimma: { pdf: 'DRAFT_Case Study Rimma.pdf', header: 'Case Study', short: 'prompt' },
  kateryna: { pdf: 'Kate. Case Study.pdf', header: 'Case Study: Kateryna G.', short: 'gamma' },
  anna: { pdf: 'Anna. Case Study .pdf', header: 'Case study: Anna B.', short: 'gamma' },
  angela: { pdf: 'Angela. Case Study.pdf', header: 'Angela. Case Study', short: 'prompt' },
  dorottya: { pdf: 'Dorottya. Case Study.pdf', header: 'Case Study: Dorottya B.', short: 'gamma' },
};
export const GAMMA_PDF = '3 short cases.pdf';
// The task file of the session (PROMPT 01), found by its name in the same folder.
export const PROMPT_FILE = /^PROMPT 01\b.*\.md$/;

// The agreed edits of table 5.5, each with the words of the source and of the site.
export const AGREED = [
  { name: 'kateryna', version: 'long', src: /^Katerina/, site: /^Kateryna/, reason: '5.5: Katerina written Kateryna' },
  { name: 'dorottya', version: 'short', srcText: 'from the industry regarding her new, more authoritative status.', reason: '5.5: the tail glued on from Anna\'s case removed' },
  { name: 'rimma', version: 'long', srcPattern: /^\([\u0400-\u04FF\s]+\)$/, reason: '5.5: the service note in Russian after "Rimma says" removed' },
  { name: 'rimma', version: 'long', srcWord: 'me"', siteWord: 'me."', reason: '5.5: full stop inside the quotes of the last quote, as in the other seven' },
  // every short version: the label of the client's words lost its colon in PROMPT 02
  { name: '*', version: 'short*', srcWord: 'says:', siteWord: 'says', reason: 'PROMPT 02 4.5: the label "{name} says" stands on a line of its own, without the colon' },
  // Julia's edits of 14 December (PROMPT 06) in Rimma's short version
  { name: 'rimma', version: 'short (section 6)', srcWord: 'offers', siteWord: 'prospects', reason: 'PROMPT 06 2.2: offers became prospects (Julia, 14 Dec)' },
  { name: 'rimma', version: 'short (section 6)', unquote: true, reason: 'PROMPT 06 2.3: the quotes between the sentences of her words removed, one speech (Julia, 14 Dec)' },
];

// The label of the client's words as PROMPT 02 writes it, applied to a text of section 6
// before the character comparison.
export const labelWithoutColon = (text, name) => text.replace(`${name} says:`, `${name} says`);

// A text of section 6 with every agreed edit applied, for the character comparison: the label
// without its colon (PROMPT 02), and Julia's edits of 14 December in Rimma's short version
// (PROMPT 06): "offers" became "prospects", her four quotes became one speech.
export function section6Agreed(text, name) {
  let out = labelWithoutColon(text, name);
  if (name === 'Rimma') {
    out = out.replace('with several other offers in motion', 'with several other prospects in motion');
    out = out.replace(/\u201D \u201C/g, ' ');
  }
  return out;
}

// ---- text of the sources ----------------------------------------------------------------

function pdfText(file) {
  try {
    return execFileSync('pdftotext', ['-raw', '-enc', 'UTF-8', file, '-'], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error('pdftotext is not installed (brew install poppler)');
    throw error;
  }
}

// Joins the lines of a PDF text into one stream: a line ending in a letter and a hyphen
// ("self-" + "created") is joined without a space, list bullets become "-".
export function joinLines(lines) {
  let out = '';
  for (const raw of lines) {
    const line = raw.replace(/^[\u25CF\u2022]\s*/, '- ').trim();
    if (!line) continue;
    if (/[A-Za-z]-$/.test(out) && /^[a-z]/.test(line)) out += line;
    else out += (out ? ' ' : '') + line;
  }
  return out;
}

// The rules of 5.4 that never change a word, applied to both sides: quotes, invisible
// characters, U+2011, non-breaking spaces, spaces around punctuation, the decimal comma; long
// dashes stand apart as their own word, so their replacement shows up and gets its reason.
export function normalize(text) {
  return String(text)
    .normalize('NFC')
    .replace(/\uFB01/g, 'fi').replace(/\uFB02/g, 'fl')
    .replace(/\u2011/g, '-')
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/[\u201C\u201D\u201E"]/g, '"')
    .replace(/[\u2018\u2019']/g, "'")
    .replace(/(\d),(\d)(?!\d)/g, '$1.$2')
    .replace(/\s*[\u2013\u2014]\s*/g, ' \u2014 ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?)])/g, '$1')
    .replace(/([(])\s+/g, '$1')
    .replace(/([a-z])([.:,])([A-Za-z0-9])/g, '$1$2 $3')
    .trim();
}

const words = (text) => normalize(text).split(' ').filter(Boolean);
const letters = (list) => list.join(' ').toLowerCase().replace(/[^a-z0-9\u0400-\u04FF]+/g, '');

// ---- text of the built pages ------------------------------------------------------------

const decode = (s) => s.replace(/&ldquo;/g, '\u201C').replace(/&rdquo;/g, '\u201D').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

// The text of a piece of the page as tokens; heading words carry a flag. Text runs inside one
// block (a paragraph, a heading, a list item) are joined across inline tags first, so a comma
// after an italic word stays on that word. Ordered lists get their numbers back ("1."),
// unordered ones a "-", as the documents write them; the path of the three steps (class
// "path") is a list for the layout only and gets no marks.
const BLOCKS = new Set(['p', 'li', 'h1', 'h2', 'h3', 'h4', 'div', 'section', 'article', 'blockquote', 'figure', 'ul', 'ol', 'br', 'header', 'footer', 'main']);
export function pageTokens(html) {
  const cleaned = html
    .replace(/<span class="tag[^"]*">[^<]*<\/span>/g, '')
    .replace(/<span class="(?:quote|testimonial|voice)__mark"[^>]*>[^<]*<\/span>/g, '')
    .replace(/<span class="path__dot"[^>]*>[^<]*<\/span>/g, '')
    .replace(/<svg[\s\S]*?<\/svg>/g, '')
    .replace(/<span class="sr-only">[^<]*<\/span>/g, '');
  const tokens = [];
  const lists = [];
  let heading = false;
  let run = '';
  const flush = () => {
    for (const word of words(decode(run))) tokens.push({ w: word, h: heading });
    run = '';
  };
  const re = /<(\/?)([a-z0-9]+)([^>]*)>|([^<]+)/g;
  let m;
  while ((m = re.exec(cleaned))) {
    if (m[4] !== undefined) {
      run += m[4];
      continue;
    }
    const [closing, tag] = [m[1] === '/', m[2]];
    if (!BLOCKS.has(tag)) continue;
    flush();
    if (/^h[1-6]$/.test(tag)) heading = !closing;
    if (tag === 'ol' || tag === 'ul') {
      if (!closing) lists.push({ tag, n: 0, marks: !/class="path"/.test(m[3]) });
      else lists.pop();
    }
    if (tag === 'li' && !closing) {
      const list = lists[lists.length - 1];
      list.n += 1;
      if (list.marks) tokens.push({ w: list.tag === 'ol' ? `${list.n}.` : '-', h: false });
    }
  }
  flush();
  return tokens;
}

// The plain text of a piece of the page, every character as it stands, spaces collapsed.
// Inline tags (span, em, strong, a) join their text without a space; block tags stand for one.
export function strictText(html) {
  return decode(html
    .replace(/<span class="tag[^"]*">[^<]*<\/span>/g, '')
    .replace(/<span class="(?:quote|testimonial|voice)__mark"[^>]*>[^<]*<\/span>/g, '')
    .replace(/<span class="path__dot"[^>]*>[^<]*<\/span>/g, '')
    .replace(/<svg[\s\S]*?<\/svg>/g, '')
    .replace(/<span class="sr-only">[^<]*<\/span>/g, '')
    .replace(/<\/?(?:span|em|strong|a)\b[^>]*>/g, '')
    .replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

const between = (html, start, end) => {
  const a = html.indexOf(start);
  if (a < 0) throw new Error(`page part not found: ${start}`);
  const b = html.indexOf(end, a);
  return html.slice(a, b < 0 ? undefined : b);
};

// ---- comparison --------------------------------------------------------------------------

// Longest common subsequence of two word lists; returns the differing stretches (hunks).
export function diff(a, b, same = (x, y) => x === y) {
  const n = a.length;
  const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1) for (let j = m - 1; j >= 0; j -= 1) dp[i][j] = same(a[i], b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const hunks = [];
  let i = 0;
  let j = 0;
  let cur = null;
  const flush = () => { if (cur) hunks.push(cur); cur = null; };
  while (i < n || j < m) {
    if (i < n && j < m && same(a[i], b[j])) { flush(); i += 1; j += 1; continue; }
    if (!cur) cur = { at: i, atSite: j, src: [], site: [] };
    if (j < m && (i >= n || dp[i][j + 1] >= dp[i + 1][j])) { cur.site.push(b[j]); j += 1; } else { cur.src.push(a[i]); i += 1; }
  }
  flush();
  return hunks;
}

// A hunk of the same number of words on both sides is explained word by word: each pair is a
// heading word in sentence case (rule 6) or an agreed spelling (5.5); several reasons join.
function explainWords(hunk, { name, version, isTitle }) {
  if (!hunk.src.length || hunk.src.length !== hunk.site.length) return null;
  const reasons = new Set();
  for (let k = 0; k < hunk.src.length; k += 1) {
    const one = explain({ src: [hunk.src[k]], site: [hunk.site[k]] }, { name, version, isTitle }, false);
    if (!one) return null;
    reasons.add(one);
  }
  return [...reasons].join('; ');
}

function explain(hunk, { name, version, isTitle }, wordByWord = true) {
  const src = hunk.src;
  const site = hunk.site.map((t) => t.w);
  const srcText = src.join(' ');
  const applies = (e) => (e.name === name || e.name === '*') && (e.version === version || (e.version === 'short*' && version.startsWith('short')));
  for (const edit of AGREED.filter(applies)) {
    if (edit.srcText && normalize(edit.srcText) === srcText && site.length === 0) return edit.reason;
    if (edit.srcPattern && edit.srcPattern.test(srcText) && site.length === 0) return edit.reason;
    if (edit.srcWord && srcText === edit.srcWord && site.join(' ') === edit.siteWord) return edit.reason;
    if (edit.unquote && src.length === site.length && src.every((w, k) => w.replace(/"/g, '') === site[k].replace(/"/g, ''))) return edit.reason;
    if (edit.src && src.length === site.length && src.length > 0 && src.every((w, k) => edit.src.test(w) && site[k] === w.replace(edit.src, edit.site.source.slice(1)))) return edit.reason;
  }
  if (src.includes('\u2014')) {
    const rest = src.filter((w) => w !== '\u2014');
    if (letters(rest) === letters(site)) return 'rule 2: long dash replaced';
  }
  if (srcText === '***' && site.length === 0) return '5.3: the *** line is the start of the testimonial block';
  if (isTitle && letters(src) === letters(site)) return '5.5: the title of the case (one title, written as in table 5.5)';
  if (hunk.site.length && hunk.site.every((t) => t.h) && letters(src) === letters(site)) return 'rule 6: heading in sentence case, no colon or full stop after it';
  return wordByWord ? explainWords(hunk, { name, version, isTitle }) : null;
}

function context(list, at, before = 4) {
  return list.slice(Math.max(0, at - before), at).join(' ');
}

export function compare({ name, version, srcText, siteTokens, titleRange = null }) {
  const src = words(srcText);
  const hunks = diff(src, siteTokens, (x, y) => x === y.w);
  const rows = hunks.map((hunk) => {
    const isTitle = titleRange ? hunk.atSite >= titleRange[0] && hunk.atSite <= titleRange[1] : false;
    const reason = explain(hunk, { name, version, isTitle });
    const dash = hunk.src.includes('\u2014');
    return {
      source: hunk.src.join(' '),
      site: hunk.site.map((t) => t.w).join(' '),
      before: context(src, hunk.at),
      after: src.slice(hunk.at + hunk.src.length, hunk.at + hunk.src.length + 4).join(' '),
      reason: reason || 'UNEXPLAINED',
      dash,
    };
  });
  const counted = siteTokens.filter((t) => /[A-Za-z0-9]/.test(t.w)).length;
  return { name, version, words: counted, rows };
}

// ---- the sources cut into cases ----------------------------------------------------------

// The print of the Gamma page cut into cases: a case starts at "The Challenge" after its
// title line ("Kateryna: From chaos ...", printed several times over) and stops at the title
// line of the next case.
export function gammaSegments(text, names) {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  const segments = {};
  let current = null;
  let titled = null;
  for (const line of lines) {
    const title = names.find((name) => line.startsWith(`${name}:`));
    if (title) {
      current = null;
      titled = title;
      continue;
    }
    if (line === 'The Challenge' && titled) {
      current = titled;
      segments[current] = [];
      titled = null;
    }
    if (current) segments[current].push(line);
  }
  return Object.fromEntries(Object.entries(segments).map(([name, segLines]) => [name, joinLines(segLines)]));
}

export function promptShort(promptText, name) {
  const section = promptText.split(/^## 6\./m)[1].split(/^## 7\./m)[0];
  const part = section.split(new RegExp(`^### ${name}\\s*$`, 'm'))[1];
  const block = part.match(/```\n([\s\S]*?)\n```/);
  if (!block) throw new Error(`PROMPT 01: no text block for ${name} in section 6`);
  return block[1];
}

// ---- run ---------------------------------------------------------------------------------

export async function verify(folder) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'case-studies-verify-'));
  try {
    const { cases } = await build({ distDir: dir, quiet: true });
    const home = await readFile(path.join(dir, 'index.html'), 'utf8');
    const gamma = gammaSegments(pdfText(path.join(folder, GAMMA_PDF)), cases.map((entry) => entry.name));
    const promptName = (await readdir(folder)).find((name) => PROMPT_FILE.test(name));
    const prompt = promptName ? await readFile(path.join(folder, promptName), 'utf8') : null;
    const results = [];
    for (const entry of cases) {
      const source = SOURCES[entry.slug];
      if (!source) {
        results.push({ name: entry.slug, version: 'all', words: 0, rows: [{ source: '', site: '', reason: 'UNEXPLAINED: no source document is listed for this case in scripts/verify-text.mjs', dash: false }] });
        continue;
      }
      // long version: the page head (title), the story, the testimonial
      const page = await readFile(path.join(dir, entry.slug, 'index.html'), 'utf8');
      const titleTokens = pageTokens(between(page, '<h1 class="story__title"', '</h1>'));
      const bodyTokens = pageTokens(between(page, '<div class="container story__body">', '<div class="closing'));
      const longSource = joinLines(pdfText(path.join(folder, source.pdf)).split('\n'));
      const long = compare({ name: entry.slug, version: 'long', srcText: longSource, siteTokens: [...titleTokens, ...bodyTokens], titleRange: [0, titleTokens.length] });
      // the head line of the document ("Case Study: Kateryna G.") stands in the page head
      long.rows = long.rows.map((row) => (row.reason === 'UNEXPLAINED' && row.source === normalize(source.header) && row.site === '' ? { ...row, reason: '5.5: the head line of the document becomes the page head (Case study and the name)' } : row));
      results.push(long);
      // short version: three blocks and the quote
      const article = between(home, `id="${entry.slug}"`, '</article>');
      const shortPart = article.slice(article.indexOf('<ol class="path"'), article.indexOf('<p class="voice__more">'));
      const shortTokens = pageTokens(shortPart);
      if (source.short === 'gamma') {
        results.push(compare({ name: entry.slug, version: 'short', srcText: gamma[entry.name] || '', siteTokens: shortTokens }));
      } else if (prompt) {
        const text = promptShort(prompt, entry.name);
        const result = compare({ name: entry.slug, version: 'short (section 6)', srcText: text, siteTokens: shortTokens });
        // section 6 is carried over character for character: the plain text must be identical
        const strict = strictText(shortPart);
        const wanted = section6Agreed(text.replace(/\s+/g, ' ').trim(), entry.name);
        if (strict !== wanted) {
          let k = 0;
          while (k < strict.length && strict[k] === wanted[k]) k += 1;
          result.rows.push({ source: wanted.slice(Math.max(0, k - 30), k + 30), site: strict.slice(Math.max(0, k - 30), k + 30), before: '', after: '', reason: 'UNEXPLAINED: not character for character with section 6', dash: false });
        }
        results.push(result);
      }
    }
    return results;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// The long dash itself never goes into the printout (it would travel on into a report): it is
// shown as [long dash].
const shown = (text) => String(text).replace(/\u2014/g, '[long dash]');

export function formatReport(results) {
  const lines = ['| Case | Version | Words checked | Differences | Unexplained |', '| --- | --- | --- | --- | --- |'];
  for (const r of results) lines.push(`| ${r.name} | ${r.version} | ${r.words} | ${r.rows.length} | ${r.rows.filter((row) => row.reason.startsWith('UNEXPLAINED')).length} |`);
  lines.push('');
  for (const r of results) {
    if (!r.rows.length) continue;
    lines.push(`${r.name}, ${r.version}:`);
    for (const row of r.rows) lines.push(`  - source "${shown(row.source)}" -> site "${row.site}"  [${row.reason}]  (context: ...${shown(row.before)} | ${shown(row.after)}...)`);
    lines.push('');
  }
  const dashes = results.flatMap((r) => r.rows.filter((row) => row.dash).map((row) => ({ ...row, name: r.name, version: r.version })));
  lines.push(`Long dashes replaced: ${dashes.length}`);
  for (const d of dashes) lines.push(`  - ${d.name}, ${d.version}: "...${shown(d.before)} ${shown(d.source)} ${shown(d.after)}..." -> "${d.site}"`);
  return lines.join('\n');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const outAt = args.indexOf('--out');
  const out = outAt >= 0 ? args[outAt + 1] : null;
  const folder = path.resolve(args.find((arg, i) => !arg.startsWith('--') && i !== outAt + 1) || path.join(ROOT, '..'));
  try {
    if (!(await stat(path.join(folder, GAMMA_PDF)).catch(() => null))) throw new Error(`${folder}: the PDFs are not there (looked for "${GAMMA_PDF}")`);
    const results = await verify(folder);
    const text = formatReport(results);
    console.log(text);
    if (out) await writeFile(out, `${text}\n`, 'utf8');
    const unexplained = results.reduce((sum, r) => sum + r.rows.filter((row) => row.reason.startsWith('UNEXPLAINED')).length, 0);
    console.log(`\n${unexplained ? `${unexplained} UNEXPLAINED difference(s)` : 'No unexplained differences'}`);
    if (unexplained) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
