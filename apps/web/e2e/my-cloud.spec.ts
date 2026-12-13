import type { Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { brandBookOff, existingAccount } from './support/brand';
import { freshAccount } from './support/brand-roadmap';
import { PASSWORD, expectRoadmap, passwordInput, signIn, signOut, submit } from './support/flows';
import { hydrated } from './support/hydration';
import { expect, test } from './support/test';

// My Cloud in My brand (#696, docs/scenarios/696-my-cloud.md), against the local stack: an open place of My brand, last
// after My Content, not marked Coming. Its page connects the person's Telegram Saved Messages from their own browser
// (#698, ADR-0067; that flow is my-cloud-connect.spec.ts's subject); here, the place itself: where it sits in the menus,
// that every link to it loads it as a new document (its own Content-Security-Policy, ADR-0067 §10), and that its page is
// behind the brand book's switch and a session. Nothing is asked of Telegram until the person connects. The page uses
// the fake Telegram (XOMONI_E2E_FAKE_TELEGRAM=1, e2e/support/site-env.ts); playwright.config.ts turns the brand book on.

/** The dashboard's sidebar (exact: the phone's bar is "Dashboard, on a phone"). */
const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Dashboard', exact: true });

/** The phone's bottom bar. */
const phoneBar = (page: Page) => page.getByRole('navigation', { name: 'Dashboard, on a phone' });

/** My brand's places as tabs above a brand page, on a phone. */
const tabs = (page: Page) => page.getByRole('navigation', { name: 'My brand' });

/** My Cloud's link in the sidebar. */
const myCloud = (page: Page) => sidebar(page).getByRole('link', { name: 'My Cloud', exact: true });

/** The introduction's heading, what a person who never connected sees. */
const introduction = (page: Page) =>
  page.getByRole('heading', { level: 2, name: 'Your Telegram Saved Messages, here', exact: true });

/** Expects My Cloud's page: its address, its title and, for a person who never connected, its introduction. */
async function expectMyCloud(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/brand\/cloud$/);
  await expect(page.getByRole('heading', { level: 1, name: 'My Cloud' })).toBeVisible();
  await expect(introduction(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Connect Telegram', exact: true })).toBeVisible();
}

/** Expects the page to show nothing of a person's files: no field, no file, no folder, no table and no date. */
async function expectNoFiles(page: Page): Promise<void> {
  const main = page.getByRole('main');
  for (const role of ['textbox', 'combobox', 'checkbox', 'table', 'article', 'tree', 'grid'] as const)
    await expect(main.getByRole(role), role).toHaveCount(0);
  await expect(main.locator('input, time')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Your files' })).toHaveCount(0);
}

/** Marks the page's window, so a test can tell a new document (the mark gone) from a move inside the page. */
async function markWindow(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as Window & { __xomoniSameDocument?: boolean }).__xomoniSameDocument = true;
  });
}

/** Whether the page's window still carries `markWindow`'s mark. */
const sameDocument = (page: Page) =>
  page.evaluate(() => (window as Window & { __xomoniSameDocument?: boolean }).__xomoniSameDocument === true);

/** Presses Tab until `target` has the focus, at most `max` times. */
async function tabTo(page: Page, max = 60): Promise<void> {
  const target = myCloud(page);
  for (let presses = 1; presses <= max; presses++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error('Tab never reached My Cloud');
}

test.describe('My Cloud (#696)', { tag: ['@task-696'] }, () => {
  test('S696-01 My Cloud is last in My brand, after My Content, open, and loads as a new document', async ({
    page,
  }) => {
    await existingAccount(page, 'cloud-menu');
    const group = sidebar(page).getByRole('button', { name: 'My brand', exact: true });
    await expect(group).toHaveAttribute('aria-expanded', 'true');
    const places = group.locator('xpath=following-sibling::ul[1]').getByRole('link');
    await expect(places.last()).toHaveText('My Cloud');
    await expect(places.nth(-2)).toHaveText('My ContentComing');
    await expect(myCloud(page)).toHaveAttribute('href', '/brand/cloud');
    await expect(myCloud(page)).toHaveAttribute('data-full-load', '');
    await expect(sidebar(page).locator('[data-full-load]')).toHaveCount(1);
  });

  test('S696-02 choosing it loads its page whole, shows the introduction, and marks it current', async ({ page }) => {
    await existingAccount(page, 'cloud-page');
    await hydrated(myCloud(page));
    await markWindow(page);
    await myCloud(page).click();
    await expectMyCloud(page);
    expect(await sameDocument(page)).toBe(false);
    await expect(myCloud(page)).toHaveAttribute('aria-current', 'page');
    await expect(sidebar(page).locator('[aria-current]')).toHaveCount(1);
    await expectNoFiles(page);
  });

  test('S696-03 from another brand page, My Cloud arrives with its own policy, which reaches Telegram', async ({
    page,
  }) => {
    await existingAccount(page, 'cloud-policy');
    await page.goto('/brand/calendar');
    await expect(page.getByRole('heading', { level: 1, name: 'My Calendar' })).toBeVisible();
    await hydrated(myCloud(page));
    const document = page.waitForResponse(
      (response) => response.request().isNavigationRequest() && new URL(response.url()).pathname === '/brand/cloud',
    );
    await myCloud(page).click();
    const policy = (await document).headers()['content-security-policy'] ?? '';
    expect(policy).toContain('wss://*.web.telegram.org');
    expect(policy).toContain("'wasm-unsafe-eval'");
    await expectMyCloud(page);
    // And back to another place, which works as before.
    await (await hydrated(sidebar(page).getByRole('link', { name: /^My Content/ }))).click();
    await expect(page.getByRole('heading', { level: 1, name: 'My Content' })).toBeVisible();
    await expect(sidebar(page).getByRole('link', { name: /^My Content/ })).toHaveAttribute('aria-current', 'page');
  });

  test('S696-04 an address under My Cloud that names nothing is not found', async ({ page }) => {
    await existingAccount(page, 'cloud-nothing');
    for (const path of ['/brand/cloud/folders', '/brand/cloud/files/1']) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(page.getByText('This page could not be found.'), path).toBeVisible();
    }
  });

  test('S696-05 a folder or a file in the address shows none of it', async ({ page }) => {
    await existingAccount(page, 'cloud-query');
    await page.goto('/brand/cloud?folder=Invoices&file=report.pdf');
    await expect(page.getByRole('heading', { level: 1, name: 'My Cloud' })).toBeVisible();
    await expect(introduction(page)).toBeVisible();
    const main = page.getByRole('main');
    await expect(main).not.toContainText('Invoices');
    await expect(main).not.toContainText('report.pdf');
    await expectNoFiles(page);
  });

  test('S696-06 the address in other letters is not found', async ({ page }) => {
    await existingAccount(page, 'cloud-case');
    for (const path of ['/brand/Cloud', '/brand/CLOUD']) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(page.getByRole('heading', { level: 1, name: 'My Cloud' }), path).toHaveCount(0);
    }
  });

  test('S696-07 when the session ends, My Cloud goes to sign in and back to My Cloud', async ({ page, context }) => {
    const { email } = await existingAccount(page, 'cloud-ended');
    await hydrated(myCloud(page));
    await context.clearCookies();
    await myCloud(page).click();
    await expect(page).toHaveURL(/\/login\?next=%2Fbrand%2Fcloud$/);
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Sign in');
    await expectMyCloud(page);
  });

  test.describe('with the site’s scripts failing', () => {
    test('S696-08 the menu the server sent still opens My Cloud, marked current', async ({ page }) => {
      await existingAccount(page, 'cloud-no-scripts');
      await page.route('**/_next/static/chunks/**', (route) => route.abort());
      await page.goto('/brand/calendar');
      await expect(page.getByRole('heading', { level: 1, name: 'My Calendar' })).toBeVisible();
      await myCloud(page).click();
      await expect(page).toHaveURL(/\/brand\/cloud$/);
      await expect(page.getByRole('heading', { level: 1, name: 'My Cloud' })).toBeVisible();
      await expect(myCloud(page)).toHaveAttribute('aria-current', 'page');
    });
  });

  test('S696-09 when the quick page loads fail on the network, My Cloud still opens, loaded whole', async ({
    page,
  }) => {
    await existingAccount(page, 'cloud-rsc');
    await hydrated(myCloud(page));
    // Next.js asks for a page's contents alone (an `RSC` request) to move between pages; refuse them all.
    const quick: string[] = [];
    await page.route('**/*', (route) => {
      if (route.request().headers().rsc !== '1') return route.continue();
      quick.push(route.request().url());
      return route.abort('internetdisconnected');
    });
    await myCloud(page).click();
    await expectMyCloud(page);
    await expect(myCloud(page)).toHaveAttribute('aria-current', 'page');
    // My Cloud never asks for its contents alone: its link loads it whole.
    expect(quick.filter((url) => new URL(url).pathname === '/brand/cloud')).toEqual([]);
  });

  test('S696-10 a visitor is sent to sign in first, and back to My Cloud', async ({ page }) => {
    const { email } = await freshAccount('cloud-visitor');
    await page.goto('/brand/cloud');
    await expect(page).toHaveURL(/\/login\?next=%2Fbrand%2Fcloud$/);
    await expect(page.getByRole('heading', { level: 1, name: 'My Cloud' })).toHaveCount(0);
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Sign in');
    await expectMyCloud(page);
  });

  test('S696-11 with the brand book off for the person, My Cloud is not shown and its page is not found', async ({
    page,
    context,
  }) => {
    await brandBookOff(context);
    await existingAccount(page, 'cloud-off');
    await expect(myCloud(page)).toHaveCount(0);
    const response = await page.goto('/brand/cloud');
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1, name: 'My Cloud' })).toHaveCount(0);
  });

  test('S696-12 opening My Cloud asks nothing of Telegram or of any site but Xomoni’s own', async ({ page }) => {
    await existingAccount(page, 'cloud-requests');
    const origin = new URL(page.url()).origin;
    const elsewhere: string[] = [];
    page.on('request', (request) => {
      const url = request.url();
      if (!url.startsWith(origin) && !url.startsWith('data:') && !url.startsWith('blob:')) elsewhere.push(url);
    });
    page.on('websocket', (socket) => elsewhere.push(socket.url()));
    await page.goto('/brand/cloud');
    await expectMyCloud(page);
    await page.waitForLoadState('networkidle');
    expect(elsewhere.filter((url) => /telegram|t\.me/i.test(url))).toEqual([]);
    // Supabase answers the session; nothing else leaves the page.
    expect(elsewhere.filter((url) => !/127\.0\.0\.1:54321|localhost:54321/.test(url))).toEqual([]);
  });

  test('S696-13 an account that never started its brand sees My Cloud the same, with no files', async ({ page }) => {
    const { email } = await freshAccount('cloud-new');
    await signIn(page, email, PASSWORD, '/login?next=%2Fbrand%2Fcloud');
    await expectMyCloud(page);
    await expectNoFiles(page);
  });

  test('S696-14 before connecting, My Cloud offers nothing to upload, open or sort: only Connect Telegram', async ({
    page,
  }) => {
    await existingAccount(page, 'cloud-no-actions');
    await page.goto('/brand/cloud');
    await expectMyCloud(page);
    const main = page.getByRole('main');
    // The sidebar sits in the page's <main>: its only buttons are the headings that fold My brand and My Channels.
    await expect(main.getByRole('button')).toHaveText(['My brand', 'My Channels', 'Connect Telegram']);
    for (const words of [/upload/i, /new folder/i, /download/i])
      await expect(main.getByRole('link', { name: words })).toHaveCount(0);
  });

  test('S696-15 back and forward after My Cloud: each page marked current again', async ({ page }) => {
    await existingAccount(page, 'cloud-back');
    await page.goto('/brand');
    await expectRoadmap(page);
    await (await hydrated(myCloud(page))).click();
    await expectMyCloud(page);
    await page.goBack();
    await expectRoadmap(page);
    await expect(myCloud(page)).not.toHaveAttribute('aria-current');
    await page.goForward();
    await expectMyCloud(page);
    await expect(myCloud(page)).toHaveAttribute('aria-current', 'page');
  });

  test('S696-17 keyboard alone: Tab reaches My Cloud, Enter opens it, with no serious violation', async ({ page }) => {
    await existingAccount(page, 'cloud-keyboard');
    await page.goto('/brand');
    await expectRoadmap(page);
    await hydrated(myCloud(page));
    await tabTo(page);
    await page.keyboard.press('Enter');
    await expectMyCloud(page);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.reload();
      await expectMyCloud(page);
      await expectNoSeriousA11yViolations(page);
    }
  });

  test('S696-20 My Cloud lasts across a reload, a second tab, and signing out and in', async ({ page, context }) => {
    const { email } = await existingAccount(page, 'cloud-persist');
    await (await hydrated(myCloud(page))).click();
    await expectMyCloud(page);
    await page.reload();
    await expectMyCloud(page);
    await expect(myCloud(page)).toHaveAttribute('aria-current', 'page');
    const second = await context.newPage();
    await second.goto('/brand/cloud');
    await expectMyCloud(second);
    await expect(myCloud(second)).toHaveAttribute('aria-current', 'page');
    await second.close();
    await signOut(page);
    await signIn(page, email, PASSWORD, '/login?next=%2Fbrand%2Fcloud');
    await expectMyCloud(page);
  });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('S696-16 More closes on Escape without opening My Cloud, the page unchanged', async ({ page }) => {
      await existingAccount(page, 'cloud-escape');
      await page.goto('/brand');
      await expectRoadmap(page);
      const more = await hydrated(phoneBar(page).getByRole('button', { name: 'More' }));
      await more.tap();
      await expect(page.getByRole('menuitem', { name: 'My Cloud', exact: true })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toBeHidden();
      await expect(more).toBeFocused();
      await expectRoadmap(page);
    });

    test('S696-18 on a phone, More names My Cloud, not Coming, opens it whole, with no serious violation', async ({
      page,
    }) => {
      await existingAccount(page, 'cloud-phone-a11y');
      await page.goto('/brand');
      await (await hydrated(phoneBar(page).getByRole('button', { name: 'More' }))).tap();
      const item = page.getByRole('menuitem', { name: 'My Cloud', exact: true });
      await expect(item).toHaveText('My Cloud');
      await expect(item).toHaveAttribute('href', '/brand/cloud');
      await markWindow(page);
      await item.tap();
      await expectMyCloud(page);
      expect(await sameDocument(page)).toBe(false);
      const tab = tabs(page).getByRole('link', { name: 'My Cloud', exact: true });
      await expect(tab).toHaveAttribute('aria-current', 'page');
      await expect(tab).toHaveAttribute('data-full-load', '');
      await (await hydrated(phoneBar(page).getByRole('button', { name: 'More' }))).tap();
      await expect(page.getByRole('menuitem', { name: 'My Cloud', exact: true })).toHaveAttribute(
        'aria-current',
        'page',
      );
      await expectNoSeriousA11yViolations(page);
      await page.keyboard.press('Escape');
    });
  });

  test('S696-19 My Cloud fits a 360 px and a 390 px phone, with 44 px targets and nothing scrolling sideways', async ({
    page,
  }) => {
    await existingAccount(page, 'cloud-widths');
    for (const width of [360, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/brand/cloud');
      await expectMyCloud(page);
      await expect(tabs(page).getByRole('link', { name: 'My Cloud', exact: true })).toBeVisible();
      const heights = await page
        .getByRole('main')
        .getByRole('button', { name: 'Connect Telegram', exact: true })
        .evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().height));
      expect(heights).toHaveLength(1);
      for (const height of heights) expect(height, `${String(width)} px`).toBeGreaterThanOrEqual(43.5);
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(sideways, `${String(width)} px`).toBeLessThanOrEqual(0);
    }
  });
});
