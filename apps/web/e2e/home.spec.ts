import type { Page } from '@playwright/test';
import { AGENTS, CHROME_STORE, EDGE_STORE, asBrowser, listIn } from './support/browsers';
import { expect, test } from './support/test';

/** The page's width beyond the window's, if anything on it is wider than the window. */
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** The digital footprint's chapter (#577): the tools for X, the install button, the risk and how Xomoni works on X. */
const footprint = (page: Page) => page.getByRole('region', { name: 'Your past, in line with who you are now.' });

/** Opens the footprint's fold *How it works on X*, where the dashboard's screenshot is since #577. */
async function openHowOnX(page: Page) {
  const summary = footprint(page).locator('summary').filter({ hasText: 'How it works on X' });
  await summary.scrollIntoViewIfNeeded();
  await summary.click();
}

/** The content of a `<meta>` tag, by `name` or `property`. */
const meta = (page: Page, key: string) =>
  page.locator(`meta[name="${key}"], meta[property="${key}"]`).first().getAttribute('content');

test.describe('the home page: Your Brand Management System (#548, #528, #313)', () => {
  test('names Xomoni, its title and description, and shares them as the page’s own', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('Xomoni — Your Brand Management System');
    // The end-to-end build has the brand book switched on, so the description says it is open, and the five tests on
    // (`BRAND_TESTS_V2=on`), so it counts five (#680).
    const description = 'Design your personal brand with Xomoni: five tests and an interview';
    expect(await meta(page, 'description')).toContain(description);
    expect(await meta(page, 'description')).not.toContain('starting with X');
    expect(await meta(page, 'og:title')).toBe('Xomoni — Your Brand Management System');
    expect(await meta(page, 'og:description')).toContain(description);
    // The home page's own share card (#513), drawn for links, not the dashboard's screenshot.
    expect(await meta(page, 'og:image')).toMatch(/^https:\/\/xomoni\.com\/opengraph-image(\?\w+)?$/);
    expect(await meta(page, 'og:url')).toBe('https://xomoni.com');

    // Another page keeps its own title and address for sharing, not the home page's.
    await page.goto('/risks');
    await expect(page).toHaveTitle('Risks · Xomoni');
    expect(await meta(page, 'og:title')).toBe('Risks · Xomoni');
    expect(await meta(page, 'og:url')).toBe('https://xomoni.com/risks');
  });

  test('tells the service in four steps, the brand book, and the tools, with X the only place today', async ({
    page,
  }) => {
    await page.goto('/');
    // The hero's heading is the four questions (#571); the product's name stays the page's title.
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Who am I? What’s my purpose? What are my core values? What’s my legacy?',
      }),
    ).toBeVisible();
    await expect(page.getByRole('main')).toContainText('Personal branding · Your brand book first');

    const steps = page.getByRole('list', { name: 'How Xomoni works, step by step' }).getByRole('listitem');
    await expect(steps.getByRole('heading', { level: 3 })).toHaveText([
      'Your brand book',
      'Your plan',
      'Your publishing rhythm',
      'Your digital footprint',
      'Your values, in the world',
    ]);

    const layers = page.getByRole('region', { name: 'What your brand book holds' });
    await expect(layers.getByRole('heading', { level: 3 })).toHaveText(['Self', 'Substance', 'Position', 'Expression']);

    const tools = page.getByRole('list', { name: 'Tools' }).getByRole('listitem');
    await expect(tools).toHaveCount(5);
    await expect(tools.getByText('Available on X today')).toHaveCount(3);
    await expect(tools.nth(4)).toContainText('LinkedIn');
    await expect(tools.nth(4)).toContainText('Coming');
    await expect(page.getByRole('main')).toContainText(
      'not affiliated with, endorsed by or sponsored by X Corp. or LinkedIn Corporation.',
    );
  });

  test('says with the tools for X that acting on X carries a risk, one click from the risks page', async ({ page }) => {
    await page.goto('/');
    const risk = footprint(page).getByRole('note', { name: 'The risk' });
    await expect(risk).toContainText('X’s rules forbid automating its website');
    await risk.getByRole('link', { name: 'Read the risks' }).click();
    await expect(page).toHaveURL(/\/risks$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Before you start: the risks' })).toBeVisible();
  });

  test.describe('its install button (#304)', () => {
    test.use({ userAgent: AGENTS.edge });

    test('leads to /install with today’s words while no store lists Xomoni', async ({ page }) => {
      await asBrowser(page, 'edge');
      await page.goto('/');
      const install = page.getByRole('main').getByRole('link', { name: 'Get the extension' });
      await expect(install).toHaveCount(1);
      await expect(install).toHaveAttribute('href', '/install');
      await expect(page.getByRole('main')).toContainText('Chrome Web Store listing coming soon.');
      await install.click();
      await expect(page).toHaveURL(/\/install$/);
    });

    test('is the store’s own button for the visitor’s browser once a store lists Xomoni', async ({ page }) => {
      await asBrowser(page, 'edge');
      await listIn(page, { chrome: CHROME_STORE, edge: EDGE_STORE });
      await page.goto('/');
      const add = page.getByRole('main').getByRole('link', { name: 'Get it for Edge' });
      await expect(add).toHaveCount(1);
      await expect(add).toHaveAttribute('href', EDGE_STORE);
      await expect(page.getByRole('main').getByRole('link', { name: 'Get the extension' })).toHaveCount(0);
      await expect(page.getByRole('main')).toContainText('from the Chrome Web Store or Edge Add-ons.');
    });
  });

  test('shows the whole dashboard on a computer, in How it works on X', async ({ page }) => {
    await page.goto('/');
    await openHowOnX(page);
    const shot = footprint(page).getByRole('img', { name: /^Xomoni’s Home for an X account/ });
    await shot.scrollIntoViewIfNeeded();
    await expect(shot).toBeVisible();
    await expect.poll(() => shot.evaluate((img: HTMLImageElement) => img.currentSrc)).toContain('overview.png');
    const box = (await shot.boundingBox())!;
    expect(box.height / box.width).toBeCloseTo(1000 / 1440, 1);
  });

  test.describe('on a phone, in dark mode', () => {
    test.use({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });

    test('fits the screen, keeps the install path, and shows the dark dashboard', async ({ page }) => {
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByRole('main').getByRole('link', { name: 'Get your brand book' }).first()).toBeVisible();
      await expect(page.getByRole('list', { name: 'Tools' }).getByRole('listitem')).toHaveCount(5);
      // Nothing is wider than the phone.
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      // The narrow part of the dashboard (#243), which reads at a phone's width, in its own proportions.
      await openHowOnX(page);
      const shot = page.getByRole('img', { name: /^Xomoni’s Home for an X account/ });
      await shot.scrollIntoViewIfNeeded();
      await expect(shot).toBeVisible();
      await expect
        .poll(() => shot.evaluate((img: HTMLImageElement) => img.currentSrc))
        .toContain('overview-narrow-dark');
      const box = (await shot.boundingBox())!;
      expect(box.height / box.width).toBeCloseTo(1160 / 920, 1);

      const install = page.getByRole('main').getByRole('link', { name: 'Get the extension' });
      await install.scrollIntoViewIfNeeded();
      await install.click();
      await expect(page).toHaveURL(/\/install$/);
    });
  });
});
