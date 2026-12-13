import type { Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { createConfirmedUser } from './support/admin';
import {
  ARCHETYPE_STATEMENTS,
  FIXTURE_TESTS,
  answerStatements,
  brandPerson,
  finishTest,
  openTest,
  postAnswers,
  seedBrandTests,
  sessionIdOf,
  startBrand,
  statement,
  storedAnswers,
  testCard,
} from './support/brand';
import { PASSWORD, passwordInput, submit, uniqueEmail } from './support/flows';
import { hydrated } from './support/hydration';
import { expect, test } from './support/test';

// Starting the brand book and its four tests (#541), against the local stack with the synthetic seed's made-up tests:
// the start page and its consent, each test saved after every answer and picked up where it stopped, finishing and the
// database's scores, results with the change since the take before, retakes that keep the history, and what the site
// refuses: another person's test, a visitor, too many writes, and everything while the BRAND_BOOK switch is off.
// playwright.config.ts turns the brand book on; a test turns it off for its own browser with the tests' cookie.

/** The page's own message (Next.js's route announcer is an alert too, outside the page's main). */
const alertOf = (page: Page) => page.getByRole('main').getByRole('alert').filter({ visible: true });

/** The site's own not-found page. */
const notFoundText = (page: Page) => page.getByText('This page could not be found.');

/** The archetypes all answered "Agree": the Fox 75, the Owl and the Elk 50 (reverse-keyed items count 2). */
async function finishArchetypes(page: Page, label = 'Agree'): Promise<string> {
  const id = await openTest(page, FIXTURE_TESTS.archetypes);
  await answerStatements(page, 1, ARCHETYPE_STATEMENTS, label);
  await finishTest(page);
  return id;
}

test.describe('the brand book’s start and tests (#541)', { tag: ['@task-541'] }, () => {
  test('S541-01 a person gives their goal, role and stage and agrees, then sees their four tests', async ({ page }) => {
    await brandPerson(page, 'start');
    await page.goto('/brand/start');
    const consent = page.getByRole('region', { name: 'How your brand data is used' });
    await expect(consent).toContainText(
      'Xomoni’s technical and support team can see your answers, results, analyses and brand book',
    );
    await expect(consent).toContainText('never sells your brand data');
    await expect(consent).toContainText('unless a court order legally requires it');
    await expect(consent).toContainText('sent to Xomoni’s AI processor');
    await expect(consent).toContainText('delete all of your brand data, or download it');
    await expect(consent.getByRole('link', { name: /privacy policy/ })).toHaveAttribute('href', '/privacy#brand-book');
    await startBrand(page);
    for (const title of Object.values(FIXTURE_TESTS))
      await expect(testCard(page, title).getByText('Not started')).toBeVisible();
  });

  test('S541-02 a person takes the archetype test and reads their primary and secondary archetype', async ({
    page,
  }) => {
    await brandPerson(page, 'archetypes');
    await startBrand(page);
    await finishArchetypes(page);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Fixture archetype inventory: your results' }),
    ).toBeVisible();
    await expect(page.getByRole('region', { name: 'Your primary archetype' })).toContainText('The Fixture Fox');
    await expect(page.getByRole('region', { name: 'Your secondary archetype' })).toContainText('The Fixture Owl');
    const scores = page.getByRole('region', { name: 'Your scores' });
    await expect(scores.getByRole('listitem').first()).toContainText('The Fixture Fox');
    await expect(scores.getByRole('listitem').first()).toContainText('75 out of 100 · Very like you');
    await expect(
      page.getByText('Brand insight, not a psychological assessment.').filter({ visible: true }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Back to your tests' }).click();
    await expect(testCard(page, FIXTURE_TESTS.archetypes).getByText('Done', { exact: true })).toBeVisible();
  });

  test('S541-03 a person answers the professional questionnaire and reads their answers back', async ({ page }) => {
    await brandPerson(page, 'professional');
    await startBrand(page);
    const id = await openTest(page, FIXTURE_TESTS.professional);
    await page.getByLabel('Fixture question: your role?').fill('Writer of manuals');
    await page.getByRole('radio', { name: 'Fixture late' }).check();
    await page.getByRole('checkbox', { name: 'Fixture skill two' }).check();
    await page.getByLabel('Fixture question: how many years?').fill('12');
    await page.getByLabel('Fixture question: how many years?').blur();
    await expect(page.getByText('All answers saved.')).toBeVisible();
    expect(await storedAnswers(id)).toEqual({
      role: 'Writer of manuals',
      stage: 'Fixture late',
      skills: ['Fixture skill two'],
      years: 12,
    });
    await finishTest(page);
    const answers = page.getByRole('region', { name: 'Your answers' });
    await expect(answers).toContainText('Writer of manuals');
    await expect(answers).toContainText('Fixture skill two');
    await expect(answers).toContainText('Not answered');
  });

  test('S541-04 a retake keeps the earlier result and shows the change', async ({ page }) => {
    await brandPerson(page, 'retake');
    await startBrand(page);
    const first = await finishArchetypes(page);
    await page.goto('/brand/tests');
    const second = await openTest(page, FIXTURE_TESTS.archetypes, 'retake');
    expect(second).not.toBe(first);
    await expect(statement(page, 1).getByRole('radio', { checked: true })).toHaveCount(0);
    await answerStatements(page, 1, ARCHETYPE_STATEMENTS, 'Strongly agree');
    await finishTest(page);
    const fox = page.getByRole('region', { name: 'Your scores' }).getByRole('listitem').first();
    await expect(fox).toContainText('100 out of 100');
    await expect(fox).toContainText('+25 since last time');
    await page.getByRole('link', { name: 'Back to your tests' }).click();
    const card = testCard(page, FIXTURE_TESTS.archetypes);
    await expect(card.getByRole('heading', { name: 'Earlier results' })).toBeVisible();
    await card.getByRole('list').getByRole('link').first().click();
    await expect(page).toHaveURL(new RegExp(`/brand/tests/${first}/results$`));
    await expect(page.getByRole('region', { name: 'Your scores' }).getByRole('listitem').first()).toContainText(
      '75 out of 100',
    );
  });

  test('S541-05 the start form left empty says what each field needs, and nothing is recorded', async ({ page }) => {
    await brandPerson(page, 'empty-form');
    await page.goto('/brand/start');
    await (await hydrated(page.getByRole('button', { name: 'Agree and continue' }))).click();
    for (const message of [
      'Say what you want your brand to do for you, in at most 500 characters.',
      'Say what you do, in at most 200 characters.',
      'Choose where you are in your career.',
      'The brand book is for people 18 or over.',
      'Agree to how your brand data is used to go on.',
    ])
      await expect(page.getByText(message)).toBeVisible();
    await page.goto('/brand/tests');
    await expect(page).toHaveURL(/\/brand\/start$/);
  });

  test('S541-06 finishing with statements left says how many, and the test stays open', async ({ page }) => {
    await brandPerson(page, 'incomplete');
    await startBrand(page);
    await openTest(page, FIXTURE_TESTS.archetypes);
    await answerStatements(page, 1, 4, 'Neutral');
    await page.getByRole('button', { name: 'Finish and see results' }).click();
    await expect(alertOf(page)).toContainText('Answer every question to finish: 2 are left.');
    await expect(page).toHaveURL(/\/brand\/tests\/[0-9a-f-]{36}$/);
  });

  test('S541-07 an answer off the scale is refused, and nothing is stored', async ({ page }) => {
    await brandPerson(page, 'off-scale');
    await startBrand(page);
    const id = await openTest(page, FIXTURE_TESTS.archetypes);
    const response = await postAnswers(page, { sessionId: id, answers: { f01: 9 } });
    expect(response.status()).toBe(422);
    expect(await response.json()).toMatchObject({ ok: false, problems: { f01: 'Choose one point of the scale.' } });
    const unknown = await postAnswers(page, { sessionId: id, answers: { zz9: 3 } });
    expect(unknown.status()).toBe(422);
    expect(await storedAnswers(id)).toEqual({});
  });

  test('S541-08 a write that is too large, malformed, or carries scores is refused', async ({ page }) => {
    await brandPerson(page, 'bad-body');
    await startBrand(page);
    const id = await openTest(page, FIXTURE_TESTS.archetypes);
    const large = await postAnswers(page, { sessionId: id, answers: { f01: 'x'.repeat(60_000) } });
    expect(large.status()).toBe(413);
    expect((await postAnswers(page, '{not json')).status()).toBe(400);
    expect((await postAnswers(page, { sessionId: id })).status()).toBe(400);
    const scores = await postAnswers(page, { sessionId: id, answers: { f01: 3 }, scores: { 'fixture-fox': 100 } });
    expect(scores.status()).toBe(400);
    expect(await storedAnswers(id)).toEqual({});
  });

  test('S541-09 offline, an answer stays chosen with Try again, and is saved once back online', async ({
    page,
    context,
  }) => {
    await brandPerson(page, 'offline');
    await startBrand(page);
    const id = await openTest(page, FIXTURE_TESTS.archetypes);
    await hydrated(statement(page, 1).getByRole('radio', { name: 'Agree', exact: true }));
    await context.setOffline(true);
    await statement(page, 1).getByRole('radio', { name: 'Agree', exact: true }).check();
    await expect(alertOf(page)).toContainText('We couldn’t save that.');
    await expect(statement(page, 1).getByRole('radio', { name: 'Agree', exact: true })).toBeChecked();
    await context.setOffline(false);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('All answers saved.')).toBeVisible();
    expect(await storedAnswers(id)).toEqual({ f01: 4 });
  });

  test('S541-10 a save the server can’t make keeps the answer, and Try again saves it', async ({ page }) => {
    await brandPerson(page, 'server-down');
    await startBrand(page);
    const id = await openTest(page, FIXTURE_TESTS.archetypes);
    await page.route('**/api/brand/answers', (route) =>
      route.fulfill({
        status: 503,
        json: {
          ok: false,
          error: 'We couldn’t save that. Check your connection and try again; your answers are kept.',
        },
      }),
    );
    await (await hydrated(statement(page, 2).getByRole('radio', { name: 'Disagree', exact: true }))).check();
    await expect(alertOf(page)).toContainText('your answers are kept');
    await expect(statement(page, 2).getByRole('radio', { name: 'Disagree', exact: true })).toBeChecked();
    await page.unroute('**/api/brand/answers');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('All answers saved.')).toBeVisible();
    expect(await storedAnswers(id)).toEqual({ f02: 2 });
  });

  test('S541-11 too many writes says to wait, then the answer is saved by itself', async ({ page }) => {
    await brandPerson(page, 'slow-down');
    await startBrand(page);
    const id = await openTest(page, FIXTURE_TESTS.archetypes);
    let refused = false;
    await page.route('**/api/brand/answers', async (route) => {
      if (refused) return route.fallback();
      refused = true;
      return route.fulfill({
        status: 429,
        headers: { 'Retry-After': '1' },
        json: {
          ok: false,
          error: 'You’re answering faster than we can save. Wait a few seconds; your answers are kept.',
        },
      });
    });
    await (await hydrated(statement(page, 3).getByRole('radio', { name: 'Neutral', exact: true }))).check();
    await expect(alertOf(page)).toContainText('You’re answering faster than we can save.');
    await expect(page.getByText('All answers saved.')).toBeVisible();
    expect(await storedAnswers(id)).toEqual({ f03: 3 });
  });

  test('S541-12 a visitor is sent to sign in and back, and the answers route refuses them', async ({ page }) => {
    await seedBrandTests();
    const email = uniqueEmail('brand-visitor');
    await createConfirmedUser(email, PASSWORD);
    await page.goto('/brand/start');
    await expect(page).toHaveURL(/\/login\?next=%2Fbrand%2Fstart$/);
    const refused = await postAnswers(page, { sessionId: '00000000-0000-4000-a000-000000000001', answers: { f01: 3 } });
    expect(refused.status()).toBe(401);
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Sign in');
    await expect(page).toHaveURL(/\/brand\/start$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Start your brand book' })).toBeVisible();
  });

  test('S541-13 another person’s test is not found, and their answers can’t be written', async ({ page, browser }) => {
    await brandPerson(page, 'owner');
    await startBrand(page);
    const id = await openTest(page, FIXTURE_TESTS.archetypes);
    await answerStatements(page, 1, 1, 'Agree');

    const otherContext = await browser.newContext();
    const other = await otherContext.newPage();
    try {
      await brandPerson(other, 'intruder');
      await startBrand(other);
      await other.goto(`/brand/tests/${id}`);
      await expect(notFoundText(other)).toBeVisible();
      await expect(other.getByRole('heading', { name: FIXTURE_TESTS.archetypes })).toHaveCount(0);
      await other.goto(`/brand/tests/${id}/results`);
      await expect(notFoundText(other)).toBeVisible();
      const write = await postAnswers(other, { sessionId: id, answers: { f01: 1, f02: 1 } });
      expect(write.status()).toBe(404);
    } finally {
      await otherContext.close();
    }
    expect(await storedAnswers(id)).toEqual({ f01: 4 });
  });

  test('S541-14 with the brand book switched off, every brand page and the route answer 404', async ({
    page,
    context,
  }) => {
    await brandPerson(page, 'switched-off');
    await startBrand(page);
    const id = await openTest(page, FIXTURE_TESTS.archetypes);
    await context.addCookies([{ name: 'xomoni-e2e-brand-book', value: 'off', url: new URL(page.url()).origin }]);
    for (const path of ['/brand/start', '/brand/tests', `/brand/tests/${id}`, `/brand/tests/${id}/results`]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(notFoundText(page), path).toBeVisible();
    }
    expect((await postAnswers(page, { sessionId: id, answers: { f01: 3 } })).status()).toBe(404);
    expect(await storedAnswers(id)).toEqual({});
  });

  test('S541-15 the answers route refuses another site and more than 120 writes a minute', async ({ page }) => {
    test.setTimeout(150_000);
    await brandPerson(page, 'limits');
    await startBrand(page);
    const id = await openTest(page, FIXTURE_TESTS.archetypes);
    const crossSite = await postAnswers(page, { sessionId: id, answers: { f01: 3 } }, 'https://evil.example');
    expect(crossSite.status()).toBe(403);
    // Every write counts, even one the route then refuses: 119 that aren't writes, which the database never sees, and
    // one that is. One at a time, as the page sends them.
    const statuses: number[] = [];
    for (let write = 0; write < 119; write++) statuses.push((await postAnswers(page, { sessionId: id })).status());
    expect(statuses).toEqual(Array(119).fill(400));
    expect((await postAnswers(page, { sessionId: id, answers: { f01: 3 } })).status()).toBe(200);
    const refused = await postAnswers(page, { sessionId: id, answers: { f01: 5 } });
    expect(refused.status()).toBe(429);
    expect(Number(refused.headers()['retry-after'])).toBeGreaterThan(0);
    expect(await refused.json()).toMatchObject({
      error: 'You’re answering faster than we can save. Wait a few seconds; your answers are kept.',
    });
    expect(await storedAnswers(id)).toEqual({ f01: 3 });
  });

  test('S541-16 before any test, each of the four is not started, with Start only', async ({ page }) => {
    await brandPerson(page, 'first-visit');
    await startBrand(page);
    await expect(page.getByText('You haven’t started a test yet.')).toBeVisible();
    for (const title of Object.values(FIXTURE_TESTS)) {
      const card = testCard(page, title);
      await expect(card.getByRole('button', { name: `Start ${title}` })).toBeVisible();
      await expect(card.getByRole('link', { name: /See results/ })).toHaveCount(0);
      await expect(card.getByRole('button', { name: /Retake/ })).toHaveCount(0);
    }
  });

  test('S541-17 without consent, the tests and a test’s link lead to the start page', async ({ page }) => {
    await brandPerson(page, 'no-consent');
    await page.goto('/brand/tests');
    await expect(page).toHaveURL(/\/brand\/start$/);
    await page.goto('/brand/tests/00000000-0000-4000-a000-000000000001');
    await expect(page).toHaveURL(/\/brand\/start$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Start your brand book' })).toBeVisible();
  });

  test('S541-18 cancelling a retake changes nothing', async ({ page }) => {
    await brandPerson(page, 'cancel-retake');
    await startBrand(page);
    const first = await finishArchetypes(page);
    await page.goto('/brand/tests');
    const card = testCard(page, FIXTURE_TESTS.archetypes);
    await (await hydrated(card.getByRole('button', { name: `Retake ${FIXTURE_TESTS.archetypes}` }))).click();
    const dialog = page.getByRole('dialog', { name: `Retake ${FIXTURE_TESTS.archetypes}?` });
    await expect(dialog).toContainText('Your earlier result is kept');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    await page.reload();
    await expect(card.getByText('Done', { exact: true })).toBeVisible();
    await expect(card.getByRole('link', { name: /See results/ })).toHaveAttribute(
      'href',
      `/brand/tests/${first}/results`,
    );
    await expect(card.getByRole('link', { name: /Continue/ })).toHaveCount(0);
  });

  test('S541-19 Save and finish later goes back to the tests, and Continue opens where it stopped', async ({
    page,
  }) => {
    await brandPerson(page, 'later');
    await startBrand(page);
    const id = await openTest(page, FIXTURE_TESTS.archetypes);
    await answerStatements(page, 1, 2, 'Disagree');
    await page.getByRole('link', { name: 'Save and finish later' }).click();
    const card = testCard(page, FIXTURE_TESTS.archetypes);
    await expect(card.getByText('In progress')).toBeVisible();
    await expect(card).toContainText('2 of 6 answered');
    await card.getByRole('link', { name: /Continue/ }).click();
    await expect(page).toHaveURL(new RegExp(`/brand/tests/${id}$`));
    await expect(statement(page, 2).getByRole('radio', { name: 'Disagree', exact: true })).toBeChecked();
    await expect(page.getByText('2 of 6 answered').filter({ visible: true })).toBeVisible();
  });

  test('S541-20 a test is taken and finished with the keyboard alone', async ({ page }) => {
    await brandPerson(page, 'keyboard');
    await startBrand(page);
    await openTest(page, FIXTURE_TESTS.values);
    // The fixture values exercise's scale: Not me, A little, Somewhat, Mostly, Very much me.
    const first = await hydrated(statement(page, 1).getByRole('radio', { name: 'Not me', exact: true }));
    await first.focus();
    for (let number = 1; number <= 3; number++) {
      // Arrow keys move along the scale and choose; Tab goes on to the next statement.
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await expect(statement(page, number).getByRole('radio', { name: 'Somewhat', exact: true })).toBeChecked();
      await page.keyboard.press('Tab');
    }
    await expect(page.getByText('All answers saved.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Finish and see results' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/results$/);
    await expect(page.getByRole('heading', { level: 1, name: /Fixture values exercise: your results/ })).toBeVisible();
  });

  test('S541-21 no serious accessibility violation on the start, a test and a result, light and dark', async ({
    page,
  }) => {
    // Many axe scans in a row (light and dark, several pages): each takes about 5 s in Edge on CI's runners, so this
    // ran at the 60 s limit and timed out now and then (#706).
    test.slow();
    await brandPerson(page, 'axe');
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto('/brand/start');
      await (await hydrated(page.getByRole('button', { name: 'Agree and continue' }))).click();
      await expect(page.getByText('Choose where you are in your career.')).toBeVisible();
      await expectNoSeriousA11yViolations(page);
    }
    await startBrand(page);
    const id = await finishArchetypes(page);
    await page.goto('/brand/tests');
    const open = await openTest(page, FIXTURE_TESTS.professional);
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const path of ['/brand/tests', `/brand/tests/${open}`, `/brand/tests/${id}/results`]) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expectNoSeriousA11yViolations(page);
      }
    }
  });

  test.describe('on a 390 px phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('S541-22 on a phone, the start, a test and a result fit the screen and answer to touch', async ({ page }) => {
      await brandPerson(page, 'phone');
      const fits = async () => {
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, page.url()).toBeLessThanOrEqual(0);
      };
      await page.goto('/brand/start');
      await expect(page.getByRole('heading', { level: 1, name: 'Start your brand book' })).toBeVisible();
      await fits();
      await startBrand(page);
      await fits();
      await openTest(page, FIXTURE_TESTS.bigFive);
      await fits();
      for (let number = 1; number <= 4; number++)
        await statement(page, number).getByRole('radio', { name: 'Strongly agree', exact: true }).tap();
      await expect(page.getByText('All answers saved.')).toBeVisible();
      await page.getByRole('button', { name: 'Finish and see results' }).tap();
      await expect(page).toHaveURL(/\/results$/);
      await expect(page.getByRole('region', { name: 'Your scores' })).toBeVisible();
      await fits();
    });
  });

  test('S541-23 closing the tab keeps every answer, and the test opens again where it stopped', async ({
    page,
    context,
  }) => {
    await brandPerson(page, 'resume');
    await startBrand(page);
    const id = await openTest(page, FIXTURE_TESTS.archetypes);
    await answerStatements(page, 1, 3, 'Agree');
    await page.close({ runBeforeUnload: true });

    const again = await context.newPage();
    await again.goto('/brand/tests');
    const card = testCard(again, FIXTURE_TESTS.archetypes);
    await expect(card).toContainText('3 of 6 answered');
    await card.getByRole('link', { name: /Continue/ }).click();
    await expect(again).toHaveURL(new RegExp(`/brand/tests/${id}$`));
    for (let number = 1; number <= 3; number++)
      await expect(statement(again, number).getByRole('radio', { name: 'Agree', exact: true })).toBeChecked();
    await expect(statement(again, 4).getByRole('radio', { checked: true })).toHaveCount(0);

    // A typed answer goes as the tab closes, before its pause is over.
    await again.goto('/brand/tests');
    await openTest(again, FIXTURE_TESTS.professional);
    const session = sessionIdOf(again);
    await again.getByLabel('Fixture question: your role?').fill('Typed just before closing');
    await again.close({ runBeforeUnload: true });
    await expect.poll(async () => (await storedAnswers(session)).role).toBe('Typed just before closing');
  });
});
