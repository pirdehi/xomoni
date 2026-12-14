import type { Locator, Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { TEST_KEYS } from '../src/modules/brand/domain/instrument-v2';
import { parseMyTestV2, takeProgress } from '../src/modules/brand/domain/session-v2';
import { BRAND_CONSENT_VERSION } from '../src/modules/brand/domain/start';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { FIXTURE_TESTS, brandBookOff } from './support/brand';
import { FAKE_QUESTIONS, MARKERS, analysesOf, finishedInterview, seedBrandPrompts, takeTest } from './support/brand-ai';
import { freshAccount } from './support/brand-roadmap';
import { beginV2Test, finishV2Basic, giveV2Consent, seedV2Tests, takeOf } from './support/brand-v2';
import { PASSWORD, expectRoadmap, passwordInput, signIn, signOut, submit } from './support/flows';
import { hydrated } from './support/hydration';
import { expect, test } from './support/test';

// The roadmap, the interview and My Analyses on the five tests (#635, docs/scenarios/635-five-tests-journey.md),
// against the local stack with the synthetic seeds' made-up tests. playwright.config.ts turns the brand book and the
// five tests on (BRAND_TESTS_V2=on), so the journey's tests step is the five: each listed with its level and progress,
// the interview open once each has a finished level, and My Analyses listing every result. People who took the four
// first tests before keep their results. A person gets anywhere through the database's own functions, as themselves
// (`finishV2Basic` answers a test's basic level as its pages would); the pages are then used as a person uses them.
// With the five tests off or shown only as a sample, the unit tests prove the roadmap unchanged (domain/roadmap.test.ts,
// server/pages.roadmap.test.ts).

/** The five tests' names on the roadmap and My Analyses, in the order they are taken. */
const FIVE = ['Personality', 'Values and why', 'Strengths and career', 'Archetype and shadow', 'Brand perception'];

/** The roadmap's steps, without their sub-steps. */
const steps = (page: Page) => page.getByRole('region', { name: 'Your journey, step by step' }).locator('ol > li');

/** Step 2, the five tests. */
const testsStep = (page: Page) =>
  steps(page).filter({ has: page.getByRole('heading', { level: 3, name: /^2\. Five tests/ }) });

/** Step 2's five tests. */
const fiveTests = (page: Page) => testsStep(page).getByRole('list', { name: 'Your five tests' }).getByRole('listitem');

/** Step 2's earlier tests, the four first tests begun before the five. */
const earlierTests = (page: Page) =>
  testsStep(page).getByRole('list', { name: 'Your earlier tests' }).getByRole('listitem');

/** The roadmap's card of the step to do now. */
const nextStep = (page: Page) => page.getByRole('region', { name: 'Your next step' });

/** My Analyses' results. */
const results = (page: Page) => page.getByRole('region', { name: 'Your test results' });

/** My Analyses' five tests' results. */
const fiveResults = (page: Page) =>
  results(page).getByRole('list', { name: 'Your five tests’ results' }).getByRole('listitem');

/** My Analyses' earlier tests' results. */
const earlierResults = (page: Page) =>
  results(page).getByRole('list', { name: 'Your earlier tests’ results' }).getByRole('listitem');

/** Throws `message`: for a value a test can't go on without. */
function fail(message: string): never {
  throw new Error(message);
}

/** The site's own not-found page. */
const notFoundText = (page: Page) => page.getByText('This page could not be found.');

/** The page's own message (Next.js's route announcer is an alert too, outside the page's main). */
const alertOf = (page: Page) => page.getByRole('main').getByRole('alert').filter({ visible: true });

/** How far the page scrolls sideways: 0 or less when it fits the screen. */
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

/** Expects every element `locator` finds to be at least 44 px tall, a touch target (a half pixel for rounding). */
async function expectTouchTargets(locator: Locator): Promise<void> {
  const heights = await locator.evaluateAll((elements) => elements.map((e) => e.getBoundingClientRect().height));
  expect(heights.length).toBeGreaterThan(0);
  for (const height of heights) expect(height).toBeGreaterThanOrEqual(43.5);
}

/** Presses Tab until `target` has the focus, at most `max` times. */
async function tabTo(page: Page, target: Locator, max = 120): Promise<void> {
  for (let presses = 1; presses <= max; presses++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

/** Gives the goal (with `goal`'s words) and agrees to the current consent, as the start page does. */
async function agreeWith(client: SupabaseClient, goal: string): Promise<void> {
  const { error } = await client.rpc('brand_start', {
    goal,
    role: 'Technical writer',
    career_stage: 'Mid-career',
    consent_version: BRAND_CONSENT_VERSION,
  });
  if (error) throw new Error(`brand_start: ${error.message}`);
}

/**
 * A person who agreed to the brand book and the five tests, with the basic level of each test in `finished` done, signed
 * in on `page` with no page asked for, so on their roadmap. With `four`, they took the four first tests before.
 */
async function fivePerson(
  page: Page,
  label: string,
  {
    finished = [],
    four = false,
    goal = 'Be known for clear product writing',
  }: { finished?: readonly string[]; four?: boolean; goal?: string } = {},
): Promise<{ email: string; id: string; client: SupabaseClient; fourIds: string[] }> {
  await Promise.all([seedV2Tests(), seedBrandPrompts()]);
  const person = await freshAccount(`five-${label}`);
  await agreeWith(person.client, goal);
  const fourIds: string[] = [];
  if (four)
    for (const key of ['archetypes', 'big-five', 'values', 'professional'])
      fourIds.push(await takeTest(person.client, key));
  await giveV2Consent(person.id, 'tests');
  for (const key of finished) await finishV2Basic(person.client, key);
  await signIn(page, person.email, PASSWORD);
  await expectRoadmap(page);
  return { ...person, fourIds };
}

test.describe('The roadmap, the interview and My Analyses on the five tests (#635)', { tag: ['@task-635'] }, () => {
  test('S635-01 a person who agreed sees step 2 as the five tests, each not started, and one button to them', async ({
    page,
  }) => {
    await fivePerson(page, 'none');
    await expect(fiveTests(page)).toHaveCount(5);
    for (const [index, name] of FIVE.entries()) {
      await expect(fiveTests(page).nth(index)).toContainText(`${name}Not started`);
      await expect(
        fiveTests(page)
          .nth(index)
          .getByRole('link', { name: `Start ${name}` }),
      ).toHaveAttribute('href', `/brand/tests/v2/${TEST_KEYS[index] ?? ''}`);
    }
    await expect(testsStep(page)).toHaveAttribute('aria-current', 'step');
    await expect(testsStep(page)).toContainText('free basic level');
    await expect(nextStep(page)).toContainText('Step 2 of 7: Five tests');
    await nextStep(page).getByRole('link', { name: 'Take your tests' }).click();
    await expect(page).toHaveURL(/\/brand\/tests\/v2$/);
  });

  test('S635-02 midway, each test shows its level and progress, Continue, and See results once a level is done', async ({
    page,
  }) => {
    const { client } = await fivePerson(page, 'midway', { finished: ['personality'] });
    await beginV2Test(client, 'values-why');
    await page.reload();
    await expect(fiveTests(page).nth(0)).toContainText(/^PersonalityBasic done on /);
    // Nothing answered yet: the progress the test's own pages show, where a question that may stay empty counts as done.
    const progress = takeProgress(
      parseMyTestV2((await client.rpc('brand_my_test_v2', { key: 'values-why' })).data) ?? fail('no Values and why'),
    );
    await expect(fiveTests(page).nth(1)).toHaveText(
      new RegExp(
        `^Values and whyBasic in progress: ${String(progress.basic.done)} of ${String(progress.basic.total)} answered`,
      ),
    );
    await expect(fiveTests(page).nth(1).getByRole('link', { name: 'Continue Values and why' })).toHaveAttribute(
      'href',
      '/brand/tests/v2/values-why',
    );
    await expect(
      fiveTests(page)
        .nth(1)
        .getByRole('link', { name: /^See results/ }),
    ).toHaveCount(0);
    await expect(nextStep(page).getByRole('link', { name: 'Continue your tests' })).toHaveAttribute(
      'href',
      '/brand/tests/v2',
    );
    await fiveTests(page).nth(0).getByRole('link', { name: 'See results of Personality' }).click();
    await expect(page).toHaveURL(/\/brand\/tests\/v2\/personality\/results$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Fixture personality test: your basic results' }),
    ).toBeVisible();
  });

  test('S635-03 once each of the five has a finished level, step 2 is done and the interview opens with its questions', async ({
    page,
  }) => {
    await fivePerson(page, 'done', { finished: TEST_KEYS });
    await expect(testsStep(page)).toContainText('Done');
    for (const index of FIVE.keys()) await expect(fiveTests(page).nth(index)).toContainText('Basic done on');
    await expect(nextStep(page)).toContainText('Step 3 of 7');
    await nextStep(page).getByRole('link', { name: 'Start your interview' }).click();
    await expect(page).toHaveURL(/\/brand\/interview$/);
    await expect(page.getByText('Question 1 of 6')).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: FAKE_QUESTIONS[0] })).toBeVisible();
  });

  test('S635-04 My Analyses holds the brand book’s analyses and every test’s result, each opening its report', async ({
    page,
  }) => {
    const { id, client } = await fivePerson(page, 'analyses', { finished: TEST_KEYS });
    await finishedInterview(client);
    await page.goto('/brand/analyses');
    await expect(page.getByRole('status').filter({ hasText: 'ready' })).toHaveText('3 of 3 ready.');
    await expect(fiveResults(page)).toHaveCount(5);
    for (const [index, name] of FIVE.entries()) {
      await expect(fiveResults(page).nth(index)).toContainText(`${name}: Basic level, finished on`);
      await expect(
        fiveResults(page)
          .nth(index)
          .getByRole('link', { name: `See results of ${name}` }),
      ).toHaveAttribute('href', `/brand/tests/v2/${TEST_KEYS[index] ?? ''}/results`);
    }
    await expect(results(page).getByRole('list', { name: 'Your earlier tests’ results' })).toHaveCount(0);
    // What each analysis was built from names the five tests' takes and levels.
    const made = await analysesOf(id);
    expect(made).toHaveLength(3);
    for (const analysis of made)
      expect(Object.keys((analysis.inputs as { tests_v2?: object }).tests_v2 ?? {}).sort()).toEqual(
        [...TEST_KEYS].sort(),
      );
    await fiveResults(page).nth(1).getByRole('link', { name: 'See results of Values and why' }).click();
    await expect(page).toHaveURL(/\/brand\/tests\/v2\/values-why\/results$/);
    await expect(page.getByRole('heading', { level: 1, name: /your basic results$/ })).toBeVisible();
  });

  test('S635-05 a person who took the four tests before keeps them done: their results, no retake, the interview next', async ({
    page,
  }) => {
    const { fourIds } = await fivePerson(page, 'four', { four: true });
    await expect(fiveTests(page)).toHaveCount(5);
    await expect(earlierTests(page)).toHaveCount(4);
    for (const index of [0, 1, 2, 3]) await expect(earlierTests(page).nth(index)).toContainText('Done on');
    await expect(earlierTests(page).nth(0).getByRole('link', { name: 'See results of Archetypes' })).toHaveAttribute(
      'href',
      `/brand/tests/${fourIds[0] ?? ''}/results`,
    );
    await expect(testsStep(page).getByRole('button', { name: /^Retake/ })).toHaveCount(0);
    await expect(testsStep(page)).toContainText('Done');
    await nextStep(page).getByRole('link', { name: 'Start your interview' }).click();
    await expect(page).toHaveURL(/\/brand\/interview$/);
    await expect(page.getByText('Question 1 of 6')).toBeVisible();
  });

  test('S635-06 My Analyses keeps the four earlier tests’ results, each opening its page', async ({ page }) => {
    const { client, fourIds } = await fivePerson(page, 'four-results', { four: true });
    await finishedInterview(client);
    await page.goto('/brand/analyses');
    await expect(earlierResults(page)).toHaveCount(4);
    await expect(earlierResults(page).nth(0)).toContainText('Archetypes: Finished on');
    await expect(results(page).getByRole('list', { name: 'Your five tests’ results' })).toHaveCount(0);
    await earlierResults(page).nth(0).getByRole('link', { name: 'See results of Archetypes' }).click();
    await expect(page).toHaveURL(new RegExp(`/brand/tests/${fourIds[0] ?? ''}/results$`));
    await expect(
      page.getByRole('heading', { level: 1, name: `${FIXTURE_TESTS.archetypes}: your results` }),
    ).toBeVisible();
  });

  test('S635-07 with four of the five finished, the interview’s address leads back to the five tests', async ({
    page,
  }) => {
    await fivePerson(page, 'four-of-five', { finished: TEST_KEYS.slice(0, 4) });
    await expect(nextStep(page)).toContainText('Step 2 of 7: Five tests');
    await expect(page.getByRole('link', { name: 'Start your interview' })).toHaveCount(0);
    await page.goto('/brand/interview');
    await expect(page).toHaveURL(/\/brand\/tests\/v2$/);
    await expect(page.getByText('Question 1 of 6')).toHaveCount(0);
  });

  test('S635-08 My Analyses waits for the five tests, then for a finished interview, as before', async ({ page }) => {
    const { client } = await fivePerson(page, 'analyses-order');
    await page.goto('/brand/analyses');
    await expect(page).toHaveURL(/\/brand\/tests\/v2$/);
    for (const key of TEST_KEYS) await finishV2Basic(client, key);
    await page.goto('/brand/analyses');
    await expect(page).toHaveURL(/\/brand\/interview$/);
    await expect(page.getByText('Question 1 of 6')).toBeVisible();
  });

  test('S635-09 a test only begun has no results on the roadmap, and its results’ address asks to finish first', async ({
    page,
  }) => {
    const { client } = await fivePerson(page, 'begun');
    await beginV2Test(client, 'personality');
    await page.reload();
    await expect(fiveTests(page).nth(0)).toContainText('Basic in progress');
    await expect(
      fiveTests(page)
        .nth(0)
        .getByRole('link', { name: /^See results/ }),
    ).toHaveCount(0);
    await page.goto('/brand/tests/v2/personality/results');
    await expect(page.getByText('Your results show here once you finish the basic level.')).toBeVisible();
  });

  test('S635-10 when the session ends on the roadmap, a test’s link goes to sign in and back to that test', async ({
    page,
    context,
  }) => {
    const { email } = await fivePerson(page, 'ended');
    const link = fiveTests(page).nth(1).getByRole('link', { name: 'Start Values and why' });
    const href = await link.getAttribute('href');
    expect(href).toBe('/brand/tests/v2/values-why');
    await context.clearCookies();
    await page.goto(href ?? '');
    await expect(page).toHaveURL(/\/login\?next=%2Fbrand%2Ftests%2Fv2%2Fvalues-why$/);
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Sign in');
    await expect(page).toHaveURL(/\/brand\/tests\/v2\/values-why$/);
  });

  test('S635-11 the brand AI is busy as the interview starts: a calm message and Try again, then the questions', async ({
    page,
  }) => {
    const { id, client } = await fivePerson(page, 'busy', {
      finished: TEST_KEYS,
      goal: `${MARKERS.busy} Be known for clear writing`,
    });
    await page.goto('/brand/interview');
    await expect(alertOf(page)).toContainText('Xomoni’s brand AI is busy just now. Try again in a minute');
    await client.from('brand_profiles').update({ goal: 'Be known for clear writing' }).eq('user_id', id);
    await alertOf(page).getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('Question 1 of 6')).toBeVisible();
  });

  test('S635-12 with the site’s scripts failing to load, the roadmap’s links to the five tests still open them', async ({
    page,
  }) => {
    await fivePerson(page, 'no-scripts', { finished: ['personality'] });
    await page.route('**/_next/static/**/*.js', (route) => route.abort());
    await page.reload();
    await expectRoadmap(page);
    await fiveTests(page).nth(0).getByRole('link', { name: 'See results of Personality' }).click();
    await expect(page).toHaveURL(/\/brand\/tests\/v2\/personality\/results$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Fixture personality test: your basic results' }),
    ).toBeVisible();
  });

  test('S635-13 another person never sees someone’s results: their own five, and the earlier ones not found', async ({
    page,
    browser,
  }) => {
    const { fourIds } = await fivePerson(page, 'owner', { finished: ['personality'], four: true });
    const other = await browser.newContext();
    const second = await other.newPage();
    try {
      await fivePerson(second, 'other');
      await expect(fiveTests(second).nth(0)).toContainText('PersonalityNot started');
      await expect(earlierTests(second)).toHaveCount(0);
      await second.goto('/brand/tests/v2/personality/results');
      await expect(second.getByText('Your results show here once you finish the basic level.')).toBeVisible();
      await second.goto(`/brand/tests/${fourIds[0] ?? ''}/results`);
      await expect(notFoundText(second)).toBeVisible();
      await expect(second.getByRole('heading', { level: 1, name: /: your results$/ })).toHaveCount(0);
    } finally {
      await other.close();
    }
  });

  test('S635-14 a visitor is sent to sign in before the roadmap, the interview and My Analyses', async ({ page }) => {
    for (const path of ['/brand', '/brand/interview', '/brand/analyses']) {
      await page.goto(path);
      await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(path)}$`));
      await expect(page.getByRole('region', { name: 'Your journey, step by step' })).toHaveCount(0);
      await expect(page.getByRole('region', { name: 'Your test results' })).toHaveCount(0);
    }
  });

  test('S635-15 while the brand book is off for a person, the roadmap, the interview and My Analyses are not found', async ({
    page,
    context,
  }) => {
    await fivePerson(page, 'off', { finished: TEST_KEYS });
    await brandBookOff(context);
    for (const path of ['/brand', '/brand/interview', '/brand/analyses']) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(notFoundText(page), path).toBeVisible();
    }
  });

  test('S635-16 an account that never started sees step 1 first and the five tests ahead, not started', async ({
    page,
  }) => {
    await seedV2Tests();
    const { email } = await freshAccount('five-never');
    await signIn(page, email, PASSWORD);
    await expectRoadmap(page);
    await expect(page.getByRole('region', { name: 'Start here' })).toContainText('Step 1 of 7: Your goal and consent');
    await expect(steps(page).nth(1)).toContainText('2. Five tests');
    await expect(steps(page).nth(1)).not.toContainText('done on');
    await expect(earlierTests(page)).toHaveCount(0);
  });

  test('S635-17 a person who took only the five has no earlier tests, on the roadmap or in My Analyses', async ({
    page,
  }) => {
    const { client } = await fivePerson(page, 'only-five', { finished: TEST_KEYS });
    await expect(testsStep(page).getByRole('list', { name: 'Your earlier tests' })).toHaveCount(0);
    await finishedInterview(client);
    await page.goto('/brand/analyses');
    await expect(fiveResults(page)).toHaveCount(5);
    await expect(results(page).getByText('From your earlier tests')).toHaveCount(0);
  });

  test('S635-18 a person who opens a test from the roadmap and goes back has started nothing', async ({ page }) => {
    const { id } = await fivePerson(page, 'back');
    await fiveTests(page).nth(2).getByRole('link', { name: 'Start Strengths and career' }).click();
    await expect(page).toHaveURL(/\/brand\/tests\/v2\/strengths-career$/);
    await expect(page.getByRole('button', { name: 'Start the basic level' })).toBeVisible();
    await page.goBack();
    await expectRoadmap(page);
    await expect(fiveTests(page).nth(2)).toContainText('Strengths and careerNot started');
    expect(await takeOf(id, 'strengths-career')).toBeNull();
  });

  test('S635-19 a person who opens a result from My Analyses and goes back finds it as it was, nothing made again', async ({
    page,
  }) => {
    const { id, client } = await fivePerson(page, 'result-back', { finished: TEST_KEYS });
    await finishedInterview(client);
    await page.goto('/brand/analyses');
    await expect(page.getByRole('status').filter({ hasText: 'ready' })).toHaveText('3 of 3 ready.');
    const made = (await analysesOf(id)).map((analysis) => analysis.id).sort();
    await fiveResults(page).nth(0).getByRole('link', { name: 'See results of Personality' }).click();
    await expect(page).toHaveURL(/\/brand\/tests\/v2\/personality\/results$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/brand\/analyses$/);
    await expect(fiveResults(page)).toHaveCount(5);
    await expect(page.getByRole('button', { name: 'Update my analyses' })).toHaveCount(0);
    expect((await analysesOf(id)).map((analysis) => analysis.id).sort()).toEqual(made);
  });

  test('S635-20 with the keyboard alone, a person reaches a test’s results from the roadmap; no serious violation', async ({
    page,
  }) => {
    await fivePerson(page, 'keyboard', { finished: ['personality'], four: true });
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await expectNoSeriousA11yViolations(page);
    }
    await page.emulateMedia({ colorScheme: 'light' });
    const results = await hydrated(fiveTests(page).nth(0).getByRole('link', { name: 'See results of Personality' }));
    await tabTo(page, results);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/brand\/tests\/v2\/personality\/results$/);
  });

  test('S635-21 My Analyses’ results are named lists of links with no serious violation, light and dark', async ({
    page,
  }) => {
    const { client } = await fivePerson(page, 'a11y-analyses', { finished: TEST_KEYS, four: true });
    await finishedInterview(client);
    await page.goto('/brand/analyses');
    await expect(page.getByRole('status').filter({ hasText: 'ready' })).toHaveText('3 of 3 ready.');
    await expect(results(page).getByRole('heading', { level: 2, name: 'Your test results' })).toBeVisible();
    await expect(fiveResults(page)).toHaveCount(5);
    await expect(earlierResults(page)).toHaveCount(4);
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await expectNoSeriousA11yViolations(page);
    }
  });

  test.describe('on a 360 px phone', () => {
    test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

    test('S635-22 the roadmap’s five tests and My Analyses’ results fit the screen, each link a touch target', async ({
      page,
    }) => {
      const { client } = await fivePerson(page, 'phone', { finished: TEST_KEYS, four: true });
      await expect(fiveTests(page)).toHaveCount(5);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await expectTouchTargets(testsStep(page).getByRole('list').getByRole('link'));
      await expectNoSeriousA11yViolations(page);
      await finishedInterview(client);
      await page.goto('/brand/analyses');
      await expect(fiveResults(page)).toHaveCount(5);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await expectTouchTargets(results(page).getByRole('link', { name: /^See results/ }));
      await expectNoSeriousA11yViolations(page);
    });
  });

  test('S635-23 a level finished elsewhere shows after a reload, and after signing out and in again', async ({
    page,
  }) => {
    const { email, client } = await fivePerson(page, 'elsewhere');
    await expect(fiveTests(page).nth(3)).toContainText('Archetype and shadowNot started');
    await finishV2Basic(client, 'archetype-shadow');
    await page.reload();
    await expect(fiveTests(page).nth(3)).toContainText('Archetype and shadowBasic done on');
    await signOut(page);
    await signIn(page, email, PASSWORD);
    await expectRoadmap(page);
    await expect(fiveTests(page).nth(3)).toContainText('Archetype and shadowBasic done on');
    await expect(
      fiveTests(page).nth(3).getByRole('link', { name: 'See results of Archetype and shadow' }),
    ).toHaveAttribute('href', '/brand/tests/v2/archetype-shadow/results');
  });
});
