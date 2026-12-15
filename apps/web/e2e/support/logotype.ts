import type { Locator, Page } from '@playwright/test';
import { expect } from './test';

// The name Xomoni as its logotype in a line of text (#613, #623, ADR-0054): what the browser tests look at. The mark's
// colours are read from the screenshot's pixels, and the proportions and the baseline from the boxes the browser lays
// out, so a test sees what a person sees.

/** An RGB colour. */
export type Rgb = readonly [number, number, number];

/** The logotype's proportions, in its own em (`shared/ui/logotype.module.css`, from `apps/extension/scripts/logotype.mjs`). */
export const LOGOTYPE = {
  width: 3.43255,
  markWidth: 0.71255,
  markHeight: 0.98,
  lettersWidth: 2.65,
  lettersHeight: 0.71,
};

/** The mark's four colours (ADR-0054, decision 2). */
export const COLOURS: Record<'red' | 'yellow' | 'green' | 'blue', Rgb> = {
  red: [240, 68, 56],
  yellow: [253, 176, 34],
  green: [18, 183, 106],
  blue: [46, 144, 250],
};

/** The line under a form's button while its security check runs (`captcha.tsx`). */
const SECURITY_CHECK = 'Running a quick security check…';

/** The mark's colour file and the letters' mask, as routes match them. */
export const MARK_FILE = '**/brand-kit/xomoni-mark-colour.svg';
export const LETTERS_FILE = '**/omoni.svg';

/** The logotypes within `scope`, and their parts. */
export const logotypeIn = (scope: Locator) => scope.locator('[data-logotype]');
export const markIn = (scope: Locator) => scope.locator('[data-logotype-mark]');
export const lettersIn = (scope: Locator) => scope.locator('[data-logotype-letters]');

/** `color` as the browser reports it (`rgb(…)`), as RGB. */
export function rgbOf(color: string): Rgb {
  const [r = 0, g = 0, b = 0] = (color.match(/\d+(\.\d+)?/g) ?? []).map(Number);
  return [r, g, b];
}

/** Waits until the browser has the logotype's pictures: the mark's colour file and the letters. */
export async function picturesLoaded(page: Page): Promise<void> {
  await page.waitForLoadState('load');
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          performance
            .getEntriesByType('resource')
            .filter((entry) => /\/(brand-kit\/xomoni-mark-colour|omoni)\.svg$/.test(new URL(entry.name).pathname))
            .length,
      ),
    )
    .toBeGreaterThanOrEqual(2);
}

/**
 * How many pixels of `locator`'s screenshot are near each of `targets` (by RGB distance), and how many it has. Read in
 * the page with `createImageBitmap`, which loads no URL, so the page's policy is not asked.
 */
export async function pixelsNear(
  page: Page,
  locator: Locator,
  targets: Record<string, Rgb>,
  near = 60,
): Promise<Record<string, number> & { total: number }> {
  // The sign-in form says its security check is running until Cloudflare answers; then the line goes, and the window,
  // centred on the screen, moves down by half of it (14 px). A screenshot taken across that move holds the wrong part
  // of the page: its clip is where the element was, its pixels where it is. S613-20 read 0.117 of ink that way, the
  // letters' top half, whenever the check ended during the screenshot: in a worker's first browser, where Cloudflare's
  // script comes slower than after the file's earlier tests.
  await expect(page.getByText(SECURITY_CHECK)).toHaveCount(0);
  const png = [...(await locator.screenshot({ animations: 'disabled' }))];
  return page.evaluate(
    async ({ bytes, colours, distance }) => {
      const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/png' }));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no 2d context');
      context.drawImage(bitmap, 0, 0);
      const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
      const counts: Record<string, number> = Object.fromEntries(Object.keys(colours).map((name) => [name, 0]));
      for (let i = 0; i < data.length; i += 4) {
        for (const [name, [r, g, b]] of Object.entries(colours)) {
          if (Math.hypot((data[i] ?? 0) - r, (data[i + 1] ?? 0) - g, (data[i + 2] ?? 0) - b) < distance) {
            counts[name] = (counts[name] ?? 0) + 1;
          }
        }
      }
      return { ...counts, total: data.length / 4 };
    },
    { bytes: png, colours: targets, distance: near },
  );
}

/** Expects the mark within `scope` to show its four colours, each on more than a few pixels. */
export async function expectFourColours(page: Page, scope: Locator): Promise<void> {
  const seen = await pixelsNear(page, markIn(scope), COLOURS);
  for (const name of Object.keys(COLOURS)) expect(seen[name], `the mark's ${name}`).toBeGreaterThan(8);
}

/** The share of the letters' box drawn in `ink`: the letters cover part of it, never none or all of it. */
export async function inkShare(page: Page, scope: Locator, ink: Rgb): Promise<number> {
  const seen = await pixelsNear(page, lettersIn(scope), { ink }, 90);
  return (seen.ink ?? 0) / seen.total;
}

/** The boxes of the logotype in `line`, its mark and its letters, and the baseline of the text beside them. */
export async function geometry(line: Locator) {
  return line.evaluate((element) => {
    const logotype = element.querySelector('[data-logotype]');
    if (!logotype) throw new Error('no logotype in the line');
    // An empty inline-block's bottom sits on the line's baseline. Right after the logotype, it is on the logotype's line
    // even where the text wraps before it.
    const probe = document.createElement('span');
    probe.style.display = 'inline-block';
    probe.style.width = '0';
    probe.style.height = '0';
    logotype.after(probe);
    const baseline = probe.getBoundingClientRect().bottom;
    probe.remove();
    const box = (selector: string) => {
      const part = logotype.querySelector(selector);
      if (!part) throw new Error(`no ${selector}`);
      const { left, right, top, bottom, width, height } = part.getBoundingClientRect();
      return { left, right, top, bottom, width, height };
    };
    const { left, right, top, bottom, width, height } = logotype.getBoundingClientRect();
    return {
      baseline,
      logotype: { left, right, top, bottom, width, height },
      mark: box('[data-logotype-mark]'),
      letters: box('[data-logotype-letters]'),
      heading: element.getBoundingClientRect().height,
    };
  });
}

/**
 * Where `line` and its logotype's parts are laid out, and how big: offsets, which no transform (such as a window's
 * opening animation) changes.
 */
export async function layout(line: Locator) {
  return line.evaluate((element: HTMLElement) => {
    const box = (part: HTMLElement) => ({
      left: part.offsetLeft,
      top: part.offsetTop,
      width: part.offsetWidth,
      height: part.offsetHeight,
    });
    const part = (selector: string) => {
      const found = element.querySelector<HTMLElement>(selector);
      if (!found) throw new Error(`no ${selector}`);
      return box(found);
    };
    return {
      heading: box(element),
      logotype: part('[data-logotype]'),
      mark: part('[data-logotype-mark]'),
      letters: part('[data-logotype-letters]'),
    };
  });
}

/** Expects the logotype in `line` to have its own proportions, its baseline on the line's (ADR-0054, decision 3). */
export async function expectLogotypeDrawnRight(line: Locator): Promise<void> {
  const g = await geometry(line);
  const em = g.logotype.height / LOGOTYPE.markHeight;
  expect(g.logotype.width / em).toBeCloseTo(LOGOTYPE.width, 1);
  expect(g.mark.width / em).toBeCloseTo(LOGOTYPE.markWidth, 1);
  expect(g.mark.height / em).toBeCloseTo(LOGOTYPE.markHeight, 1);
  expect(g.letters.width / em).toBeCloseTo(LOGOTYPE.lettersWidth, 1);
  expect(g.letters.height / em).toBeCloseTo(LOGOTYPE.lettersHeight, 1);
  // The mark comes first, the letters last, the mark's feet and the letters' bottom on one line.
  expect(Math.abs(g.mark.left - g.logotype.left)).toBeLessThan(1);
  expect(Math.abs(g.letters.right - g.logotype.right)).toBeLessThan(1);
  expect(Math.abs(g.mark.bottom - g.letters.bottom)).toBeLessThan(1);
  // The letters' baseline, 0.01 em above their bottom, is the line's.
  expect(Math.abs(g.letters.bottom - 0.01 * em - g.baseline)).toBeLessThan(1.5);
}
