// Writes the logo's files for people to use outside the code (#579, ADR-0054), into docs/brand/logo:
//
//   npm run brand:files -w @xomoni/extension [-- --out <folder>]
//
// The mark and the logotype, each in colour, in colour for dark grounds (white letters), in black and in white; as
// SVG, as PNG (transparent, and on a white or black ground) and as PDF. Every file comes from the drawing in icon.mjs
// and the letters in logotype.mjs. The SVGs are written as text; Playwright's Chromium, headless, turns the same SVGs
// into the PNGs and the PDFs, so nothing is drawn twice. Needs Playwright's Chromium once:
// `npx playwright install chromium`.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { markSvg } from './icon.mjs';
import { logotypeSvg } from './logotype.mjs';

const EXT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { values } = parseArgs({ options: { out: { type: 'string', default: resolve(EXT, '../../docs/brand/logo') } } });
const out = resolve(values.out);
for (const kind of ['svg', 'png', 'pdf']) mkdirSync(join(out, kind), { recursive: true });

const BLACK = '#000000';
const WHITE = '#ffffff';

/**
 * Each version of the logo: the name it is filed under, how the mark and the logotype draw it, and the ground it is
 * made for. A version on a ground gets a second set of files with that ground filled in.
 */
export const VERSIONS = [
  { name: 'colour', mark: {}, logotype: {}, ground: WHITE },
  { name: 'colour-on-dark', mark: null, logotype: { ink: WHITE }, ground: BLACK },
  { name: 'black', mark: { mono: BLACK }, logotype: { ink: BLACK, mono: true }, ground: WHITE },
  { name: 'white', mark: { mono: WHITE }, logotype: { ink: WHITE, mono: true }, ground: BLACK },
];

/** The room around the logo in the files with a ground and in every PNG and PDF, in each drawing's own units. */
const PAD = { mark: 14, logotype: 120 };

/** The PNGs' width in pixels. */
const WIDTH = { mark: 1024, logotype: 2400 };

const drawings = [];
for (const version of VERSIONS)
  for (const [shape, draw] of [
    ['mark', markSvg],
    ['logotype', logotypeSvg],
  ]) {
    const options = version[shape];
    // The mark has no letters, so in colour it is the same on light and dark grounds: one set of files.
    if (!options) continue;
    const base = `xomoni-${shape}-${version.name}`;
    const groundName = version.ground === WHITE ? 'on-white' : 'on-black';
    writeFileSync(join(out, 'svg', `${base}.svg`), draw(options));
    drawings.push({ shape, file: base, svg: draw({ ...options, pad: PAD[shape] }), transparent: true });
    drawings.push({
      shape,
      file: version.name === 'colour-on-dark' ? `xomoni-${shape}-colour-on-black` : `${base}-${groundName}`,
      svg: draw({ ...options, pad: PAD[shape], ground: version.ground }),
      transparent: false,
    });
  }
// The coloured mark on black, which the colour-on-dark version skipped.
drawings.push({
  shape: 'mark',
  file: 'xomoni-mark-colour-on-black',
  svg: markSvg({ pad: PAD.mark, ground: BLACK }),
  transparent: false,
});

const browser = await chromium.launch();
try {
  for (const { shape, file, svg, transparent } of drawings) {
    const [, , boxWidth, boxHeight] = svg
      .match(/viewBox="([^"]+)"/)[1]
      .split(' ')
      .map(Number);
    const width = WIDTH[shape];
    const height = Math.round((width * boxHeight) / boxWidth);
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    await page.setContent(
      `<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block;width:${width}px;height:${height}px}</style>${svg}`,
    );
    await page.screenshot({ path: join(out, 'png', `${file}.png`), omitBackground: transparent });
    // One page of exactly the drawing's size, as vectors.
    await page.pdf({
      path: join(out, 'pdf', `${file}.pdf`),
      width: `${width}px`,
      height: `${height}px`,
      printBackground: true,
      pageRanges: '1',
    });
    await page.close();
    console.log(file);
  }
} finally {
  await browser.close();
}
console.log(`Logo files written to ${out}`);
