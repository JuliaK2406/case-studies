// A case page: the link back to all case studies; the head in the language of the main page
// (the number and Case study, the title in two tones, the portrait in a thin gold ring with
// the name and the profile link); the full case study in chapters, one per section of the
// document (from 1000 px the heading stands at the side and stays at the top of the window
// while its chapter is read); the client's testimonial as the last chapter, behind a large
// champagne mark; the aubergine closing band; the other case studies as cards; the footer.

import { titleParts, names } from '../content.mjs';
import { storyParts } from '../markdown.mjs';
import { caseDescription } from '../check.mjs';
import { esc, head, page, portrait, who, caseLabel, titleHtml, keepWords, draftTag, closing, ARROW_LEFT } from './parts.mjs';

function moreCards(ctx, others) {
  const L = ctx.site.labels;
  const cards = others.map((entry) => `      <li>
        <a class="more-card" href="../${esc(entry.slug)}/">
          ${portrait(ctx, entry, 'card', { className: 'more-card__portrait' })}
          <span class="more-card__text">
            <span class="more-card__name caps">${esc(names(entry).short)}</span>
            <span class="more-card__title">${keepWords(titleParts(entry.title).full)}</span>
          </span>
        </a>
      </li>`).join('\n');
  return `<section class="more section section--deep" aria-labelledby="more-title">
  <div class="container">
    <h2 class="more__title" id="more-title">${esc(L.more)}</h2>
    <ul class="more__list" role="list">
${cards}
    </ul>
  </div>
</section>`;
}

// A chapter: its heading (## of the document) and everything up to the next ##.
function chapter({ headingHtml, html }) {
  const heading = headingHtml ? `<h2 class="chapter__title">${headingHtml}</h2>\n      ` : '';
  return `<section class="chapter">
      ${heading}<div class="chapter__body prose">
${html.trim()}
      </div>
    </section>`;
}

export function renderCase(ctx, entry, cases) {
  const L = ctx.site.labels;
  const index = cases.findIndex((other) => other.slug === entry.slug);
  const { chapters, testimonial } = storyParts(entry.body);
  const title = `${names(entry).full}: ${titleParts(entry.title).full}`;
  const headHtml = head(ctx, {
    title: `${title} | ${L.brand}`,
    description: caseDescription(entry),
    canonical: `${entry.slug}/`,
    ogImage: `og/${entry.slug}.png`,
    ogAlt: title,
    ogType: 'article',
  });
  const others = cases.filter((other) => other.slug !== entry.slug);
  const testimonialHtml = testimonial ? `
    <section class="chapter chapter--voice" aria-labelledby="testimonial-title">
      <h2 class="chapter__title" id="testimonial-title">${testimonial.headingHtml}${draftTag(ctx, `${entry.file} quote`)}</h2>
      <div class="chapter__body">
        <span class="voice__mark" aria-hidden="true">&ldquo;</span>
        <blockquote class="testimonial">
${testimonial.html.trim()}
        </blockquote>
      </div>
    </section>` : '';
  const main = `<article class="story" aria-labelledby="page-title">
  <div class="container story__back">
    <a class="back" href="../">${ARROW_LEFT}${esc(L.back)}</a>
  </div>
  <header class="container story__head">
    <div class="story__intro">
      ${caseLabel(ctx, index, `${entry.file} full`)}
      <h1 class="story__title" id="page-title">${titleHtml(entry.title)}</h1>
    </div>
    ${who(ctx, entry, 'head', { eager: true, className: 'story__who' })}
  </header>
  <div class="container story__body">
    ${chapters.map(chapter).join('\n    ')}${testimonialHtml}
  </div>
</article>
${closing(ctx, 'aubergine')}
${moreCards(ctx, others)}`;
  return page(ctx, headHtml, main, { bodyClass: 'page-case' });
}
