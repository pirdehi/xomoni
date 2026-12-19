import type { Locator, Page } from '@playwright/test';
import { SECTIONS } from '../src/modules/dashboard/domain/sections';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { brandBookOff, brandEventsOf, brandStageOf, existingAccount } from './support/brand';
import { analysedPerson } from './support/brand-book';
import { freshAccount, midwayPerson } from './support/brand-roadmap';
import { giveV2Consent } from './support/brand-v2';
import { openFold } from './support/channels';
import { PASSWORD, expectBrandStart, expectRoadmap, passwordInput, signIn, signOut, submit } from './support/flows';
import { hydrated } from './support/hydration';
import { expect, test } from './support/test';

// My brand's menu (#630, docs/scenarios/630-my-brand-menu.md), against the local stack: the journey (the brand coach
// left the menu for Xomoni's round button, #748), then My brand in the founder's order (Brand Book, Discovery, Analysis, Calendar, Content and Cloud
// ; Calendar and Content Coming, each with an honest page that holds nothing; Cloud open since #698), then My
// Channels (#676) and Account. My brand and My
// Channels fold under their headings, My brand open and My Channels closed until the person changes them, for the tab
// (founder, 2026-12-13). Mobile first: the phone's bar and More, and My brand's tabs. The current page is marked, every
// link answers its page, and the keyboard and a screen reader reach it all. playwright.config.ts turns the brand book
// and the five tests (BRAND_TESTS_V2=on) on. Where a test opens Discovery for the five tests themselves, the person
// agreed to them already (#622), whose consent form stands in their place otherwise: that form is
// brand-tests-v2-consent.spec.ts's subject.

/** The dashboard's sidebar (exact: the phone's bar is "Dashboard, on a phone"). */
const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Dashboard', exact: true });

/** The phone's bottom bar. */
const phoneBar = (page: Page) => page.getByRole('navigation', { name: 'Dashboard, on a phone' });

/** My brand's places as tabs above a brand page, on a phone. */
const tabs = (page: Page) => page.getByRole('navigation', { name: 'My brand' });

/** A link of the sidebar by its exact words. */
const place = (page: Page, name: string | RegExp) =>
  sidebar(page).getByRole('link', { name, exact: typeof name === 'string' });

/** The brand's links of the sidebar, as their text reads (a Coming place's badge follows its name). */
const BRAND_LINKS = ['Journey', 'Brand Book', 'Discovery', 'Analysis', 'CalendarComing', 'ContentComing', 'Cloud'];

/**
 * The sidebar's links as a tab starts, on any page: the brand's, then Account's, My Channels closed under its heading
 * (#676, founder 2026-12-13).
 */
const SIDEBAR_LINKS = [...BRAND_LINKS, 'Browsers', 'Settings', 'Your account'];

/** X's disclosure in My Channels (#676), found only while My Channels is open. */
const xButton = (page: Page) => sidebar(page).getByRole('button', { name: 'X', exact: true });

/** A group's heading that folds it: My brand or My Channels. */
const fold = (page: Page, name: 'My brand' | 'My Channels') => sidebar(page).getByRole('button', { name, exact: true });

/** The sidebar's group headings in order: the two folds' buttons, then Account's. */
const headings = (page: Page) => sidebar(page).locator(':scope > div > :first-child');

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

/** Expects a coming place's page: its title, Coming, that it holds nothing yet, and what it will hold. */
async function expectComing(page: Page, title: 'Calendar' | 'Content'): Promise<void> {
  await expect(page).toHaveURL(title === 'Calendar' ? /\/brand\/calendar(\?.*)?$/ : /\/brand\/content(\?.*)?$/);
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  const main = page.getByRole('main');
  await expect(main.getByText('Coming', { exact: true }).last()).toBeVisible();
  await expect(main.getByText('It isn’t open yet, so there is nothing here today.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'What it will hold' }).getByRole('listitem')).toHaveCount(3);
}

test.describe('My brand menu (#630)', { tag: ['@task-630'] }, () => {
  test('S630-01 the sidebar opens with Journey, then My brand in the founder’s order', async ({ page }) => {
    await existingAccount(page, 'menu-order');
    await page.goto('/brand');
    await expectRoadmap(page);
    await expect(headings(page)).toHaveText(['My brand', 'My Channels', 'Account']);
    await expect(fold(page, 'My brand')).toHaveAttribute('aria-expanded', 'true');
    await expect(fold(page, 'My Channels')).toHaveAttribute('aria-expanded', 'false');
    await expect(sidebar(page).getByRole('link')).toHaveText(SIDEBAR_LINKS);
    const group = fold(page, 'My brand').locator('xpath=following-sibling::ul[1]');
    await expect(group.getByRole('link')).toHaveText(BRAND_LINKS.slice(1));
    await expect(place(page, 'Brand coach')).toHaveCount(0);
    await expect(sidebar(page).getByText('Coming', { exact: true })).toHaveCount(2);
    await expect(place(page, /^Calendar/)).toHaveAttribute('href', '/brand/calendar');
    await expect(place(page, /^Content\s*Coming/)).toHaveAttribute('href', '/brand/content');
    await expect(place(page, /^Cloud/)).toHaveAttribute('href', '/brand/cloud');
  });

  test('S630-02 each place opens its page and is the one marked current', async ({ page }) => {
    const { id } = await analysedPerson(page, 'menu-places');
    await giveV2Consent(id, 'tests');
    await page.goto('/dashboard');
    const places: [string, RegExp, string][] = [
      ['Journey', /\/brand$/, 'Your journey'],
      ['Brand Book', /\/brand\/book$/, 'Your brand book'],
      ['Discovery', /\/brand\/tests\/v2$/, 'Your five brand tests'],
      ['Analysis', /\/brand\/analyses$/, 'Your analyses'],
    ];
    for (const [name, url, heading] of places) {
      await place(page, name).click();
      await expect(page, name).toHaveURL(url);
      await expect(page.getByRole('heading', { level: 1, name: heading }), name).toBeVisible();
      await expect(place(page, name), name).toHaveAttribute('aria-current', 'page');
      await expect(sidebar(page).locator('[aria-current]'), name).toHaveCount(1);
    }
  });

  test('S630-03 Calendar says what it will hold, that it holds nothing yet, and what there is today', async ({
    page,
  }) => {
    await midwayPerson(page, 'menu-calendar');
    await expectRoadmap(page);
    await place(page, /^Calendar/).click();
    await expectComing(page, 'Calendar');
    await expect(page.getByRole('region', { name: 'What it will hold' })).toContainText(
      'Nothing posted without your approval',
    );
    await expect(place(page, /^Calendar/)).toHaveAttribute('aria-current', 'page');
    // The coach's page made way for Xomoni (#748): Ask Xomoni opens its window over Calendar, which stays current.
    await page.getByRole('region', { name: 'Until then' }).getByRole('button', { name: 'Ask Xomoni' }).click();
    await expect(page.getByRole('dialog', { name: 'Xomoni' })).toBeVisible();
    await expect(page).toHaveURL(/\/brand\/calendar$/);
    await expect(place(page, /^Calendar/)).toHaveAttribute('aria-current', 'page');
  });

  test('S630-04 Content says what it will hold, and leads to X’s Content in My Channels, a place of its own', async ({
    page,
  }) => {
    await existingAccount(page, 'menu-content');
    await place(page, /^Content\s*Coming/).click();
    await expectComing(page, 'Content');
    await expect(page.getByRole('region', { name: 'What it will hold' })).toContainText('Your drafts');
    await expect(page.getByRole('region', { name: 'What it will hold' })).toContainText('The posts you published');
    await page
      .getByRole('region', { name: 'Until then' })
      .getByRole('link', { name: 'See your posts on X in My Channels' })
      .click();
    await expect(page).toHaveURL(/\/dashboard\/content$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Content', exact: true })).toBeVisible();
    // My Channels and X are as the person left them, closed; opened, X shows Content marked current.
    await expect(fold(page, 'My Channels')).toHaveAttribute('aria-expanded', 'false');
    await openFold(sidebar(page), 'My Channels');
    await expect(xButton(page)).toHaveAttribute('aria-expanded', 'false');
    await openFold(sidebar(page), 'X');
    await expect(place(page, 'Content')).toHaveAttribute('aria-current', 'page');
    await expect(place(page, /^Content\s*Coming/)).not.toHaveAttribute('aria-current');
  });

  test('S630-05 a test’s result sits under Analysis, where every result is', async ({ page }) => {
    const { done } = await midwayPerson(page, 'menu-result');
    await expectRoadmap(page);
    await page.goto('/brand/tests');
    await page
      .getByRole('link', { name: /^See results of / })
      .first()
      .click();
    await expect(page).toHaveURL(new RegExp(`/brand/tests/${done}/results$`));
    await expect(page.getByRole('heading', { level: 1, name: /: your results$/ })).toBeVisible();
    await expect(place(page, 'Analysis')).toHaveAttribute('aria-current', 'true');
    await expect(place(page, 'Discovery')).not.toHaveAttribute('aria-current');
    await expect(sidebar(page).locator('[aria-current="page"]')).toHaveCount(0);
  });

  test('S630-24 other people’s view sits under Discovery, reached from the five tests', async ({ page }) => {
    const { id } = await midwayPerson(page, 'menu-raters');
    await giveV2Consent(id, 'tests');
    await expectRoadmap(page);
    await place(page, 'Discovery').click();
    await expect(page).toHaveURL(/\/brand\/tests\/v2$/);
    await expect(place(page, 'Discovery')).toHaveAttribute('aria-current', 'page');
    const raters = page.getByRole('region', { name: 'Other people’s view' });
    await (await hydrated(raters.getByRole('link', { name: 'Invite people to share their view' }))).click();
    await expect(page).toHaveURL(/\/brand\/raters$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Other people’s view' })).toBeVisible();
    await expect(place(page, 'Discovery')).toHaveAttribute('aria-current', 'true');
    await expect(sidebar(page).locator('[aria-current="page"]')).toHaveCount(0);
  });

  test('S630-06 an address under a coming place that names nothing is not found, and a date in it shows none', async ({
    page,
  }) => {
    await existingAccount(page, 'menu-nothing');
    for (const path of ['/brand/calendar/next-week', '/brand/content/drafts/1']) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(notFoundText(page), path).toBeVisible();
    }
    await page.goto('/brand/calendar?date=2026-12-24&view=week');
    await expectComing(page, 'Calendar');
    await expect(page.getByRole('main')).not.toContainText('24');
    await expect(page.getByRole('main').locator('time')).toHaveCount(0);
  });

  test('S630-07 the four tests’ old address, while the five are on, sits under Discovery, which leads to the five', async ({
    page,
  }) => {
    await midwayPerson(page, 'menu-four');
    await expectRoadmap(page);
    await page.goto('/brand/tests');
    await expect(page.getByRole('heading', { level: 1, name: 'Your brand tests' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'See your five tests' })).toHaveAttribute('href', '/brand/tests/v2');
    await expect(place(page, 'Discovery')).toHaveAttribute('aria-current', 'true');
    await expect(place(page, 'Discovery')).toHaveAttribute('href', '/brand/tests/v2');
    await expect(sidebar(page).locator('[aria-current="page"]')).toHaveCount(0);
  });

  test('S630-08 every link of the menus answers its page, never a 404', async ({ page }) => {
    await midwayPerson(page, 'menu-links');
    await expectRoadmap(page);
    const hrefs = new Set<string>();
    const collect = async (links: Locator) => {
      for (const href of await links.evaluateAll((all) => all.map((link) => link.getAttribute('href') ?? '')))
        hrefs.add(href);
    };
    await page.goto('/brand');
    // My Channels and X opened first, so every link of the sidebar, and X's places in More, are there.
    await openFold(sidebar(page), 'My Channels');
    await openFold(sidebar(page), 'X');
    await collect(sidebar(page).getByRole('link'));
    await page.setViewportSize({ width: 390, height: 844 });
    await collect(phoneBar(page).getByRole('link'));
    await collect(tabs(page).getByRole('link'));
    await phoneBar(page).getByRole('button', { name: 'More' }).click();
    await collect(page.getByRole('menuitem'));
    await page.keyboard.press('Escape');
    for (const href of [
      '/brand/calendar',
      '/brand/content',
      '/brand/cloud',
      '/brand/tests/v2',
      '/brand/analyses',
      '/dashboard/reports',
      '/dashboard/audience',
      '/brand/channels/linkedin',
    ])
      expect([...hrefs], href).toContain(href);
    for (const href of hrefs) {
      const response = await page.request.get(href);
      expect(response.status(), href).toBe(200);
    }
  });

  test('S630-09 when the session ends, Calendar goes to sign in and back to Calendar', async ({ page, context }) => {
    const { email } = await midwayPerson(page, 'menu-ended');
    await expectRoadmap(page);
    await hydrated(place(page, /^Calendar/));
    await context.clearCookies();
    await place(page, /^Calendar/).click();
    await expect(page).toHaveURL(/\/login\?next=%2Fbrand%2Fcalendar$/);
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Sign in');
    await expectComing(page, 'Calendar');
  });

  test.describe('with the site’s scripts failing', () => {
    test('S630-10 the menu the server sent still opens Content', async ({ page }) => {
      await existingAccount(page, 'menu-no-scripts');
      await page.route('**/_next/static/chunks/**', (route) => route.abort());
      await page.goto('/brand/calendar');
      await expect(page.getByRole('heading', { level: 1, name: 'Calendar' })).toBeVisible();
      await place(page, /^Content\s*Coming/).click();
      await expect(page).toHaveURL(/\/brand\/content$/);
      await expect(page.getByRole('heading', { level: 1, name: 'Content' })).toBeVisible();
      await expect(place(page, /^Content\s*Coming/)).toHaveAttribute('aria-current', 'page');
    });
  });

  test('S630-11 when the quick page loads fail on the network, Calendar still opens, loaded whole', async ({
    page,
  }) => {
    await existingAccount(page, 'menu-rsc');
    await hydrated(place(page, /^Calendar/));
    // Next.js asks for a page's contents alone (an `RSC` request) to move between pages; refuse them all.
    await page.route('**/*', (route) =>
      route.request().headers().rsc === '1' ? route.abort('internetdisconnected') : route.continue(),
    );
    await place(page, /^Calendar/).click();
    await expectComing(page, 'Calendar');
    await expect(place(page, /^Calendar/)).toHaveAttribute('aria-current', 'page');
  });

  test('S630-12 a visitor is sent to sign in first, and back to the coming page they asked for', async ({ page }) => {
    const { email } = await freshAccount('menu-visitor');
    for (const [path, next] of [
      ['/brand/calendar', '%2Fbrand%2Fcalendar'],
      ['/brand/content', '%2Fbrand%2Fcontent'],
    ] as const) {
      await page.goto(path);
      await expect(page, path).toHaveURL(new RegExp(`/login\\?next=${next}$`));
      await expect(page.getByRole('heading', { level: 1, name: /^(Calendar|Content)$/ })).toHaveCount(0);
    }
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Sign in');
    await expectComing(page, 'Content');
  });

  test('S630-13 with the brand book off for the person, none of My brand shows, and its pages are not found', async ({
    page,
    context,
  }) => {
    await brandBookOff(context);
    await existingAccount(page, 'menu-off');
    await expect(sidebar(page).getByText('My brand', { exact: true })).toHaveCount(0);
    for (const name of ['Journey', /^Calendar/, /^Content\s*Coming/, 'Discovery'])
      await expect(place(page, name)).toHaveCount(0);
    await expect(sidebar(page).getByText('My Channels', { exact: true })).toHaveCount(0);
    await expect(sidebar(page).getByRole('link')).toHaveCount(SECTIONS.length);
    for (const path of ['/brand/calendar', '/brand/content']) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(page.getByRole('heading', { level: 1, name: /^(Calendar|Content)$/ })).toHaveCount(0);
    }
  });

  test('S630-14 opening the coming pages records nothing for an account that never started', async ({ page }) => {
    const { email, id } = await freshAccount('menu-nothing-kept');
    await signIn(page, email, PASSWORD);
    await expectRoadmap(page);
    await page.goto('/brand/calendar');
    await expectComing(page, 'Calendar');
    await page.goto('/brand/content');
    await expectComing(page, 'Content');
    expect(await brandStageOf(id)).toBeNull();
    expect(await brandEventsOf(id)).toEqual([]);
  });

  test('S630-15 an account that never started sees every place; the coming ones ask for nothing, Discovery for consent', async ({
    page,
  }) => {
    const { email } = await freshAccount('menu-new');
    await signIn(page, email, PASSWORD);
    await expectRoadmap(page);
    await expect(
      sidebar(page)
        .getByRole('link')
        .filter({ hasNotText: /^Your account$/ }),
    ).toHaveText(SIDEBAR_LINKS.filter((link) => link !== 'Your account'));
    await place(page, /^Calendar/).click();
    await expectComing(page, 'Calendar');
    await place(page, /^Content\s*Coming/).click();
    await expectComing(page, 'Content');
    await place(page, 'Discovery').click();
    await expectBrandStart(page);
  });

  test('S630-16 a coming page holds nothing made up: no post, date, number, field or button', async ({ page }) => {
    await existingAccount(page, 'menu-empty');
    // Calendar's Ask Xomoni is a button that opens Xomoni's window where the person is (#746); Content's two ways are links.
    for (const [path, ways] of [
      ['/brand/calendar', ['Ask Xomoni']],
      ['/brand/content', []],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 }), path).toBeVisible();
      const main = page.getByRole('main');
      // The only digits are the brand book's 90-day plan, a section's name.
      expect((await main.innerText()).replace('90-day', ''), path).not.toMatch(/\d/);
      // The sidebar sits in the page's <main>: its only buttons are the headings that fold My brand and My Channels,
      // X's disclosure out of sight in My Channels, closed (#676), and the ways to today that are buttons.
      await expect(main.getByRole('button'), `${path} button`).toHaveText(['My brand', 'My Channels', ...ways]);
      for (const role of ['textbox', 'combobox', 'checkbox', 'table', 'article'] as const)
        await expect(main.getByRole(role), `${path} ${role}`).toHaveCount(0);
      await expect(main.locator('time'), path).toHaveCount(0);
      // The only lists in the page's column: what it will hold.
      await expect(main.getByRole('region', { name: 'What it will hold' }).getByRole('listitem')).toHaveCount(3);
      const until = main.getByRole('region', { name: 'Until then' });
      await expect(until.getByRole('link')).toHaveCount(2 - ways.length);
      await expect(until.getByRole('button')).toHaveText([...ways]);
    }
  });

  test('S630-18 back and forward after a menu link: each page marked current again', async ({ page }) => {
    await midwayPerson(page, 'menu-back');
    await expectRoadmap(page);
    await place(page, /^Calendar/).click();
    await expectComing(page, 'Calendar');
    await page.goBack();
    await expectRoadmap(page);
    await expect(place(page, 'Journey')).toHaveAttribute('aria-current', 'page');
    await expect(place(page, /^Calendar/)).not.toHaveAttribute('aria-current');
    await page.goForward();
    await expectComing(page, 'Calendar');
    await expect(place(page, /^Calendar/)).toHaveAttribute('aria-current', 'page');
  });

  test('S630-19 keyboard alone: the brand’s places in order, Enter opens one, and no serious violation', async ({
    page,
  }) => {
    await existingAccount(page, 'menu-keyboard');
    await hydrated(place(page, 'Journey'));
    await tabTo(page, place(page, 'Journey'));
    // My brand's heading, which folds the group, sits between the journey and its six places.
    const order = [...BRAND_LINKS.slice(0, 1), 'My brand', ...BRAND_LINKS.slice(1)];
    const reached = [await page.evaluate(() => document.activeElement?.textContent ?? '')];
    for (let i = 1; i < order.length; i++) {
      await page.keyboard.press('Tab');
      reached.push(await page.evaluate(() => document.activeElement?.textContent ?? ''));
    }
    expect(reached).toEqual(order);
    await expect(place(page, /^Cloud/)).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(place(page, /^Content\s*Coming/)).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(place(page, /^Calendar/)).toBeFocused();
    await page.keyboard.press('Enter');
    await expectComing(page, 'Calendar');
    await expect(place(page, /^Calendar/)).toHaveAttribute('aria-current', 'page');
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      for (const path of ['/brand/calendar', '/brand/content', '/brand/cloud']) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 }), path).toBeVisible();
        await expectNoSeriousA11yViolations(page);
      }
    }
  });

  test('S630-22 on a computer, the sidebar shows and the phone’s bar and tabs stay hidden, page after page', async ({
    page,
  }) => {
    await midwayPerson(page, 'menu-wide');
    await expectRoadmap(page);
    const expectWide = async (what: string) => {
      await expect(sidebar(page), what).toBeVisible();
      await expect(phoneBar(page), what).toBeHidden();
      await expect(tabs(page), what).toBeHidden();
    };
    await expectWide('roadmap');
    for (const [name, heading] of [
      [/^Calendar/, 'Calendar'],
      [/^Content\s*Coming/, 'Content'],
      ['Audience', 'Audience'],
      ['Journey', 'Your journey'],
    ] as const) {
      // Audience is one of X's places, under X in My Channels, both closed until the person opens them (#676).
      if (name === 'Audience') {
        await openFold(sidebar(page), 'My Channels');
        await openFold(sidebar(page), 'X');
      }
      await place(page, name).click();
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await expectWide(heading);
    }
  });

  test('S630-23 the menu lasts across a reload, a second tab, and signing out and in', async ({ page, context }) => {
    const { email } = await existingAccount(page, 'menu-persist');
    await place(page, /^Content\s*Coming/).click();
    await expectComing(page, 'Content');
    await page.reload();
    await expectComing(page, 'Content');
    await expect(place(page, /^Content\s*Coming/)).toHaveAttribute('aria-current', 'page');
    const second = await context.newPage();
    await second.goto('/dashboard');
    await expect(sidebar(second).getByRole('link').first()).toHaveText('Journey');
    // A new tab starts from the folds' defaults, even on the dashboard's Overview, one of X's places (#676): My brand
    // open, My Channels closed.
    await hydrated(fold(second, 'My Channels'));
    await expect(fold(second, 'My brand')).toHaveAttribute('aria-expanded', 'true');
    await expect(fold(second, 'My Channels')).toHaveAttribute('aria-expanded', 'false');
    await expect(sidebar(second).getByRole('link')).toHaveText(SIDEBAR_LINKS);
    await second.close();
    await signOut(page);
    await signIn(page, email, PASSWORD);
    await expectRoadmap(page);
    await expect(place(page, 'Journey')).toHaveAttribute('aria-current', 'page');
    await expect(sidebar(page).getByRole('link').first()).toHaveText('Journey');
  });

  test.describe('on a 390 px phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('S630-17 More closes on Escape, the focus back on it, the page and its marked place unchanged', async ({
      page,
    }) => {
      await existingAccount(page, 'menu-escape');
      await page.goto('/brand/calendar');
      await expectComing(page, 'Calendar');
      const more = await hydrated(phoneBar(page).getByRole('button', { name: 'More' }));
      await more.click();
      await expect(page.getByRole('menu')).toBeVisible();
      await expect(page.getByRole('menuitem', { name: /^Calendar/ })).toHaveAttribute('aria-current', 'page');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toBeHidden();
      await expect(more).toBeFocused();
      await expect(page).toHaveURL(/\/brand\/calendar$/);
      await expect(tabs(page).getByRole('link', { name: /^Calendar/ })).toHaveAttribute('aria-current', 'page');
    });

    test('S630-20 keyboard alone on a phone: More, the arrow keys, Enter on Content, with no serious violation', async ({
      page,
    }) => {
      await existingAccount(page, 'menu-phone-keyboard');
      await page.goto('/brand');
      await expectRoadmap(page);
      const more = await hydrated(phoneBar(page).getByRole('button', { name: 'More' }));
      await tabTo(page, more, 90);
      await page.keyboard.press('Enter');
      await expect(page.getByRole('menuitem').first()).toBeFocused();
      await expect(page.getByRole('menuitem').first()).toHaveText(/^Calendar/);
      await page.keyboard.press('ArrowDown');
      await expect(page.getByRole('menuitem', { name: /^Content\s*Coming/ })).toBeFocused();
      await page.keyboard.press('Enter');
      await expectComing(page, 'Content');
      await expect(phoneBar(page)).toBeVisible();
      await expect(tabs(page).getByRole('link', { name: /^Content\s*Coming/ })).toHaveAttribute('aria-current', 'page');
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme });
        await page.goto('/brand/content');
        await expectComing(page, 'Content');
        await (await hydrated(phoneBar(page).getByRole('button', { name: 'More' }))).click();
        await expect(page.getByRole('menu')).toBeVisible();
        await expectNoSeriousA11yViolations(page);
        await page.keyboard.press('Escape');
      }
    });

    test('S630-21 the bar, More and the tabs fit a phone, with 44 px targets and nothing scrolling sideways', async ({
      page,
    }) => {
      await existingAccount(page, 'menu-phone');
      for (const width of [390, 360]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto('/brand');
        await expectRoadmap(page);
        await expect(phoneBar(page).getByRole('link')).toHaveText(['Journey', 'Brand Book', 'Discovery', 'Analysis']);
        await expect(phoneBar(page).getByRole('link', { name: 'Journey' })).toHaveAttribute('aria-current', 'page');
        // The journey has no tabs: its map comes first (#736). Every other page of My brand has them.
        await expect(tabs(page)).toHaveCount(0);
        await page.goto('/brand/calendar');
        await expect(tabs(page).getByRole('listitem')).toHaveText([
          'Brand Book',
          'Discovery',
          'Analysis',
          'CalendarComing',
          'ContentComing',
          'Cloud',
        ]);
        await expectTouchTargets(phoneBar(page).locator('a, button'));
        await expectTouchTargets(tabs(page).getByRole('link'));
        await (await hydrated(phoneBar(page).getByRole('button', { name: 'More' }))).tap();
        await expectTouchTargets(page.getByRole('menuitem'));
        await page.keyboard.press('Escape');
        for (const path of ['/brand', '/brand/calendar', '/brand/content', '/brand/cloud', '/dashboard']) {
          await page.goto(path);
          await expect(page.getByRole('heading', { level: 1 }), `${path} at ${String(width)}`).toBeVisible();
          if (path === '/brand/calendar' || path === '/brand/content')
            await expectTouchTargets(page.getByRole('region', { name: 'Until then' }).locator('a, button'));
          if (path === '/brand/cloud') await expectTouchTargets(page.getByRole('button', { name: 'Connect Telegram' }));
          expect(await overflow(page), `${path} at ${String(width)}`).toBeLessThanOrEqual(0);
        }
      }
    });
  });
});
