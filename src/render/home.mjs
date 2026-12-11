// The main page: the aubergine first screen with the title and the tiles, the row of faces
// (each a link to its case below), the cases in Julia's order with the three blocks, the
// client's words and the button to the full case study, the navy closing band, the footer.

import { fill } from '../content.mjs';
import { renderBlock } from '../markdown.mjs';
import { fieldSvgs } from './mosaic.mjs';
import { esc, head, page, portrait, profileLink, hiddenAround, draftTag, closing, ARROW_RIGHT } from './parts.mjs';

// The client's words with "{Name} says:" before them in upright type, inside the first
// paragraph, as Julia writes it.
export function quoteHtml(ctx, entry, says) {
  const html = renderBlock(entry.short.quote).trim();
  const lead = `<span class="quote__says">${esc(says)}</span>${draftTag(ctx, `${entry.file} quote`)} `;
  return html.replace(/^<p>/, `<p>${lead}`);
}

function faces(ctx, cases) {
  const items = cases.map((entry) => `    <li><a class="face" href="#${esc(entry.slug)}">${portrait(ctx, entry, 'strip', { eager: true })}<span class="face__name">${esc(entry.name)}</span></a></li>`).join('\n');
  return `<ul class="faces" role="list">
${items}
  </ul>`;
}

function caseBlock(ctx, entry, index) {
  const L = ctx.site.labels;
  const key = (part) => `${entry.file} ${part}`;
  const step = (part, label) => `      <section class="step">
        <h3 class="step__title">${esc(label)}${draftTag(ctx, key('short'))}</h3>
        ${renderBlock(entry.short[part]).trim()}
      </section>`;
  const says = fill(L.says, { name: entry.name });
  const read = hiddenAround(L.read_full, fill(L.read_full_hidden, { name: entry.name }));
  return `<article class="case section${index % 2 ? ' section--deep' : ''}" id="${esc(entry.slug)}" aria-labelledby="${esc(entry.slug)}-title">
  <div class="container">
    <div class="case__head">
      ${portrait(ctx, entry, 'block', { alt: fill(L.portrait_alt, { name: entry.name }), eager: index === 0, className: 'case__portrait' })}
      <div class="case__who">
        <p class="case__name caps">${esc(entry.name)}</p>
        ${profileLink(ctx, entry)}
      </div>
    </div>
    <h2 class="case__title" id="${esc(entry.slug)}-title">${esc(entry.title)}</h2>
    <div class="steps">
${step('challenge', L.challenge)}
${step('transformation', L.transformation)}
${step('result', L.result)}
    </div>
    <figure class="quote">
      <span class="quote__mark" aria-hidden="true">&ldquo;</span>
      <blockquote class="quote__text">
        ${quoteHtml(ctx, entry, says)}
      </blockquote>
    </figure>
    <a class="btn btn--secondary" href="${esc(entry.slug)}/"${read.aria}>${read.html}${ARROW_RIGHT}</a>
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
