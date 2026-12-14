// The main page: the aubergine first screen (a short gold line, the line in capitals, the title,
// the tiles), the row of faces (each a link to its case below), the cases in Julia's order, each
// laid out like the spread of a magazine (the number and Case study, the title in two tones,
// the portrait in a thin gold ring; the three steps as a path on a gold line; her words with
// the first line large, and the button to the full case study), the navy closing band, the
// footer.

import { fill, quoteParts, names } from '../content.mjs';
import { renderBlock, renderInline } from '../markdown.mjs';
import { fieldSvgs } from './mosaic.mjs';
import { esc, head, page, portrait, who, caseLabel, titleHtml, hiddenAround, draftTag, closing, ARROW_RIGHT } from './parts.mjs';

// The client's words: the large line (the words between ** and ** at the very start of the
// quote) in a paragraph of its own, then the rest in smaller type. When the large line ends
// inside a paragraph, the rest of that paragraph opens the smaller text. Without the mark the
// whole quote is in smaller type.
export function voiceHtml(quote) {
  const { lead, rest } = quoteParts(quote);
  const parts = [];
  if (lead) parts.push(`<p class="voice__lead">${renderInline(lead)}</p>`);
  if (rest.trim()) parts.push(renderBlock(rest).trim());
  return parts.join('\n');
}

// A block of the short version: every line of the field is a paragraph of its own (PROMPT 06:
// one sentence per line, so the reader sees where one sentence ends and the next begins).
// Empty lines are skipped. Italic and bold inside a line stay.
export function linesHtml(text) {
  return String(text ?? '').split('\n').map((line) => line.trim()).filter(Boolean).map((line) => `<p>${renderInline(line)}</p>`).join('\n        ');
}

function faces(ctx, cases) {
  const items = cases.map((entry) => `    <li><a class="face" href="#${esc(entry.slug)}">${portrait(ctx, entry, 'strip', { eager: true })}<span class="face__name">${esc(names(entry).short)}</span></a></li>`).join('\n');
  return `<ul class="faces" role="list">
${items}
  </ul>`;
}

// One case. Odd cases (01, 03, 05) carry the portrait on the right from 900 px, even ones on
// the left, so the page never reads as a column of the same block. The numbers in the dots of
// the path are drawn for the eye only: the list itself tells a screen reader the order.
function caseBlock(ctx, entry, index) {
  const L = ctx.site.labels;
  const key = (part) => `${entry.file} ${part}`;
  const step = (n, part, label) => `      <li class="path__step"><span class="path__dot" aria-hidden="true">${n}</span><h3 class="path__title caps">${esc(label)}${draftTag(ctx, key('short'))}</h3>
        ${linesHtml(entry.short[part])}
      </li>`;
  const says = fill(L.says, { name: entry.name });
  const read = hiddenAround(L.read_full, fill(L.read_full_hidden, { name: names(entry).full }));
  const classes = ['case', 'section', ...(index % 2 ? ['section--deep', 'case--flip'] : [])].join(' ');
  return `<article class="${classes}" id="${esc(entry.slug)}" aria-labelledby="${esc(entry.slug)}-title">
  <div class="container">
    <header class="case__head">
      <div class="case__intro">
        ${caseLabel(ctx, index)}
        <h2 class="case__title" id="${esc(entry.slug)}-title">${titleHtml(entry.title)}</h2>
      </div>
      ${who(ctx, entry, 'block', { eager: index === 0 })}
    </header>
    <ol class="path" role="list">
${step(1, 'challenge', L.challenge)}
${step(2, 'transformation', L.transformation)}
${step(3, 'result', L.result)}
    </ol>
    <div class="voice">
      <span class="voice__mark" aria-hidden="true">&ldquo;</span>
      <div class="voice__body">
        <p class="voice__says caps">${esc(says)}${draftTag(ctx, key('quote'))}</p>
        <blockquote class="voice__text">
          ${voiceHtml(entry.short.quote)}
        </blockquote>
      </div>
      <p class="voice__more"><a class="btn btn--secondary" href="${esc(entry.slug)}/"${read.aria}>${read.html}${ARROW_RIGHT}</a></p>
    </div>
  </div>
</article>`;
}

export function renderHome(ctx, cases) {
  const L = ctx.site.labels;
  const title = `${L.home_title}: ${L.home_line} | ${L.brand}`;
  const headHtml = head(ctx, {
    title,
    description: L.home_description,
    canonical: '',
    ogImage: 'og/index.png',
    ogAlt: `${L.home_title}: ${L.home_line}`,
  });
  const main = `<section class="hero" aria-labelledby="page-title">
  ${fieldSvgs('hero', { sides: ['right'] })}
  <div class="container hero__inner">
    <p class="hero__line caps">${esc(L.home_line)}</p>
    <h1 class="hero__title" id="page-title">${esc(L.home_title)}</h1>
  </div>
</section>
<div class="container faces-row">
  ${faces(ctx, cases)}
</div>
${cases.map((entry, i) => caseBlock(ctx, entry, i)).join('\n')}
${closing(ctx, 'navy')}`;
  return page(ctx, headHtml, main, { bodyClass: 'page-home' });
}
