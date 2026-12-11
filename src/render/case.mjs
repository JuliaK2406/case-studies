// A case page: the link back to all case studies, the head of the case on the light
// background (Case study, the name, the title, the profile link, the portrait), the full case
// study in one column, the client's testimonial as a block of its own, the aubergine closing
// band, the other case studies as cards, the footer.

import { fill } from '../content.mjs';
import { splitStory } from '../markdown.mjs';
import { caseDescription } from '../check.mjs';
import { esc, head, page, portrait, profileLink, draftTag, closing, ARROW_LEFT } from './parts.mjs';

function moreCards(ctx, others) {
  const L = ctx.site.labels;
  const cards = others.map((entry) => `      <li>
        <a class="more-card" href="../${esc(entry.slug)}/">
          ${portrait(ctx, entry, 'card', { className: 'more-card__portrait' })}
          <span class="more-card__text">
            <span class="more-card__name caps">${esc(entry.name)}</span>
            <span class="more-card__title">${esc(entry.title)}</span>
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

export function renderCase(ctx, entry, cases) {
  const L = ctx.site.labels;
  const { storyHtml, testimonial } = splitStory(entry.body);
  const title = `${entry.name}: ${entry.title}`;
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
    <section class="testimonial" aria-labelledby="testimonial-title">
      <span class="testimonial__mark" aria-hidden="true">&ldquo;</span>
      <h2 class="testimonial__title" id="testimonial-title">${testimonial.headingHtml}${draftTag(ctx, `${entry.file} quote`)}</h2>
      <div class="testimonial__text">
${testimonial.html.trim()}
      </div>
    </section>` : '';
  const main = `<article class="story" aria-labelledby="page-title">
  <div class="container story__back">
    <a class="back" href="../">${ARROW_LEFT}${esc(L.back)}</a>
  </div>
  <header class="container story__head">
    <p class="story__label caps">${esc(L.case_label)}</p>
    <p class="story__name">${esc(entry.name)}</p>
    <h1 class="story__title" id="page-title">${esc(entry.title)}${draftTag(ctx, `${entry.file} full`)}</h1>
    <p class="story__profile">${profileLink(ctx, entry)}</p>
    <div class="story__portrait">${portrait(ctx, entry, 'head', { alt: fill(L.portrait_alt, { name: entry.name }), eager: true })}</div>
  </header>
  <div class="container story__body">
    <div class="prose">
${storyHtml.trim()}
    </div>${testimonialHtml}
  </div>
</article>
${closing(ctx, 'aubergine')}
${moreCards(ctx, others)}`;
  return page(ctx, headHtml, main, { bodyClass: 'page-case' });
}
