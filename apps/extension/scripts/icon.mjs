// The Xomoni mark (#579, ADR-0054): an X drawn as a chromosome, which is DNA packed tight, with a dot above it, so it
// also reads as a person with raised arms. Each arm has one colour (red, yellow, green, blue) and the colours blend
// where the two strands cross. It stands for what Xomoni gives a person: the DNA of their professional life.
//
// Drawn here once, with no image dependencies. `iconPng` renders it as a PNG at any size and `markSvg` as an SVG, from
// the same geometry: `make-icons.mjs` writes the extension's icons, the website's and the brand's master files, and
// `store-images.mjs` the stores'. `tooling/brand.test.mjs` checks that each committed copy still matches this drawing.
import { deflateSync } from 'node:zlib';

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};

/** An RGBA PNG of `size` × `size`, with unfiltered rows (`tooling/store-listing.test.mjs` reads them back). */
function png(size, pixel) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) raw.set(pixel(x, y), y * (size * 4 + 1) + 1 + x * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** The four colours, one per arm: the strand that rises to the right runs yellow to green, the other red to blue. */
export const COLORS = {
  red: [0xf0, 0x44, 0x38],
  yellow: [0xfd, 0xb0, 0x22],
  green: [0x12, 0xb7, 0x6a],
  blue: [0x2e, 0x90, 0xfa],
};

/** The backdrop of an icon that must fill its square (Apple's touch icon). */
export const WHITE = [255, 255, 255];

// The drawing's own units: a strand runs from y = TOP to y = BOTTOM, swinging SWING to each side of x = 50 as half a
// turn of a helix seen from the front. Raising the phase to PHASE puts the crossing above the middle, so the upper
// arms are the shorter ones, as on a chromosome.
const TOP = 12;
const BOTTOM = 88;
const SWING = 25;
const PHASE = 0.8;

/** Half a strand's thickness at its ends, and the radius of the round cap on each end. */
const LIMB = 8.6;

/** The waist: the strands thin by `depth` around the crossing, at `at` along the strand, over about `spread`. */
const WAIST = { depth: 3.4, at: 0.42, spread: 0.17 };

/** The head: a dot above the upper arms, on the body's axis. */
const HEAD = { x: 50, y: -3, r: 8.4 };

/** The whole figure leans this many degrees clockwise about (50, 50): moving, not standing. */
export const LEAN = 11;

/** Empty space around the figure, as a share of the square it is fitted into. */
const MARGIN = 0.04;

/** Where each colour sits along a strand, from its top (0) to its bottom (1): flat near the ends, blending between. */
const BLEND = [0.2, 0.68];

/** The two strands: `dir` 1 starts at the top right and ends at the bottom left; −1 mirrors it. The first is in front. */
export const STRANDS = [
  { dir: 1, from: COLORS.yellow, to: COLORS.green },
  { dir: -1, from: COLORS.red, to: COLORS.blue },
];

const mix = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);

/** A strand's center line at `t` (0 its top, 1 its bottom). */
const centerX = (dir, t) => 50 + dir * SWING * Math.cos(Math.PI * t ** PHASE);
const centerY = (t) => TOP + (BOTTOM - TOP) * t;

/**
 * Half a strand's width at `t`, measured across the page. The thickness is `LIMB` less the waist, and it is divided by
 * the strand's slope there, so the strand keeps its weight where it runs diagonally.
 */
function halfWidth(dir, t) {
  const thickness = LIMB - WAIST.depth * Math.exp(-(((t - WAIST.at) / WAIST.spread) ** 2));
  const slope =
    t <= 0 ? 0 : (-dir * SWING * Math.sin(Math.PI * t ** PHASE) * Math.PI * PHASE * t ** (PHASE - 1)) / (BOTTOM - TOP);
  return thickness * Math.hypot(1, slope);
}

/** A strand's two ends, where its round caps sit and its colours start and stop. */
const ends = (dir) => [
  { x: centerX(dir, 0), y: TOP },
  { x: centerX(dir, 1), y: BOTTOM },
];

/** Whether (x, y), in the drawing's units before the lean, is on the strand. */
function onStrand(dir, x, y) {
  const t = (y - TOP) / (BOTTOM - TOP);
  if (t >= 0 && t <= 1 && Math.abs(x - centerX(dir, t)) <= halfWidth(dir, t)) return true;
  return ends(dir).some((end) => Math.hypot(x - end.x, y - end.y) <= LIMB);
}

/** A strand's colour at (x, y): a straight gradient between its ends, as the SVG draws it. */
function strandColor({ dir, from, to }, x, y) {
  const [a, b] = ends(dir);
  const along = ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2);
  const t = Math.min(Math.max((along - BLEND[0]) / (BLEND[1] - BLEND[0]), 0), 1);
  return mix(from, to, t);
}

const LEAN_RAD = (LEAN * Math.PI) / 180;
/** Turns a point about (50, 50) by `angle` radians, clockwise on the page. */
const turn = (x, y, angle) => [
  50 + (x - 50) * Math.cos(angle) - (y - 50) * Math.sin(angle),
  50 + (x - 50) * Math.sin(angle) + (y - 50) * Math.cos(angle),
];

/** A strand's outline before the lean: down its left edge and back up its right, `steps` points a side. */
function outline(dir, steps = 96) {
  const left = [];
  const right = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    left.push([centerX(dir, t) - halfWidth(dir, t), centerY(t)]);
    right.push([centerX(dir, t) + halfWidth(dir, t), centerY(t)]);
  }
  return [...left, ...right.reverse()];
}

/** The leaning figure's bounding box, in the drawing's units: `[left, top, right, bottom]`. */
function bounds() {
  const points = STRANDS.flatMap(({ dir }) => outline(dir));
  const circles = [...STRANDS.flatMap(({ dir }) => ends(dir).map((end) => ({ ...end, r: LIMB }))), HEAD];
  for (const circle of circles)
    for (let a = 0; a < 360; a++)
      points.push([
        circle.x + circle.r * Math.cos((a * Math.PI) / 180),
        circle.y + circle.r * Math.sin((a * Math.PI) / 180),
      ]);
  const turned = points.map(([x, y]) => turn(x, y, LEAN_RAD));
  const xs = turned.map((p) => p[0]);
  const ys = turned.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** The figure's box: `BOX` as `[left, top, right, bottom]` in the drawing's units, about 0.67 as wide as it is tall. */
export const BOX = bounds();

/**
 * The mark's color at (u, v) in the unit square (x right, y down, 0 to 1), or null where it is transparent. The figure
 * is centered in the square with `MARGIN` around it. `backdrop: true` fills the square with white and gives the figure
 * more room, for an app icon that the system shows on its own tile (Apple's touch icon, which shows a transparent
 * corner as black).
 */
export function markColor(u, v, { backdrop = false } = {}) {
  if (u < 0 || u > 1 || v < 0 || v > 1) return null;
  const side = Math.max(BOX[2] - BOX[0], BOX[3] - BOX[1]) / (1 - 2 * (backdrop ? 0.14 : MARGIN));
  const px = (BOX[0] + BOX[2]) / 2 + (u - 0.5) * side;
  const py = (BOX[1] + BOX[3]) / 2 + (v - 0.5) * side;
  const [x, y] = turn(px, py, -LEAN_RAD);
  if (Math.hypot(x - HEAD.x, y - HEAD.y) <= HEAD.r) return COLORS.red;
  for (const strand of STRANDS) if (onStrand(strand.dir, x, y)) return strandColor(strand, x, y);
  return backdrop ? WHITE : null;
}

const hex = (rgb) => `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
const fixed = (n) => String(Math.round(n * 100) / 100);

/**
 * The mark's shapes as SVG, in the drawing's units and unboxed: gradients, the two strands (the back one first) with
 * their caps, and the head. `id` prefixes the gradients' ids, so two marks can share a page. `mono` draws the whole
 * figure in that one color instead, for one-colour printing: its black and its white versions.
 */
export function markShapes({ id = 'xomoni', mono = null } = {}) {
  const gradients = STRANDS.map(({ dir, from, to }, i) => {
    const [a, b] = ends(dir);
    return `<linearGradient id="${id}-${i}" gradientUnits="userSpaceOnUse" x1="${fixed(a.x)}" y1="${a.y}" x2="${fixed(b.x)}" y2="${b.y}"><stop offset="${BLEND[0]}" stop-color="${hex(from)}"/><stop offset="${BLEND[1]}" stop-color="${hex(to)}"/></linearGradient>`;
  });
  const strands = STRANDS.map(({ dir }, i) => {
    const path = `M${outline(dir)
      .map(([x, y]) => `${fixed(x)} ${fixed(y)}`)
      .join('L')}Z`;
    const caps = ends(dir).map((end) => `<circle cx="${fixed(end.x)}" cy="${end.y}" r="${LIMB}"/>`);
    return `<g${mono ? '' : ` fill="url(#${id}-${i})"`}><path d="${path}"/>${caps.join('')}</g>`;
  }).reverse();
  const head = `<circle cx="${HEAD.x}" cy="${HEAD.y}" r="${HEAD.r}"${mono ? '' : ` fill="${hex(COLORS.red)}"`}/>`;
  const figure = `<g transform="rotate(${LEAN} 50 50)"${mono ? ` fill="${mono}"` : ''}>${strands.join('')}${head}</g>`;
  return mono ? figure : `<defs>${gradients.join('')}</defs>${figure}`;
}

/**
 * The mark alone as an SVG file, boxed tightly: the brand's master drawing. `mono` draws it in one color; `ground`
 * puts a rectangle of that color behind it, with `pad` units of room around the figure.
 */
export function markSvg({ mono = null, ground = null, pad = 0 } = {}) {
  const [left, top, right, bottom] = BOX;
  const box = [left - pad, top - pad, right - left + 2 * pad, bottom - top + 2 * pad].map(fixed);
  const back = ground
    ? `<rect x="${box[0]}" y="${box[1]}" width="${box[2]}" height="${box[3]}" fill="${ground}"/>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(' ')}" role="img" aria-label="Xomoni">${back}${markShapes({ mono })}</svg>\n`;
}

/** Samples per pixel along each side: 8 × 8, enough for smooth edges at 16 pixels. */
const SUPERSAMPLE = 8;

/**
 * The icon as a PNG of `size` × `size` pixels, with `padding` transparent pixels on every side around the artwork (the
 * Chrome Web Store asks for 96 × 96 artwork inside a 128 × 128 icon). Each pixel averages 8 × 8 samples of
 * `markColor`, so the same drawing gives every size, and the same bytes every run.
 */
export function iconPng(size, { padding = 0, backdrop = false } = {}) {
  const art = size - 2 * padding;
  const n = SUPERSAMPLE;
  return png(size, (x, y) => {
    let r = 0;
    let g = 0;
    let b = 0;
    let hits = 0;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const c = markColor((x - padding + (i + 0.5) / n) / art, (y - padding + (j + 0.5) / n) / art, { backdrop });
        if (!c) continue;
        r += c[0];
        g += c[1];
        b += c[2];
        hits++;
      }
    if (!hits) return [0, 0, 0, 0];
    return [Math.round(r / hits), Math.round(g / hits), Math.round(b / hits), Math.round((255 * hits) / (n * n))];
  });
}

/**
 * The icon as a Windows icon file (`.ico`) holding one image per size in `sizes`, each the PNG `iconPng` draws: the
 * website's `favicon.ico`, which browsers and link previews ask for by that name. Every browser since Windows Vista's
 * reads PNG images in an ICO.
 */
export function iconIco(sizes) {
  const images = sizes.map((size) => iconPng(size));
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const directory = Buffer.alloc(16 * images.length);
  let offset = header.length + directory.length;
  images.forEach((image, i) => {
    const at = 16 * i;
    // A width or height of 256 is written as 0.
    directory[at] = sizes[i] % 256;
    directory[at + 1] = sizes[i] % 256;
    directory.writeUInt16LE(1, at + 4);
    directory.writeUInt16LE(32, at + 6);
    directory.writeUInt32LE(image.length, at + 8);
    directory.writeUInt32LE(offset, at + 12);
    offset += image.length;
  });
  return Buffer.concat([header, directory, ...images]);
}
