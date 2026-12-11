// Shared helpers of the tests: one build into a temporary folder per test file, the pages of
// that build, and a few small readers of our own HTML (the pages are ours, regular and simple,
// so regular expressions are enough).

import { mkdtemp, readFile, readdir, rm, cp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { build } from '../src/build.mjs';
import { ROOT } from '../src/content.mjs';

export async function tempDir(prefix = 'case-studies-test-') {
  return mkdtemp(path.join(os.tmpdir(), prefix));
}

// Builds into a fresh folder and returns the folder, the build result and every html page.
export async function buildInto(options = {}) {
  const dir = options.distDir || (await tempDir());
  const result = await build({ quiet: true, ...options, distDir: dir });
  const pages = {};
  for (const name of Object.keys(result.files).filter((file) => file.endsWith('.html'))) pages[name] = await readFile(path.join(dir, name), 'utf8');
  return { dir, result, pages, cleanup: () => rm(dir, { recursive: true, force: true }) };
}

// A copy of content/ in a temporary folder, for tests that add or change a case.
export async function contentCopy() {
  const dir = await tempDir('case-studies-content-');
  await cp(path.join(ROOT, 'content'), dir, { recursive: true });
  return { dir, write: (rel, text) => writeFile(path.join(dir, rel), text, 'utf8'), cleanup: () => rm(dir, { recursive: true, force: true }) };
}

export async function listFiles(dir, base = dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await listFiles(full, base)));
    else out.push(path.relative(base, full));
  }
  return out;
}

// Every tag of a kind with its attributes: [{ attrs: { href: ... }, raw }]
export function tags(html, name) {
  const out = [];
  const re = new RegExp(`<${name}\\b([^>]*)>`, 'g');
  let m;
  while ((m = re.exec(html))) {
    const attrs = {};
    const attrRe = /([a-zA-Z:-]+)(?:="([^"]*)")?/g;
    let a;
    while ((a = attrRe.exec(m[1]))) attrs[a[1]] = a[2] ?? '';
    out.push({ attrs, raw: m[0], index: m.index });
  }
  return out;
}

// Every address the page uses: href, src, srcset entries and url() in style attributes.
export function addresses(html) {
  const out = [];
  for (const m of html.matchAll(/\s(href|src)="([^"]*)"/g)) out.push({ kind: m[1], value: m[2] });
  for (const m of html.matchAll(/\ssrcset="([^"]*)"/g)) for (const part of m[1].split(',')) out.push({ kind: 'srcset', value: part.trim().split(/\s+/)[0] });
  for (const m of html.matchAll(/url\(([^)]*)\)/g)) out.push({ kind: 'url', value: m[1].replace(/["']/g, '') });
  return out;
}

export const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

// Heading levels of a page in order: [1, 2, 3, 2, ...]
export const headingLevels = (html) => [...html.matchAll(/<h([1-6])\b/g)].map((m) => Number(m[1]));
