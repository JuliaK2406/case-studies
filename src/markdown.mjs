// Markdown of the case files through markdown-it, with only what the texts use: headings (## and
// ###), lists, paragraphs, bold, italic, a line break (a backslash at the end of a line) and
// the *** line before the client's testimonial. No HTML, no links, no pictures, no automatic
// typography: the texts already carry their own quotes and apostrophes.

import MarkdownIt from 'markdown-it';

export const md = new MarkdownIt('zero', { html: false, linkify: false, typographer: false, breaks: false })
  .enable(['heading', 'list', 'hr', 'emphasis', 'newline', 'escape', 'entity']);

// A number and the word joined to it by a hyphen stay on one line ("12-month", "12-year-old"):
// a line that ends in "12-" reads badly. The words do not change; only a span around them.
const escapeHtml = md.utils.escapeHtml;
export const keepNumbers = (html) => html.replace(/\b\d[\d.,]*-[A-Za-z]+(?:-[A-Za-z]+)*/g, (word) => `<span class="nowrap">${word}</span>`);
md.renderer.rules.text = (tokens, idx) => keepNumbers(escapeHtml(tokens[idx].content));

export const renderBlock = (text) => md.render(String(text ?? ''));
export const renderInline = (text) => md.renderInline(String(text ?? ''));

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
// The text of a piece of HTML without its tags (for descriptions, titles and checks).
export const stripTags = (html) => String(html).replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '').replace(/&(amp|lt|gt|quot|#39);/g, (e) => ENTITIES[e]).replace(/\s+/g, ' ').trim();
export const plainText = (text) => stripTags(renderBlock(text));

// The first sentences of a text, as many as fit in max characters; a sentence is never cut.
// Returns '' when even the first sentence is longer than max.
export function firstSentences(text, max = 160) {
  const first = plainText(String(text ?? '').split(/\n\s*\n/)[0]);
  const sentences = first.split(/(?<=[.!?][\u201D\u2019]?)\s+(?=[\u201C\u2018A-Z0-9])/);
  let out = '';
  for (const sentence of sentences) {
    const next = out ? `${out} ${sentence}` : sentence;
    if (next.length > max) break;
    out = next;
  }
  return out;
}

// The last paragraph of the story is set apart (class chapter__close: more air and a short
// gold line above it) when it closes a chapter after a ### subsection that already has its own
// text: such a paragraph sums up the whole chapter, not that subsection (Rimma's last
// paragraph, PROMPT 02, 5.4). The words stay as they are; only the class is added.
function markClose(body) {
  const end = body.length - 1;
  if (end < 0 || body[end].type !== 'paragraph_close' || body[end].level !== 0) return;
  let open = end;
  while (open >= 0 && !(body[open].type === 'paragraph_open' && body[open].level === 0)) open -= 1;
  const h3 = body.findLastIndex((token) => token.type === 'heading_open' && token.tag === 'h3');
  // heading_open, inline, heading_close, then at least one block of the subsection itself
  if (h3 >= 0 && open > h3 + 3) body[open].attrJoin('class', 'chapter__close');
}

// The full case study for its page: everything above the *** line is the story, cut into
// chapters (each ## heading opens one and it runs to the next ##; text before the first ##, if
// any, is a chapter without a heading); everything under the line is the client's
// testimonial, whose first heading (##) is the testimonial's own heading.
export function storyParts(body) {
  const tokens = md.parse(String(body ?? ''), {});
  const hr = tokens.findIndex((token) => token.type === 'hr');
  const story = hr < 0 ? tokens : tokens.slice(0, hr);
  const chapters = [];
  let current = null;
  for (let i = 0; i < story.length; i += 1) {
    const token = story[i];
    if (token.type === 'heading_open' && token.tag === 'h2') {
      current = { heading: story[i + 1], body: [] };
      chapters.push(current);
      i += 2;
      continue;
    }
    if (!current) {
      current = { heading: null, body: [] };
      chapters.push(current);
    }
    current.body.push(token);
  }
  if (chapters.length) markClose(chapters[chapters.length - 1].body);
  const render = (list) => md.renderer.render(list, md.options, {});
  let testimonial = null;
  if (hr >= 0) {
    const rest = tokens.slice(hr + 1);
    let heading = '';
    let bodyTokens = rest;
    if (rest[0] && rest[0].type === 'heading_open' && rest[0].tag === 'h2') {
      heading = render([rest[1]]);
      bodyTokens = rest.slice(3);
    }
    testimonial = { headingHtml: heading, html: render(bodyTokens) };
  }
  return {
    chapters: chapters.map((chapter) => ({ headingHtml: chapter.heading ? render([chapter.heading]) : '', html: render(chapter.body) })),
    testimonial,
  };
}

// The structure of a body for the content check: heading levels, *** lines, links or pictures.
export function outline(body) {
  const tokens = md.parse(String(body ?? ''), {});
  const headings = [];
  let hrs = 0;
  tokens.forEach((token, i) => {
    if (token.type === 'heading_open') headings.push({ level: Number(token.tag.slice(1)), text: tokens[i + 1].content, afterHr: hrs > 0 });
    if (token.type === 'hr') hrs += 1;
  });
  const afterHr = tokens.findIndex((token) => token.type === 'hr');
  const testimonialHeading = afterHr >= 0 && tokens[afterHr + 1] && tokens[afterHr + 1].type === 'heading_open' && tokens[afterHr + 1].tag === 'h2';
  return { headings, hrs, testimonialHeading };
}
