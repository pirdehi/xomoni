import type { Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { brandBookOff, existingAccount } from './support/brand';
import { freshAccount } from './support/brand-roadmap';
import { PASSWORD, expectRoadmap, passwordInput, signIn, signOut, submit } from './support/flows';
import { hydrated } from './support/hydration';
import { expect, test } from './support/test';

// My Cloud (#696, docs/scenarios/696-my-cloud.md), against the local stack: a place of My brand, last after My Content,
// marked Coming, with a page that says what it will hold (the person's files from their own cloud on Telegram, folders,
// the memori folder on their computer, and uploads) and holds nothing. No connection to Telegram is made: the page
// takes, saves and shows none of a person's data. playwright.config.ts turns the brand book on.

/** The dashboard's sidebar (exact: the phone's bar is "Dashboard, on a phone"). */
const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Dashboard', exact: true });

/** The phone's bottom bar. */
const phoneBar = (page: Page) => page.getByRole('navigation', { name: 'Dashboard, on a phone' });

/** My brand's places as tabs above a brand page, on a phone. */
const tabs = (page: Page) => page.getByRole('navigation', { name: 'My brand' });

/** My Cloud's link in the sidebar: its name, then its Coming badge. */
const myCloud = (page: Page) => sidebar(page).getByRole('link', { name: /^My Cloud/ });

/** What My Cloud's page says it will hold, in order. */
const HOLDS = [
  'Your files from Telegram’s Saved Messages, each with its name and an icon for its kind',
  'Folders you make, to keep your files in order',
  'A file opens once it is saved to a folder named memori on your computer',
  'Files you upload from your computer or from Xomoni',
];

/** Expects My Cloud's page: its title, Coming, that it holds nothing yet, and what it will hold. */
async function expectMyCloud(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/brand\/cloud$/);
  await expect(page.getByRole('heading', { level: 1, name: 'My Cloud' })).toBeVisible();
  const main = page.getByRole('main');
  await expect(main.getByText('Coming', { exact: true }).last()).toBeVisible();
  await expect(main.getByText('It isn’t open yet, so there is nothing here today.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'What it will hold' }).getByRole('listitem')).toHaveText(HOLDS);
}

/** Expects the page to hold nothing of a person's: no field, no file, no folder, no table, no date and no number. */
async function expectNothingHeld(page: Page): Promise<void> {
  const main = page.getByRole('main');
  for (const role of ['textbox', 'combobox', 'checkbox', 'table', 'article', 'tree', 'grid'] as const)
    await expect(main.getByRole(role), role).toHaveCount(0);
  await expect(main.locator('input, time')).toHaveCount(0);
  const column = page.getByRole('region', { name: 'What it will hold' }).locator('xpath=..');
  expect(await column.innerText()).not.toMatch(/\d/);
}

/** Presses Tab until `target` has the focus, at most `max` times. */
async function tabTo(page: Page, name: RegExp, max = 60): Promise<void> {
  const target = myCloud(page);
  for (let presses = 1; presses <= max; presses++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error(`Tab never reached ${name.source}`);
}

test.describe('My Cloud (#696)', { tag: ['@task-696'] }, () => {
  test('S696-01 My Cloud is last in My brand, after My Content, marked Coming', async ({ page }) => {
    await existingAccount(page, 'cloud-menu');
    const group = sidebar(page).getByRole('button', { name: 'My brand', exact: true });
    await expect(group).toHaveAttribute('aria-expanded', 'true');
    const places = group.locator('xpath=following-sibling::ul[1]').getByRole('link');
    await expect(places.last()).toHaveText('My CloudComing');
    await expect(places.nth(-2)).toHaveText('My ContentComing');
    await expect(myCloud(page)).toHaveAttribute('href', '/brand/cloud');
  });

  test('S696-02 its page says what it will hold, holds nothing yet, and is marked current', async ({ page }) => {
    await existingAccount(page, 'cloud-page');
    await (await hydrated(myCloud(page))).click();
    await expectMyCloud(page);
    await expect(myCloud(page)).toHaveAttribute('aria-current', 'page');
    await expect(sidebar(page).locator('[aria-current]')).toHaveCount(1);
    await expectNothingHeld(page);
  });

  test('S696-03 Until then leads to the brand book and to the brand coach', async ({ page }) => {
    await existingAccount(page, 'cloud-today');
    await page.goto('/brand/cloud');
    await expectMyCloud(page);
    const today = page.getByRole('region', { name: 'Until then' });
    await expect(today.getByRole('link')).toHaveText(['Open My Brand Book', 'Ask your brand coach']);
    await today.getByRole('link', { name: 'Open My Brand Book' }).click();
    // An account that hasn't started its brand is asked to start it there, on the brand book's own page.
    await expect(page).toHaveURL(/\/brand\/book$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Start your brand book' })).toBeVisible();
    await page.goBack();
    await expectMyCloud(page);
    await page.getByRole('region', { name: 'Until then' }).getByRole('link', { name: 'Ask your brand coach' }).click();
    await expect(page).toHaveURL(/\/brand\/coach$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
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
    const main = page.getByRole('main');
    await expect(main).not.toContainText('Invoices');
    await expect(main).not.toContainText('report.pdf');
    await expectNothingHeld(page);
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
    test('S696-08 the menu the server sent still opens My Cloud', async ({ page }) => {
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
    await page.route('**/*', (route) =>
      route.request().headers().rsc === '1' ? route.abort('internetdisconnected') : route.continue(),
    );
    await myCloud(page).click();
    await expectMyCloud(page);
    await expect(myCloud(page)).toHaveAttribute('aria-current', 'page');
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
    await page.goto('/brand/cloud');
    await expectMyCloud(page);
    await page.waitForLoadState('networkidle');
    expect(elsewhere.filter((url) => /telegram|t\.me/i.test(url))).toEqual([]);
    // Supabase answers the session; nothing else leaves the page.
    expect(elsewhere.filter((url) => !/127\.0\.0\.1:54321|localhost:54321/.test(url))).toEqual([]);
  });

  test('S696-13 an account that never started its brand sees My Cloud the same, with nothing in it', async ({
    page,
  }) => {
    const { email } = await freshAccount('cloud-new');
    await signIn(page, email, PASSWORD, '/login?next=%2Fbrand%2Fcloud');
    await expectMyCloud(page);
    await expectNothingHeld(page);
  });

  test('S696-14 My Cloud offers nothing to upload, open or sort while it is coming', async ({ page }) => {
    await existingAccount(page, 'cloud-no-actions');
    await page.goto('/brand/cloud');
    await expectMyCloud(page);
    const main = page.getByRole('main');
    // The sidebar sits in the page's <main>: its only buttons are the headings that fold My brand and My Channels.
    await expect(main.getByRole('button')).toHaveText(['My brand', 'My Channels']);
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
    await tabTo(page, /^My Cloud/);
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
      await expect(page.getByRole('menuitem', { name: /^My Cloud/ })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toBeHidden();
      await expect(more).toBeFocused();
      await expectRoadmap(page);
    });

    test('S696-18 on a phone, More names My Cloud as Coming, opens it, and has no serious violation', async ({
      page,
    }) => {
      await existingAccount(page, 'cloud-phone-a11y');
      await page.goto('/brand');
      await (await hydrated(phoneBar(page).getByRole('button', { name: 'More' }))).tap();
      const item = page.getByRole('menuitem', { name: /^My Cloud/ });
      await expect(item).toHaveText('My CloudComing');
      await item.tap();
      await expectMyCloud(page);
      await expect(tabs(page).getByRole('link', { name: /^My Cloud/ })).toHaveAttribute('aria-current', 'page');
      await (await hydrated(phoneBar(page).getByRole('button', { name: 'More' }))).tap();
      await expect(page.getByRole('menuitem', { name: /^My Cloud/ })).toHaveAttribute('aria-current', 'page');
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
      await expect(tabs(page).getByRole('link', { name: /^My Cloud/ })).toBeVisible();
      const heights = await page
        .getByRole('region', { name: 'Until then' })
        .getByRole('link')
        .evaluateAll((links) => links.map((link) => link.getBoundingClientRect().height));
      for (const height of heights) expect(height, `${String(width)} px`).toBeGreaterThanOrEqual(43.5);
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(sideways, `${String(width)} px`).toBeLessThanOrEqual(0);
    }
  });
});
