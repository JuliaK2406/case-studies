// Markdown of the case files through markdown-it, with only what the texts use: headings (## and
// ###), lists, paragraphs, bold, italic, a line break (a backslash at the end of a line) and
// the *** line before the client's testimonial. No HTML, no links, no pictures, no automatic
// typography: the texts already carry their own quotes and apostrophes.

import MarkdownIt from 'markdown-it';

export const md = new MarkdownIt('zero', { html: false, linkify: false, typographer: false, breaks: false })
  .enable(['heading', 'list', 'hr', 'emphasis', 'newline', 'escape', 'entity']);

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

// The full case study: everything above the *** line is the story, everything under it the
// client's testimonial, whose first heading (##) is the testimonial's own heading.
export function splitStory(body) {
  const tokens = md.parse(String(body ?? ''), {});
  const hr = tokens.findIndex((token) => token.type === 'hr');
  if (hr < 0) return { storyHtml: md.renderer.render(tokens, md.options, {}), testimonial: null };
  const story = tokens.slice(0, hr);
  const rest = tokens.slice(hr + 1);
  let heading = '';
  let bodyTokens = rest;
  if (rest[0] && rest[0].type === 'heading_open' && rest[0].tag === 'h2') {
    heading = md.renderer.render([rest[1]], md.options, {});
    bodyTokens = rest.slice(3);
  }
  return {
    storyHtml: md.renderer.render(story, md.options, {}),
    testimonial: { headingHtml: heading, html: md.renderer.render(bodyTokens, md.options, {}) },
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
