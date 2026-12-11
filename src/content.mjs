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
