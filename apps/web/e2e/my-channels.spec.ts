import type { Locator, Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { brandBookOff, brandEventsOf, brandStageOf, existingAccount } from './support/brand';
import { freshAccount } from './support/brand-roadmap';
import { closeFold, openFold } from './support/channels';
import { PASSWORD, expectDashboard, expectRoadmap, passwordInput, signIn, signOut, submit } from './support/flows';
import { hydrated } from './support/hydration';
import { expect, test } from './support/test';

// My Channels (#676, docs/scenarios/676-my-channels.md), against the local stack: in the brand-first sidebar, the group
// that was Tools for X is My Channels: Report (the report across every channel, the dashboard's Reports), X (a
// disclosure that shows X's eleven places under it), then LinkedIn and Instagram, marked Soon, each with a page that
// says its tools will live there and holds nothing. The same in the phone's More. The headings My brand and My Channels
// fold their groups (founder, 2026-12-13): on every page, X's places too, My brand starts open and My Channels and X
// closed, and the person's choice lasts for the tab, across pages and reloads; a new tab starts from those defaults.
// playwright.config.ts turns the brand book on; a test turns it off for its own browser with the tests' cookie.

/** The dashboard's sidebar (exact: the phone's bar is "Dashboard, on a phone"). */
const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Dashboard', exact: true });

/** The phone's bottom bar. */
const phoneBar = (page: Page) => page.getByRole('navigation', { name: 'Dashboard, on a phone' });

/** A link of the sidebar by its words: exact for a string. */
const place = (page: Page, name: string | RegExp) =>
  sidebar(page).getByRole('link', { name, exact: typeof name === 'string' });

/** X's disclosure in the sidebar, found only while My Channels is open. */
const xButton = (page: Page) => sidebar(page).getByRole('button', { name: 'X', exact: true });

/** A group's heading that folds it: My brand or My Channels. */
const fold = (page: Page, name: 'My brand' | 'My Channels') => sidebar(page).getByRole('button', { name, exact: true });

/** The sidebar's group headings in order: the two folds' buttons, then Account's. */
const headings = (page: Page) => sidebar(page).locator(':scope > div > :first-child');

/** Opens My Channels, then X, as a person would, where they are closed. */
async function openX(page: Page): Promise<void> {
  await openFold(sidebar(page), 'My Channels');
  await openFold(sidebar(page), 'X');
}

/** Expects the folds as a tab starts: My brand open, My Channels closed, so X and its places out of sight. */
async function expectFoldDefaults(page: Page): Promise<void> {
  await expect(fold(page, 'My brand')).toHaveAttribute('aria-expanded', 'true');
  await expect(fold(page, 'My Channels')).toHaveAttribute('aria-expanded', 'false');
  await expect(xButton(page)).toHaveCount(0);
  for (const name of [/^Report/, 'Overview', /^LinkedIn/]) await expect(place(page, name)).toHaveCount(0);
  await expect(place(page, 'My Brand Book')).toBeVisible();
}

/** The Report link of the sidebar, named with its hint, All channels. */
const report = (page: Page) => place(page, /^Report/);

/** The list X's disclosure shows and hides. */
const xList = (page: Page) => sidebar(page).locator('li:has(> button) > ul');

/** X's eleven places, in the sidebar's order. */
const X_PLACES = [
  'Overview',
  'Audience',
  'Content',
  'Engagement',
  'Reach',
  'Library',
  'Comments',
  'Cleanup',
  'Watch',
  'Activity',
  'Account health',
];

/** The sidebar's links before My Channels: the guides and My brand's five. */
const BRAND_LINKS = [
  'Roadmap',
  'Brand coach',
  'My Brand Book',
  'My Discovery',
  'My Analyses',
  'My CalendarComing',
  'My ContentComing',
  'My Cloud',
];

/** The not-found page's words. */
const notFoundText = (page: Page) => page.getByText('This page could not be found.');

/** The page's width beyond the screen's: more than 0 scrolls sideways. */
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

/** Expects every element `locator` finds to be at least 44 px tall, a touch target (a half pixel for rounding). */
async function expectTouchTargets(locator: Locator): Promise<void> {
  const heights = await locator.evaluateAll((elements) => elements.map((e) => e.getBoundingClientRect().height));
  expect(heights.length).toBeGreaterThan(0);
  for (const height of heights) expect(height).toBeGreaterThanOrEqual(43.5);
}

/** Presses Tab until `target` has the focus, at most `max` times. */
async function tabTo(page: Page, target: Locator, max = 60): Promise<void> {
  for (let presses = 1; presses <= max; presses++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

/** Expects X's disclosure open, with its eleven places under it, or closed with none of them shown. */
async function expectX(page: Page, open: boolean): Promise<void> {
  await expect(xButton(page)).toHaveAttribute('aria-expanded', String(open));
  if (open) await expect(xList(page).getByRole('link')).toHaveText(X_PLACES);
  else for (const name of ['Overview', 'Audience', 'Account health']) await expect(place(page, name)).toBeHidden();
}

/** Expects a channel's page: its title, Soon, that its tools will live in My Channels, and that it holds nothing. */
async function expectChannel(page: Page, title: 'LinkedIn' | 'Instagram'): Promise<void> {
  await expect(page).toHaveURL(new RegExp(`/brand/channels/${title.toLowerCase()}(\\?.*)?$`));
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  const main = page.getByRole('main');
  await expect(main.getByText(`Your tools for ${title} will live here, in My Channels, beside X.`)).toBeVisible();
  await expect(main.getByText('Soon', { exact: true }).last()).toBeVisible();
  await expect(main.getByText('It isn’t open yet, so there is nothing here today.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'What it will hold' }).getByRole('listitem')).toHaveCount(3);
}

test.describe('My Channels (#676)', { tag: ['@task-676'] }, () => {
  test('S676-01 the sidebar holds My brand, My Channels (closed) and Account; My Channels is Report, X, LinkedIn and Instagram', async ({
    page,
  }) => {
    await existingAccount(page, 'channels-order');
    await page.goto('/brand');
    await expectRoadmap(page);
    await expect(headings(page)).toHaveText(['My brand', 'My Channels', 'Account']);
    await expect(sidebar(page).locator('p')).toHaveText(['Account']);
    await expect(sidebar(page).getByText('Tools for X')).toHaveCount(0);
    // My Channels starts closed: only My brand's places and Account's show.
    await expectFoldDefaults(page);
    await expect(sidebar(page).getByRole('link')).toHaveText([...BRAND_LINKS, 'Browsers', 'Settings', 'Your account']);
    await openFold(sidebar(page), 'My Channels');
    const channels = fold(page, 'My Channels').locator('xpath=following-sibling::ul[1]');
    await expect(channels.locator(':scope > li > a, :scope > li > button')).toHaveText([
      'Report All channels',
      'X',
      'LinkedInSoon',
      'InstagramSoon',
    ]);
    await expectX(page, false);
    await expect(sidebar(page).getByRole('link')).toHaveText([
      ...BRAND_LINKS,
      'Report All channels',
      'LinkedInSoon',
      'InstagramSoon',
      'Browsers',
      'Settings',
      'Your account',
    ]);
    await expect(place(page, /^LinkedIn/)).toHaveAttribute('href', '/brand/channels/linkedin');
    await expect(place(page, /^Instagram/)).toHaveAttribute('href', '/brand/channels/instagram');
    await expect(report(page)).toHaveAttribute('href', '/dashboard/reports');
  });

  test('S676-02 X opens its eleven places under it, without the report, and closes again, staying on the page', async ({
    page,
  }) => {
    await existingAccount(page, 'channels-toggle');
    await page.goto('/brand');
    await expectRoadmap(page);
    await openFold(sidebar(page), 'My Channels');
    await (await hydrated(xButton(page))).click();
    await expectX(page, true);
    await expect(xList(page).getByRole('link', { name: /^Reports?/ })).toHaveCount(0);
    // Indented under X.
    const xLeft = (await xButton(page).boundingBox())?.x ?? 0;
    const overviewLeft = (await place(page, 'Overview').boundingBox())?.x ?? 0;
    expect(overviewLeft).toBeGreaterThan(xLeft);
    await expect(page).toHaveURL(/\/brand$/);
    await xButton(page).click();
    await expectX(page, false);
    await expectRoadmap(page);
    await expect(place(page, 'Roadmap')).toHaveAttribute('aria-current', 'page');
  });

  test('S676-03 a place under X opens, marked current, and X stays open on the next place the person opens', async ({
    page,
  }) => {
    await existingAccount(page, 'channels-place');
    await page.goto('/brand');
    await expectRoadmap(page);
    await openX(page);
    await place(page, 'Audience').click();
    await expect(page).toHaveURL(/\/dashboard\/audience$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Audience' })).toBeVisible();
    await expectX(page, true);
    await expect(place(page, 'Audience')).toHaveAttribute('aria-current', 'page');
    await expect(sidebar(page).locator('[aria-current]')).toHaveCount(1);
    // Opened at its address in the same tab, X is as the person left it: open.
    await page.goto('/dashboard/activity');
    await expect(page.getByRole('heading', { level: 1, name: 'Activity' })).toBeVisible();
    await expectX(page, true);
    await expect(place(page, 'Activity')).toHaveAttribute('aria-current', 'page');
  });

  test('S676-04 Report opens the report across all channels, saying only X has data today', async ({ page }) => {
    await existingAccount(page, 'channels-report');
    await page.goto('/brand');
    await expectRoadmap(page);
    await openFold(sidebar(page), 'My Channels');
    await report(page).click();
    await expect(page).toHaveURL(/\/dashboard\/reports$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Report', exact: true })).toBeVisible();
    await expect(
      page.getByText(
        'One report across all your channels, to keep or share. Today only X has data, so it reports on X.',
      ),
    ).toBeVisible();
    await expect(report(page)).toHaveAttribute('aria-current', 'page');
    await expectX(page, false);
  });

  test('S676-05 LinkedIn and Instagram each open a page that says their tools will live here, marked current', async ({
    page,
  }) => {
    await existingAccount(page, 'channels-soon');
    await page.goto('/brand');
    await expectRoadmap(page);
    await openFold(sidebar(page), 'My Channels');
    await place(page, /^LinkedIn/).click();
    await expectChannel(page, 'LinkedIn');
    await expect(page.getByRole('region', { name: 'What it will hold' })).toContainText('official export and APIs');
    await expect(place(page, /^LinkedIn/)).toHaveAttribute('aria-current', 'page');
    await expect(sidebar(page).locator('[aria-current]')).toHaveCount(1);
    await place(page, /^Instagram/).click();
    await expectChannel(page, 'Instagram');
    await expect(place(page, /^Instagram/)).toHaveAttribute('aria-current', 'page');
    await page
      .getByRole('region', { name: 'Until then' })
      .getByRole('link', { name: 'See your posts on X in My Channels' })
      .click();
    await expect(page).toHaveURL(/\/dashboard\/content$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Content', exact: true })).toBeVisible();
    // X is as the person left it, closed; opened, it shows Content marked current.
    await expectX(page, false);
    await (await hydrated(xButton(page))).click();
    await expectX(page, true);
    await expect(place(page, 'Content')).toHaveAttribute('aria-current', 'page');
  });

  test('S676-06 an address under a channel that names nothing is not found', async ({ page }) => {
    await existingAccount(page, 'channels-nothing');
    for (const path of [
      '/brand/channels',
      '/brand/channels/x',
      '/brand/channels/linkedin/posts',
      '/brand/channels/tiktok',
    ]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(notFoundText(page), path).toBeVisible();
    }
  });

  test('S676-07 a guessed address beside X’s places, /dashboard/linkedin, shows the not-found page', async ({
    page,
  }) => {
    await existingAccount(page, 'channels-guess');
    for (const path of ['/dashboard/linkedin', '/dashboard/instagram', '/dashboard/report']) {
      await page.goto(path);
      await expect(notFoundText(page), path).toBeVisible();
      await expect(page.getByRole('heading', { level: 1, name: /^(LinkedIn|Instagram|Report)$/ })).toHaveCount(0);
    }
  });

  test('S676-08 every link of My Channels, X’s places included, answers its page, never a 404', async ({ page }) => {
    await existingAccount(page, 'channels-links');
    await page.goto('/dashboard');
    await openX(page);
    await expectX(page, true);
    const hrefs = await sidebar(page)
      .getByRole('link')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
    for (const href of ['/dashboard/reports', '/brand/channels/linkedin', '/brand/channels/instagram', '/dashboard'])
      expect(hrefs, href).toContain(href);
    for (const href of new Set(hrefs)) {
      const response = await page.request.get(href);
      expect(response.status(), href).toBe(200);
    }
  });

  test.describe('with the site’s scripts failing', () => {
    test('S676-09 the menu the server sent shows My Channels closed, and still opens My brand’s pages', async ({
      page,
    }) => {
      await existingAccount(page, 'channels-no-scripts');
      await page.route('**/_next/static/chunks/**', (route) => route.abort());
      await page.goto('/brand/channels/linkedin');
      await expect(page.getByRole('heading', { level: 1, name: 'LinkedIn' })).toBeVisible();
      // The server draws every tab's defaults, even on a page My Channels holds.
      await expectFoldDefaults(page);
      await place(page, /^My Content/).click();
      await expect(page).toHaveURL(/\/brand\/content$/);
      await expect(page.getByRole('heading', { level: 1, name: 'My Content' })).toBeVisible();
      await expect(place(page, /^My Content/)).toHaveAttribute('aria-current', 'page');
    });
  });

  test('S676-10 when the quick page loads fail on the network, LinkedIn still opens, loaded whole', async ({
    page,
  }) => {
    await existingAccount(page, 'channels-rsc');
    await page.goto('/brand');
    await expectRoadmap(page);
    await openFold(sidebar(page), 'My Channels');
    await hydrated(place(page, /^LinkedIn/));
    // Next.js asks for a page's contents alone (an `RSC` request) to move between pages; refuse them all.
    await page.route('**/*', (route) =>
      route.request().headers().rsc === '1' ? route.abort('internetdisconnected') : route.continue(),
    );
    await place(page, /^LinkedIn/).click();
    await expectChannel(page, 'LinkedIn');
    await expect(place(page, /^LinkedIn/)).toHaveAttribute('aria-current', 'page');
  });

  test('S676-11 when the session ends, Instagram goes to sign in and back to Instagram', async ({ page, context }) => {
    const { email } = await existingAccount(page, 'channels-ended');
    await page.goto('/brand');
    await expectRoadmap(page);
    await openFold(sidebar(page), 'My Channels');
    await hydrated(place(page, /^Instagram/));
    await context.clearCookies();
    await place(page, /^Instagram/).click();
    await expect(page).toHaveURL(/\/login\?next=%2Fbrand%2Fchannels%2Finstagram$/);
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Sign in');
    await expectChannel(page, 'Instagram');
  });

  test('S676-12 a visitor is sent to sign in first, seeing nothing, and back to the channel they asked for', async ({
    page,
  }) => {
    const { email } = await freshAccount('channels-visitor');
    for (const [path, next] of [
      ['/brand/channels/instagram', '%2Fbrand%2Fchannels%2Finstagram'],
      ['/brand/channels/linkedin', '%2Fbrand%2Fchannels%2Flinkedin'],
    ] as const) {
      await page.goto(path);
      await expect(page, path).toHaveURL(new RegExp(`/login\\?next=${next}$`));
      await expect(page.getByRole('heading', { level: 1, name: /^(LinkedIn|Instagram)$/ })).toHaveCount(0);
    }
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Sign in');
    await expectChannel(page, 'LinkedIn');
  });

  test('S676-13 with the brand book off for the person, My Channels is nowhere and the channels’ pages are not found', async ({
    page,
    context,
  }) => {
    await brandBookOff(context);
    await existingAccount(page, 'channels-off');
    await expect(sidebar(page).getByText('My Channels', { exact: true })).toHaveCount(0);
    // No fold either: the dashboard's groups are headings, every place in sight.
    await expect(sidebar(page).getByRole('button')).toHaveCount(0);
    for (const name of [/^LinkedIn/, /^Instagram/, /^Report /]) await expect(place(page, name)).toHaveCount(0);
    for (const group of ['Insights', 'Manage', 'History & account'])
      await expect(sidebar(page).getByText(group, { exact: true })).toBeVisible();
    await place(page, 'Reports').click();
    await expect(page.getByRole('heading', { level: 1, name: 'Reports', exact: true })).toBeVisible();
    for (const path of ['/brand/channels/linkedin', '/brand/channels/instagram']) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(page.getByRole('heading', { level: 1, name: /^(LinkedIn|Instagram)$/ })).toHaveCount(0);
    }
  });

  test('S676-14 opening the channels’ pages records nothing for an account that never started', async ({ page }) => {
    const { email, id } = await freshAccount('channels-nothing-kept');
    await signIn(page, email, PASSWORD);
    await expectRoadmap(page);
    await page.goto('/brand/channels/linkedin');
    await expectChannel(page, 'LinkedIn');
    await page.goto('/brand/channels/instagram');
    await expectChannel(page, 'Instagram');
    expect(await brandStageOf(id)).toBeNull();
    expect(await brandEventsOf(id)).toEqual([]);
  });

  test('S676-15 an account that never started sees all of My Channels, and Report opens with nothing made up', async ({
    page,
  }) => {
    const { email } = await freshAccount('channels-new');
    await signIn(page, email, PASSWORD);
    await expectRoadmap(page);
    await openX(page);
    await expectX(page, true);
    await report(page).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Report', exact: true })).toBeVisible();
    await expect(page.getByText(/Today only X has data/)).toBeVisible();
    await expect(page.getByRole('heading', { name: /^Weekly report · All accounts/ })).toBeVisible();
  });

  test('S676-16 a channel’s page holds nothing made up: no post, date, number, field or button', async ({ page }) => {
    await existingAccount(page, 'channels-empty');
    for (const path of ['/brand/channels/linkedin', '/brand/channels/instagram']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 }), path).toBeVisible();
      const main = page.getByRole('main');
      expect(await main.innerText(), path).not.toMatch(/\d/);
      // The sidebar sits in the page's <main>: its only buttons are the headings that fold My brand and My Channels,
      // X's disclosure out of sight in My Channels, closed (#676).
      await expect(main.getByRole('button'), `${path} button`).toHaveText(['My brand', 'My Channels']);
      for (const role of ['textbox', 'combobox', 'checkbox', 'table', 'article'] as const)
        await expect(main.getByRole(role), `${path} ${role}`).toHaveCount(0);
      await expect(main.locator('time'), path).toHaveCount(0);
      await expect(main.getByRole('region', { name: 'What it will hold' }).getByRole('listitem')).toHaveCount(3);
      await expect(main.getByRole('region', { name: 'Until then' }).getByRole('link')).toHaveCount(2);
    }
  });

  test('S676-17 closing X on one of its places hides them, leaving the page and its place as they were', async ({
    page,
  }) => {
    await existingAccount(page, 'channels-close');
    await page.goto('/dashboard/library');
    await expect(page.getByRole('heading', { level: 1, name: 'Library' })).toBeVisible();
    await openX(page);
    await expectX(page, true);
    await xButton(page).click();
    await expectX(page, false);
    await expect(page).toHaveURL(/\/dashboard\/library$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Library' })).toBeVisible();
    await xButton(page).click();
    await expect(place(page, 'Library')).toHaveAttribute('aria-current', 'page');
  });

  test('S676-18 back and forward between X’s place and a channel: each marked current again, X as the person left it', async ({
    page,
  }) => {
    await existingAccount(page, 'channels-back');
    await page.goto('/dashboard/audience');
    await expect(page.getByRole('heading', { level: 1, name: 'Audience' })).toBeVisible();
    await openX(page);
    await place(page, /^LinkedIn/).click();
    await expectChannel(page, 'LinkedIn');
    await page.goBack();
    await expect(page.getByRole('heading', { level: 1, name: 'Audience' })).toBeVisible();
    await expectX(page, true);
    await expect(place(page, 'Audience')).toHaveAttribute('aria-current', 'page');
    await page.goForward();
    await expectChannel(page, 'LinkedIn');
    await expect(place(page, /^LinkedIn/)).toHaveAttribute('aria-current', 'page');
  });

  test('S676-19 keyboard alone: Enter and Space fold My Channels in place; Tab reaches X, Enter opens it, Space closes it', async ({
    page,
  }) => {
    await existingAccount(page, 'channels-keyboard');
    await page.goto('/brand');
    await expectRoadmap(page);
    const channels = await hydrated(fold(page, 'My Channels'));
    await tabTo(page, channels);
    await expect(channels).toHaveAttribute('aria-expanded', 'false');
    // Enter and Space each open or close My Channels, the focus staying on its heading and the page as it was.
    for (const [key, open] of [
      ['Enter', true],
      ['Enter', false],
      ['Space', true],
    ] as const) {
      await page.keyboard.press(key);
      await expect(channels, key).toHaveAttribute('aria-expanded', String(open));
      await expect(channels, key).toBeFocused();
    }
    await expect(page).toHaveURL(/\/brand$/);
    await expect(place(page, 'Roadmap')).toHaveAttribute('aria-current', 'page');
    await page.keyboard.press('Tab');
    await expect(report(page)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(xButton(page)).toBeFocused();
    await expect(xButton(page)).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Enter');
    await expectX(page, true);
    await page.keyboard.press('Tab');
    await expect(place(page, 'Overview')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(xButton(page)).toBeFocused();
    await page.keyboard.press('Space');
    await expectX(page, false);
    // Closed, Tab goes past X's places to LinkedIn, and Enter opens it.
    await page.keyboard.press('Tab');
    await expect(place(page, /^LinkedIn/)).toBeFocused();
    await page.keyboard.press('Enter');
    await expectChannel(page, 'LinkedIn');
  });

  test('S676-20 no serious violation with My Channels and X closed and open, and on the channels’ pages, in light and dark', async ({
    page,
  }) => {
    // Many axe scans in a row (light and dark, several pages): each takes about 5 s in Edge on CI's runners, so this
    // ran at the 60 s limit and timed out now and then (#706).
    test.slow();
    await existingAccount(page, 'channels-a11y');
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      // My Channels and X closed, as the tab starts, on the roadmap and on Audience; then open, on each page.
      for (const path of ['/brand', '/dashboard/audience']) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 }), path).toBeVisible();
        await expect(fold(page, 'My Channels'), path).toHaveAttribute('aria-expanded', 'false');
        await expectNoSeriousA11yViolations(page);
      }
      await openX(page);
      for (const path of ['/dashboard/audience', '/dashboard/reports', '/brand/channels/linkedin']) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 }), path).toBeVisible();
        await expectX(page, true);
        await expectNoSeriousA11yViolations(page);
      }
      // Closed again, as the person would, for the next colour scheme.
      await closeFold(sidebar(page), 'X');
      await closeFold(sidebar(page), 'My Channels');
    }
  });

  test('S676-21 the menu lasts across a reload, but not into a second tab or past signing out and in', async ({
    page,
    context,
  }) => {
    const { email } = await existingAccount(page, 'channels-persist');
    await page.goto('/dashboard/watch');
    await openX(page);
    await expectX(page, true);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Watch' })).toBeVisible();
    await expectX(page, true);
    await expect(place(page, 'Watch')).toHaveAttribute('aria-current', 'page');
    // A second tab keeps its own folds: it starts from the defaults, My Channels closed even on the report it holds.
    const second = await context.newPage();
    await second.goto('/dashboard/reports');
    await expect(second.getByRole('heading', { level: 1, name: 'Report', exact: true })).toBeVisible();
    await hydrated(fold(second, 'My Channels'));
    await expectFoldDefaults(second);
    await expect(headings(second)).toHaveText(['My brand', 'My Channels', 'Account']);
    await second.close();
    // Signing out and in again, in the same tab too, starts from the defaults (#694).
    await signOut(page);
    await signIn(page, email, PASSWORD);
    await expectRoadmap(page);
    await hydrated(fold(page, 'My Channels'));
    await expectFoldDefaults(page);
  });

  test('S676-25 after sign-in, My brand is open and My Channels and X closed, even on X’s Overview; opened, they stay open on the next page and after a reload, and a new tab starts closed again', async ({
    page,
    context,
  }) => {
    // The sign-in lands home, and the dashboard's Overview, one of X's places, opens.
    await existingAccount(page, 'channels-folds');
    await expectDashboard(page);
    await hydrated(fold(page, 'My Channels'));
    await expectFoldDefaults(page);
    // Opened on the page, My Channels then X show Overview marked current, and the page stays as it was.
    await fold(page, 'My Channels').click();
    await expect(fold(page, 'My Channels')).toHaveAttribute('aria-expanded', 'true');
    await xButton(page).click();
    await expectX(page, true);
    await expect(place(page, 'Overview')).toHaveAttribute('aria-current', 'page');
    await expect(page).toHaveURL(/\/dashboard$/);
    // My brand folds the same way.
    await fold(page, 'My brand').click();
    await expect(fold(page, 'My brand')).toHaveAttribute('aria-expanded', 'false');
    await expect(place(page, 'My Brand Book')).toHaveCount(0);
    // The choice holds on the next page, followed from the menu, on a brand page opened at its address, and after a
    // reload.
    await place(page, 'Audience').click();
    await expect(page).toHaveURL(/\/dashboard\/audience$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Audience' })).toBeVisible();
    await expectX(page, true);
    await expect(fold(page, 'My brand')).toHaveAttribute('aria-expanded', 'false');
    for (const reload of [false, true]) {
      if (reload) await page.reload();
      else await page.goto('/brand');
      await expectRoadmap(page);
      await expect(fold(page, 'My brand')).toHaveAttribute('aria-expanded', 'false');
      await expectX(page, true);
    }
    // A new tab starts from the defaults, on Overview too, and leaves the first tab's choice alone.
    const second = await context.newPage();
    await second.goto('/dashboard');
    await expectDashboard(second);
    await hydrated(fold(second, 'My Channels'));
    await expectFoldDefaults(second);
    await second.close();
    await page.goto('/dashboard');
    await expectDashboard(page);
    await expectX(page, true);
    await expect(fold(page, 'My brand')).toHaveAttribute('aria-expanded', 'false');
  });

  test.describe('on a 390 px phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('S676-22 More holds My Channels: X shows its places without closing More, and Escape closes it', async ({
      page,
    }) => {
      await existingAccount(page, 'channels-phone-more');
      await page.goto('/brand');
      await expectRoadmap(page);
      const more = await hydrated(phoneBar(page).getByRole('button', { name: 'More' }));
      await more.tap();
      const menu = page.getByRole('menu');
      for (const group of ['My brand', 'My Channels', 'Account']) await expect(menu).toContainText(group);
      await expect(menu).not.toContainText('Tools for X');
      const x = page.getByRole('menuitem', { name: 'X', exact: true });
      await expect(x).toHaveAttribute('aria-expanded', 'false');
      await expect(page.getByRole('menuitem', { name: 'Audience' })).toHaveCount(0);
      await expect(page.getByRole('menuitem', { name: /^LinkedIn/ })).toHaveAttribute(
        'href',
        '/brand/channels/linkedin',
      );
      await x.tap();
      await expect(menu).toBeVisible();
      await expect(x).toHaveAttribute('aria-expanded', 'true');
      await expect(page.getByRole('menuitem', { name: 'Audience' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
      await expect(more).toBeFocused();
      await expectRoadmap(page);
    });

    test('S676-23 keyboard alone on a phone: More, the arrow keys to X, Enter shows its places, Enter on Audience', async ({
      page,
    }) => {
      await existingAccount(page, 'channels-phone-keyboard');
      await page.goto('/brand/channels/instagram');
      await expectChannel(page, 'Instagram');
      const more = await hydrated(phoneBar(page).getByRole('button', { name: 'More' }));
      await tabTo(page, more, 90);
      await page.keyboard.press('Enter');
      await expect(page.getByRole('menuitem', { name: /^Instagram/ })).toHaveAttribute('aria-current', 'page');
      const x = page.getByRole('menuitem', { name: 'X', exact: true });
      for (let i = 0; i < 10 && !(await x.evaluate((el) => el === document.activeElement)); i++)
        await page.keyboard.press('ArrowDown');
      await expect(x).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(x).toHaveAttribute('aria-expanded', 'true');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await expect(page.getByRole('menuitem', { name: 'Audience' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/dashboard\/audience$/);
      await expect(page.getByRole('heading', { level: 1, name: 'Audience' })).toBeVisible();
      await (await hydrated(phoneBar(page).getByRole('button', { name: 'More' }))).click();
      await expect(page.getByRole('menuitem', { name: 'X', exact: true })).toHaveAttribute('aria-expanded', 'true');
      await expect(page.getByRole('menuitem', { name: 'Audience' })).toHaveAttribute('aria-current', 'page');
      await expectNoSeriousA11yViolations(page);
    });

    test('S676-24 More and the channels’ pages fit a phone, with 44 px targets and nothing scrolling sideways', async ({
      page,
    }) => {
      await existingAccount(page, 'channels-phone');
      for (const width of [390, 360]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto('/dashboard/audience');
        await expect(page.getByRole('heading', { level: 1, name: 'Audience' })).toBeVisible();
        await (await hydrated(phoneBar(page).getByRole('button', { name: 'More' }))).tap();
        // X shares the sidebar's fold: closed until opened, then open for the rest of the tab.
        const x = page.getByRole('menuitem', { name: 'X', exact: true });
        if (width === 390) {
          await expect(x).toHaveAttribute('aria-expanded', 'false');
          await x.tap();
        }
        await expect(x).toHaveAttribute('aria-expanded', 'true');
        await expect(page.getByRole('menuitem', { name: 'Audience' })).toBeVisible();
        await expectTouchTargets(page.getByRole('menuitem'));
        await page.keyboard.press('Escape');
        for (const path of ['/brand/channels/linkedin', '/brand/channels/instagram', '/dashboard/reports']) {
          await page.goto(path);
          await expect(page.getByRole('heading', { level: 1 }), `${path} at ${String(width)}`).toBeVisible();
          if (path.startsWith('/brand'))
            await expectTouchTargets(page.getByRole('region', { name: 'Until then' }).getByRole('link'));
          expect(await overflow(page), `${path} at ${String(width)}`).toBeLessThanOrEqual(0);
        }
      }
    });
  });
});
