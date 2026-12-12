import type { Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { createConfirmedUser } from './support/admin';
import { PASSWORD, signInToDashboard, uniqueEmail } from './support/flows';
import { hydrated } from './support/hydration';
import { expect, test } from './support/test';

// Services (#638): the header's Services menu and a landing page per service, Brand book, Footprint and Planning, with
// the hub at /services. Its user scenarios: docs/scenarios/638-services.md. The end-to-end build has the brand book
// switched on, and the pages are static, so the pages with the switch off (the brand book and Planning *Opening soon*,
// nothing saying they are open) are proven by the unit tests (`modules/landing/ui/services-page.test.tsx`).

const PAGES = [
  ['/services', 'Four services, one brand.'],
  ['/services/brand-book', 'Know who you are, in words you can use.'],
  ['/services/footprint', 'See what your past says, and bring it in line.'],
  ['/services/planning', 'Show up on purpose, not by accident.'],
] as const;

const SIGN_UP = '/signup?next=%2Fbrand%2Fstart';
const PHONE = { width: 390, height: 844 };

const banner = (page: Page) => page.getByRole('banner');
const main = (page: Page) => page.getByRole('main');
const servicesButton = (page: Page) => banner(page).getByRole('button', { name: 'Services', exact: true });
const servicesMenu = (page: Page) => page.getByRole('menu');
const h1 = (page: Page) => page.getByRole('heading', { level: 1 });
const region = (page: Page, name: string) => main(page).getByRole('region', { name, exact: true });

/** Opens the Services menu with the pointer, once React drives its button, and returns it. */
async function openServices(page: Page) {
  await (await hydrated(servicesButton(page))).click();
  await expect(servicesMenu(page)).toBeVisible();
  return servicesMenu(page);
}

/** How far the page is wider than its window, in pixels: 0 or less when nothing sticks out. */
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Opens `path` and expects the site's not-found page, with a 404 status. */
async function expect404(page: Page, path: string) {
  const response = await page.goto(path);
  expect(response?.status(), path).toBe(404);
  await expect(page.getByText('This page could not be found.')).toBeVisible();
}

test.describe('Services (#638)', { tag: ['@task-638'] }, () => {
  test('S638-01 the Services menu leads from the home page to a service’s page', async ({ page }) => {
    await page.goto('/');
    const menu = await openServices(page);
    await expect(menu.getByRole('menuitem')).toHaveText(['Discovery', 'Brand book', 'Footprint', 'Planning']);
    await menu.getByRole('menuitem', { name: /^Footprint/ }).click();
    await expect(page).toHaveURL(/\/services\/footprint$/);
    await expect(h1(page)).toHaveText(PAGES[2][1]);
    await expect(servicesMenu(page)).toBeHidden();
  });

  test('S638-02 the hub tells the four as one journey, each with where it stands, and leads to each page', async ({
    page,
  }) => {
    await page.goto('/services');
    await expect(h1(page)).toHaveText(PAGES[0][1]);
    // Discovery first since #688; the end-to-end build has the five tests on, so it is open too.
    const cards = region(page, 'One journey, four steps').getByRole('listitem');
    await expect(cards.getByRole('heading', { level: 3 })).toHaveText([
      'Discovery',
      'Brand book',
      'Footprint',
      'Planning',
    ]);
    await expect(cards.locator('span[data-status]')).toHaveText([
      'Available now',
      'Available now',
      'Available on X today',
      'Available now',
    ]);
    await cards.getByRole('link', { name: 'Planning' }).click();
    await expect(page).toHaveURL(/\/services\/planning$/);
    await expect(h1(page)).toHaveText(PAGES[3][1]);
  });

  test('S638-03 the brand book’s page says what is free and what is coming, and its way in leads to sign-up', async ({
    page,
  }) => {
    await page.goto('/services/brand-book');
    const levels = region(page, 'Free, and Advanced');
    await expect(levels.getByRole('heading', { level: 3 })).toHaveText(['Basic', 'Advanced']);
    await expect(levels.locator('span[data-status]')).toHaveText(['Available now', 'Coming next']);
    const wayIn = main(page).getByRole('link', { name: 'Get your brand book' }).first();
    await expect(wayIn).toHaveAttribute('href', SIGN_UP);
    // No price anywhere: prices aren't decided.
    await expect(main(page)).not.toContainText(/[$€£]\s?\d/);
  });

  test('S638-04 Footprint works on X today, and says the analysis and LinkedIn are coming', async ({ page }) => {
    await page.goto('/services/footprint');
    await expect(region(page, 'See what your past says, and bring it in line.').locator('[data-status]')).toHaveText(
      'Available on X today',
    );
    const gets = region(page, 'What you get').getByRole('listitem');
    await expect(gets.getByRole('heading')).toHaveText([
      'Review your past on X',
      'Tidy what no longer fits',
      'Analysis against your brand book',
      'Your LinkedIn history',
    ]);
    await expect(gets.locator('[data-status]')).toHaveText([
      'Available on X today',
      'Available on X today',
      'Coming next',
      'Coming next',
    ]);
    await main(page).getByRole('link', { name: 'Install the extension' }).first().click();
    await expect(page).toHaveURL(/\/install$/);
  });

  test('S638-05 Planning opens with the brand book; the weekly rhythm and publishing are coming', async ({ page }) => {
    await page.goto('/services/planning');
    const gets = region(page, 'What you get').getByRole('listitem');
    await expect(gets.filter({ has: page.locator('span[data-status="next"]') }).getByRole('heading')).toHaveText([
      'A weekly publishing rhythm',
      'Publishing with your approval',
    ]);
    await expect(region(page, 'The other services').getByRole('link')).toHaveText([
      'Discovery',
      'Brand book',
      'Footprint',
    ]);
  });

  test('S638-06 an address that names no service answers 404', async ({ page }) => {
    for (const path of ['/services/unknown', '/services/brand-book-2', '/services/brand-book%2e'])
      await expect404(page, path);
    // Encoded dots alone are a dot segment: the URL standard resolves /services/%2e%2e to /, the home page, never to a
    // service's page or anything outside the site.
    await page.goto('/services/%2e%2e');
    expect(new URL(page.url()).pathname).toBe('/');
  });

  test('S638-07 the names the services had before the founder renamed them answer 404, not a stale page', async ({
    page,
  }) => {
    for (const path of ['/services/media-strategy', '/services/digital-footprint', '/services/Brand-Book'])
      await expect404(page, path);
  });

  test('S638-08 a path under a service’s page answers 404', async ({ page }) => {
    await expect404(page, '/services/brand-book/extra');
  });

  test('S638-09 with the page’s scripts blocked, everything it says and every link is still there', async ({
    page,
  }) => {
    await page.route('**/_next/static/chunks/**', (route) => route.abort());
    await page.goto('/services/planning');
    await expect(h1(page)).toHaveText(PAGES[3][1]);
    await expect(region(page, 'What you get').locator('span[data-status]')).toHaveCount(7);
    await expect(region(page, 'The other services').getByRole('link', { name: 'Brand book' })).toHaveAttribute(
      'href',
      '/services/brand-book',
    );
  });

  test('S638-10 with the fonts failing to load, the page falls back to the system’s and stays readable', async ({
    page,
  }) => {
    await page.route('**/*.woff2', (route) => route.abort());
    await page.goto('/services/brand-book');
    await expect(h1(page)).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test('S638-11 with the network gone after the page loads, its questions still open and close', async ({
    page,
    context,
  }) => {
    await page.goto('/services/footprint');
    await expect(h1(page)).toBeVisible();
    await context.setOffline(true);
    const question = region(page, 'Questions').getByText('Does Xomoni need my X password?');
    await question.click();
    await expect(region(page, 'Questions').getByText(/never asks for your password/)).toBeVisible();
    await question.click();
    await expect(region(page, 'Questions').getByText(/never asks for your password/)).toBeHidden();
    await context.setOffline(false);
  });

  test('S638-12 a visitor’s visit stores nothing and sets no cookie', async ({ page, context }) => {
    await page.goto('/services');
    await openServices(page);
    await page.keyboard.press('Escape');
    await page.goto('/services/brand-book');
    expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
    expect((await context.cookies()).filter((c) => !c.name.startsWith('__vercel'))).toEqual([]);
  });

  test('S638-13 nothing is asked of another site: the fonts and every file come from xomoni.com itself', async ({
    page,
    baseURL,
  }) => {
    const origins = new Set<string>();
    page.on('request', (request) => origins.add(new URL(request.url()).origin));
    for (const [path] of PAGES) {
      await page.goto(path);
      await expect(h1(page)).toBeVisible();
    }
    expect([...origins].filter((origin) => origin.startsWith('http'))).toEqual([new URL(baseURL!).origin]);
  });

  test('S638-14 signed in, the pages are the same, and no link carries the person', async ({ page }) => {
    const email = uniqueEmail('services');
    const userId = await createConfirmedUser(email, PASSWORD);
    await signInToDashboard(page, email, PASSWORD);
    await page.goto('/services/planning');
    await expect(h1(page)).toHaveText(PAGES[3][1]);
    const hrefs = await main(page)
      .getByRole('link')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
    for (const href of hrefs)
      for (const secret of [email, encodeURIComponent(email), userId]) expect(href).not.toContain(secret);
  });

  test('S638-15 every page comes with the site’s security headers', async ({ request }) => {
    for (const [path] of PAGES) {
      const headers = (await request.get(path)).headers();
      expect(headers['content-security-policy'], path).toContain("frame-ancestors 'none'");
      expect(headers['x-frame-options'], path).toBe('DENY');
      expect(headers['x-content-type-options'], path).toBe('nosniff');
    }
  });

  test('S638-16 someone with no account who opens a shared link sees Sign in and the way in to sign-up', async ({
    page,
  }) => {
    await page.goto('/services/planning');
    await expect(banner(page).getByRole('link', { name: 'Sign in', exact: true })).toHaveAttribute('href', '/login');
    await expect(
      region(page, 'Turn your brand into a plan.').getByRole('link', { name: 'Get your brand book' }),
    ).toHaveAttribute('href', SIGN_UP);
  });

  test('S638-17 Footprint for someone without the extension leads to the install guide, first and last', async ({
    page,
  }) => {
    await page.goto('/services/footprint');
    const installs = main(page).getByRole('link', { name: 'Install the extension' });
    await expect(installs).toHaveCount(2);
    for (const link of await installs.all()) await expect(link).toHaveAttribute('href', '/install');
  });

  test('S638-18 Escape closes the Services menu, gives the focus back, and follows nothing', async ({ page }) => {
    await page.goto('/services');
    await openServices(page);
    await page.keyboard.press('Escape');
    await expect(servicesMenu(page)).toBeHidden();
    await expect(servicesButton(page)).toBeFocused();
    await expect(page).toHaveURL(/\/services$/);
  });

  test('S638-19 a click outside the Services menu closes it and follows nothing', async ({ page }) => {
    await page.goto('/');
    await openServices(page);
    await page.mouse.click(10, 600);
    await expect(servicesMenu(page)).toBeHidden();
    await expect(page).toHaveURL(/\/$/);
  });

  test('S638-20 by keyboard alone: Services opens with Enter, the arrows move, and Enter follows', async ({ page }) => {
    await page.goto('/');
    const button = await hydrated(servicesButton(page));
    await button.focus();
    await page.keyboard.press('Enter');
    // Discovery first since #688.
    await expect(servicesMenu(page).getByRole('menuitem', { name: /^Discovery/ })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(servicesMenu(page).getByRole('menuitem', { name: /^Brand book/ })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(servicesMenu(page).getByRole('menuitem', { name: /^Planning/ })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/services\/planning$/);
  });

  test('S638-21 no serious accessibility violation on the hub and each page, in light and dark', async ({ page }) => {
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      for (const [path, title] of PAGES) {
        await page.goto(path);
        await expect(h1(page)).toHaveText(title);
        await expectNoSeriousA11yViolations(page, { soft: true });
      }
    }
  });

  test.describe('on a phone', () => {
    test.use({ viewport: PHONE });

    test('S638-22 every page fits the phone, and the phone’s menu holds the services', async ({ page }) => {
      for (const [path, title] of PAGES) {
        await page.goto(path);
        await expect(h1(page)).toHaveText(title);
        expect(await overflow(page), path).toBeLessThanOrEqual(0);
      }
      await (await hydrated(banner(page).getByRole('button', { name: 'Menu', exact: true }))).click();
      const drawer = page.getByRole('dialog', { name: 'Menu' });
      await expect(drawer.getByRole('link', { name: 'Planning' })).toHaveAttribute('href', '/services/planning');
      await expect(drawer.getByRole('link', { name: 'Discovery' })).toHaveAttribute('href', '/services/discovery');
    });
  });

  test('S638-23 a reload keeps the page and its address, with every question closed again', async ({ page }) => {
    await page.goto('/services/brand-book');
    await region(page, 'Questions').getByText('Is it free?').click();
    await page.reload();
    await expect(page).toHaveURL(/\/services\/brand-book$/);
    await expect(h1(page)).toHaveText(PAGES[1][1]);
    await expect(region(page, 'Questions').locator('details[open]')).toHaveCount(0);
  });
});
