import type { Locator, Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { BOOK_SECTIONS } from '../src/modules/brand/domain/book';
import { OUTLINE_STEP_SHORT, SECTION_STEPS } from '../src/modules/brand/domain/book-outline';
import { TEST_KEYS } from '../src/modules/brand/domain/instrument-v2';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { brandBookOff, brandEventsOf, brandStageOf, existingAccount } from './support/brand';
import { finishedInterview, testedPerson } from './support/brand-ai';
import { analysedPerson, bookPerson } from './support/brand-book';
import { consentedPerson } from './support/brand-coach';
import { agree, freshAccount, setConsentVersion } from './support/brand-roadmap';
import { consentsOf, finishV2Basic, giveV2Consent, seedV2Tests } from './support/brand-v2';
import { PASSWORD, expectBrandStart, expectRoadmap, passwordInput, signIn, submit } from './support/flows';
import { hydrated } from './support/hydration';
import { expect, test } from './support/test';

// Your brand book as an empty book (#760, docs/scenarios/760-brand-book-outline.md), against the local stack with the
// synthetic seeds' made-up tests and the fake brand AI. Before the analyses, the brand book's address stays on its
// outline instead of sending the person to their step: the five steps that fill the book, each done, current with its
// one way on, or waiting; the twenty sections, each ready or marked with the step it needs; and the Premium edition,
// locked. Once the analyses are done the page is the book's own, as before (#543), with Premium under it. The book's
// other pages (edit, versions, print) still send a person to their step. playwright.config.ts turns the brand book and
// the five tests on (BRAND_TESTS_V2=on), so the tests step is the five tests. A person gets as far as a test needs
// through the database's own functions, as themselves.

/** The Premium edition's words, in order: nothing else of it may show, no chapter's name above all. */
const PREMIUM_WORDS = [
  'Premium edition',
  'There is more to your book',
  'More chapters, written from the advanced level of your tests, and an action plan. You can read and fill them once you unlock Premium.',
  'Unlock Premium',
  'Coming soon',
  'One purchase, valid six months.',
] as const;

/** The five tests' overview: its consent first for a person who hasn't agreed to them, else the tests. */
const FIVE_TESTS_HEADING = /^(Your five brand tests|Before your five tests)$/;

/** The dashboard's sidebar (exact: the phone's bar is "Dashboard, on a phone"). */
const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Dashboard', exact: true });

/** The dashboard's bar on a phone. */
const phoneBar = (page: Page) => page.getByRole('navigation', { name: 'Dashboard, on a phone' });

/** The outline's steps. */
const steps = (page: Page) => page.getByRole('region', { name: 'The steps that fill your book' });

/** One step, by its place: 0 for Goal and consent, 4 for writing the book. */
const step = (page: Page, index: number) => steps(page).getByRole('listitem').nth(index);

/** The step to do now. */
const currentStep = (page: Page) => steps(page).locator('li[aria-current="step"]');

/** The outline's one link: the current step's way on. */
const stepLink = (page: Page) => currentStep(page).getByRole('link');

/** The open book: its blank cover and its contents. */
const book = (page: Page) => page.getByRole('region', { name: 'Your book' });

/** The book's twenty sections, as its contents list them. */
const contentsLines = (page: Page) => book(page).getByRole('listitem');

/** The Premium edition, locked. */
const premium = (page: Page) => page.getByRole('region', { name: 'There is more to your book' });

/** How many sections are ready, as the bar under the title says it. */
const meter = (page: Page) => page.getByRole('progressbar', { name: 'Sections ready' });

/** The site's own not-found page. */
const notFoundText = (page: Page) => page.getByText('This page could not be found.');

/** How far the page scrolls sideways: 0 or less when it fits the screen. */
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Opens the brand book's address and expects its outline there: the address stays, it sends no one on. */
async function openOutline(page: Page): Promise<void> {
  await page.goto('/book');
  await expectOutline(page);
}

/** Expects the outline at the brand book's own address. */
async function expectOutline(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/book$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Your brand book' })).toBeVisible();
  await expect(steps(page)).toBeVisible();
}

/** Expects `ready` of the twenty sections ready, in the bar's words and its value. */
async function expectReady(page: Page, ready: number): Promise<void> {
  await expect(meter(page)).toHaveAttribute('aria-valuenow', String(ready));
  await expect(meter(page)).toHaveAttribute('aria-valuetext', `${String(ready)} of 20 sections ready`);
  await expect(page.getByText(`${String(ready)} of 20 sections ready`, { exact: true })).toBeVisible();
}

/** Expects the five tests' overview, at its address. */
async function expectFiveTests(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/tests\/v2$/);
  await expect(page.getByRole('heading', { level: 1, name: FIVE_TESTS_HEADING })).toBeVisible();
}

/** Presses Tab until `target` has the focus, at most `max` times. */
async function tabTo(page: Page, target: Locator, max = 150): Promise<void> {
  for (let presses = 1; presses <= max; presses++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

/**
 * A person who agreed to the brand book and the five tests, with the basic level of each test in `finished` done,
 * signed in on `page` and on their journey.
 */
async function fivePerson(
  page: Page,
  label: string,
  finished: readonly string[] = [],
): Promise<{ email: string; id: string; client: SupabaseClient }> {
  await seedV2Tests();
  const person = await freshAccount(`760-${label}`);
  await agree(person.client);
  await giveV2Consent(person.id, 'tests');
  for (const key of finished) await finishV2Basic(person.client, key);
  await signIn(page, person.email, PASSWORD);
  await expectRoadmap(page);
  return person;
}

/** A person who took the four first tests and finished the interview, signed in on `page`: at `interviewed`. */
async function interviewedPerson(page: Page, label: string): Promise<{ id: string; client: SupabaseClient }> {
  const person = await testedPerson(page, label);
  await finishedInterview(person.client);
  return person;
}

test.describe('your brand book as an empty book (#760)', { tag: ['@task-760'] }, () => {
  test('S760-01 a person who never started opens Brand Book from the sidebar: the empty book, and the way to begin', async ({
    page,
  }) => {
    await existingAccount(page, '760-never');
    await sidebar(page).getByRole('link', { name: 'Brand Book' }).click();
    await expectOutline(page);
    await expectReady(page, 0);
    await expect(contentsLines(page)).toHaveCount(20);
    await expect(book(page).getByText('Ready', { exact: true })).toHaveCount(0);
    await expect(currentStep(page)).toHaveCount(1);
    await expect(currentStep(page)).toContainText('Goal and consent');
    await expect(currentStep(page)).toContainText('Next');
    await expect(steps(page).getByRole('link')).toHaveCount(1);
    await expect(stepLink(page)).toHaveText('Start your brand book');
    await expect(stepLink(page)).toHaveAttribute('href', '/start');
    await stepLink(page).click();
    await expectBrandStart(page);
  });

  test('S760-02 a person who agreed sees their first step done, two sections ready, and goes on to their tests', async ({
    page,
  }) => {
    await consentedPerson(page, '760-consented');
    await sidebar(page).getByRole('link', { name: 'Brand Book' }).click();
    await expectOutline(page);
    await expect(sidebar(page).getByRole('link', { name: 'Brand Book' })).toHaveAttribute('aria-current', 'page');
    await expectReady(page, 2);
    await expect(step(page, 0)).toContainText('Done');
    await expect(currentStep(page)).toContainText('Discovery');
    await expect(stepLink(page)).toHaveText('Take your tests');
    await expect(stepLink(page)).toHaveAttribute('href', '/tests/v2');
    await stepLink(page).click();
    await expect(page).toHaveURL(/\/tests\/v2$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Before your five tests' })).toBeVisible();
  });

  test('S760-03 with two of the five tests finished, Discovery says so and continues the tests', async ({ page }) => {
    await fivePerson(page, 'two-of-five', TEST_KEYS.slice(0, 2));
    await openOutline(page);
    await expectReady(page, 2);
    await expect(currentStep(page)).toContainText('Discovery');
    await expect(currentStep(page)).toContainText('2 of 5 tests finished');
    await expect(stepLink(page)).toHaveText('Continue your tests');
    await stepLink(page).click();
    await expect(page).toHaveURL(/\/tests\/v2$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Your five brand tests' })).toBeVisible();
  });

  test('S760-04 with the tests done, seven sections are ready and the interview is next', async ({ page }) => {
    await testedPerson(page, '760-tested');
    await openOutline(page);
    await expectReady(page, 7);
    await expect(step(page, 1)).toContainText('Done');
    await expect(currentStep(page)).toContainText('Interview');
    await expect(stepLink(page)).toHaveText('Start your interview');
    await expect(stepLink(page)).toHaveAttribute('href', '/interview');
    await stepLink(page).click();
    await expect(page).toHaveURL(/\/interview$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Your interview' })).toBeVisible();
  });

  test('S760-05 with the interview done, eleven sections are ready and the analyses are next', async ({ page }) => {
    await interviewedPerson(page, '760-interviewed');
    await openOutline(page);
    await expectReady(page, 11);
    await expect(step(page, 2)).toContainText('Done');
    await expect(currentStep(page)).toContainText('Analysis');
    await expect(stepLink(page)).toHaveText('See your analyses');
    await expect(stepLink(page)).toHaveAttribute('href', '/analyses');
    await stepLink(page).click();
    await expect(page).toHaveURL(/\/analyses$/);
  });

  test('S760-06 each of the twenty sections is ready or names the step it needs, and each step says what it fills', async ({
    page,
  }) => {
    await testedPerson(page, '760-marks');
    await openOutline(page);
    const ready = new Set(['start', 'tests']);
    const lines = contentsLines(page);
    await expect(lines).toHaveCount(BOOK_SECTIONS.length);
    for (const [index, section] of BOOK_SECTIONS.entries()) {
      const waitsFor = SECTION_STEPS[section.key];
      const mark = ready.has(waitsFor) ? 'Ready' : `Needs ${OUTLINE_STEP_SHORT[waitsFor]}`;
      await expect(lines.nth(index), section.key).toHaveText(
        `${String(index + 1).padStart(2, '0')}${section.title}${mark}`,
      );
    }
    await expect(book(page).getByText('Ready', { exact: true })).toHaveCount(7);
    await expect(steps(page).getByRole('listitem')).toHaveCount(5);
    for (const [index, fills] of [
      'Fills 2 sections',
      'Fills 5 sections',
      'Fills 4 sections',
      'Fills 9 sections',
      'Writes all 20',
    ].entries())
      await expect(step(page, index)).toContainText(fills);
  });

  test('S760-07 with the analyses done, the page offers to create the book, with Premium under it and no outline', async ({
    page,
  }) => {
    await analysedPerson(page, '760-analysed');
    await page.goto('/book');
    await expect(page).toHaveURL(/\/book$/);
    await expect(page.getByRole('button', { name: 'Create my brand book' })).toBeVisible();
    await expect(steps(page)).toHaveCount(0);
    await expect(meter(page)).toHaveCount(0);
    await expect(premium(page)).toBeVisible();
  });

  test('S760-08 a made book shows its contents to read, with Premium under it and no outline', async ({ page }) => {
    await bookPerson(page, '760-made');
    await page.goto('/book');
    await expect(page).toHaveURL(/\/book$/);
    await expect(page.getByRole('navigation', { name: 'Contents' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'My brand book' })).toBeVisible();
    await expect(steps(page)).toHaveCount(0);
    await expect(premium(page)).toBeVisible();
  });

  test('S760-09 Premium is locked: what it adds, its terms, one way to the plans, and none of its chapters’ names', async ({
    page,
  }) => {
    await consentedPerson(page, '760-premium');
    await openOutline(page);
    await expect(premium(page)).toHaveText(PREMIUM_WORDS.join(''));
    await expect(
      premium(page).getByRole('img', { name: 'Premium chapters, locked until you unlock Premium' }),
    ).toBeVisible();
    await expect(premium(page).getByRole('link')).toHaveCount(1);
    await expect(premium(page).getByRole('link', { name: /^Unlock Premium\s*Coming soon$/ })).toHaveAttribute(
      'href',
      '/pricing',
    );
    await expect(premium(page).getByRole('listitem')).toHaveCount(0);
    await expect(premium(page).getByRole('button')).toHaveCount(0);
  });

  test('S760-10 when the consent’s words changed, the first step asks to agree again, the tests still done', async ({
    page,
  }) => {
    const { id } = await testedPerson(page, '760-consent-changed');
    await setConsentVersion(id, 'an earlier version');
    await openOutline(page);
    await expectReady(page, 5);
    await expect(currentStep(page)).toContainText('Goal and consent');
    await expect(step(page, 1)).toContainText('Done');
    await expect(steps(page).getByRole('link')).toHaveCount(1);
    await expect(stepLink(page)).toHaveText('Review and agree again');
    await expect(stepLink(page)).toHaveAttribute('href', '/start');
  });

  test('S760-11 with four of the five tests finished, Discovery is still the step, and the interview waits', async ({
    page,
  }) => {
    await fivePerson(page, 'four-of-five', TEST_KEYS.slice(0, 4));
    await openOutline(page);
    await expectReady(page, 2);
    await expect(currentStep(page)).toContainText('Discovery');
    await expect(currentStep(page)).toContainText('4 of 5 tests finished');
    await expect(step(page, 2)).toContainText('Waiting');
    await expect(step(page, 2).getByRole('link')).toHaveCount(0);
    await expect(steps(page).getByRole('link')).toHaveCount(1);
  });

  test('S760-12 before the analyses, only the book’s own address shows the outline; edit, versions and print send to the step', async ({
    page,
  }) => {
    await consentedPerson(page, '760-other-pages');
    for (const path of ['/book/edit', '/book/versions', '/book/print']) {
      await page.goto(path);
      await expectFiveTests(page);
    }
    await openOutline(page);
    await expectReady(page, 2);
  });

  test.describe('with the site’s scripts failing', () => {
    test('S760-13 the outline the server sent shows whole, and its way on still opens the tests', async ({ page }) => {
      await consentedPerson(page, '760-no-scripts');
      await page.route('**/_next/static/chunks/**', (route) => route.abort());
      await openOutline(page);
      await expectReady(page, 2);
      await expect(contentsLines(page)).toHaveCount(20);
      await expect(premium(page)).toBeVisible();
      await stepLink(page).click();
      await expectFiveTests(page);
    });
  });

  test('S760-14 when the session ends on the outline, its way on asks to sign in, then opens the tests', async ({
    page,
    context,
  }) => {
    const { email } = await consentedPerson(page, '760-ended');
    await openOutline(page);
    const href = await stepLink(page).getAttribute('href');
    expect(href).toBe('/tests/v2');
    await context.clearCookies();
    await page.goto(href ?? '');
    await expect(page).toHaveURL(/\/login\?next=%2Fbrand%2Ftests%2Fv2$/);
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Sign in');
    await expectFiveTests(page);
  });

  test('S760-15 when the quick page loads fail on the network, the way on still opens the tests, loaded whole', async ({
    page,
  }) => {
    await consentedPerson(page, '760-rsc');
    await openOutline(page);
    await hydrated(stepLink(page));
    // Next.js asks for a page's contents alone (an `RSC` request) to move between pages; refuse them all.
    await page.route('**/*', (route) =>
      route.request().headers().rsc === '1' ? route.abort('internetdisconnected') : route.continue(),
    );
    await stepLink(page).click();
    await expectFiveTests(page);
  });

  test('S760-16 a visitor is sent to sign in, then back to their brand book', async ({ page }) => {
    const { email } = await freshAccount('760-visitor');
    await page.goto('/book');
    await expect(page).toHaveURL(/\/login\?next=%2Fbrand%2Fbook$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Your brand book' })).toHaveCount(0);
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Sign in');
    await expectOutline(page);
    await expectReady(page, 0);
  });

  test('S760-17 while the brand book is off for a person, its address is not found', async ({ page, context }) => {
    await consentedPerson(page, '760-off');
    await brandBookOff(context);
    const response = await page.goto('/book');
    expect(response?.status()).toBe(404);
    await expect(notFoundText(page)).toBeVisible();
    await expect(steps(page)).toHaveCount(0);
    await expect(premium(page)).toHaveCount(0);
  });

  test('S760-18 each person sees only their own progress', async ({ page, browser }) => {
    await consentedPerson(page, '760-ada');
    const other = await browser.newContext();
    const bob = await other.newPage();
    await testedPerson(bob, '760-bob');

    await openOutline(page);
    await openOutline(bob);
    await expectReady(page, 2);
    await expect(stepLink(page)).toHaveText('Take your tests');
    await expectReady(bob, 7);
    await expect(stepLink(bob)).toHaveText('Start your interview');
    await page.reload();
    await expectReady(page, 2);
    await other.close();
  });

  test('S760-19 opening the empty book records nothing: no profile, no event', async ({ page }) => {
    const { id } = await existingAccount(page, '760-nothing');
    const before = await brandEventsOf(id);
    await openOutline(page);
    await expectReady(page, 0);
    await page.reload();
    await expectOutline(page);
    expect(await brandStageOf(id)).toBeNull();
    expect(await brandEventsOf(id)).toEqual(before);
  });

  test('S760-20 the way on, then Back: the outline as it was, nothing agreed to on the way', async ({ page }) => {
    const { id } = await consentedPerson(page, '760-back');
    await openOutline(page);
    await stepLink(page).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Before your five tests' })).toBeVisible();
    await page.goBack();
    await expectOutline(page);
    await expectReady(page, 2);
    await expect(currentStep(page)).toContainText('Discovery');
    expect(await brandStageOf(id)).toBe('started');
    expect((await consentsOf(id)).filter((consent) => consent.startsWith('tests '))).toEqual([]);
  });

  test('S760-21 Unlock Premium, then Back: the outline unchanged', async ({ page }) => {
    await consentedPerson(page, '760-premium-back');
    await openOutline(page);
    await premium(page).getByRole('link').click();
    await expect(page).toHaveURL(/\/pricing$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.goBack();
    await expectOutline(page);
    await expectReady(page, 2);
    await expect(premium(page)).toHaveText(PREMIUM_WORDS.join(''));
  });

  test('S760-22 by keyboard only, Tab reaches the way on and Enter opens it', async ({ page }) => {
    await consentedPerson(page, '760-keyboard');
    await openOutline(page);
    await hydrated(stepLink(page));
    await tabTo(page, stepLink(page));
    await page.keyboard.press('Enter');
    await expectFiveTests(page);
  });

  test('S760-23 every part has its name, and no serious accessibility violation, light or dark', async ({ page }) => {
    // Two axe scans and a theme change; axe takes about 5 s a scan in Edge on CI's runners (#706).
    test.slow();
    await consentedPerson(page, '760-axe');
    await openOutline(page);
    await expect(page.getByRole('heading', { level: 2, name: 'The steps that fill your book' })).toBeAttached();
    await expect(book(page).getByRole('heading', { level: 2, name: 'Contents' })).toBeVisible();
    await expect(premium(page).getByRole('heading', { level: 2, name: 'There is more to your book' })).toBeVisible();
    await expect(meter(page)).toHaveAttribute('aria-valuemax', '20');
    await expect(steps(page).getByRole('heading', { level: 3 })).toHaveText([
      'Goal and consent',
      'Discovery',
      'Interview',
      'Analysis',
      'Write your book',
    ]);
    await expectNoSeriousA11yViolations(page);
    // Only a signed-in person's site is dark, chosen under Appearance (#640).
    await page.goto('/account');
    const dark = page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name: 'Dark' });
    await hydrated(dark);
    await dark.check();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await openOutline(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expectNoSeriousA11yViolations(page);
  });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('S760-24 the bar’s Brand Book opens the outline, which fits 390 and 360 px with targets of 44 px', async ({
      page,
    }) => {
      await consentedPerson(page, '760-phone');
      await phoneBar(page).getByRole('link', { name: 'Brand Book' }).tap();
      await expectOutline(page);
      await expect(phoneBar(page).getByRole('link', { name: 'Brand Book' })).toHaveAttribute('aria-current', 'page');
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      for (const target of [stepLink(page), premium(page).getByRole('link')]) {
        const box = await target.boundingBox();
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      }
      await page.setViewportSize({ width: 360, height: 740 });
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await (await hydrated(stepLink(page))).scrollIntoViewIfNeeded();
      await stepLink(page).tap();
      await expectFiveTests(page);
    });
  });

  test('S760-25 progress stays after a reload and in a second tab, and a test finished elsewhere shows on reload', async ({
    page,
    context,
  }) => {
    const person = await fivePerson(page, 'again', TEST_KEYS.slice(0, 1));
    await openOutline(page);
    await expect(currentStep(page)).toContainText('1 of 5 tests finished');
    await page.reload();
    await expect(currentStep(page)).toContainText('1 of 5 tests finished');
    const tab = await context.newPage();
    await openOutline(tab);
    await expect(currentStep(tab)).toContainText('1 of 5 tests finished');
    await tab.close();
    await finishV2Basic(person.client, TEST_KEYS[1]);
    await page.reload();
    await expect(currentStep(page)).toContainText('2 of 5 tests finished');
  });
});
