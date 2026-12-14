// Content check: the shape of content/site.yaml and of every case file, the photos and their
// crops, the links, the characters that must not reach a page, and the list of draft and TODO
// marks. Run with npm run check; the build runs it first and stops on any error.
//
//   draft  a text that waits for Julia's yes: the draft list in a case file (short, quote,
//          full) or in site.yaml (a label name). Shown as a small "draft" tag while
//          published is false.
//   TODO   a text that does not exist yet: the word TODO anywhere in the content.
//
// With published: true any draft or TODO stops the build, so an unapproved text never goes
// out without its tag.

import path from 'node:path';
import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { loadContent, CONTENT_DIR, titleParts, closingParts, TITLE_MARK, LEAD_MARK } from './content.mjs';
import { outline, firstSentences } from './markdown.mjs';

export const CASE_DRAFT_PARTS = ['short', 'quote', 'full'];
export const SHORT_PARTS = ['challenge', 'transformation', 'result', 'quote'];
export const LABELS = [
  'brand', 'book_call', 'book_call_hidden', 'home_title', 'home_line', 'challenge', 'transformation', 'result',
  'says', 'read_full', 'read_full_hidden', 'profile_hidden', 'back', 'case_label', 'more', 'closing_text',
  'skip', 'draft_tag', 'portrait_alt', 'not_found', 'home_description',
];
// Labels that must carry the client's name, and where it goes.
export const TEMPLATES = { says: ['{name}'], read_full_hidden: ['{name}'], profile_hidden: ['{name}', '{network}'], portrait_alt: ['{name}'] };
// Folders of the built site: a case address must not take one of these names.
export const RESERVED_SLUGS = ['img', 'fonts', 'og'];
export const DESCRIPTION_MAX = 160;
export const TITLE_MAX = 110;

// Characters that never reach a page: long dashes (Stas's rule), Cyrillic (service notes),
// the non-breaking hyphen (missing from our fonts), invisible characters and non-breaking
// spaces, straight quotes (the texts use typographic ones).
export const FORBIDDEN = [
  [/[\u2013\u2014]/, 'a long dash (use a comma, a colon, a full stop or brackets)'],
  [/[\u0400-\u04FF]/, 'Cyrillic letters'],
  [/\u2011/, 'a non-breaking hyphen U+2011 (type an ordinary hyphen)'],
  [/[\u200B-\u200D\u2060\uFEFF\u00AD]/, 'an invisible character'],
  [/\u00A0/, 'a non-breaking space'],
  [/["']/, 'a straight quote or apostrophe (use \u201C \u201D \u2018 \u2019)'],
];
export const FORBIDDEN_LINKS = /docs\.google\.com|gamma\.app|gamma\.site/i;
// Quotes the wrong way round: an opening quote glued to the word before it, a closing quote
// after a space, an opening single quote inside a word.
export const QUOTE_DIRECTION = [
  [/[A-Za-z0-9.,!?\u2026]\u201C/, 'an opening quote \u201C right after a word (should it be \u201D?)'],
  [/(^|[\s(])\u201D/m, 'a closing quote \u201D after a space (should it be \u201C?)'],
  [/[A-Za-z]\u2018/, 'an opening quote \u2018 inside a word (should it be \u2019?)'],
];

const isString = (value) => typeof value === 'string';
const isFilled = (value) => isString(value) && value.trim() !== '';
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isHttps = (value) => {
  if (!isFilled(value) || value !== value.trim()) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname !== '';
  } catch {
    return false;
  }
};

// Every text of a value with its place, for the character checks and the TODO search.
function walk(value, at, visit) {
  if (isString(value)) visit(at, value);
  else if (Array.isArray(value)) value.forEach((entry, i) => walk(entry, `${at}[${i}]`, visit));
  else if (isObject(value)) for (const [key, entry] of Object.entries(value)) walk(entry, at ? `${at}.${key}` : key, visit);
}

// Sizes of the photos in content/photos, for the crop check (EXIF rotation applied).
export async function photoSizes(photosDir) {
  const names = (await readdir(photosDir).catch(() => [])).filter((name) => !name.startsWith('.'));
  const sizes = new Map();
  for (const name of names) {
    const meta = await sharp(path.join(photosDir, name)).metadata();
    const swapped = (meta.orientation ?? 1) >= 5;
    sizes.set(name, { width: swapped ? meta.height : meta.width, height: swapped ? meta.width : meta.height });
  }
  return sizes;
}

// The | mark of a title (src/content.mjs, titleParts): at most one, with words on both sides.
export function titleMarkProblem(title) {
  const marks = String(title).split(TITLE_MARK).length - 1;
  if (marks === 0) return null;
  if (marks > 1) return `has ${marks} | marks: one | splits the title in two (before "to"), no more`;
  const parts = titleParts(title);
  if (!parts.from || !parts.to) return 'needs words on both sides of the | mark, for example "From chaos | to a new chapter"';
  return null;
}

// The ** marks of the large line of a quote (src/content.mjs, quoteParts): one pair, the first
// at the very start of the quote, the large line not empty and inside the first paragraph.
export function leadMarkProblem(quote) {
  const text = String(quote);
  const marks = [...text.matchAll(/\*\*/g)].map((m) => m.index);
  if (!marks.length) return null;
  if (marks[0] !== 0) return `the ${LEAD_MARK} mark of the large line may stand only at the very start of the quote`;
  if (marks.length !== 2) return `marks one large line with one pair of ${LEAD_MARK}, found ${marks.length} ${LEAD_MARK} marks`;
  const lead = text.slice(LEAD_MARK.length, marks[1]);
  if (!lead.trim()) return `the large line between ${LEAD_MARK} and ${LEAD_MARK} is empty`;
  if (/\n[ \t]*\n/.test(lead)) return `the large line must end inside the first paragraph (the closing ${LEAD_MARK} before the first empty line)`;
  if (/^\*|\*$/.test(lead.trim())) return 'mark the large line with two asterisks on each side, no more';
  return null;
}

// The description of a case page: its own description field, or the first sentences of
// The Challenge that fit in 160 characters.
export const caseDescription = (entry) => (isFilled(entry.description) ? entry.description.trim() : firstSentences(entry.short?.challenge, DESCRIPTION_MAX));

export function checkContent({ site, cases }, { photos } = {}) {
  const errors = [];
  const drafts = [];
  const todos = [];
  const fail = (at, message) => errors.push(`${at}: ${message}`);

  // site.yaml
  const S = 'content/site.yaml';
  if (typeof site.published !== 'boolean') fail(`${S} published`, 'must be true or false');
  if (!isHttps(site.site_url)) fail(`${S} site_url`, 'must be a full address starting with https://');
  else if (site.site_url.endsWith('/')) fail(`${S} site_url`, 'must not end with a slash');
  for (const key of ['main_site', 'calendly']) if (!isHttps(site.links?.[key])) fail(`${S} links.${key}`, 'must be a full address starting with https://');
  for (const key of LABELS) if (!isFilled(site.labels?.[key])) fail(`${S} labels.${key}`, 'must be a non-empty text');
  for (const [key, parts] of Object.entries(TEMPLATES)) {
    for (const part of parts) if (isFilled(site.labels?.[key]) && !site.labels[key].includes(part)) fail(`${S} labels.${key}`, `must contain ${part}`);
  }
  for (const key of ['legal', 'main_site_label']) if (!isFilled(site.footer?.[key])) fail(`${S} footer.${key}`, 'must be a non-empty text');
  if (isFilled(site.labels?.closing_text)) {
    const bars = site.labels.closing_text.split(TITLE_MARK).length - 1;
    const { phrase, sign } = closingParts(site.labels.closing_text);
    if (bars > 1) fail(`${S} labels.closing_text`, `has ${bars} | marks: one | splits the phrase from its signature line, no more`);
    else if (bars === 1 && (!phrase || !sign)) fail(`${S} labels.closing_text`, 'needs words on both sides of the | mark: the phrase, then the signature');
  }
  if (!Array.isArray(site.draft)) fail(`${S} draft`, 'must be a list, [] when nothing waits');
  else {
    for (const name of site.draft) {
      if (!isObject(site.labels) || !(name in site.labels)) fail(`${S} draft`, `"${name}" is not a label of labels`);
      else drafts.push(`${S} labels.${name}`);
    }
  }
  walk(site, '', (at, text) => {
    for (const [pattern, what] of FORBIDDEN) if (pattern.test(text)) fail(`${S} ${at}`, `contains ${what}`);
    if (FORBIDDEN_LINKS.test(text)) fail(`${S} ${at}`, 'contains a link to Google Docs or Gamma');
    if (/\bTODO\b/.test(text)) todos.push(`${S} ${at}`);
  });

  // the cases
  if (!Array.isArray(cases) || cases.length === 0) fail('content/cases', 'needs at least one case file');
  const slugs = new Map();
  const orders = new Map();
  for (const entry of cases || []) {
    const F = entry.file;
    if (!Number.isInteger(entry.order) || entry.order < 1) fail(`${F} order`, 'must be a whole number from 1');
    else if (orders.has(entry.order)) fail(`${F} order`, `${entry.order} is already used by ${orders.get(entry.order)}`);
    else orders.set(entry.order, F);
    if (!isFilled(entry.slug) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.slug)) fail(`${F} slug`, 'must be small latin letters, digits and hyphens, for example rimma');
    else if (RESERVED_SLUGS.includes(entry.slug)) fail(`${F} slug`, `"${entry.slug}" is a folder of the site, choose another address`);
    else if (slugs.has(entry.slug)) fail(`${F} slug`, `"${entry.slug}" is already used by ${slugs.get(entry.slug)}`);
    else slugs.set(entry.slug, F);
    if (isFilled(entry.slug) && path.basename(F, '.md') !== entry.slug) fail(`${F} slug`, `must be the file name without .md (${path.basename(F, '.md')})`);
    if (!isFilled(entry.name)) fail(`${F} name`, 'must be a non-empty text');
    if (!isFilled(entry.surname)) fail(`${F} surname`, 'must be a non-empty text: the surname of the client (the site writes "Rimma D." and "Rimma Dzhusupova" from name and surname)');
    if (!isFilled(entry.title)) fail(`${F} title`, 'must be a non-empty text');
    else if (titleMarkProblem(entry.title)) fail(`${F} title`, titleMarkProblem(entry.title));
    else if (titleParts(entry.title).full.length > TITLE_MAX) fail(`${F} title`, `is ${titleParts(entry.title).full.length} characters, the layout holds up to ${TITLE_MAX}`);
    if (!isFilled(entry.photo) || /[/\\]/.test(entry.photo)) fail(`${F} photo`, 'must be a file name in content/photos');
    else if (photos && !photos.has(entry.photo)) fail(`${F} photo`, `${entry.photo} is not in content/photos`);
    const crop = entry.crop;
    if (!isObject(crop) || !['left', 'top', 'size'].every((key) => Number.isInteger(crop[key]) && crop[key] >= 0) || crop.size < 64) {
      fail(`${F} crop`, 'must be { left: \u2026, top: \u2026, size: \u2026 } in whole pixels of the photo, size at least 64');
    } else if (photos && photos.has(entry.photo)) {
      const { width, height } = photos.get(entry.photo);
      if (crop.left + crop.size > width || crop.top + crop.size > height) fail(`${F} crop`, `the square ${crop.left} + ${crop.size} by ${crop.top} + ${crop.size} does not fit in the photo (${width} x ${height})`);
    }
    if (!isFilled(entry.profile?.network)) fail(`${F} profile.network`, 'must be LinkedIn, Instagram or the name of another network');
    if (!isHttps(entry.profile?.url)) fail(`${F} profile.url`, 'must be a full address starting with https://');
    if (!Array.isArray(entry.draft)) fail(`${F} draft`, 'must be a list, [] when nothing waits');
    else {
      for (const part of entry.draft) {
        if (!CASE_DRAFT_PARTS.includes(part)) fail(`${F} draft`, `"${part}" is not one of ${CASE_DRAFT_PARTS.join(', ')}`);
        else drafts.push(`${F} ${part}`);
      }
    }
    for (const part of SHORT_PARTS) if (!isFilled(entry.short?.[part])) fail(`${F} short.${part}`, 'must be a non-empty text');
    if (isFilled(entry.short?.quote) && leadMarkProblem(entry.short.quote)) fail(`${F} short.quote`, leadMarkProblem(entry.short.quote));
    if (entry.description !== undefined && !isFilled(entry.description)) fail(`${F} description`, 'must be a non-empty text or left out');
    if (isFilled(entry.short?.challenge) && !caseDescription(entry)) fail(`${F} short.challenge`, `its first sentence is longer than ${DESCRIPTION_MAX} characters: add a description field for the page`);
    if (isFilled(entry.description) && entry.description.length > DESCRIPTION_MAX) fail(`${F} description`, `must be up to ${DESCRIPTION_MAX} characters`);

    // the full case study
    if (!isFilled(entry.body)) fail(`${F}`, 'the full case study under the yaml head is empty');
    else {
      const shape = outline(entry.body);
      if (shape.hrs !== 1) fail(F, `needs exactly one *** line before the testimonial, found ${shape.hrs}`);
      else if (!shape.testimonialHeading) fail(F, 'the *** line must be followed by the heading of the testimonial (## \u2026)');
      for (const heading of shape.headings) if (heading.level !== 2 && heading.level !== 3) fail(F, `heading "${heading.text}" uses ${'#'.repeat(heading.level)}: only ## and ### are allowed`);
      if (shape.headings.length && shape.headings[0].level !== 2) fail(F, 'the first heading must be ## (a section), not ###');
      if (/<\/?[a-z][^>]*>/i.test(entry.body)) fail(F, 'contains HTML: only Markdown is allowed');
      if (/!?\[[^\]]*\]\([^)]*\)/.test(entry.body) || /https?:\/\//.test(entry.body)) fail(F, 'contains a link or an address: links live only in the yaml head');
    }
    const texts = { ...entry };
    delete texts.file;
    walk(texts, '', (at, text) => {
      for (const [pattern, what] of FORBIDDEN) {
        if (pattern.test(text)) {
          const line = at === 'body' ? ` (line: ${text.split('\n').find((l) => pattern.test(l)).slice(0, 60)}\u2026)` : '';
          fail(`${F} ${at}`, `contains ${what}${line}`);
        }
      }
      for (const [pattern, what] of QUOTE_DIRECTION) if (pattern.test(text)) fail(`${F} ${at}`, `contains ${what}`);
      if (FORBIDDEN_LINKS.test(text)) fail(`${F} ${at}`, 'contains a link to Google Docs or Gamma');
      if (/\bTODO\b/.test(text)) todos.push(`${F} ${at}`);
    });
  }

  if (site.published === true) {
    for (const draft of drafts) fail(draft, 'is still marked draft, and published is true: remove the mark once Julia approves the text');
    for (const todo of todos) fail(todo, 'still contains TODO, and published is true');
  }
  return { errors, drafts, todos };
}

export function report(result, { published } = {}) {
  const lines = [];
  if (result.errors.length) lines.push(`Content check: ${result.errors.length} error(s)`, ...result.errors.map((e) => `  ERROR ${e}`));
  else lines.push('Content check: OK');
  lines.push(`Draft marks (${result.drafts.length}${published ? '' : ', shown as tags in the preview'}):`, ...result.drafts.map((d) => `  draft ${d}`));
  lines.push(`TODO marks (${result.todos.length}):`, ...result.todos.map((t) => `  TODO ${t}`));
  return { ok: result.errors.length === 0, lines };
}

// Loads and checks the content of a content folder (the default one or a test copy).
export async function checkFolder(contentDir = CONTENT_DIR) {
  const content = await loadContent(contentDir);
  const photos = await photoSizes(content.paths.photos);
  const result = checkContent(content, { photos });
  return { content, photos, result };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    const { content, result } = await checkFolder();
    const { ok, lines } = report(result, { published: content.site.published === true });
    console.log(lines.join('\n'));
    if (!ok) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

