import type { Locator, Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { TEST_KEYS } from '../src/modules/brand/domain/instrument-v2';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { brandBookOff } from './support/brand';
import { FAKE_QUESTIONS, seedBrandPrompts, testedPerson, turnsOf } from './support/brand-ai';
import { analysedPerson, bookPerson, madeBook } from './support/brand-book';
import {
  coachOf,
  consentedPerson,
  messages,
  openCoach,
  openXomoni,
  questionBox,
  xomoniWindow,
} from './support/brand-coach';
import { agree, freshAccount } from './support/brand-roadmap';
import { finishV2Basic, giveV2Consent, seedV2Tests } from './support/brand-v2';
import { PASSWORD, expectRoadmap, passwordInput, signIn, submit } from './support/flows';
import { hydrated } from './support/hydration';
import { expect, test } from './support/test';

// The five tests everywhere (#680, docs/scenarios/680-five-tests-everywhere.md), against the local stack with the
// synthetic seeds' made-up tests and the fake brand AI. playwright.config.ts turns the brand book and the five tests on
// (BRAND_TESTS_V2=on), so every way to "your tests" leads to the five tests' page: the coach's *Go to your tests*, the
// interview's *Finish later*, the start page's link, and the way on from the brand book's outline, which its address
// shows before the analyses (#760) instead of sending the person on. The brand at a
// glance shows the archetype of the five tests' Archetype and shadow, or the four first tests' for a person who took
// only those. The home page, static, says five tests from the server's switch. With the five tests off or shown only as
// a sample, the unit tests prove every place unchanged (domain/coach.test.ts, domain/book-generation.test.ts,
// application/glance.test.ts, server/pages.interview.test.ts, landing's ui/home-page.test.tsx and others).

/** What the home page says on the five tests, under the hero's button. */
const HERO_NOTE = 'Five tests and an interview, about 35 minutes, saved as you go. Content help is coming next.';

/** The answer to the home page's *How long does it take?* on the five tests. */
const HOW_LONG =
  'About 35 minutes for the five tests at their basic level, then an interview of five to eight questions.';

/** The home page's last section's words on the five tests. */
const CLOSING =
  'Five tests and an interview, about 35 minutes in all, then your analyses and a brand book you can edit.';

/** The home page's description on the five tests. */
const DESCRIPTION =
  'Design your personal brand with Xomoni: five tests and an interview, then a 20-section brand book you can edit and download.';

/** The coach's note before the tests, on the five, in Xomoni's own words since #748. */
const COACH_FIVE =
  'You can ask now. My answers get better as you go: your five tests, your interview and your analyses tell me about your brand.';

/** The dashboard card's lead for a person who never started, on the five. */
const CARD_LEAD_FIVE =
  'Five tests, each with a free basic level, and a short interview, then Xomoni’s brand AI writes your 20-section brand book.';

/** The five tests' overview: its consent first for a person who hasn't agreed to them, else the tests. */
const FIVE_TESTS_HEADING = /^(Your five brand tests|Before your five tests)$/;

/** Answers to Archetype and shadow's basic level that lead to The Fixture Hare (a03 is reverse-keyed). */
const HARE = { a01: 1, a02: 1, a03: 5 } as const;

/** The site's own not-found page. */
const notFoundText = (page: Page) => page.getByText('This page could not be found.');

/** The coach's way to the tests, in Xomoni's window (#748). */
const toTests = (page: Page) => xomoniWindow(page).getByRole('link', { name: 'Go to your tests' });

/** The coach's way to the interview, in Xomoni's window (#748). */
const toInterview = (page: Page) => xomoniWindow(page).getByRole('link', { name: 'Go to your interview' });

/** The interview's *Finish later*. */
const finishLater = (page: Page) => page.getByRole('link', { name: 'Finish later' });

/** The brand at a glance, on the roadmap once the book is ready. */
const glance = (page: Page) => page.getByRole('region', { name: 'Your brand at a glance' });

const main = (page: Page) => page.getByRole('main');
const hero = (page: Page) => main(page).locator('section').first();
const faq = (page: Page) => page.getByRole('region', { name: 'Questions people ask first.' });
const question = (page: Page, name: string) =>
  faq(page)
    .locator('details')
    .filter({ has: page.getByRole('heading', { level: 3, name, exact: true }) });

/** The brand book's outline's steps (#760). */
const outlineSteps = (page: Page) => page.getByRole('region', { name: 'The steps that fill your book' });

/** The outline's one link: the current step's way on. */
const stepLink = (page: Page) => outlineSteps(page).locator('li[aria-current="step"]').getByRole('link');

/** How far the page scrolls sideways: 0 or less when it fits the screen. */
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Expects the five tests' overview, at its address. */
async function expectFiveTests(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/tests\/v2$/);
  await expect(page.getByRole('heading', { level: 1, name: FIVE_TESTS_HEADING })).toBeVisible();
}

/** Opens the brand book's address before the analyses: it stays there, on the outline (#760). */
async function openOutline(page: Page): Promise<void> {
  await page.goto('/book');
  await expect(page).toHaveURL(/\/book$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Your brand book' })).toBeVisible();
  await expect(outlineSteps(page)).toBeVisible();
}

/** Opens the interview and waits for its first question. */
async function atFirstQuestion(page: Page): Promise<void> {
  await page.goto('/interview');
  await expect(page.getByText('Question 1 of 6')).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: FAKE_QUESTIONS[0] })).toBeVisible();
}

/** Presses Tab (or `key`, such as Shift+Tab) until `target` has the focus, at most `max` times. */
async function tabTo(page: Page, target: Locator, max = 150, key = 'Tab'): Promise<void> {
  for (let presses = 1; presses <= max; presses++) {
    await page.keyboard.press(key);
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

/**
 * A person who agreed to the brand book and the five tests, with the basic level of each test in `finished` done,
 * signed in on `page` and on their roadmap.
 */
async function fivePerson(
  page: Page,
  label: string,
  finished: readonly string[] = [],
): Promise<{ email: string; id: string; client: SupabaseClient }> {
  await Promise.all([seedV2Tests(), seedBrandPrompts()]);
  const person = await freshAccount(`680-${label}`);
  await agree(person.client);
  await giveV2Consent(person.id, 'tests');
  for (const key of finished) await finishV2Basic(person.client, key);
  await signIn(page, person.email, PASSWORD);
  await expectRoadmap(page);
  return person;
}

/**
 * A person signed in on `page` whose brand book is ready after the four first tests, who then took the five tests'
 * Archetype and shadow with answers that lead to The Fixture Hare, an archetype the four first tests never give.
 */
async function hareBookPerson(page: Page, label: string): Promise<{ id: string; client: SupabaseClient }> {
  await seedV2Tests();
  const person = await analysedPerson(page, label);
  await giveV2Consent(person.id, 'tests');
  await finishV2Basic(person.client, 'archetype-shadow', HARE);
  await madeBook(person.client);
  return person;
}

test.describe('the five tests everywhere (#680)', { tag: ['@task-680'] }, () => {
  test('S680-01 the coach’s Go to your tests leads to the five tests, its note naming them', async ({ page }) => {
    await consentedPerson(page, '680-coach');
    await openCoach(page);
    await expect(xomoniWindow(page).getByText(COACH_FIVE)).toBeVisible();
    await expect(toTests(page)).toHaveAttribute('href', '/tests/v2');
    await toTests(page).click();
    await expectFiveTests(page);
  });

  test('S680-02 the interview’s Finish later leads to the five tests', async ({ page }) => {
    await fivePerson(page, 'interview', TEST_KEYS);
    await atFirstQuestion(page);
    await expect(finishLater(page)).toHaveAttribute('href', '/tests/v2');
    await (await hydrated(finishLater(page))).click();
    await expectFiveTests(page);
  });

  test('S680-03 before any test, the brand book’s outline leads to the five tests', async ({ page }) => {
    await consentedPerson(page, '680-book-early');
    await openOutline(page);
    await expect(stepLink(page)).toHaveAttribute('href', '/tests/v2');
    await stepLink(page).click();
    await expectFiveTests(page);
  });

  test('S680-04 the brand at a glance shows the five tests’ primary archetype', async ({ page }) => {
    await hareBookPerson(page, '680-glance');
    await page.goto('/journey');
    await expectRoadmap(page);
    await expect(glance(page)).toContainText('Primary archetypeThe Fixture Hare');
  });

  test('S680-05 the home page says five tests: the hero, How long does it take?, the last section and its description', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(hero(page)).toContainText(HERO_NOTE);
    await question(page, 'How long does it take?').locator('summary').click();
    await expect(question(page, 'How long does it take?').getByText(HOW_LONG)).toBeVisible();
    await expect(main(page)).toContainText(CLOSING);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', DESCRIPTION);
    await expect(main(page)).not.toContainText(/four short tests/i);
    await page.goto('/services/brand-book');
    await expect(main(page)).toContainText('About 35 minutes for the five tests at their basic level');
    await expect(main(page)).not.toContainText(/four short tests/i);
  });

  test('S680-06 the start page’s Go to your tests, for a person who already agreed, leads to the five tests', async ({
    page,
  }) => {
    await consentedPerson(page, '680-start');
    await page.goto('/start');
    const link = page.getByRole('link', { name: 'Go to your tests' });
    await expect(link).toHaveAttribute('href', '/tests/v2');
    await link.click();
    await expectFiveTests(page);
  });

  test('S680-07 with four of the five finished, the book’s outline and the coach still lead to the five tests', async ({
    page,
  }) => {
    await fivePerson(page, 'four-of-five', TEST_KEYS.slice(0, 4));
    await openOutline(page);
    await expect(outlineSteps(page).locator('li[aria-current="step"]')).toContainText('4 of 5 tests finished');
    await expect(stepLink(page)).toHaveAttribute('href', '/tests/v2');
    await stepLink(page).click();
    await expectFiveTests(page);
    await openCoach(page);
    await expect(toTests(page)).toHaveAttribute('href', '/tests/v2');
  });

  test('S680-08 with the five finished and no interview, the book’s outline and the coach lead to the interview', async ({
    page,
  }) => {
    await fivePerson(page, 'five-done', TEST_KEYS);
    await openOutline(page);
    await expect(stepLink(page)).toHaveAttribute('href', '/interview');
    await stepLink(page).click();
    await expect(page).toHaveURL(/\/interview$/);
    await openCoach(page);
    await expect(toTests(page)).toHaveCount(0);
    await expect(toInterview(page)).toHaveAttribute('href', '/interview');
  });

  test('S680-09 a person who finished the four first tests before keeps them done: the interview next, not the tests', async ({
    page,
  }) => {
    await testedPerson(page, '680-four');
    await openOutline(page);
    await expect(stepLink(page)).toHaveAttribute('href', '/interview');
    await stepLink(page).click();
    await expect(page).toHaveURL(/\/interview$/);
    await openCoach(page);
    await expect(toTests(page)).toHaveCount(0);
    await expect(toInterview(page)).toBeVisible();
  });

  test('S680-10 when the session ends on the coach, Go to your tests asks to sign in, then opens the five tests', async ({
    page,
    context,
  }) => {
    const { email } = await consentedPerson(page, '680-ended');
    await openCoach(page);
    const href = await toTests(page).getAttribute('href');
    expect(href).toBe('/tests/v2');
    await context.clearCookies();
    await page.goto(href ?? '');
    await expect(page).toHaveURL(/\/login\?next=%2Ftests%2Fv2$/);
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Sign in');
    await expectFiveTests(page);
  });

  test('S680-11 with the site’s scripts failing to load, the coach’s address still leads on to the five tests', async ({
    page,
  }) => {
    await consentedPerson(page, '680-no-scripts');
    await page.route('**/_next/static/**/*.js', (route) => route.abort());
    // Xomoni's window needs the scripts (#748); the coach's old address still sends to Your journey from the server,
    // whose next step is plain HTML.
    await page.goto('/coach');
    await expect(page).toHaveURL(/\/journey(\?xomoni=open)?$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Your journey' })).toBeVisible();
    const next = page.getByRole('region', { name: 'Your next step' }).getByRole('link', { name: /your tests$/ });
    await expect(next).toHaveAttribute('href', '/tests/v2');
    await next.click();
    await expect(page).toHaveURL(/\/tests\/v2$/);
  });

  test('S680-12 with the site’s scripts failing to load, the home page still says five tests', async ({ page }) => {
    await page.route('**/_next/static/**/*.js', (route) => route.abort());
    await page.goto('/');
    await expect(hero(page)).toContainText(HERO_NOTE);
    await expect(faq(page)).toContainText(HOW_LONG);
    await expect(main(page)).toContainText(CLOSING);
  });

  test('S680-13 a visitor is sent to sign in before the coach, the interview, the book and the five tests', async ({
    page,
  }) => {
    for (const path of ['/coach', '/interview', '/book', '/tests/v2']) {
      await page.goto(path);
      await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(path)}$`));
      await expect(toTests(page)).toHaveCount(0);
      await expect(finishLater(page)).toHaveCount(0);
    }
  });

  test('S680-14 while the brand book is off for a person, the coach, the interview and the book are not found', async ({
    page,
    context,
  }) => {
    await consentedPerson(page, '680-off');
    await brandBookOff(context);
    for (const path of ['/coach', '/interview', '/book']) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(notFoundText(page), path).toBeVisible();
    }
  });

  test('S680-15 one person’s five tests never reach another’s glance', async ({ page, browser }) => {
    await hareBookPerson(page, '680-owner');
    await page.goto('/journey');
    await expect(glance(page)).toContainText('Primary archetypeThe Fixture Hare');
    const other = await browser.newContext();
    const second = await other.newPage();
    try {
      await bookPerson(second, '680-other');
      await second.goto('/journey');
      await expectRoadmap(second);
      await expect(glance(second)).toContainText(/Primary archetypeThe Fixture (Owl|Fox|Elk)/);
      await expect(glance(second)).not.toContainText('Hare');
    } finally {
      await other.close();
    }
  });

  test('S680-16 an account that never started reads, on the dashboard’s card, that the journey has five tests', async ({
    page,
  }) => {
    const { email } = await freshAccount('680-never');
    await signIn(page, email, PASSWORD);
    await expectRoadmap(page);
    await page.goto('/dashboard');
    const card = page.getByRole('region', { name: 'Get your brand book' });
    await expect(card).toContainText(CARD_LEAD_FIVE);
    await expect(card).not.toContainText('Four short tests');
  });

  test('S680-17 a person with only the four first tests keeps their archetype from them on the glance', async ({
    page,
  }) => {
    await bookPerson(page, '680-four-glance');
    await page.goto('/journey');
    await expectRoadmap(page);
    await expect(glance(page)).toContainText(/Primary archetypeThe Fixture (Owl|Fox|Elk)/);
  });

  test('S680-18 Finish later, then Back: the same question, nothing saved', async ({ page }) => {
    const { id } = await testedPerson(page, '680-later');
    await atFirstQuestion(page);
    await (await hydrated(page.getByRole('textbox', { name: 'Your answer' }))).fill('A draft I keep for later.');
    await finishLater(page).click();
    await expectFiveTests(page);
    await page.goBack();
    await expect(page).toHaveURL(/\/interview$/);
    await expect(page.getByText('Question 1 of 6')).toBeVisible();
    expect((await turnsOf(id)).filter((turn) => turn.role === 'user')).toEqual([]);
  });

  test('S680-19 the coach’s Go to your tests, then Back: the journey, Xomoni’s new chat as it was, nothing asked', async ({
    page,
  }) => {
    const { id } = await consentedPerson(page, '680-coach-back');
    await openCoach(page);
    await toTests(page).click();
    await expectFiveTests(page);
    // Moving to another page closed the window; Back is on Your journey, and the window opens on a new chat again.
    await page.goBack();
    await expect(page).toHaveURL(/\/journey$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Your journey' })).toBeVisible();
    await expect(xomoniWindow(page)).toHaveCount(0);
    await openXomoni(page);
    await expect(messages(page)).toHaveCount(0);
    await expect(toTests(page)).toHaveAttribute('href', '/tests/v2');
    expect(await coachOf(id)).toEqual([]);
  });

  test('S680-20 by keyboard only, Tab to the coach’s Go to your tests and Enter opens the five tests', async ({
    page,
  }) => {
    await consentedPerson(page, '680-keyboard');
    await openCoach(page);
    await expectNoSeriousA11yViolations(page);
    // The window opens with the focus in its question box, below the note: Shift+Tab goes back up to the link.
    await expect(questionBox(page)).toBeFocused();
    await tabTo(page, toTests(page), 30, 'Shift+Tab');
    await page.keyboard.press('Enter');
    await expectFiveTests(page);
  });

  test('S680-21 by keyboard only, How long does it take? opens with the five tests’ answer', async ({ page }) => {
    await page.goto('/');
    const summary = question(page, 'How long does it take?').locator('summary');
    await tabTo(page, summary, 300);
    await page.keyboard.press('Enter');
    await expect(question(page, 'How long does it take?')).toHaveAttribute('open', '');
    await expect(question(page, 'How long does it take?').getByText(HOW_LONG)).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test.describe('on a 360 px phone', () => {
    test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

    test('S680-22 the home page and the coach say five tests and fit the screen', async ({ page }) => {
      await page.goto('/');
      await expect(hero(page)).toContainText(HERO_NOTE);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await consentedPerson(page, '680-phone-coach');
      await openCoach(page);
      await expect(toTests(page)).toBeVisible();
      await expect(toTests(page)).toHaveAttribute('href', '/tests/v2');
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test('S680-23 the interview’s Finish later and the book’s outline lead to the five tests', async ({
      page,
      context,
    }) => {
      await testedPerson(page, '680-phone-interview');
      await atFirstQuestion(page);
      await (await hydrated(finishLater(page))).scrollIntoViewIfNeeded();
      await expect(finishLater(page)).toBeInViewport();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await finishLater(page).tap();
      await expectFiveTests(page);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      // Another person, before their tests, in the same browser.
      await context.clearCookies();
      await consentedPerson(page, '680-phone-book');
      await openOutline(page);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await (await hydrated(stepLink(page))).tap();
      await expectFiveTests(page);
    });
  });

  test('S680-24 the links stay the five tests’ after a reload and in a second tab', async ({ page, context }) => {
    await consentedPerson(page, '680-again');
    await openCoach(page);
    await expect(toTests(page)).toHaveAttribute('href', '/tests/v2');
    // The window is closed as the page loads again; opened from its round button, it leads to the five tests still.
    await page.reload();
    await openXomoni(page);
    await expect(toTests(page)).toHaveAttribute('href', '/tests/v2');
    const tab = await context.newPage();
    await openCoach(tab);
    await expect(toTests(tab)).toHaveAttribute('href', '/tests/v2');
    await openOutline(tab);
    await expect(stepLink(tab)).toHaveAttribute('href', '/tests/v2');
    await stepLink(tab).click();
    await expectFiveTests(tab);
    await tab.close();
  });
});
