import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { brandBookOff, existingAccount } from './support/brand';
import { xomoniWindow } from './support/brand-coach';
import { freshAccount } from './support/brand-roadmap';
import { PASSWORD, expectRoadmap, passwordInput, signIn, submit } from './support/flows';
import { hydrated } from './support/hydration';
import { expect, test } from './support/test';

// The brand pages at the site's top level (#765, docs/scenarios/765-brand-pages-at-the-top-level.md), against the
// local stack: Cloud at `/cloud`, Your journey at `/journey`, every other brand page at `/<page>`, and every old
// `/brand/…` address a permanent redirect (308) to its new one, query kept, before the brand book's switch and the
// session guard the new address as they guarded the old. playwright.config.ts turns the brand book on; a test turns it
// off for its own browser with the tests' cookie.

/** Every old address and where it leads now. */
const MOVED: readonly (readonly [string, string])[] = [
  ['/brand', '/journey'],
  ['/brand/cloud', '/cloud'],
  ['/brand/start', '/start'],
  ['/brand/tests', '/tests'],
  ['/brand/tests/v2', '/tests/v2'],
  ['/brand/tests/v2/sample/results', '/tests/v2/sample/results'],
  ['/brand/interview', '/interview'],
  ['/brand/analyses', '/analyses'],
  ['/brand/book', '/book'],
  ['/brand/book/edit', '/book/edit'],
  ['/brand/book/versions', '/book/versions'],
  ['/brand/book/print', '/book/print'],
  ['/brand/raters', '/raters'],
  ['/brand/coach', '/coach'],
  ['/brand/calendar', '/calendar'],
  ['/brand/content', '/content'],
  ['/brand/channels/linkedin', '/channels/linkedin'],
  ['/brand/channels/instagram', '/channels/instagram'],
];

/** The server's own answer to `path`, without following a redirect. */
async function answerTo(request: APIRequestContext, path: string): Promise<{ status: number; location: string }> {
  const response = await request.get(path, { maxRedirects: 0 });
  return { status: response.status(), location: response.headers().location ?? '' };
}

/** The path and query of a `Location` header, relative or absolute. */
const pathOf = (location: string) => {
  const url = new URL(location, 'http://localhost:3000');
  return `${url.pathname}${url.search}`;
};

/** Whether `href` leads under the old `/brand`. */
const underOldBrand = (href: string) => href === '/brand' || href.startsWith('/brand/') || href.startsWith('/brand?');

/** Every link's `href` on the page. */
const hrefsOf = (page: Page) =>
  page.locator('a[href]').evaluateAll((links) => links.map((a) => a.getAttribute('href') ?? ''));

/** The dashboard's sidebar (exact: the phone's bar is "Dashboard, on a phone"). */
const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Dashboard', exact: true });

/** My brand's places as tabs above a brand page, on a phone. */
const tabs = (page: Page) => page.getByRole('navigation', { name: 'My brand' });

/** Expects Cloud's page at `/cloud`. */
async function expectCloud(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/cloud$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Cloud' })).toBeVisible();
}

/** Presses Tab until `target` has the focus, at most `max` times. */
async function tabTo(page: Page, target: Locator, max = 60): Promise<void> {
  for (let presses = 1; presses <= max; presses++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

/** Signs in from the sign-in page the proxy sent the visitor to. */
async function signInHere(page: Page, email: string): Promise<void> {
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
  await passwordInput(page).fill(PASSWORD);
  await submit(page, 'Sign in');
}

test.describe('The brand pages at the site’s top level (#765)', { tag: ['@task-765'] }, () => {
  test('S765-01 Cloud opens at /cloud', async ({ page }) => {
    await existingAccount(page, 'top-cloud');
    const response = await page.goto('/cloud');
    expect(response?.status()).toBe(200);
    await expectCloud(page);
  });

  test('S765-02 the old /brand/cloud leads to /cloud', async ({ page }) => {
    await existingAccount(page, 'top-old-cloud');
    expect(await answerTo(page.request, '/brand/cloud')).toEqual({ status: 308, location: '/cloud' });
    await page.goto('/brand/cloud');
    await expectCloud(page);
  });

  test('S765-03 the old /brand leads to Your journey at /journey', async ({ page }) => {
    await existingAccount(page, 'top-journey');
    expect(await answerTo(page.request, '/brand')).toEqual({ status: 308, location: '/journey' });
    await page.goto('/brand');
    await expectRoadmap(page);
  });

  test('S765-04 the menus lead to the new addresses, none under /brand', async ({ page }) => {
    await existingAccount(page, 'top-menu');
    await expect(sidebar(page).getByRole('link', { name: 'Cloud', exact: true })).toHaveAttribute('href', '/cloud');
    const journey = sidebar(page).getByRole('link', { name: 'Journey', exact: true });
    await expect(journey).toHaveAttribute('href', '/journey');
    const hrefs = await hrefsOf(page);
    expect(hrefs.length).toBeGreaterThan(0);
    expect(hrefs.filter(underOldBrand)).toEqual([]);
    await journey.click();
    await expectRoadmap(page);
  });

  test('S765-05 every old address redirects permanently to its new one', async ({ page }) => {
    await existingAccount(page, 'top-every');
    for (const [old, now] of MOVED)
      expect(await answerTo(page.request, old), old).toEqual({ status: 308, location: now });
  });

  test('S765-06 an old address keeps its query and every segment', async ({ page }) => {
    await existingAccount(page, 'top-deep');
    expect(pathOf((await answerTo(page.request, '/brand/cloud?folder=a&x=1')).location)).toBe('/cloud?folder=a&x=1');
    for (const [old, now] of [
      ['/brand/tests/abc/results', '/tests/abc/results'],
      ['/brand/analyses/abc', '/analyses/abc'],
      ['/brand/book/versions/abc', '/book/versions/abc'],
      ['/brand/tests/v2/values-why/results', '/tests/v2/values-why/results'],
    ] as const)
      expect(await answerTo(page.request, old), old).toEqual({ status: 308, location: now });
  });

  test('S765-07 the brand book, the channels and the coach’s old page open from their old addresses', async ({
    page,
  }) => {
    await existingAccount(page, 'top-others');
    await page.goto('/brand/calendar');
    await expect(page).toHaveURL(/\/calendar$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Calendar' })).toBeVisible();
    for (const [old, now, name] of [
      ['/brand/channels/linkedin', '/channels/linkedin', 'LinkedIn'],
      ['/brand/channels/instagram', '/channels/instagram', 'Instagram'],
    ] as const) {
      await page.goto(old);
      await expect(page, old).toHaveURL(new RegExp(`${now}$`));
      await expect(page.getByRole('heading', { level: 1, name }), old).toBeVisible();
    }
    await page.goto('/brand/coach');
    await expect(page).toHaveURL(/\/journey\?xomoni=open$/);
    await expect(xomoniWindow(page)).toBeVisible();
  });

  test('S765-08 what isn’t a page stays where it is: the brand’s data route and the brand kit', async ({
    page,
    request,
  }) => {
    await existingAccount(page, 'top-api');
    const data = await page.request.get('/api/brand/export', { maxRedirects: 0 });
    expect(data.status()).not.toBe(308);
    expect(data.headers().location ?? '').toBe('');
    const mark = await request.get('/brand-kit/xomoni-mark-colour.svg', { maxRedirects: 0 });
    expect(mark.status()).toBe(200);
  });

  test('S765-09 a new person’s first sign-in lands on /journey', async ({ page }) => {
    const { email } = await freshAccount('top-landing');
    await signIn(page, email, PASSWORD);
    await expectRoadmap(page);
  });

  test('S765-10 a person who never connected sees Cloud’s introduction at its new address', async ({ page }) => {
    await existingAccount(page, 'top-intro');
    await page.goto('/brand/cloud');
    await expectCloud(page);
    await expect(
      page.getByRole('heading', { level: 2, name: 'Your Telegram Saved Messages, here', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Connect Telegram', exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Your files' })).toHaveCount(0);
  });

  test('S765-11 an old address with a slash at its end, or in capitals, still arrives', async ({ page }) => {
    await existingAccount(page, 'top-slash');
    await page.goto('/brand/cloud/');
    await expectCloud(page);
    await page.goto('/BRAND/cloud');
    await expectCloud(page);
  });

  test('S765-12 an old address naming no page, or a page in other letters, is not found', async ({ page }) => {
    await existingAccount(page, 'top-nothing');
    for (const [old, now] of [
      ['/brand/nothing', '/nothing'],
      ['/brand/Cloud', '/Cloud'],
    ] as const) {
      const response = await page.goto(old);
      expect(response?.status(), old).toBe(404);
      await expect(page, old).toHaveURL(new RegExp(`${now}$`));
      await expect(page.getByRole('heading', { level: 1, name: 'Cloud' }), old).toHaveCount(0);
    }
  });

  test('S765-13 a look-alike of a brand page is no brand page, and is not redirected', async ({ page }) => {
    await existingAccount(page, 'top-lookalike');
    for (const path of ['/clouds', '/journeys', '/brandcloud', '/brands']) {
      expect((await answerTo(page.request, path)).status, path).toBe(404);
      await page.goto(path);
      await expect(page, path).toHaveURL(new RegExp(`${path}$`));
    }
  });

  test.describe('with the site’s scripts failing', () => {
    test('S765-14 an old address still arrives at its page, which the server draws', async ({ page }) => {
      await existingAccount(page, 'top-no-scripts');
      await page.route('**/_next/static/chunks/**', (route) => route.abort());
      await page.goto('/brand/calendar');
      await expect(page).toHaveURL(/\/calendar$/);
      await expect(page.getByRole('heading', { level: 1, name: 'Calendar' })).toBeVisible();
    });
  });

  test('S765-15 with the network down, the old address fails as any page would, and works once it is back', async ({
    page,
    context,
  }) => {
    await existingAccount(page, 'top-offline');
    await context.setOffline(true);
    await expect(page.goto('/brand/cloud')).rejects.toThrow();
    await context.setOffline(false);
    await page.goto('/brand/cloud');
    await expectCloud(page);
  });

  test('S765-16 with a session the server can’t read, the old address goes to sign in for /cloud', async ({
    page,
    context,
  }) => {
    await existingAccount(page, 'top-bad-session');
    const broken = (await context.cookies())
      .filter((cookie) => /^sb-.+-auth-token(\.\d+)?$/.test(cookie.name))
      .map((cookie) => ({ ...cookie, value: 'base64-not-a-session' }));
    expect(broken.length).toBeGreaterThan(0);
    await context.addCookies(broken);
    await page.goto('/brand/cloud');
    await expect(page).toHaveURL(/\/login\?next=%2Fcloud$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Cloud' })).toHaveCount(0);
  });

  test('S765-17 a visitor at /cloud signs in first and comes back to /cloud', async ({ page }) => {
    const { email } = await freshAccount('top-visitor');
    await page.goto('/cloud');
    await expect(page).toHaveURL(/\/login\?next=%2Fcloud$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Cloud' })).toHaveCount(0);
    await signInHere(page, email);
    await expectCloud(page);
  });

  test('S765-18 a visitor at the old /brand/cloud signs in and comes back to /cloud', async ({ page }) => {
    const { email } = await freshAccount('top-visitor-old');
    await page.goto('/brand/cloud');
    await expect(page).toHaveURL(/\/login\?next=%2Fcloud$/);
    await signInHere(page, email);
    await expectCloud(page);
  });

  test('S765-19 with the brand book off, the new addresses are not found', async ({ page, context }) => {
    await existingAccount(page, 'top-off');
    await brandBookOff(context);
    for (const path of ['/cloud', '/journey', '/book', '/start']) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(page.getByText('This page could not be found.'), path).toBeVisible();
    }
  });

  test('S765-20 with the brand book off, an old address leads to the same not found', async ({ page, context }) => {
    await existingAccount(page, 'top-off-old');
    await brandBookOff(context);
    const response = await page.goto('/brand/cloud');
    expect(response?.status()).toBe(404);
    await expect(page).toHaveURL(/\/cloud$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Cloud' })).toHaveCount(0);
  });

  test('S765-21 a signed-out visitor is redirected the same way, and only then asked to sign in', async ({
    request,
  }) => {
    expect(await answerTo(request, '/brand/cloud')).toEqual({ status: 308, location: '/cloud' });
    const cloud = await answerTo(request, '/cloud');
    expect(cloud.status).toBe(307);
    expect(pathOf(cloud.location)).toBe('/login?next=%2Fcloud');
  });

  test('S765-22 Back after an old address returns to the page before it, not to /brand', async ({ page }) => {
    await existingAccount(page, 'top-back');
    await page.goto('/dashboard');
    await page.goto('/brand/cloud');
    await expectCloud(page);
    await page.goBack();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test('S765-23 Xomoni’s window, opened by the old address, closes on Escape and leaves Your journey', async ({
    page,
  }) => {
    await existingAccount(page, 'top-xomoni');
    expect(pathOf((await answerTo(page.request, '/brand?xomoni=open')).location)).toBe('/journey?xomoni=open');
    await page.goto('/brand?xomoni=open');
    await expect(xomoniWindow(page)).toBeVisible();
    // Escape is the window's own, once it has hydrated and holds the focus. This person has no brand yet, so the
    // window shows no question box: its first button takes the focus.
    await (await hydrated(xomoniWindow(page).getByRole('button').first())).focus();
    await page.keyboard.press('Escape');
    await expect(xomoniWindow(page)).toBeHidden();
    expect(new URL(page.url()).pathname).toBe('/journey');
    await expect(page.getByRole('heading', { level: 1, name: 'Your journey' })).toBeVisible();
  });

  test('S765-24 by keyboard, the sidebar’s Cloud opens /cloud', async ({ page }) => {
    await existingAccount(page, 'top-keyboard');
    const cloud = await hydrated(sidebar(page).getByRole('link', { name: 'Cloud', exact: true }));
    await tabTo(page, cloud);
    await page.keyboard.press('Enter');
    await expectCloud(page);
  });

  test('S765-25 Your journey and Cloud, reached by their old addresses, have no serious violation', async ({
    page,
  }) => {
    await existingAccount(page, 'top-a11y');
    await page.goto('/brand');
    await expectRoadmap(page);
    await expectNoSeriousA11yViolations(page);
    await page.goto('/brand/cloud');
    await expectCloud(page);
    await expectNoSeriousA11yViolations(page);
  });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('S765-26 on a phone, My brand’s tabs lead to the new addresses', async ({ page }) => {
      await existingAccount(page, 'top-phone');
      await page.goto('/brand/cloud');
      await expectCloud(page);
      await expect(tabs(page).getByRole('link', { name: 'Cloud', exact: true })).toHaveAttribute('href', '/cloud');
      expect((await hrefsOf(page)).filter(underOldBrand)).toEqual([]);
    });
  });

  test('S765-27 a second tab and a reload keep the new address', async ({ page, context }) => {
    await existingAccount(page, 'top-tabs');
    const other = await context.newPage();
    await other.goto('/brand/cloud');
    await expectCloud(other);
    await other.reload();
    await expectCloud(other);
    await other.close();
  });
});
