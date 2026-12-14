// Reading the content: content/site.yaml (settings, links, every label of the interface) and
// one Markdown file per case in content/cases: a yaml head between two lines of --- (order,
// address, name, title, photo and its crop, profile link, the short version) and, under it, the
// full case study in Markdown. The cases are sorted by their order field, not by file name.

import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from 'js-yaml';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CONTENT_DIR = path.join(ROOT, 'content');

export function contentPaths(contentDir = CONTENT_DIR) {
  return {
    dir: contentDir,
    site: path.join(contentDir, 'site.yaml'),
    cases: path.join(contentDir, 'cases'),
    photos: path.join(contentDir, 'photos'),
  };
}

// Splits a case file into the yaml head and the Markdown body.
export function splitFile(text, file) {
  const normalized = text.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '');
  const match = normalized.match(/^---\n([\s\S]*?)\n---[ \t]*(?:\n([\s\S]*))?$/);
  if (!match) throw new Error(`${file}: the file must start with a yaml head between two lines of ---`);
  return { head: match[1], body: match[2] || '' };
}

function readYaml(text, file) {
  try {
    return load(text);
  } catch (error) {
    throw new Error(`${file}: the yaml cannot be read (${error.reason || error.message}, line ${error.mark ? error.mark.line + 1 : '?'})`);
  }
}

// Loads the site file and every case file. A file that cannot be read stops with a message
// naming the file; the shape of what was read is checked by src/check.mjs.
export async function loadContent(contentDir = CONTENT_DIR) {
  const paths = contentPaths(contentDir);
  const site = readYaml(await readFile(paths.site, 'utf8'), 'content/site.yaml');
  const names = (await readdir(paths.cases)).filter((name) => name.endsWith('.md')).sort();
  const cases = [];
  for (const name of names) {
    const file = `content/cases/${name}`;
    const { head, body } = splitFile(await readFile(path.join(paths.cases, name), 'utf8'), file);
    const data = readYaml(head, file);
    cases.push({ ...(data && typeof data === 'object' ? data : {}), file, body });
  }
  return { site: site && typeof site === 'object' ? site : {}, cases, paths };
}

// The cases in the order Julia set (the order field), for the page and the lists.
export const ordered = (cases) => [...cases].sort((a, b) => a.order - b.order);

// Fills {name} and {network} in a label of site.yaml.
export const fill = (template, values) => String(template).replace(/\{(\w+)\}/g, (all, key) => (key in values ? values[key] : all));

// The title of a case in two tones: the | mark splits it into the part before it (where she
// started, set small in grey italic) and the part after it (where she arrived, in full voice).
// Without the mark the whole title is the second part. full: the title as one line, the mark
// gone and the two parts joined by one space (for the tab, the link previews and the cards).
// The shape of the mark (one, words on both sides) is checked by src/check.mjs.
export const TITLE_MARK = '|';
export function titleParts(title) {
  const parts = String(title ?? '').split(TITLE_MARK).map((part) => part.trim());
  if (parts.length === 1) return { from: '', to: parts[0], full: parts[0] };
  return { from: parts[0], to: parts.slice(1).join(' '), full: parts.join(' ') };
}

// The client's words on the main page: the words between ** and ** at the very start of the
// quote are the large line; the rest (the end of that paragraph and the paragraphs after it)
// follows in smaller type. Without the mark there is no large line. The marks are not words:
// they never reach the page.
export const LEAD_MARK = '**';
export function quoteParts(quote) {
  const text = String(quote ?? '');
  if (!text.startsWith(LEAD_MARK)) return { lead: '', rest: text };
  const end = text.indexOf(LEAD_MARK, LEAD_MARK.length);
  if (end < 0) return { lead: '', rest: text };
  return { lead: text.slice(LEAD_MARK.length, end).trim(), rest: text.slice(end + LEAD_MARK.length).replace(/^[ \t]+/, '') };
}

// The three forms of a client's name (PROMPT 06): the first name alone (her own words: "Rimma
// says"); the first name with the initial of the surname, joined by a no-break space ("Rimma D.":
// the row of small faces, the cards of More case studies); the full name ("Rimma Dzhusupova":
// under the portrait of her case, the head of her page, the tab, the link preview, the hidden
// names of the links and the portraits). The surname is required by src/check.mjs.
export const NBSP = String.fromCharCode(0xa0);
export function names(entry) {
  const first = String(entry?.name ?? '').trim();
  const surname = String(entry?.surname ?? '').trim();
  if (!surname) return { first, short: first, full: first };
  return { first, short: `${first}${NBSP}${[...surname][0]}.`, full: `${first} ${surname}` };
}

// The phrase of the closing band and its signature line: the | mark splits them, as in the
// titles of the cases. Without the mark there is no signature.
export function closingParts(text) {
  const [phrase, ...rest] = String(text ?? '').split(TITLE_MARK);
  return { phrase: phrase.trim(), sign: rest.join(' ').trim() };
}
