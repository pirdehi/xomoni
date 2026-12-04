// Xomoni's logotype (#579, ADR-0054): the mark stands for the X and the letters "omoni" follow it. The letters are
// outlines of Outfit Medium (SIL Open Font License 1.1, `licenses/fonts/`), traced once at 1000 units to the em, so no
// file here needs the font. `make-icons.mjs` writes every copy; `tooling/brand.test.mjs` checks them.
import { BOX, markShapes } from './icon.mjs';

/** "omoni" in Outfit Medium: baseline at y = 0, x-height 480, the dot of the i reaching 700, 1000 units to the em. */
export const OMONI = {
  path: 'M281 10L281 10Q211 10 154-23.5Q97-57 63.5-114Q30-171 30-241L30-241Q30-311 63.5-367Q97-423 154-456.5Q211-490 281-490L281-490Q352-490 409-457Q466-424 499.5-367.5Q533-311 533-241L533-241Q533-171 499.5-114Q466-57 409-23.5Q352 10 281 10ZM281-96L281-96Q322-96 353.5-114.5Q385-133 402.5-166Q420-199 420-241L420-241Q420-283 402-315Q384-347 353-365.5Q322-384 281-384L281-384Q241-384 209.5-365.5Q178-347 160.5-315Q143-283 143-241L143-241Q143-199 160.5-166Q178-133 209.5-114.5Q241-96 281-96ZM724 0L614 0L614-480L724-480L724-431Q743-453 770-468L770-468Q811-490 862-490Q913-490 954-468L954-468Q993-447 1017-410L1017-410Q1043-446 1083-468L1083-468Q1125-490 1176-490L1176-490Q1228-490 1270-468Q1312-446 1337-406Q1362-366 1362-310L1362-310L1362 0L1252 0L1252-286Q1252-334 1222-360.5Q1192-387 1148-387L1148-387Q1119-387 1095-375Q1071-363 1057-340.5Q1043-318 1043-286L1043-286L1043 0L933 0L933-286Q933-334 903-360.5Q873-387 829-387L829-387Q799-387 775.5-375Q752-363 738-340.5Q724-318 724-286L724-286L724 0ZM1685 10L1685 10Q1615 10 1558-23.5Q1501-57 1467.5-114Q1434-171 1434-241L1434-241Q1434-311 1467.5-367Q1501-423 1558-456.5Q1615-490 1685-490L1685-490Q1756-490 1813-457Q1870-424 1903.5-367.5Q1937-311 1937-241L1937-241Q1937-171 1903.5-114Q1870-57 1813-23.5Q1756 10 1685 10ZM1685-96L1685-96Q1726-96 1757.5-114.5Q1789-133 1806.5-166Q1824-199 1824-241L1824-241Q1824-283 1806-315Q1788-347 1757-365.5Q1726-384 1685-384L1685-384Q1645-384 1613.5-365.5Q1582-347 1564.5-315Q1547-283 1547-241L1547-241Q1547-199 1564.5-166Q1582-133 1613.5-114.5Q1645-96 1685-96ZM2457 0L2347 0L2347-277Q2347-325 2316.5-356Q2286-387 2238-387L2238-387Q2206-387 2181-373Q2156-359 2142-334Q2128-309 2128-277L2128-277L2128 0L2018 0L2018-480L2128-480L2128-426Q2148-450 2176-466L2176-466Q2218-490 2271-490L2271-490Q2325-490 2367-462.5Q2409-435 2433-391.5Q2457-348 2457-301L2457-301L2457 0ZM2670 0L2560 0L2560-480L2670-480L2670 0ZM2615-568L2615-568Q2587-568 2568.5-587Q2550-606 2550-634L2550-634Q2550-662 2568.5-681Q2587-700 2615-700L2615-700Q2644-700 2662-681Q2680-662 2680-634L2680-634Q2680-606 2662-587Q2644-568 2615-568Z',
  left: 30,
  right: 2680,
  top: -700,
  bottom: 10,
};

/** The mark's height in the logotype, from the bottom of the round letters to the top of its head, in em units. */
const MARK_HEIGHT = 980;

/** The space between the mark and the o, in em units. */
const GAP = 70;

const round = (n) => String(Math.round(n * 100) / 100);

/** The letters alone, boxed tightly and black: the website and the extension show it as a mask, in the text's color. */
export function lettersSvg() {
  const { left, right, top, bottom, path } = OMONI;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${left} ${top} ${right - left} ${bottom - top}"><path d="${path}"/></svg>\n`;
}

/** The letters' height as a share of the mark's, and their width as a multiple of their height: for laying out the two. */
export const LETTERS = {
  heightOfMark: (OMONI.bottom - OMONI.top) / MARK_HEIGHT,
  aspect: (OMONI.right - OMONI.left) / (OMONI.bottom - OMONI.top),
};

/**
 * The whole logotype as an SVG file: the mark, then "omoni" in `ink`, with `pad` em units of space around it. `mono`
 * draws the mark in the letters' ink too, for one-colour printing; `ground` puts a rectangle of that color behind it.
 */
export function logotypeSvg({ ink = '#121514', pad = 0, mono = false, ground = null } = {}) {
  const [bl, bt, br, bb] = BOX;
  const scale = MARK_HEIGHT / (bb - bt);
  const markWidth = (br - bl) * scale;
  const top = OMONI.bottom - MARK_HEIGHT;
  const shift = markWidth + GAP - OMONI.left;
  const width = markWidth + GAP + (OMONI.right - OMONI.left);
  const box = [-pad, top - pad, width + 2 * pad, MARK_HEIGHT + 2 * pad].map(round);
  const back = ground
    ? `<rect x="${box[0]}" y="${box[1]}" width="${box[2]}" height="${box[3]}" fill="${ground}"/>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(' ')}" role="img" aria-label="Xomoni">${back}<g transform="translate(0 ${round(top)}) scale(${round(scale * 1000) / 1000}) translate(${round(-bl)} ${round(-bt)})">${markShapes({ mono: mono ? ink : null })}</g><path transform="translate(${round(shift)} 0)" fill="${ink}" d="${OMONI.path}"/></svg>\n`;
}
