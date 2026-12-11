// Checks Xomoni's logo (#579, ADR-0054; no platform's mark, ADR-0035), run by `node --test 'tooling/*.test.mjs'` in
// `npm run verify`: every icon in the repository is drawn by apps/extension/scripts/icon.mjs and was regenerated after
// the drawing last changed, at the sizes the manifest names; the SVG copies match the same drawing; the mark keeps its
// four colours, its head and its lean, down to 16 pixels; and no interface draws a platform's mark in place of its name.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { BOX, COLORS, LEAN, WHITE, iconIco, iconPng, markColor, markSvg } from '../apps/extension/scripts/icon.mjs';
import { LETTERS, OMONI, lettersSvg, logotypeSvg } from '../apps/extension/scripts/logotype.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST = JSON.parse(readFileSync(join(ROOT, 'apps/extension/public/manifest.json'), 'utf8'));

/** A PNG written by icon.mjs (RGBA, unfiltered rows), decoded: its size and a pixel reader. */
function decode(bytes) {
  assert.equal(bytes.subarray(1, 4).toString('latin1'), 'PNG');
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  assert.equal(bytes[25], 6, 'RGBA');
  const chunks = [];
  for (let at = 8; at < bytes.length;) {
    const length = bytes.readUInt32BE(at);
    if (bytes.subarray(at + 4, at + 8).toString('latin1') === 'IDAT')
      chunks.push(bytes.subarray(at + 8, at + 8 + length));
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(chunks));
  const pixel = (x, y) => {
    const row = y * (width * 4 + 1);
    assert.equal(raw[row], 0, 'icon.mjs writes unfiltered rows');
    const i = row + 1 + x * 4;
    return [raw[i], raw[i + 1], raw[i + 2], raw[i + 3]];
  };
  return { width, height, pixel };
}

/** Every icon in the repository, with the options icon.mjs draws it with. */
const ICONS = [
  ...[16, 32, 48, 128].map((size) => ({ file: `apps/extension/public/icons/icon${size}.png`, size })),
  { file: 'apps/web/src/app/icon.png', size: 128 },
  { file: 'apps/web/public/logo.png', size: 128 },
  { file: 'apps/web/src/app/apple-icon.png', size: 180, options: { backdrop: true } },
  { file: 'docs/brand/xomoni-mark-512.png', size: 512 },
  { file: 'docs/store/icon-128.png', size: 128, options: { padding: 16 } },
  { file: 'docs/store/edge-logo-300.png', size: 300, options: { padding: 38 } },
];

/** The PNG images of an ICO file, each with the size its directory entry gives (0 meaning 256). */
function icoImages(bytes) {
  assert.deepEqual([bytes.readUInt16LE(0), bytes.readUInt16LE(2)], [0, 1], 'an icon file');
  return Array.from({ length: bytes.readUInt16LE(4) }, (_, i) => {
    const at = 6 + 16 * i;
    const length = bytes.readUInt32LE(at + 8);
    const offset = bytes.readUInt32LE(at + 12);
    return { size: bytes[at] || 256, png: bytes.subarray(offset, offset + length) };
  });
}

/** Fails unless the committed PNG `committedBytes` is `size` × `size` and matches the drawn one, pixel by pixel. */
function assertMatches(file, committedBytes, drawnBytes, size) {
  const committed = decode(committedBytes);
  const drawn = decode(drawnBytes);
  assert.deepEqual([committed.width, committed.height], [size, size]);
  // A channel may differ by one or two where another Node rounds a sine differently; a stale icon differs by far more.
  let worst = 0;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const a = committed.pixel(x, y);
      const b = drawn.pixel(x, y);
      for (let c = 0; c < 4; c++) worst = Math.max(worst, Math.abs(a[c] - b[c]));
    }
  assert.ok(
    worst <= 2,
    `${file} differs from icon.mjs by up to ${worst}: run npm run icons and npm run store:images -w @xomoni/extension`,
  );
}

describe('the icons are drawn by icon.mjs (#579)', () => {
  for (const { file, size, options } of ICONS)
    it(`${file} matches the drawing`, () => {
      assertMatches(file, readFileSync(join(ROOT, file)), iconPng(size, options), size);
    });

  it('gives xomoni.com a favicon.ico of the mark at 16, 32 and 48 pixels (#513)', () => {
    const file = 'apps/web/src/app/favicon.ico';
    const images = icoImages(readFileSync(join(ROOT, file)));
    assert.deepEqual(
      images.map((image) => image.size),
      [16, 32, 48],
    );
    for (const { size, png } of images) assertMatches(`${file} at ${size}`, png, iconPng(size), size);
    assert.deepEqual(
      icoImages(iconIco([16, 32, 48])).map(({ size, png }) => [size, png.length]),
      [16, 32, 48].map((size) => [size, iconPng(size).length]),
    );
  });

  it('gives the manifest an icon of each size it names, for the toolbar and the extensions page', () => {
    const named = { ...MANIFEST.icons, ...MANIFEST.action.default_icon };
    assert.deepEqual(Object.keys(MANIFEST.icons).sort(), ['128', '16', '32', '48']);
    for (const [size, path] of Object.entries(named)) {
      const icon = decode(readFileSync(join(ROOT, 'apps/extension/public', path)));
      assert.deepEqual([icon.width, icon.height], [Number(size), Number(size)], path);
    }
  });

  it('draws the same bytes every run', () => {
    assert.deepEqual(iconPng(48), iconPng(48));
    assert.deepEqual(iconPng(128, { padding: 16 }), iconPng(128, { padding: 16 }));
  });
});

/** Every SVG copy of the logo, with the text icon.mjs and logotype.mjs give it. */
const DRAWINGS = [
  { file: 'docs/brand/xomoni-mark.svg', text: markSvg() },
  { file: 'docs/brand/xomoni-logotype.svg', text: logotypeSvg() },
  { file: 'docs/brand/xomoni-logotype-on-dark.svg', text: logotypeSvg({ ink: '#ffffff' }) },
  { file: 'apps/web/public/omoni.svg', text: lettersSvg() },
  { file: 'apps/extension/public/icons/omoni.svg', text: lettersSvg() },
  // The files for people to use (docs/brand/logo), written by brand-files.mjs.
  { file: 'docs/brand/logo/svg/xomoni-mark-colour.svg', text: markSvg() },
  { file: 'docs/brand/logo/svg/xomoni-mark-black.svg', text: markSvg({ mono: '#000000' }) },
  { file: 'docs/brand/logo/svg/xomoni-mark-white.svg', text: markSvg({ mono: '#ffffff' }) },
  { file: 'docs/brand/logo/svg/xomoni-logotype-colour.svg', text: logotypeSvg() },
  { file: 'docs/brand/logo/svg/xomoni-logotype-colour-on-dark.svg', text: logotypeSvg({ ink: '#ffffff' }) },
  { file: 'docs/brand/logo/svg/xomoni-logotype-black.svg', text: logotypeSvg({ ink: '#000000', mono: true }) },
  { file: 'docs/brand/logo/svg/xomoni-logotype-white.svg', text: logotypeSvg({ ink: '#ffffff', mono: true }) },
  // The files xomoni.com serves for the console's brand book (#599), written by make-icons.mjs.
  { file: 'apps/web/public/brand-kit/xomoni-mark-colour.svg', text: markSvg() },
  { file: 'apps/web/public/brand-kit/xomoni-mark-black.svg', text: markSvg({ mono: '#000000' }) },
  { file: 'apps/web/public/brand-kit/xomoni-mark-white.svg', text: markSvg({ mono: '#ffffff' }) },
  { file: 'apps/web/public/brand-kit/xomoni-logotype-colour.svg', text: logotypeSvg() },
  { file: 'apps/web/public/brand-kit/xomoni-logotype-colour-on-dark.svg', text: logotypeSvg({ ink: '#ffffff' }) },
  { file: 'apps/web/public/brand-kit/xomoni-logotype-black.svg', text: logotypeSvg({ ink: '#000000', mono: true }) },
  { file: 'apps/web/public/brand-kit/xomoni-logotype-white.svg', text: logotypeSvg({ ink: '#ffffff', mono: true }) },
];

describe('the SVG copies are written by make-icons.mjs (#579)', () => {
  for (const { file, text } of DRAWINGS)
    it(`${file} matches the drawing`, () => {
      assert.equal(
        readFileSync(join(ROOT, file), 'utf8'),
        text,
        `${file} is stale: run npm run icons and npm run brand:files -w @xomoni/extension`,
      );
    });

  it('holds no script, no outside reference and no font: the letters are outlines', () => {
    for (const { text } of DRAWINGS) {
      assert.doesNotMatch(text, /<script|<foreignObject|<text|<image|href=|https?:\/\/(?!www\.w3\.org\/2000\/svg")/i);
    }
  });
});

describe('the mark (#579, ADR-0054)', () => {
  const near = (color, expected, slack = 6) => color && color.every((c, i) => Math.abs(c - expected[i]) <= slack);
  /** The mark's color where the drawing's own point (x, y) lands in the unit square. */
  const at = (x, y) => {
    const side = Math.max(BOX[2] - BOX[0], BOX[3] - BOX[1]) / 0.92;
    return markColor(0.5 + (x - (BOX[0] + BOX[2]) / 2) / side, 0.5 + (y - (BOX[1] + BOX[3]) / 2) / side);
  };

  it('gives each arm one colour: red and yellow above, green and blue below, and a red head', () => {
    // The middle of each arm's round end, and of the head, after the lean.
    assert.ok(near(at(32.7, 7.9), COLORS.red), 'upper left');
    assert.ok(near(at(81.8, 17.5), COLORS.yellow), 'upper right');
    assert.ok(near(at(18.2, 82.5), COLORS.green), 'lower left');
    assert.ok(near(at(67.3, 92.1), COLORS.blue), 'lower right');
    assert.ok(near(at(60.1, -2), COLORS.red), 'head');
  });

  it('blends the colours where the strands cross, the rising strand in front', () => {
    const crossing = at(51.2, 44);
    // Between yellow and green, and neither of them: the front strand's blend, not the back strand's red or blue.
    assert.ok(crossing[0] < COLORS.yellow[0] - 20 && crossing[0] > COLORS.green[0] + 20, `red channel ${crossing[0]}`);
    assert.ok(crossing[2] < 120, `no blue from the strand behind: ${crossing[2]}`);
  });

  it('is transparent around the figure, on no tile, and stands on white for Apple’s touch icon', () => {
    for (const [u, v] of [
      [0.02, 0.02],
      [0.98, 0.02],
      [0.02, 0.98],
      [0.5, 0.97],
      [0.08, 0.5],
    ])
      assert.equal(markColor(u, v), null, `${u},${v}`);
    assert.deepEqual(markColor(0.02, 0.02, { backdrop: true }), WHITE);
    assert.equal(markColor(-0.01, 0.5), null);
    assert.equal(markColor(0.5, 1.01, { backdrop: true }), null);
    const apple = decode(iconPng(180, { backdrop: true }));
    assert.deepEqual(apple.pixel(0, 0), [...WHITE, 255]);
    assert.equal(decode(iconPng(128)).pixel(0, 0)[3], 0);
  });

  it('leans forward and is taller than wide: a figure, not a square cross', () => {
    assert.ok(LEAN > 5 && LEAN < 20);
    const ratio = (BOX[2] - BOX[0]) / (BOX[3] - BOX[1]);
    assert.ok(ratio > 0.6 && ratio < 0.85, `width over height ${ratio}`);
  });

  it('still shows four colours and the head at 16 pixels', () => {
    const icon = decode(readFileSync(join(ROOT, 'apps/extension/public/icons/icon16.png')));
    const has = (x0, y0, x1, y1, test) => {
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          const [r, g, b, a] = icon.pixel(x, y);
          if (a > 150 && test(r, g, b)) return true;
        }
      return false;
    };
    assert.ok(
      has(0, 0, 8, 8, (r, g, b) => r > 200 && g < 120 && b < 120),
      'red, upper left',
    );
    assert.ok(
      has(8, 0, 16, 8, (r, g, b) => r > 200 && g > 140 && b < 90),
      'yellow, upper right',
    );
    assert.ok(
      has(0, 8, 8, 16, (r, g) => g > 150 && r < 90),
      'green, lower left',
    );
    assert.ok(
      has(8, 8, 16, 16, (r, g, b) => b > 200 && r < 110),
      'blue, lower right',
    );
    assert.ok(
      has(7, 0, 12, 3, (r, g, b) => r > 200 && g < 120 && b < 120),
      'the head, above the arms',
    );
  });
});

describe('the logotype (#579, ADR-0054)', () => {
  it('sets the mark for the X and the letters "omoni" after it, on one baseline', () => {
    const svg = logotypeSvg();
    assert.match(svg, /aria-label="Xomoni"/);
    assert.ok(svg.includes(OMONI.path));
    // Five letters: o, m, o, n, i, the i with its dot, the two o's with their counters.
    assert.equal(OMONI.path.match(/M/g).length, 8);
    assert.ok(Math.abs(LETTERS.heightOfMark - 0.7245) < 0.001);
    assert.ok(Math.abs(LETTERS.aspect - 3.732) < 0.001);
  });

  it('draws the letters in the ink it is given, and the mark in its own colours either way', () => {
    assert.match(logotypeSvg(), /fill="#121514"/);
    const onDark = logotypeSvg({ ink: '#ffffff' });
    assert.match(onDark, /fill="#ffffff"/);
    for (const hex of ['#f04438', '#fdb022', '#12b76a', '#2e90fa']) assert.ok(onDark.includes(hex), hex);
  });

  it('has a one-colour version, the mark in the letters’ ink, with no gradient and no other color', () => {
    for (const ink of ['#000000', '#ffffff']) {
      for (const svg of [markSvg({ mono: ink }), logotypeSvg({ ink, mono: true })]) {
        assert.doesNotMatch(svg, /linearGradient|url\(#/);
        assert.deepEqual([...new Set(svg.match(/#[0-9a-f]{6}/g))], [ink]);
      }
    }
  });

  it('fills a ground behind the logo when asked, with room around it, and none otherwise', () => {
    assert.doesNotMatch(markSvg(), /<rect/);
    assert.doesNotMatch(logotypeSvg(), /<rect/);
    const mark = markSvg({ ground: '#000000', pad: 14 });
    const [x, y, width, height] = mark
      .match(/viewBox="([^"]+)"/)[1]
      .split(' ')
      .map(Number);
    assert.ok(mark.includes(`<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="#000000"/>`));
    assert.ok(Math.abs(width - (BOX[2] - BOX[0] + 28)) < 0.01);
    assert.match(logotypeSvg({ ink: '#ffffff', ground: '#000000', pad: 120 }), /<rect [^>]*fill="#000000"\/>/);
  });

  it('keeps every file of each version in docs/brand/logo: SVG, PNG and PDF, transparent and on its ground', () => {
    const names = (kind) => readdirSync(join(ROOT, 'docs/brand/logo', kind)).sort();
    const versions = [
      'logotype-black',
      'logotype-colour',
      'logotype-colour-on-dark',
      'logotype-white',
      'mark-black',
      'mark-colour',
      'mark-white',
    ];
    const grounds = [
      'logotype-black-on-white',
      'logotype-colour-on-black',
      'logotype-colour-on-white',
      'logotype-white-on-black',
      'mark-black-on-white',
      'mark-colour-on-black',
      'mark-colour-on-white',
      'mark-white-on-black',
    ];
    assert.deepEqual(names('svg'), versions.map((name) => `xomoni-${name}.svg`).sort());
    for (const kind of ['png', 'pdf']) {
      assert.deepEqual(names(kind), [...versions, ...grounds].map((name) => `xomoni-${name}.${kind}`).sort());
      for (const name of names(kind)) {
        const head = readFileSync(join(ROOT, 'docs/brand/logo', kind, name))
          .subarray(0, 5)
          .toString('latin1');
        assert.ok(kind === 'png' ? head.startsWith('\x89PNG') : head === '%PDF-', name);
      }
    }
  });

  it('gives the interfaces the letters alone, black, to use as a mask in the text’s color', () => {
    assert.doesNotMatch(lettersSvg(), /fill=|linearGradient/);
    assert.match(lettersSvg(), /viewBox="30 -700 2650 710"/);
  });
});

/** Every file under `dir` (repository-relative) whose name `pattern` accepts, skipping builds and dependencies. */
function sources(dir, pattern, out = []) {
  for (const name of readdirSync(join(ROOT, dir))) {
    if (['node_modules', 'dist', '.next', 'coverage'].includes(name)) continue;
    const path = `${dir}/${name}`;
    if (statSync(join(ROOT, path)).isDirectory()) sources(path, pattern, out);
    else if (pattern(name)) out.push(path);
  }
  return out;
}

describe('no platform’s mark in Xomoni’s interfaces (ADR-0035)', () => {
  it('never writes X as a logo-like letter, the double-struck 𝕏 or the bold 𝐗: X is named in words', () => {
    // Tests may name the glyphs, to check they are absent.
    const shipped = (pattern) => (name) => pattern.test(name) && !/\.test\.tsx?$/.test(name);
    const glyphs = /\u{1D54F}|\u{1D417}/u;
    const files = [
      ...sources('apps/extension/src', shipped(/\.(ts|tsx|css|html)$/)),
      ...sources('apps/web/src', shipped(/\.(ts|tsx|css)$/)),
      'apps/extension/dashboard.html',
      'apps/extension/public/manifest.json',
    ];
    assert.ok(files.length > 50);
    const found = files.filter((file) => glyphs.test(readFileSync(join(ROOT, file), 'utf8')));
    assert.deepEqual(found, []);
  });
});

describe('the console’s brand book (#599)', () => {
  const book = readFileSync(join(ROOT, 'apps/web/src/modules/admin/domain/brand-book.ts'), 'utf8');
  const hex = ([r, g, b]) => `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`.toUpperCase();

  it('shows the colours the mark is drawn in', () => {
    for (const [name, key] of [
      ['Red', 'red'],
      ['Yellow', 'yellow'],
      ['Green', 'green'],
      ['Blue', 'blue'],
    ]) {
      assert.ok(book.includes(`{ name: '${name}', hex: '${hex(COLORS[key])}'`), `${name} is ${hex(COLORS[key])}`);
    }
    assert.ok(book.includes("{ name: 'Ink', hex: '#121514'"), 'ink');
    assert.match(logotypeSvg(), /#121514/, 'the letters are drawn in the ink the book shows');
  });

  it('serves exactly the files the book shows, and nothing else, from brand-kit', () => {
    const shown = [...new Set(book.match(/xomoni-(?:mark|logotype)-[a-z-]+\.svg/g))].sort();
    assert.deepEqual(readdirSync(join(ROOT, 'apps/web/public/brand-kit')).sort(), shown);
    assert.equal(shown.length, 7);
  });

  it('gives each shape the proportions of its drawing', () => {
    const mark = (BOX[2] - BOX[0]) / (BOX[3] - BOX[1]);
    assert.ok(Math.abs(Number(/MARK_ASPECT = ([\d.]+)/.exec(book)[1]) - mark) < 0.01, `mark ${mark}`);
    const [, , width, height] = /viewBox="([^"]+)"/.exec(logotypeSvg())[1].split(' ').map(Number);
    assert.ok(
      Math.abs(Number(/LOGOTYPE_ASPECT = ([\d.]+)/.exec(book)[1]) - width / height) < 0.01,
      `logotype ${width / height}`,
    );
  });
});
