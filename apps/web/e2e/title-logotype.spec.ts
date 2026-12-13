import type { Locator, Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { expect, test } from './support/test';

// The name in the painted windows' titles is the logotype (#613, ADR-0054): the mark in its four colours stands for
// the X, then the letters "omoni" in the title's ink, with the logotype's own proportions, its baseline on the title's.
// It is never slanted or underlined, and screen readers still read the word. Scenarios:
// docs/scenarios/613-title-logotype.md.

/** The painting's ink, as the browser reports it. */
const INK = 'rgb(16, 48, 42)';

/** A phone held upright. */
const PHONE = { width: 390, height: 844 };

/** The logotype's proportions, in its own em (`painted-title.module.css`, from `apps/extension/scripts/logotype.mjs`). */
const LOGOTYPE = { width: 3.43255, markWidth: 0.71255, markHeight: 0.98, lettersWidth: 2.65, lettersHeight: 0.71 };

/** The mark's four colours (ADR-0054, decision 2), and the ink, as RGB. */
const COLOURS = {
  red: [240, 68, 56],
  yellow: [253, 176, 34],
  green: [18, 183, 106],
  blue: [46, 144, 250],
} as const;
const INK_RGB = [16, 48, 42] as const;

/** The line under a form's button while its security check runs (`captcha.tsx`). */
const SECURITY_CHECK = 'Running a quick security check…';

const MARK_FILE = '**/brand-kit/xomoni-mark-colour.svg';
const LETTERS_FILE = '**/omoni.svg';

const signInWindow = (page: Page) => page.getByRole('dialog', { name: 'Sign in to Xomoni' });
const headerSignIn = (page: Page) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Sign in', exact: true });
const logotypeIn = (scope: Locator) => scope.locator('[data-logotype]');
const markIn = (scope: Locator) => scope.locator('[data-logotype-mark]');
const lettersIn = (scope: Locator) => scope.locator('[data-logotype-letters]');

/** How far the page scrolls sideways: none when it fits the screen (see e2e/sign-in-window.spec.ts). */
const sideways = (page: Page) =>
  page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));

/** Opens the sign-in window over the home page from the header, and returns its title. */
async function signInTitle(page: Page): Promise<Locator> {
  await page.goto('/');
  await headerSignIn(page).click();
  const title = signInWindow(page).getByRole('heading', { level: 2, name: 'Sign in to Xomoni' });
  await expect(title).toBeVisible();
  return title;
}

/** The pictures under the logotype, once the browser has them: the mark's colour file and the letters. */
async function picturesLoaded(page: Page): Promise<void> {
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
async function pixelsNear(
  page: Page,
  locator: Locator,
  targets: Record<string, readonly [number, number, number]>,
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

/** Expects the mark to show its four colours, each on more than a few pixels. */
async function expectFourColours(page: Page, scope: Locator): Promise<void> {
  const seen = await pixelsNear(page, markIn(scope), COLOURS);
  for (const name of Object.keys(COLOURS)) expect(seen[name], `the mark's ${name}`).toBeGreaterThan(8);
}

/** The share of the letters' box drawn in `ink`: the letters cover part of it, never none or all of it. */
async function inkShare(page: Page, scope: Locator, ink: readonly [number, number, number] = INK_RGB): Promise<number> {
  const seen = await pixelsNear(page, lettersIn(scope), { ink }, 90);
  return (seen.ink ?? 0) / seen.total;
}

/** The boxes of the logotype, its mark and its letters, and the baseline of the title's text beside them. */
async function geometry(title: Locator) {
  return title.evaluate((heading) => {
    const logotype = heading.querySelector('[data-logotype]');
    if (!logotype) throw new Error('no logotype in the title');
    // An empty inline-block's bottom sits on the line's baseline. Right after the logotype, it is on the logotype's line
    // even where the title wraps before it.
    const probe = document.createElement('span');
    probe.style.display = 'inline-block';
    probe.style.width = '0';
    probe.style.height = '0';
    logotype.after(probe);
    const baseline = probe.getBoundingClientRect().bottom;
    probe.remove();
    const box = (selector: string) => {
      const element = logotype.querySelector(selector);
      if (!element) throw new Error(`no ${selector}`);
      const { left, right, top, bottom, width, height } = element.getBoundingClientRect();
      return { left, right, top, bottom, width, height };
    };
    const { left, right, top, bottom, width, height } = logotype.getBoundingClientRect();
    return {
      baseline,
      logotype: { left, right, top, bottom, width, height },
      mark: box('[data-logotype-mark]'),
      letters: box('[data-logotype-letters]'),
      heading: heading.getBoundingClientRect().height,
    };
  });
}

/**
 * Where the title and the logotype's parts are laid out, and how big: offsets, which the window's opening animation
 * doesn't change as it scales the window.
 */
async function layout(title: Locator) {
  return title.evaluate((heading: HTMLElement) => {
    const box = (element: HTMLElement) => ({
      left: element.offsetLeft,
      top: element.offsetTop,
      width: element.offsetWidth,
      height: element.offsetHeight,
    });
    const part = (selector: string) => {
      const element = heading.querySelector<HTMLElement>(selector);
      if (!element) throw new Error(`no ${selector}`);
      return box(element);
    };
    return {
      heading: box(heading),
      logotype: part('[data-logotype]'),
      mark: part('[data-logotype-mark]'),
      letters: part('[data-logotype-letters]'),
    };
  });
}

/** Expects the logotype's proportions and its baseline on the title's (#613, ADR-0054 decision 3). */
async function expectLogotypeDrawnRight(title: Locator): Promise<void> {
  const g = await geometry(title);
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
  // The letters' baseline, 0.01 em above their bottom, is the title's.
  expect(Math.abs(g.letters.bottom - 0.01 * em - g.baseline)).toBeLessThan(1.5);
}

test.describe('the name in the painted titles is the logotype (#613)', { tag: '@task-613' }, () => {
  test('S613-01 the sign-in window’s title shows the logotype for the name: the four-colour mark, then omoni in the title’s ink', async ({
    page,
  }) => {
    const title = await signInTitle(page);
    await picturesLoaded(page);

    await expect(logotypeIn(title)).toHaveCount(1);
    await expect(title.locator('em')).toHaveCount(0);
    await expect(title.locator('[data-accent]')).toHaveCount(0);
    await expect(lettersIn(title)).toHaveCSS('background-color', INK);
    await expect(title).toHaveCSS('color', INK);
    await expectFourColours(page, title);
    const share = await inkShare(page, title);
    expect(share).toBeGreaterThan(0.12);
    expect(share).toBeLessThan(0.7);
    await expectLogotypeDrawnRight(title);
  });

  test('S613-02 the sign-up window’s title has the logotype in its middle, and account in italic over the squiggle', async ({
    page,
  }) => {
    await signInTitle(page);
    await signInWindow(page).getByRole('link', { name: 'Create an account' }).click();
    const title = page.getByRole('dialog').getByRole('heading', { level: 2, name: 'Create your Xomoni account' });
    await expect(title).toBeVisible();
    await picturesLoaded(page);

    await expect(logotypeIn(title)).toHaveCount(1);
    await expect(title.locator('em')).toHaveText('account');
    await expect(title.locator('[data-accent] svg')).toBeVisible();
    await expectFourColours(page, title);
    await expectLogotypeDrawnRight(title);
  });

  test('S613-03 /login and /welcome opened directly have the logotype in their h1', async ({ page }) => {
    for (const [path, name] of [
      ['/login', 'Sign in to Xomoni'],
      ['/welcome', 'Welcome to Xomoni'],
    ] as const) {
      await page.goto(path);
      const title = page.getByRole('heading', { level: 1, name });
      await expect(title).toBeVisible();
      await picturesLoaded(page);
      await expect(logotypeIn(title)).toHaveCount(1);
      await expect(title.locator('em')).toHaveCount(0);
      await expectFourColours(page, title);
      await expectLogotypeDrawnRight(title);
    }
  });

  test('S613-04 the console’s sign-in titles itself with the logotype, then console in italic over the squiggle', async ({
    page,
  }) => {
    await page.goto('/product/login');
    const title = page.getByRole('heading', { level: 1, name: 'Xomoni console' });
    await expect(title).toBeVisible();
    await picturesLoaded(page);

    await expect(logotypeIn(title)).toHaveCount(1);
    await expect(title.locator('em')).toHaveText('console');
    await expectFourColours(page, title);
    await expectLogotypeDrawnRight(title);
  });

  test('S613-05 a title without the name keeps its words, with no logotype', async ({ page }) => {
    for (const [path, name] of [
      ['/forgot-password', 'Reset your password'],
      ['/auth/confirm?token_hash=unused&type=signup', 'Confirm your email address'],
    ] as const) {
      await page.goto(path);
      const title = page.getByRole('heading', { level: 1, name });
      await expect(title).toBeVisible();
      await expect(logotypeIn(title)).toHaveCount(0);
      await expect(title.locator('em')).toHaveCount(1);
    }
  });

  test('S613-06 the name in running text, the eyebrow and the links stays a word: the logotype is only in the title', async ({
    page,
  }) => {
    await signInTitle(page);
    const win = signInWindow(page);
    await expect(win.getByText('New to Xomoni?')).toBeVisible();
    await expect(win.getByText(/This is your Xomoni account/)).toBeVisible();
    await expect(logotypeIn(win)).toHaveCount(1);

    await page.goto('/product/login');
    await expect(page.getByText('For Xomoni’s team')).toBeVisible();
    await expect(page.getByText('Sign in with your Xomoni account.')).toBeVisible();
    await expect(logotypeIn(page.getByRole('main'))).toHaveCount(1);
  });

  test('S613-07 the logotype is never stretched, slanted or underlined', async ({ page }) => {
    const title = await signInTitle(page);

    await expectLogotypeDrawnRight(title);
    for (const part of [logotypeIn(title), markIn(title), lettersIn(title)]) {
      await expect(part).toHaveCSS('transform', 'none');
      await expect(part).toHaveCSS('font-style', 'normal');
    }
    await expect(title.locator('[data-accent] [data-logotype], em [data-logotype]')).toHaveCount(0);
  });

  test('S613-08 when the mark’s file can’t load, the title keeps its name, its size and its letters', async ({
    page,
  }) => {
    await page.route(MARK_FILE, (route) => route.abort());

    const title = await signInTitle(page);

    await expect(title).toHaveAccessibleName('Sign in to Xomoni');
    await expectLogotypeDrawnRight(title);
    expect(await inkShare(page, title)).toBeGreaterThan(0.12);
  });

  test('S613-09 when the letters’ file can’t load, no block of ink stands in their place', async ({ page }) => {
    await page.route(LETTERS_FILE, (route) => route.abort());

    const title = await signInTitle(page);

    await expect(title).toHaveAccessibleName('Sign in to Xomoni');
    expect(await inkShare(page, title)).toBeLessThan(0.03);
    await expectLogotypeDrawnRight(title);
  });

  test('S613-10 while the logotype’s files are slow, the title already has its size: nothing moves when they arrive', async ({
    page,
  }) => {
    for (const file of [MARK_FILE, LETTERS_FILE]) {
      await page.route(file, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 4_000));
        await route.continue();
      });
    }
    const markArrived = () =>
      page.evaluate(() =>
        performance
          .getEntriesByType('resource')
          .some((entry) => new URL(entry.name).pathname.endsWith('/brand-kit/xomoni-mark-colour.svg')),
      );

    const title = await signInTitle(page);
    expect(await markArrived()).toBe(false);
    const before = await layout(title);
    await picturesLoaded(page);
    expect(await markArrived()).toBe(true);

    expect(await layout(title)).toEqual(before);
  });

  test('S613-11 the logotype’s files come from xomoni.com itself', async ({ page, baseURL }) => {
    const files: string[] = [];
    page.on('request', (request) => {
      if (/\/(brand-kit\/xomoni-mark-colour|omoni)\.svg$/.test(new URL(request.url()).pathname)) {
        files.push(request.url());
      }
    });

    await signInTitle(page);
    await picturesLoaded(page);

    expect(files.length).toBeGreaterThanOrEqual(2);
    for (const url of files) expect(new URL(url).origin).toBe(new URL(baseURL ?? '').origin);
  });

  test('S613-12 the logotype adds no id and no drawing to the page, so no copy of it can meet another', async ({
    page,
  }) => {
    const title = await signInTitle(page);

    await expect(logotypeIn(title).locator('[id], svg, defs')).toHaveCount(0);
    // The mark's own gradients stay inside its file: none is in the page, over the hero or anywhere.
    await expect(page.locator('[id^="xomoni-"]')).toHaveCount(0);
  });

  test('S613-13 in dark mode the mark keeps its four colours on the window’s light sky, never one flat colour on dark', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    const title = await signInTitle(page);
    await picturesLoaded(page);

    await expect(title).toHaveCSS('color', INK);
    await expectFourColours(page, title);
    expect(await inkShare(page, title)).toBeGreaterThan(0.12);
  });

  test.describe('with JavaScript off', () => {
    test.use({ javaScriptEnabled: false });

    test('S613-14 with JavaScript off, /login’s title still shows the logotype', async ({ page }) => {
      await page.goto('/login');
      const title = page.getByRole('heading', { level: 1, name: 'Sign in to Xomoni' });
      await expect(title).toBeVisible();
      await expect(markIn(title)).toBeVisible();
      await expect(lettersIn(title)).toBeVisible();
      await expect(markIn(title)).toHaveCSS('background-image', /brand-kit\/xomoni-mark-colour\.svg/);
      await expect(lettersIn(title)).toHaveCSS('mask-image', /omoni\.svg/);
    });
  });

  test('S613-15 the page the server sends already has the logotype: the word never shows first', async ({ page }) => {
    const html = await (await page.request.get('/login')).text();
    const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html)?.[1] ?? '';

    expect(h1).toContain('data-logotype=""');
    expect(h1).toContain('data-logotype-mark=""');
    expect(h1).toContain('data-logotype-letters=""');
    // The word is in the heading once, inside the logotype, out of sight.
    expect(h1.match(/Xomoni/g)).toHaveLength(1);
  });

  test('S613-16 changing between the sign-in and sign-up windows shows one logotype, in the open window’s title', async ({
    page,
  }) => {
    await signInTitle(page);
    const visible = page.locator('[role="dialog"] [data-logotype]:visible');
    await expect(visible).toHaveCount(1);

    await signInWindow(page).getByRole('link', { name: 'Create an account' }).click();
    await expect(page.getByRole('dialog', { name: 'Create your Xomoni account' })).toBeVisible();
    await expect(visible).toHaveCount(1);

    await page.getByRole('dialog').getByRole('link', { name: 'Sign in', exact: true }).click();
    await expect(signInWindow(page)).toBeVisible();
    await expect(visible).toHaveCount(1);
  });

  test('S613-17 Escape closes the window and its title, and opening it again shows the logotype again', async ({
    page,
  }) => {
    await signInTitle(page);

    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('[data-logotype]:visible')).toHaveCount(0);

    await headerSignIn(page).click();
    await expect(logotypeIn(signInWindow(page))).toBeVisible();
  });

  test('S613-18 axe finds no serious violation in the titles with the logotype, in light and dark', async ({
    page,
  }) => {
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await signInTitle(page);
      await expectNoSeriousA11yViolations(page);
      await page.goto('/product/login');
      await expect(page.getByRole('heading', { level: 1, name: 'Xomoni console' })).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await page.goto('/welcome');
      await expect(page.getByRole('heading', { level: 1, name: 'Welcome to Xomoni' })).toBeVisible();
      await expectNoSeriousA11yViolations(page);
    }
  });

  test('S613-19 screen readers read the name as a word: the heading and its dialog keep their names, with no picture in them', async ({
    page,
  }) => {
    const title = await signInTitle(page);

    await expect(signInWindow(page)).toHaveAccessibleName('Sign in to Xomoni');
    await expect(title).toHaveAccessibleName('Sign in to Xomoni');
    expect(await title.ariaSnapshot()).toBe('- heading "Sign in to Xomoni" [level=2]');
    await expect(markIn(title)).toHaveAttribute('aria-hidden', 'true');
    await expect(lettersIn(title)).toHaveAttribute('aria-hidden', 'true');
  });

  test('S613-20 in forced colours, the letters take the system’s text colour, and stay readable', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    const title = await signInTitle(page);
    await picturesLoaded(page);

    const ink = await title.evaluate((heading) => getComputedStyle(heading).color);
    await expect(lettersIn(title)).toHaveCSS('background-color', ink);
    await expect(lettersIn(title)).toHaveCSS('forced-color-adjust', 'none');
    const [r = 0, g = 0, b = 0] = (ink.match(/\d+/g) ?? []).map(Number);
    expect(await inkShare(page, title, [r, g, b])).toBeGreaterThan(0.12);
  });

  test('S613-21 on a phone, the title wraps around the logotype, never inside it, and nothing scrolls sideways', async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    for (const path of ['/login', '/product/login']) {
      await page.goto(path);
      const title = page.getByRole('heading', { level: 1 });
      await expect(logotypeIn(title)).toBeVisible();
      await picturesLoaded(page);
      const g = await geometry(title);
      const heading = await title.boundingBox();
      expect(heading).not.toBeNull();
      expect(g.logotype.left).toBeGreaterThanOrEqual((heading?.x ?? 0) - 1);
      expect(g.logotype.right).toBeLessThanOrEqual((heading?.x ?? 0) + (heading?.width ?? 0) + 1);
      await expectLogotypeDrawnRight(title);
      await expectFourColours(page, title);
      expect(await sideways(page)).toBe(0);
    }
  });

  test('S613-22 after a reload the title still shows the logotype, and the browser’s tab names Xomoni in words', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.reload();

    const title = page.getByRole('heading', { level: 1, name: 'Sign in to Xomoni' });
    await expect(logotypeIn(title)).toBeVisible();
    await picturesLoaded(page);
    await expectFourColours(page, title);
    await expect(page).toHaveTitle('Sign in · Xomoni');
  });
});
