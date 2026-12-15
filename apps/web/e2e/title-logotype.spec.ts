import type { Locator, Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import {
  LETTERS_FILE,
  MARK_FILE,
  type Rgb,
  expectFourColours,
  expectLogotypeDrawnRight,
  geometry,
  inkShare,
  layout,
  lettersIn,
  logotypeIn,
  markIn,
  picturesLoaded,
  rgbOf,
} from './support/logotype';
import { expect, test } from './support/test';

// The name in the painted windows' titles is the logotype (#613, ADR-0054): the mark in its four colours stands for
// the X, then the letters "omoni" in the title's ink, with the logotype's own proportions, its baseline on the title's.
// It is never slanted or underlined, and screen readers still read the word. Scenarios:
// docs/scenarios/613-title-logotype.md.

/** The painting's ink, as the browser reports it. */
const INK = 'rgb(16, 48, 42)';

/** A phone held upright. */
const PHONE = { width: 390, height: 844 };

/** The painting's ink, as RGB. */
const INK_RGB: Rgb = [16, 48, 42];

const signInWindow = (page: Page) => page.getByRole('dialog', { name: 'Sign in to Xomoni' });
const headerSignIn = (page: Page) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Sign in', exact: true });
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
    const share = await inkShare(page, title, INK_RGB);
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
    expect(await inkShare(page, title, INK_RGB)).toBeGreaterThan(0.12);
  });

  test('S613-09 when the letters’ file can’t load, no block of ink stands in their place', async ({ page }) => {
    await page.route(LETTERS_FILE, (route) => route.abort());

    const title = await signInTitle(page);

    await expect(title).toHaveAccessibleName('Sign in to Xomoni');
    expect(await inkShare(page, title, INK_RGB)).toBeLessThan(0.03);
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
    expect(await inkShare(page, title, INK_RGB)).toBeGreaterThan(0.12);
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
    expect(await inkShare(page, title, rgbOf(ink))).toBeGreaterThan(0.12);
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
