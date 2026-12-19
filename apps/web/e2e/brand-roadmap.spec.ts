import type { Locator, Page } from '@playwright/test';
import { SECTIONS } from '../src/modules/dashboard/domain/sections';
import { expectNoSeriousA11yViolations } from './support/a11y';
import {
  FIXTURE_TESTS,
  brandBookOff,
  brandEventsOf,
  brandStageOf,
  existingAccount,
  signUpAndConfirm,
  userIdOf,
} from './support/brand';
import { takeTest } from './support/brand-ai';
import { analysedPerson, bookPerson } from './support/brand-book';
import { agree, beginTest, freshAccount, midwayPerson, sessionsOf, setConsentVersion } from './support/brand-roadmap';
import { openFold } from './support/channels';
import {
  PASSWORD,
  expectBrandStart,
  expectDashboard,
  expectRoadmap,
  passwordInput,
  signIn,
  signOut,
  submit,
} from './support/flows';
import { hydrated } from './support/hydration';
import { expect, test } from './support/test';

// Your brand roadmap, the brand-first website (#565, docs/scenarios/565-brand-first-website.md), against the local
// stack: a sign-in that asks for no page lands home on the roadmap, for every account and at every stage; the roadmap
// shows each step with what it gives, how long it takes and its status, the tests and the three analyses as
// sub-steps, and one primary button; once the book is ready, the brand at a glance and what comes next. The menu is
// brand first (My brand, My Channels, Account), every old address still works, and a phone gets its bar and More with
// touch targets of 44 px (#630 named the places: Roadmap, Brand Book, Discovery, Analysis and More). While the
// brand book is off, the dashboard is as it was.
// playwright.config.ts turns the brand book and the five tests on (BRAND_TESTS_V2=on), so step 2 is the five tests
// (#635): the four first tests a person began are listed under it as their earlier tests, with their results and no
// Retake. The five tests' own sub-steps are in brand-five-tests-journey.spec.ts; with the five tests off, the four tests'
// sub-steps with Retake are proven by the unit tests (domain/roadmap.test.ts, ui/roadmap.test.tsx). A test turns the
// brand book off for its own browser with the tests' cookie.

/** The roadmap's steps, without their sub-steps. */
const steps = (page: Page) => page.getByRole('region', { name: 'Your journey, step by step' }).locator('ol > li');

/** One step of the roadmap by its title. */
const step = (page: Page, title: string) =>
  steps(page).filter({ has: page.getByRole('heading', { level: 3, name: new RegExp(`^\\d\\. ${title}`) }) });

/** Step 2's earlier tests: the four first tests a person began before the five (#635). */
const tests = (page: Page) =>
  step(page, 'Five tests').getByRole('list', { name: 'Your earlier tests' }).getByRole('listitem');

/** Step 2's five tests (#635). */
const fiveTests = (page: Page) =>
  step(page, 'Five tests').getByRole('list', { name: 'Your five tests' }).getByRole('listitem');

/** The dashboard's sidebar (exact: the phone's bar is "Dashboard, on a phone"). */
const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Dashboard', exact: true });

/** The phone's bottom bar. */
const phoneBar = (page: Page) => page.getByRole('navigation', { name: 'Dashboard, on a phone' });

/** The sign-in form's message (Next.js also renders a route announcer with role="alert"). */
const formAlert = (page: Page) => page.getByRole('main').getByRole('alert');

/** Presses Tab until `target` has the focus, at most `max` times; how many presses it took. */
async function tabTo(page: Page, target: Locator, max = 90): Promise<number> {
  for (let presses = 1; presses <= max; presses++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((element) => element === document.activeElement)) return presses;
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

/** How far the page scrolls sideways: 0 or less when it fits the screen. */
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

/** Expects every element `locator` finds to be at least 44 px tall, a touch target (a half pixel for rounding). */
async function expectTouchTargets(locator: Locator): Promise<void> {
  const heights = await locator.evaluateAll((elements) => elements.map((e) => e.getBoundingClientRect().height));
  expect(heights.length).toBeGreaterThan(0);
  for (const height of heights) expect(height).toBeGreaterThanOrEqual(43.5);
}

test.describe('Your brand roadmap, the brand-first website (#565)', { tag: ['@task-565'] }, () => {
  test('S565-01 a returning account signs in and lands home on its brand roadmap, one button for step 1', async ({
    page,
  }) => {
    const { email, id } = await freshAccount('returning');
    await signIn(page, email, PASSWORD);
    await expectRoadmap(page);
    const now = page.getByRole('region', { name: 'Start here' });
    await expect(now).toContainText('Step 1 of 7: Your goal and consent');
    await expect(now.getByRole('link', { name: 'Start your brand book' })).toHaveAttribute('href', '/brand/start');
    await expect(page.locator('main [data-appearance="primary"]')).toHaveCount(1);
    await expect(steps(page)).toHaveCount(8);
    await expect(steps(page).nth(0)).toHaveAttribute('aria-current', 'step');
    await expect(steps(page).nth(0)).toContainText('Now');
    await expect(steps(page).nth(0)).toContainText('About 2 minutes');
    await expect(steps(page).nth(1)).toContainText('2. Five tests');
    await expect(steps(page).nth(1)).toContainText('at the basic level');
    await expect(steps(page).nth(7)).toContainText('Coming next: content help on LinkedIn and X');
    await expect(steps(page).nth(7)).toContainText('Not open yet');
    // A password sign-in is no sign-up: nothing is recorded.
    expect(await brandEventsOf(id)).toEqual([]);
  });

  test('S565-02 a person midway through the four tests sees them as their earlier tests, with results and Continue', async ({
    page,
  }) => {
    const { done, open } = await midwayPerson(page, 'midway');
    await expectRoadmap(page);
    await expect(tests(page)).toHaveCount(2);
    await expect(tests(page).nth(0)).toContainText(/^ArchetypesDone on /);
    await expect(tests(page).nth(0).getByRole('link', { name: 'See results of Archetypes' })).toHaveAttribute(
      'href',
      `/brand/tests/${done}/results`,
    );
    await expect(step(page, 'Five tests').getByRole('button', { name: /^Retake/ })).toHaveCount(0);
    await expect(tests(page).nth(1)).toContainText(/In progress: 2 of \d+ answered/);
    await expect(tests(page).nth(1).getByRole('link', { name: 'Continue Personality (Big Five)' })).toHaveAttribute(
      'href',
      `/brand/tests/${open}`,
    );
    const now = page.getByRole('region', { name: 'Your next step' });
    await expect(now).toContainText('Step 2 of 7: Five tests');
    await now.getByRole('link', { name: 'Continue your tests' }).click();
    await expect(page).toHaveURL(/\/brand\/tests\/v2$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Before your five tests' })).toBeVisible();
  });

  test('S565-03 once the book is ready, home shows the brand at a glance and what comes next', async ({ page }) => {
    await bookPerson(page, 'roadmap-ready');
    await page.goto('/brand');
    await expectRoadmap(page);
    await expect(
      page.getByText('Your brand book is ready. Here is your brand at a glance, and what comes next.'),
    ).toBeVisible();
    // #566's card, first: the primary archetype from the archetype test, and the way to the book.
    const glance = page.getByRole('region', { name: 'Your brand at a glance' });
    await expect(glance).toContainText(/Primary archetypeThe Fixture (Owl|Fox|Elk)/);
    await expect(glance.getByRole('link', { name: 'Open your brand book' })).toHaveAttribute('href', '/brand/book');
    const next = page.getByRole('region', { name: 'What comes next' });
    expect(
      await glance.evaluate((card, after) => !!(card.compareDocumentPosition(after) & 4), await next.elementHandle()),
    ).toBe(true);
    await expect(next).toContainText('Content help on LinkedIn and X isn’t open yet.');
    // The brand coach's page made way for Xomoni (#748): Ask Xomoni opens its window over the page, and closes again.
    await next.getByRole('button', { name: 'Ask Xomoni' }).click();
    const xomoni = page.getByRole('dialog', { name: 'Xomoni' });
    await expect(xomoni).toBeVisible();
    await xomoni.getByRole('button', { name: 'Close Xomoni' }).click();
    await expect(xomoni).toHaveCount(0);
    await expect(page.getByText('7 of 7 steps done')).toBeVisible();
    await expect(
      step(page, 'Your goals and 90-day plan').getByRole('link', { name: 'See your 90-day plan' }),
    ).toHaveAttribute('href', '/brand/book#section-plan-90');
    await step(page, 'Your visual identity').getByRole('link', { name: 'See your visual identity' }).click();
    await expect(page).toHaveURL(/\/brand\/book#section-visual$/);
    await expect(page.locator('#section-visual')).toBeVisible();
  });

  test('S565-04 the menu is brand first: My brand, then My Channels, then Account, and every old address works', async ({
    page,
  }) => {
    await existingAccount(page, 'roadmap-menu');
    await page.goto('/brand');
    await expectRoadmap(page);
    // My brand and My Channels head their groups as buttons that fold them (founder, 2026-12-13); Account's is a
    // heading.
    await expect(sidebar(page).locator(':scope > div > :first-child')).toHaveText([
      'My brand',
      'My Channels',
      'Account',
    ]);
    const myChannels = sidebar(page).getByRole('button', { name: 'My Channels', exact: true });
    await expect(sidebar(page).getByRole('button', { name: 'My brand', exact: true })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(myChannels).toHaveAttribute('aria-expanded', 'false');
    // The journey, then My brand's six (#630; the brand coach left the menu for Xomoni, #748), My Channels closed (#676),
    // then Account.
    const brandLinks = ['Journey', 'Brand Book', 'Discovery', 'Analysis', 'CalendarComing', 'ContentComing', 'Cloud'];
    const accountLinks = ['Browsers', 'Settings', 'Your account'];
    await expect(sidebar(page).getByRole('link')).toHaveText([...brandLinks, ...accountLinks]);
    // Opened, My Channels holds Report, X (closed) and the two channels coming.
    await openFold(sidebar(page), 'My Channels');
    await expect(sidebar(page).getByRole('link')).toHaveText([
      ...brandLinks,
      'Report All channels',
      'LinkedInSoon',
      'InstagramSoon',
      ...accountLinks,
    ]);
    for (const section of SECTIONS) {
      const path = section.id === 'overview' ? '/dashboard' : `/dashboard/${section.id}`;
      expect((await page.request.get(path)).status(), path).toBe(200);
    }
    // Activity is one of X's places, under X (#676).
    await openFold(sidebar(page), 'X');
    await sidebar(page).getByRole('link', { name: 'Activity' }).click();
    await expect(page).toHaveURL(/\/dashboard\/activity$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Activity' })).toBeVisible();
    await expect(sidebar(page).getByRole('link', { name: 'Activity' })).toHaveAttribute('aria-current', 'page');
    await sidebar(page).getByRole('link', { name: 'Journey' }).click();
    await expectRoadmap(page);
    await expect(sidebar(page).getByRole('link', { name: 'Journey' })).toHaveAttribute('aria-current', 'page');
  });

  test('S565-05 with the three analyses made, each is a sub-step to read, and the next step makes the book', async ({
    page,
  }) => {
    await analysedPerson(page, 'roadmap-analysed');
    await page.goto('/brand');
    const analyses = step(page, 'Your analyses')
      .getByRole('list', { name: 'Your three analyses' })
      .getByRole('listitem');
    await expect(analyses).toHaveCount(3);
    for (const [index, name] of ['Archetype', 'Personality', 'Professional'].entries()) {
      await expect(analyses.nth(index)).toContainText(`${name} analysisMade`);
      await expect(analyses.nth(index).getByRole('link')).toHaveAttribute('href', /^\/brand\/analyses\/[0-9a-f-]{36}$/);
    }
    await expect(step(page, 'Your 20-section brand book')).toHaveAttribute('aria-current', 'step');
    for (const title of ['Your visual identity', 'Your goals and 90-day plan']) {
      await expect(step(page, title)).toContainText('Part of your brand book');
      await expect(step(page, title).getByRole('link')).toHaveCount(0);
    }
    await page
      .getByRole('region', { name: 'Your next step' })
      .getByRole('link', { name: 'Make your brand book' })
      .click();
    await expect(page).toHaveURL(/\/brand\/book$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Your brand book' })).toBeVisible();
  });

  test('S565-06 a sign-in whose next leaves the site lands home, on this site', async ({ page, baseURL }) => {
    const { email } = await freshAccount('offsite');
    await signIn(page, email, PASSWORD, `/login?next=${encodeURIComponent('https://evil.example/phish')}`);
    await expectRoadmap(page);
    expect(new URL(page.url()).origin).toBe(new URL(baseURL ?? '').origin);
  });

  test('S565-07 a page the sign-in asked for wins over home, such as one of the dashboard’s places', async ({
    page,
  }) => {
    const { email } = await freshAccount('asked');
    await signIn(page, email, PASSWORD, `/login?next=${encodeURIComponent('/dashboard/activity')}`);
    await expect(page).toHaveURL(/\/dashboard\/activity$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Activity' })).toBeVisible();
    await page.goto(`/auth/landing?next=${encodeURIComponent('/welcome')}`);
    await expect(page).toHaveURL(/\/welcome$/);
  });

  test('S565-08 a person whose consent changed is asked to agree again at step 1; their tests stay done, no retake', async ({
    page,
  }) => {
    const { email, id, client } = await freshAccount('consent');
    await agree(client);
    for (const key of ['archetypes', 'big-five', 'values', 'professional']) await takeTest(client, key);
    await setConsentVersion(id, 'brand-2020-01-01');
    await signIn(page, email, PASSWORD);
    await expectRoadmap(page);
    await expect(steps(page).nth(0)).toHaveAttribute('aria-current', 'step');
    const now = page.getByRole('region', { name: 'Your next step' });
    await expect(now.getByRole('link', { name: 'Review and agree again' })).toHaveAttribute('href', '/brand/start');
    await expect(tests(page)).toHaveCount(4);
    for (let index = 0; index < 4; index++) await expect(tests(page).nth(index)).toContainText('Done on');
    await expect(step(page, 'Five tests').getByRole('button', { name: /^Retake/ })).toHaveCount(0);
  });

  test('S565-09 an address under the roadmap or the dashboard that names no page is the site’s 404', async ({
    page,
  }) => {
    await existingAccount(page, 'roadmap-404');
    for (const path of ['/brand/roadmap', '/brand/overview', '/dashboard/roadmap', '/dashboard/my-brand']) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(path.startsWith('/brand') ? 404 : 200);
      await expect(page.getByText('This page could not be found.'), path).toBeVisible();
    }
  });

  test('S565-10 offline at sign-in, the form says so; online again, the sign-in lands home', async ({
    page,
    context,
  }) => {
    const { email } = await freshAccount('offline');
    await page.goto('/login');
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
    await passwordInput(page).fill(PASSWORD);
    const button = page.getByRole('button', { name: 'Sign in', exact: true });
    await expect(button).toBeEnabled({ timeout: 30_000 });
    await context.setOffline(true);
    await button.click();
    await expect(formAlert(page)).toHaveText('Something went wrong on our side. Try again in a moment.');
    await expect(page).toHaveURL(/\/login$/);
    await context.setOffline(false);
    await signIn(page, email, PASSWORD);
    await expectRoadmap(page);
  });

  test('S565-11 a session cookie that can’t be read never breaks the landing: it goes on to sign in', async ({
    page,
    context,
    baseURL,
  }) => {
    await context.addCookies([{ name: 'sb-127-auth-token', value: 'base64-not-a-session', url: baseURL ?? '' }]);
    const response = await page.goto('/auth/landing');
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL(/\/login\?next=%2F(dashboard|brand)$/);
    await expect(page.getByRole('textbox', { name: 'Email', exact: true })).toBeVisible();
  });

  test('S565-12 when the session ends on the roadmap, a step’s link goes to sign in and back to that page', async ({
    page,
    context,
  }) => {
    const { email } = await midwayPerson(page, 'ended');
    await expectRoadmap(page);
    const link = page
      .getByRole('region', { name: 'Your next step' })
      .getByRole('link', { name: 'Continue your tests' });
    const href = await link.getAttribute('href');
    expect(href).toBe('/brand/tests/v2');
    await context.clearCookies();
    await page.goto(href ?? '');
    await expect(page).toHaveURL(/\/login\?next=%2Fbrand%2Ftests%2Fv2$/);
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Sign in');
    await expect(page).toHaveURL(/\/brand\/tests\/v2$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Before your five tests' })).toBeVisible();
  });

  test('S565-13 a visitor is sent to sign in first, and back to the roadmap, with nothing recorded', async ({
    page,
  }) => {
    const { email, id } = await freshAccount('visitor');
    await page.goto('/brand');
    await expect(page).toHaveURL(/\/login\?next=%2Fbrand$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Your journey' })).toHaveCount(0);
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Sign in');
    await expectRoadmap(page);
    expect(await brandEventsOf(id)).toEqual([]);
  });

  test('S565-14 each person sees only their own roadmap, and another person’s result is not found', async ({
    page,
    browser,
  }) => {
    const ada = await midwayPerson(page, 'ada');
    await expectRoadmap(page);
    const other = await browser.newContext();
    const bob = await other.newPage();
    const bobAccount = await freshAccount('bob');
    await signIn(bob, bobAccount.email, PASSWORD);
    await expectRoadmap(bob);
    await expect(bob.getByRole('region', { name: 'Start here' })).toBeVisible();
    await expect(fiveTests(bob).nth(0)).toContainText('PersonalityNot started');
    await expect(tests(bob)).toHaveCount(0);
    await bob.goto(`/brand/tests/${ada.done}/results`);
    await expect(bob.getByText('This page could not be found.')).toBeVisible();
    await other.close();
    await expect(tests(page).nth(0)).toContainText('Done on');
  });

  test('S565-15 after deleting their brand data, a person who signs in again lands at the start, with nothing made anew', async ({
    page,
  }) => {
    const { email, id, client } = await freshAccount('deleted');
    await agree(client);
    await takeTest(client, 'archetypes');
    const deleted = await client.rpc('brand_delete_my_data');
    expect(deleted.error).toBeNull();
    expect(await brandStageOf(id)).toBeNull();
    await signIn(page, email, PASSWORD);
    await expectRoadmap(page);
    await expect(page.getByRole('region', { name: 'Start here' })).toBeVisible();
    await expect(fiveTests(page).nth(0)).toContainText('PersonalityNot started');
    await expect(tests(page)).toHaveCount(0);
    // The sign-in made no brand profile again.
    expect(await brandStageOf(id)).toBeNull();
  });

  test('S565-16 with the brand book off for the person, a sign-in lands on the dashboard, exactly as before', async ({
    page,
    context,
  }) => {
    await brandBookOff(context);
    const { email } = await freshAccount('off');
    await signIn(page, email, PASSWORD);
    await expectDashboard(page);
    await expect(sidebar(page).getByText('My Channels')).toHaveCount(0);
    await expect(sidebar(page).getByRole('link', { name: 'Journey' })).toHaveCount(0);
    for (const group of ['Insights', 'Manage', 'History & account'])
      await expect(sidebar(page).getByText(group, { exact: true })).toBeVisible();
    await expect(sidebar(page).getByRole('link')).toHaveCount(SECTIONS.length);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(phoneBar(page).getByRole('link')).toHaveText(['Overview', 'Insights', 'Comments']);
    await page.setViewportSize({ width: 1280, height: 720 });
    const response = await page.goto('/brand');
    expect(response?.status()).toBe(404);
  });

  test('S565-17 a person who never started sees the whole way, nothing done, and what each step will give', async ({
    page,
  }) => {
    const { email } = await freshAccount('empty');
    await signIn(page, email, PASSWORD);
    await expectRoadmap(page);
    await expect(page.getByText('0 of 7 steps done')).toBeVisible();
    await expect(fiveTests(page)).toHaveCount(5);
    for (let index = 0; index < 5; index++) await expect(fiveTests(page).nth(index)).toContainText('Not started');
    await expect(tests(page)).toHaveCount(0);
    const analyses = step(page, 'Your analyses').getByRole('listitem');
    await expect(analyses).toHaveText([/Not made yet$/, /Not made yet$/, /Not made yet$/]);
    await expect(step(page, 'Your visual identity')).toContainText('Visual direction section');
    await expect(step(page, 'Your goals and 90-day plan')).toContainText('90-day starter plan');
    await expect(page.getByRole('region', { name: 'Your brand at a glance' })).toHaveCount(0);
  });

  test('S565-18 a new account confirms its email and lands on its roadmap with nothing yet, recorded once', async ({
    page,
    context,
  }) => {
    await signUpAndConfirm(page, 'roadmap-new');
    await expectRoadmap(page);
    await expect(page.getByRole('region', { name: 'Start here' })).toBeVisible();
    const id = await userIdOf(context);
    expect(await brandEventsOf(id)).toEqual(['signed_up']);
    expect(await brandStageOf(id)).toBe('signed_up');
  });

  test('S565-19 Retake from an earlier test’s results asks first: Cancel changes nothing, Retake opens a new take', async ({
    page,
  }) => {
    const { id } = await midwayPerson(page, 'retake');
    await expectRoadmap(page);
    const archetypes = tests(page).nth(0);
    await archetypes.getByRole('link', { name: 'See results of Archetypes' }).click();
    await expect(page).toHaveURL(/\/brand\/tests\/[0-9a-f-]{36}\/results$/);
    const retake = `Retake ${FIXTURE_TESTS.archetypes}`;
    await (await hydrated(page.getByRole('button', { name: retake }))).click();
    const dialog = page.getByRole('dialog', { name: `${retake}?` });
    await expect(dialog).toContainText('Your earlier result is kept');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    expect(await sessionsOf(id)).toBe(2);
    await page.goBack();
    await expectRoadmap(page);
    await expect(archetypes).toContainText('Done on');
    await page.goForward();
    await (await hydrated(page.getByRole('button', { name: retake }))).click();
    await page
      .getByRole('dialog', { name: `${retake}?` })
      .getByRole('button', { name: 'Retake the test' })
      .click();
    await expect(page).toHaveURL(/\/brand\/tests\/[0-9a-f-]{36}$/);
    expect(await sessionsOf(id)).toBe(3);
  });

  test('S565-20 leaving the start page without agreeing changes nothing on the roadmap', async ({ page }) => {
    const { email, id } = await freshAccount('leave');
    await signIn(page, email, PASSWORD);
    await expectRoadmap(page);
    await page.getByRole('region', { name: 'Start here' }).getByRole('link', { name: 'Start your brand book' }).click();
    await expectBrandStart(page);
    await page.goBack();
    await expectRoadmap(page);
    await expect(steps(page).nth(0)).toHaveAttribute('aria-current', 'step');
    await expect(page.getByText('0 of 7 steps done')).toBeVisible();
    expect(await brandStageOf(id)).toBeNull();
  });

  test('S565-21 no serious accessibility violation on the roadmap at each stage, light and dark, wide and narrow', async ({
    page,
  }) => {
    test.slow();
    const { email, id, client } = await freshAccount('axe');
    await signIn(page, email, PASSWORD);
    await expectRoadmap(page);
    const check = async () => {
      for (const scheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        for (const width of [1280, 390]) {
          await page.setViewportSize({ width, height: 844 });
          await page.reload();
          await expectRoadmap(page);
          await expectNoSeriousA11yViolations(page);
        }
      }
    };
    await check();
    await agree(client);
    await takeTest(client, 'archetypes');
    await beginTest(client, 'big-five', 1);
    await check();
    expect(await brandStageOf(id)).toBe('testing');
  });

  test('S565-22 the keyboard reaches the one button before the steps, and each status is said in words', async ({
    page,
  }) => {
    const { email } = await freshAccount('keyboard');
    await signIn(page, email, PASSWORD);
    await expectRoadmap(page);
    const primary = page
      .getByRole('region', { name: 'Start here' })
      .getByRole('link', { name: 'Start your brand book' });
    await hydrated(primary);
    const toPrimary = await tabTo(page, primary);
    await page.reload();
    await hydrated(primary);
    const firstStep = steps(page).nth(0).getByRole('link', { name: 'Your goal and consent' });
    expect(await tabTo(page, firstStep)).toBeGreaterThan(toPrimary);
    await expect(steps(page).nth(1)).toContainText('Next');
    await page.reload();
    await hydrated(primary);
    await tabTo(page, primary);
    await page.keyboard.press('Enter');
    await expectBrandStart(page);
  });

  test.describe('on a 360 px phone', () => {
    test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

    test('S565-23 a phone gets the brand in its bar and More, 44 px targets, and nothing scrolls sideways', async ({
      page,
    }) => {
      const { open } = await midwayPerson(page, 'phone');
      await expectRoadmap(page);
      await expect(phoneBar(page).getByRole('link')).toHaveText(['Journey', 'Brand Book', 'Discovery', 'Analysis']);
      await expect(phoneBar(page).getByRole('link', { name: 'Journey' })).toHaveAttribute('aria-current', 'page');
      await expectTouchTargets(phoneBar(page).locator('a, button'));
      // No tabs on the journey: its map comes first on a phone, as the founder approved it (#736).
      await expect(page.getByRole('navigation', { name: 'My brand' })).toHaveCount(0);
      await expectTouchTargets(page.locator('main [data-appearance="primary"]'));
      await expectTouchTargets(tests(page).locator('a, button'));
      expect(await overflow(page)).toBeLessThanOrEqual(0);

      await phoneBar(page).getByRole('button', { name: 'More' }).tap();
      const menu = page.getByRole('menu');
      for (const group of ['My brand', 'My Channels', 'Account']) await expect(menu).toContainText(group);
      await expectTouchTargets(page.getByRole('menuitem'));
      await page.getByRole('menuitem', { name: /^Calendar/ }).tap();
      await expect(page).toHaveURL(/\/brand\/calendar$/);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      for (const path of ['/dashboard', '/dashboard/audience', `/brand/tests/${open}`, '/brand/content', '/brand']) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 }), path).toBeVisible();
        expect(await overflow(page), path).toBeLessThanOrEqual(0);
      }
    });
  });

  test('S565-24 the roadmap follows progress across a reload, a second tab, and signing out and in', async ({
    page,
    context,
  }) => {
    const { email, client, open } = await midwayPerson(page, 'persist');
    await expectRoadmap(page);
    await expect(tests(page).nth(1)).toContainText('In progress');
    const second = await context.newPage();
    await second.goto('/brand');
    await expect(tests(second).nth(1)).toContainText('In progress');
    // The Big Five finished elsewhere: every statement answered, then finished.
    const session = (await client.rpc('brand_test_session', { session_id: open })).data as {
      instrument: { items: { key: string }[] };
    };
    const answered = await client
      .from('brand_test_answers')
      .upsert(session.instrument.items.map((item) => ({ session_id: open, item_key: item.key, value: 3 })));
    expect(answered.error).toBeNull();
    expect((await client.rpc('brand_complete_test', { session_id: open })).error).toBeNull();
    await second.reload();
    await expect(tests(second).nth(1)).toContainText('Done on');
    await second.close();
    await page.reload();
    await expect(tests(page).nth(1)).toContainText('Done on');
    await signOut(page);
    await signIn(page, email, PASSWORD);
    await expectRoadmap(page);
    await expect(tests(page).nth(1)).toContainText('Done on');
    await expect(page.getByRole('region', { name: 'Your next step' }).getByRole('link')).toHaveText(
      'Continue your tests',
    );
  });
});
