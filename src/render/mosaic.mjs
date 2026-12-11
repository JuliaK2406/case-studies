// Decorative mosaics as inline SVG, drawn at build time from a fixed seed, so every build gives
// the same picture. The tile language of the program page (own-your-mosaic): columns of rounded
// tiles of varying height, small gaps, 6 px corners, tone in tone on a dark band, densest at
// the window edge and fading toward the text and toward the bottom, plus a rare champagne tile.
// Two places: the right edge of the aubergine first screen of the main page (from 600 px), and
// both edges of the closing band (navy on the main page, aubergine on the case pages; from
// 768 px). No tile is ever cut by an edge: every tile lies whole inside its viewBox and the svgs
// are drawn at their own size. Tiles always stand as a group of three columns or more, never
// as a lone column.

export const COLOURS = { onAubergine: '#F3E9EF', porcelain: '#FAF8F5', champagne: '#EFDCAC' };
export const RADIUS = 6;

// mulberry32: a small seeded random generator, enough for a decorative pattern.
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const between = (rnd, min, max) => min + (max - min) * rnd();
const smooth = (t) => t * t * (3 - 2 * t);
const clamp01 = (t) => Math.min(1, Math.max(0, t));
const edgeFade = (distance, size) => smooth(clamp01(distance / size));

// The variants of a field, one per class of window width, each at its own pixel size. The
// width is the zone at the window edge the tiles may use; it never reaches the text.
// towardMin: in a narrow group the columns toward the text fade only down to this share of
// their tone, so the last column of the group still reads (the wide variants fade freely).
// keep and thin: the chance that a place in the first column holds a tile, and how much of
// that chance is lost toward the text (0.85 and 0.4 unless a variant says otherwise; a narrow
// group is fuller, or it falls apart into single squares).
export const FIELDS = {
  // the first screen has no tiles under 600 px: a column in the narrow gutter read as cut off
  // (PROMPT 02, 4.1), and beside the title there is no room that stays free at every width
  hero: {
    tablet: { width: 120, height: 170, tile: 22, gap: 5, minH: 14, maxH: 40 },  // 600 to 1023 px
    desk: { width: 200, height: 200, tile: 28, gap: 6, minH: 18, maxH: 52 },    // 1024 to 1279 px
    wide: { width: 300, height: 230, tile: 34, gap: 6, minH: 22, maxH: 64 },    // 1280 px and up
  },
  // the closing band has no tiles under 768 px (PROMPT 03): beside the text there is no room
  // for a group of three columns and its air. From 768 px a group of three columns of 20 px
  // tiles (its inner edge 74 px from the window edge, 40 px from the widest text at 768 px),
  // from 1024 px four columns of 28 px (inner edge 134 px, 80 px from the text at 1024 px)
  closing: {
    tablet: { width: 76, height: 200, tile: 20, gap: 5, minH: 14, maxH: 36, towardMin: 0.45, keep: 0.95, thin: 0.25 },   // 768 to 1023 px
    desk: { width: 140, height: 200, tile: 28, gap: 6, minH: 18, maxH: 52, towardMin: 0.35, keep: 0.95, thin: 0.25 },    // 1024 to 1279 px
    wide: { width: 220, height: 220, tile: 34, gap: 6, minH: 22, maxH: 64 },                     // 1280 px and up
  },
};
const SEEDS = { hero: 61, closing: 71 };
// The seed of a variant follows this fixed list, so a variant keeps its drawing when another
// one is dropped (no phone variant on the first screen since PROMPT 02, in the closing band
// since PROMPT 03).
const VARIANTS = ['phone', 'tablet', 'desk', 'wide'];

// A tile on a dark band: the light colour of the band at 0.04 to 0.10, and now and then a
// champagne tile at 0.14 to 0.24 (champagne is the rare accent of the brand).
function bandTile(rnd, light) {
  if (rnd() < 0.06) return { fill: COLOURS.champagne, opacity: between(rnd, 0.14, 0.24) };
  return { fill: light, opacity: between(rnd, 0.04, 0.1) };
}

function draw(tiles) {
  const groups = new Map();
  for (const t of tiles) {
    if (t.opacity < 0.015) continue;
    if (!groups.has(t.fill)) groups.set(t.fill, []);
    groups.get(t.fill).push(`<rect x="${Math.round(t.x)}" y="${Math.round(t.y)}" width="${Math.round(t.w)}" height="${Math.round(t.h)}" rx="${RADIUS}" fill-opacity="${t.opacity.toFixed(2).replace(/^0/, '')}"/>`);
  }
  return [...groups].map(([fill, rects]) => `<g fill="${fill}">${rects.join('')}</g>`).join('');
}

// A field for the left edge of the window (the right edge is the same drawing mirrored):
// columns of whole tiles, densest at x = 0, fading toward the page and toward the bottom.
export function field(kind, name, light = COLOURS.onAubergine) {
  const v = FIELDS[kind][name];
  const rnd = seeded(SEEDS[kind] + VARIANTS.indexOf(name));
  const tiles = [];
  const oneColumn = v.width < 2 * v.tile + v.gap;
  for (let x = oneColumn ? Math.floor((v.width - v.tile) / 2) : 4; x + v.tile <= v.width - 2; x += v.tile + v.gap) {
    let y = Math.round(between(rnd, 2, 24));
    while (y + v.minH <= v.height - 2) {
      let h = between(rnd, v.minH, v.maxH);
      if (y + h > v.height - 2) h = v.height - 2 - y;
      if (h < v.minH) break;
      const fadeOut = edgeFade(v.width - (x + v.tile), 0.7 * v.width);
      const toward = oneColumn ? 1 : v.towardMin ? v.towardMin + (1 - v.towardMin) * fadeOut : fadeOut;
      const fade = toward * edgeFade(v.height - (y + h), 0.35 * v.height);
      const keep = rnd() < (oneColumn ? 0.9 : (v.keep ?? 0.85) * (1 - (v.thin ?? 0.4) * (x / v.width)));
      if (keep && fade >= 0.05) {
        const tile = bandTile(rnd, light);
        tiles.push({ x, y, w: v.tile, h, fill: tile.fill, opacity: tile.opacity * fade });
      }
      y += h + v.gap;
    }
  }
  return { width: v.width, height: v.height, body: draw(tiles), tiles };
}

// The svgs of a field: every variant, left or right or both, shown by CSS at its width.
// light: the tone of the tiles (on-aubergine or porcelain on navy).
export function fieldSvgs(kind, { sides = ['left', 'right'], light = COLOURS.onAubergine } = {}) {
  const out = [];
  for (const name of Object.keys(FIELDS[kind])) {
    const f = field(kind, name, light);
    for (const side of sides) {
      const mirror = side === 'right' ? ` transform="translate(${f.width} 0) scale(-1 1)"` : '';
      out.push(`<svg class="mosaic mosaic--${kind} mosaic--${name} mosaic--${side}" viewBox="0 0 ${f.width} ${f.height}" width="${f.width}" height="${f.height}" aria-hidden="true" focusable="false"><g${mirror}>${f.body}</g></svg>`);
    }
  }
  return out.join('\n  ');
}
