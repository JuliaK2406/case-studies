// The page GitHub Pages shows for any address that does not exist, at any depth (/nope/ or
// /a/b/c). Relative paths would break there, so this page alone takes its paths from the path
// of site_url: / on the site's own domain (case-studies.juliakrylova.com), or the subfolder if
// the site ever lives in one again (/case-studies/ on juliak2406.github.io). Never indexed.

import { esc, head, page, ARROW_LEFT } from './parts.mjs';

export function sitePath(siteUrl) {
  const pathname = new URL(siteUrl).pathname.replace(/\/+$/, '');
  return `${pathname}/`;
}

export function renderNotFound(ctx) {
  const L = ctx.site.labels;
  const headHtml = head(ctx, {
    title: `${L.not_found} | ${L.brand}`,
    description: L.not_found,
    index: false,
  });
  const main = `<section class="notfound section">
  <div class="container">
    <h1 class="notfound__title">${esc(L.not_found)}</h1>
    <p><a class="back" href="${esc(ctx.root)}">${ARROW_LEFT}${esc(L.back)}</a></p>
  </div>
</section>`;
  return page(ctx, headHtml, main, { bodyClass: 'page-404' });
}
