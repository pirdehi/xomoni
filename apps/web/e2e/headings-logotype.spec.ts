import type { Locator, Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { createConfirmedUser } from './support/admin';
import { PASSWORD, signInToDashboard, uniqueEmail } from './support/flows';
import { hydrated } from './support/hydration';
import {
  LETTERS_FILE,
  MARK_FILE,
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

// A page's main heading that names Xomoni shows the logotype (#623, ADR-0054): /install's, as the painted titles do
// since #613. Small titles, running text, legal pages and the name beside X's keep the word. The console's title has
// its own, the header's Logo (#645). Scenarios: docs/scenarios/623-headings-logotype.md.

/** A phone held upright. */
const PHONE = { width: 390, height: 844 };

/** The brand's smallest mark, in pixels (`docs/brand/README.md`). */
const SMALLEST_MARK = 16;

const installHeading = (page: Page) => page.getByRole('heading', { level: 1, name: 'Install Xomoni' });

/** How far the page scrolls sideways: none when it fits the screen (see e2e/sign-in-window.spec.ts). */
const sideways = (page: Page) =>
  page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));

/** The colour `line`'s text is in, as RGB. */
const textColour = async (line: Locator) => rgbOf(await line.evaluate((element) => getComputedStyle(element).color));

/** Opens /install and returns its heading, once the logotype's pictures are there. */
async function openInstall(page: Page): Promise<Locator> {
  await page.goto('/install');
  const heading = installHeading(page);
  await expect(heading).toBeVisible();
  await picturesLoaded(page);
  return heading;
}

/** Signs a new person in and has them choose Dark under Appearance: only a signed-in person's site is dark (#640). */
async function signInWithDark(page: Page): Promise<void> {
  const email = uniqueEmail('headings-dark');
  await createConfirmedUser(email, PASSWORD);
  await signInToDashboard(page, email, PASSWORD);
  await page.goto('/account');
  const dark = page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name: 'Dark' });
  await hydrated(dark);
  await dark.check();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
}

test.describe('the main heading that names Xomoni shows the logotype (#623)', { tag: '@task-623' }, () => {
  test('S623-01 /install’s heading is Install and the logotype: the four-colour mark, then omoni in the heading’s colour', async ({
    page,
  }) => {
    const heading = await openInstall(page);

    await expect(logotypeIn(heading)).toHaveCount(1);
    const colour = await heading.evaluate((element) => getComputedStyle(element).color);
    await expect(lettersIn(heading)).toHaveCSS('background-color', colour);
    await expectFourColours(page, heading);
    const share = await inkShare(page, heading, rgbOf(colour));
    expect(share).toBeGreaterThan(0.12);
    expect(share).toBeLessThan(0.7);
    await expectLogotypeDrawnRight(heading);
  });

  test('S623-02 reached by a link from another page, the heading is the same, its mark at least 16 pixels tall', async ({
    page,
  }) => {
    const direct = await geometry(await openInstall(page));

    await page.goto('/privacy');
    await page.getByRole('contentinfo').getByRole('link', { name: 'Install the extension', exact: true }).click();
    await expect(page).toHaveURL(/\/install$/);
    const heading = installHeading(page);
    await expect(logotypeIn(heading)).toBeVisible();

    const here = await geometry(heading);
    expect(here.mark.height).toBeGreaterThanOrEqual(SMALLEST_MARK);
    expect(here.mark.height).toBeCloseTo(direct.mark.height, 0);
    expect(here.logotype.width).toBeCloseTo(direct.logotype.width, 0);
  });

  test('S623-03 a signed-in person sees the same heading', async ({ page }) => {
    const email = uniqueEmail('headings');
    await createConfirmedUser(email, PASSWORD);
    const visitor = await geometry(await openInstall(page));
    await signInToDashboard(page, email, PASSWORD);

    const heading = await openInstall(page);
    await expectLogotypeDrawnRight(heading);
    expect((await geometry(heading)).logotype.width).toBeCloseTo(visitor.logotype.width, 0);
  });

  test('S623-04 the heading and the sign-in window’s title draw the same pictures', async ({ page }) => {
    const pictures = async (line: Locator) => ({
      mark: await markIn(line).evaluate((element) => getComputedStyle(element).backgroundImage),
      letters: await lettersIn(line).evaluate((element) => getComputedStyle(element).maskImage),
    });
    const install = await pictures(await openInstall(page));

    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Sign in', exact: true }).click();
    const windowTitle = page.getByRole('dialog').getByRole('heading', { level: 2, name: 'Sign in to Xomoni' });
    await expect(windowTitle).toBeVisible();

    expect(await pictures(windowTitle)).toEqual(install);
    expect(install.mark).toMatch(/\/brand-kit\/xomoni-mark-colour\.svg/);
    expect(install.letters).toMatch(/\/omoni\.svg/);
  });

  test('S623-05 the rest of /install keeps the word: only its heading has the logotype', async ({ page }) => {
    await openInstall(page);
    const main = page.getByRole('main');

    await expect(logotypeIn(main)).toHaveCount(1);
    await expect(main.getByText(/Xomoni runs as an extension|Xomoni runs on a computer/).first()).toBeVisible();
  });

  test('S623-06 beside X’s name the name stays a word: the home page’s lists of what Xomoni always and never does', async ({
    page,
  }) => {
    await page.goto('/');
    // The lists are in Safety on X, folded until opened.
    const safety = page.locator('details#safety');
    await safety.locator('summary').click();

    for (const title of ['On X, Xomoni always', 'On X, Xomoni never']) {
      const heading = safety.getByRole('heading', { name: title });
      await expect(heading).toBeVisible();
      await expect(logotypeIn(heading)).toHaveCount(0);
    }
    await expect(logotypeIn(page.getByRole('main'))).toHaveCount(0);
  });

  test('S623-07 the legal pages keep the word in their headings', async ({ page }) => {
    await page.goto('/terms');
    await expect(page.getByRole('heading', { name: 'What Xomoni is' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Your Xomoni account' })).toBeVisible();
    await expect(logotypeIn(page.getByRole('main'))).toHaveCount(0);

    await page.goto('/privacy');
    await expect(logotypeIn(page.getByRole('main'))).toHaveCount(0);
  });

  test('S623-08 when the mark’s file can’t load, /install’s heading keeps its name, its size and its letters', async ({
    page,
  }) => {
    await page.route(MARK_FILE, (route) => route.abort());

    await page.goto('/install');
    const heading = installHeading(page);
    await expect(heading).toBeVisible();

    await expectLogotypeDrawnRight(heading);
    expect(await inkShare(page, heading, await textColour(heading))).toBeGreaterThan(0.12);
  });

  test('S623-09 when the letters’ file can’t load, no block stands in their place in /install’s heading', async ({
    page,
  }) => {
    await page.route(LETTERS_FILE, (route) => route.abort());

    await page.goto('/install');
    const heading = installHeading(page);
    await expect(heading).toBeVisible();

    expect(await inkShare(page, heading, await textColour(heading))).toBeLessThan(0.03);
    await expectLogotypeDrawnRight(heading);
  });

  test('S623-10 while the logotype’s files are slow, /install’s heading already has its size: nothing moves', async ({
    page,
  }) => {
    for (const file of [MARK_FILE, LETTERS_FILE]) {
      await page.route(file, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 4_000));
        await route.continue();
      });
    }

    await page.goto('/install', { waitUntil: 'domcontentloaded' });
    const heading = installHeading(page);
    await expect(heading).toBeVisible();
    const before = await layout(heading);
    await picturesLoaded(page);

    expect(await layout(heading)).toEqual(before);
  });

  test('S623-11 the logotype’s files come from xomoni.com itself', async ({ page, baseURL }) => {
    const files: string[] = [];
    page.on('request', (request) => {
      if (/\/(brand-kit\/xomoni-mark-colour|omoni)\.svg$/.test(new URL(request.url()).pathname)) {
        files.push(request.url());
      }
    });

    await openInstall(page);

    expect(files.length).toBeGreaterThanOrEqual(2);
    for (const url of files) expect(new URL(url).origin).toBe(new URL(baseURL ?? '').origin);
  });

  test('S623-12 the logotype adds no id and no drawing to the page', async ({ page }) => {
    const heading = await openInstall(page);
    await expect(logotypeIn(heading).locator('[id], svg, defs')).toHaveCount(0);
    await expect(page.locator('[id^="xomoni-"]')).toHaveCount(0);
  });

  test('S623-13 on a dark ground the letters turn light and the mark keeps its four colours', async ({ page }) => {
    await signInWithDark(page);

    const heading = await openInstall(page);
    const colour = await textColour(heading);
    // Light letters, as the logotype for dark grounds has them (`docs/brand/README.md`).
    expect(Math.min(...colour)).toBeGreaterThan(180);
    await expectFourColours(page, heading);
    expect(await inkShare(page, heading, colour)).toBeGreaterThan(0.12);
  });

  test.describe('with JavaScript off', () => {
    test.use({ javaScriptEnabled: false });

    test('S623-14 with JavaScript off, /install’s heading still shows the logotype', async ({ page }) => {
      await page.goto('/install');
      const heading = installHeading(page);
      await expect(heading).toBeVisible();
      await expect(markIn(heading)).toBeVisible();
      await expect(lettersIn(heading)).toBeVisible();
      await expect(markIn(heading)).toHaveCSS('background-image', /brand-kit\/xomoni-mark-colour\.svg/);
    });
  });

  test('S623-15 the page the server sends already has the logotype in /install’s heading', async ({ page }) => {
    const html = await (await page.request.get('/install')).text();
    const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html)?.[1] ?? '';

    expect(h1).toContain('data-logotype=""');
    expect(h1).toContain('data-logotype-mark=""');
    expect(h1.match(/Xomoni/g)).toHaveLength(1);
  });

  test('S623-16 opening the sign-in window over /install and closing it with Escape leaves the heading as it was', async ({
    page,
  }) => {
    const heading = await openInstall(page);
    const before = await layout(heading);

    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Sign in to Xomoni' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await expect(logotypeIn(heading)).toBeVisible();
    expect(await layout(heading)).toEqual(before);
  });

  test('S623-17 leaving /install and coming back with the browser’s Back shows the logotype again', async ({
    page,
  }) => {
    await openInstall(page);
    await page.getByRole('contentinfo').getByRole('link', { name: 'Privacy', exact: true }).click();
    await expect(page).toHaveURL(/\/privacy$/);

    await page.goBack();

    const heading = installHeading(page);
    await expect(logotypeIn(heading)).toBeVisible();
    await expectFourColours(page, heading);
  });

  test('S623-18 axe finds no serious violation on /install, in light and in a signed-in person’s dark', async ({
    page,
  }) => {
    await openInstall(page);
    await expectNoSeriousA11yViolations(page);

    await signInWithDark(page);
    await openInstall(page);
    await expectNoSeriousA11yViolations(page);
  });

  test('S623-19 screen readers read the name as a word, and forced colours keep the letters readable', async ({
    page,
  }) => {
    const heading = await openInstall(page);
    await expect(heading).toHaveAccessibleName('Install Xomoni');
    expect(await heading.ariaSnapshot()).toBe('- heading "Install Xomoni" [level=1]');

    await page.emulateMedia({ forcedColors: 'active' });
    const colour = await heading.evaluate((element) => getComputedStyle(element).color);
    await expect(lettersIn(heading)).toHaveCSS('background-color', colour);
    expect(await inkShare(page, heading, rgbOf(colour))).toBeGreaterThan(0.12);
  });

  test('S623-20 on a phone, /install’s heading fits, the mark never under 16 pixels', async ({ page }) => {
    await page.setViewportSize(PHONE);

    const heading = await openInstall(page);
    await expectLogotypeDrawnRight(heading);
    await expectFourColours(page, heading);
    expect((await geometry(heading)).mark.height).toBeGreaterThanOrEqual(SMALLEST_MARK);
    expect(await sideways(page)).toBe(0);
  });

  test('S623-21 after a reload /install’s heading still shows the logotype, and the tab names Xomoni in words', async ({
    page,
  }) => {
    await openInstall(page);
    await page.reload();

    const heading = installHeading(page);
    await expect(logotypeIn(heading)).toBeVisible();
    await picturesLoaded(page);
    await expectFourColours(page, heading);
    await expect(page).toHaveTitle('Install · Xomoni');
  });
});
