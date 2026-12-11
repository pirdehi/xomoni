import type { Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { FIXTURE_TESTS, brandPerson, testCard } from './support/brand';
import {
  FAKE_QUESTIONS,
  MARKERS,
  analysesOf,
  finishedInterview,
  freeAiCalls,
  stageOf,
  takeTest,
  testedPerson,
  turnsOf,
  useAiCalls,
} from './support/brand-ai';
import { PASSWORD, passwordInput, submit } from './support/flows';
import { hydrated } from './support/hydration';
import { expect, test } from './support/test';

// The interview and the three analyses (#542), against the local stack with the synthetic seed's made-up tests and
// prompts, and the fake AI that playwright.config.ts runs the site with: its six questions, its made-up analyses, and
// every failure played with a marker in the person's own data. A person gets to the interview through the database's
// own functions, as themselves; the interview and the analyses are then used as a person uses them.

/** The page's own message (Next.js's route announcer is an alert too, outside the page's main). */
const alertOf = (page: Page) => page.getByRole('main').getByRole('alert').filter({ visible: true });

/** The site's own not-found page. */
const notFoundText = (page: Page) => page.getByText('This page could not be found.');

/** The analyses page's card of one analysis. */
const card = (page: Page, name: 'Archetype analysis' | 'Personality analysis' | 'Professional analysis') =>
  page.getByRole('region', { name });

const ALL_CARDS = ['Archetype analysis', 'Personality analysis', 'Professional analysis'] as const;

/** The answer box of the interview's current question. */
const answerBox = (page: Page) => page.getByRole('textbox', { name: 'Your answer' });

/** Answers the interview's current question with `text` and goes on (or finishes, on the last). */
async function answer(page: Page, text: string): Promise<void> {
  await (await hydrated(answerBox(page))).fill(text);
  await page.getByRole('button', { name: /^Save and (continue|finish)$/ }).click();
}

/** Opens the interview and waits for question `number` (1-based) of six. */
async function atQuestion(page: Page, number: number): Promise<void> {
  await expect(page.getByText(`Question ${String(number)} of 6`)).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: FAKE_QUESTIONS[number - 1] })).toBeVisible();
}

/** Waits until each of the three analyses is ready to read. */
async function allReady(page: Page): Promise<void> {
  for (const name of ALL_CARDS)
    await expect(card(page, name).getByRole('link', { name: `Read your ${name.toLowerCase()}` })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'ready' })).toHaveText('3 of 3 ready.');
}

test.describe('the interview and the three analyses (#542)', { tag: ['@task-542'] }, () => {
  test('S542-01 a person answers the brand AI’s six questions one at a time and goes on to their analyses', async ({
    page,
  }) => {
    const { id } = await testedPerson(page, 'interview');
    await page.goto('/brand/tests');
    await page.getByRole('link', { name: 'Go on to your interview' }).click();
    await expect(page).toHaveURL(/\/brand\/interview$/);
    await expect(page.getByText('Brand insight, not a diagnosis.').filter({ visible: true })).toBeVisible();
    await atQuestion(page, 1);
    await answer(page, '  Clear API guides,\nwith numbers.');
    for (let number = 2; number <= 6; number++) {
      await atQuestion(page, number);
      await answer(page, `Answer ${String(number)}.`);
    }
    await expect(page).toHaveURL(/\/brand\/analyses$/);
    const turns = await turnsOf(id);
    expect(turns.filter((turn) => turn.role === 'assistant').map((turn) => turn.content)).toEqual([...FAKE_QUESTIONS]);
    expect(turns.filter((turn) => turn.role === 'user').map((turn) => turn.content)).toEqual([
      '  Clear API guides,\nwith numbers.',
      'Answer 2.',
      'Answer 3.',
      'Answer 4.',
      'Answer 5.',
      'Answer 6.',
    ]);
    expect(['interviewed', 'analysed']).toContain(await stageOf(id));
  });

  test('S542-02 the three analyses are made one after another, each ready with its date', async ({ page }) => {
    const { id, client } = await testedPerson(page, 'analyses');
    const interview = await finishedInterview(client);
    expect(await stageOf(id)).toBe('interviewed');
    await page.goto('/brand/analyses');
    await expect(page.getByRole('heading', { level: 1, name: 'Your analyses' })).toBeVisible();
    await allReady(page);
    const today = new Date().toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
    for (const name of ALL_CARDS) await expect(card(page, name)).toContainText(`Made on ${today}.`);
    const analyses = await analysesOf(id);
    expect(analyses.map((row) => row.kind).sort()).toEqual(['archetype', 'personality', 'professional']);
    for (const row of analyses) {
      expect(row.inputs.interview).toBe(interview);
      expect(Object.keys(row.inputs.sessions ?? {}).sort()).toEqual([
        'archetypes',
        'big-five',
        'professional',
        'values',
      ]);
    }
    expect(await stageOf(id)).toBe('analysed');
  });

  test('S542-03 a person reads one analysis, read-only, as brand insight', async ({ page }) => {
    const { client } = await testedPerson(page, 'read');
    await finishedInterview(client);
    await page.goto('/brand/analyses');
    await allReady(page);
    await card(page, 'Archetype analysis').getByRole('link', { name: 'Read your archetype analysis' }).click();
    await expect(page).toHaveURL(/\/brand\/analyses\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Archetype analysis' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Your archetype analysis' })).toBeVisible();
    await expect(page.getByText(/^Made up by the fake AI for tests/)).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: 'A first made-up insight' })).toBeVisible();
    await expect(page.getByText('Brand insight, not a diagnosis.').filter({ visible: true })).toBeVisible();
    await expect(page.getByRole('textbox')).toHaveCount(0);
    await page.getByRole('link', { name: 'All your analyses' }).click();
    await expect(page).toHaveURL(/\/brand\/analyses$/);
  });

  test('S542-04 after a test is retaken, Update my analyses makes new ones and keeps the old', async ({ page }) => {
    const { id, client } = await testedPerson(page, 'update');
    await finishedInterview(client);
    await page.goto('/brand/analyses');
    await allReady(page);
    const first = await analysesOf(id);
    const values = await takeTest(client, 'values', 2);
    await page.reload();
    for (const name of ALL_CARDS) await expect(card(page, name).getByText('Out of date')).toBeVisible();
    await (await hydrated(page.getByRole('button', { name: 'Update my analyses' }))).click();
    const dialog = page.getByRole('dialog', { name: 'Update your analyses?' });
    await expect(dialog).toContainText('Your current analyses are kept');
    await dialog.getByRole('button', { name: 'Update my analyses' }).click();
    await allReady(page);
    await expect(page.getByText('Out of date')).toHaveCount(0);
    const all = await analysesOf(id);
    expect(all).toHaveLength(6);
    expect(all.slice(0, 3).every((row) => row.inputs.sessions?.values === values)).toBe(true);
    const archetype = card(page, 'Archetype analysis');
    await expect(archetype.getByRole('heading', { name: 'Earlier versions, kept' })).toBeVisible();
    const older = first.find((row) => row.kind === 'archetype');
    await archetype.getByRole('list').getByRole('link').first().click();
    await expect(page).toHaveURL(new RegExp(`/brand/analyses/${older?.id ?? 'missing'}$`));
    await expect(page.getByRole('heading', { level: 1, name: 'Archetype analysis' })).toBeVisible();
  });

  test('S542-05 after a test is retaken, the interview can be taken again and the first one is kept', async ({
    page,
  }) => {
    const { id, client } = await testedPerson(page, 'retake-interview');
    await finishedInterview(client);
    await takeTest(client, 'archetypes', 5);
    await page.goto('/brand/interview');
    await expect(page.getByText(/Your interview is done/)).toBeVisible();
    await (await hydrated(page.getByRole('button', { name: 'Retake the interview' }))).click();
    const dialog = page.getByRole('dialog', { name: 'Retake the interview?' });
    await expect(dialog).toContainText('This interview and its answers are kept.');
    await dialog.getByRole('button', { name: 'Retake the interview' }).click();
    await atQuestion(page, 1);
    const turns = await turnsOf(id);
    expect(turns).toHaveLength(18);
    expect(turns.slice(0, 12).filter((turn) => turn.role === 'user')).toHaveLength(6);
  });

  test('S542-06 an empty answer is refused on the page and nothing is stored', async ({ page }) => {
    const { id } = await testedPerson(page, 'empty-answer');
    await page.goto('/brand/interview');
    await atQuestion(page, 1);
    await (await hydrated(answerBox(page))).fill('   ');
    await page.getByRole('button', { name: 'Save and continue' }).click();
    await expect(page.getByText('Write an answer before you go on.')).toBeVisible();
    await atQuestion(page, 1);
    expect((await turnsOf(id)).filter((turn) => turn.role === 'user')).toHaveLength(0);
  });

  test('S542-07 an answer over 2,000 characters is refused, and one of 2,000 is saved', async ({ page }) => {
    const { id } = await testedPerson(page, 'long-answer');
    await page.goto('/brand/interview');
    await atQuestion(page, 1);
    await answer(page, 'x'.repeat(2001));
    await expect(page.getByText('Keep your answer to 2,000 characters.')).toBeVisible();
    expect((await turnsOf(id)).filter((turn) => turn.role === 'user')).toHaveLength(0);
    await answer(page, 'y'.repeat(2000));
    await atQuestion(page, 2);
    expect((await turnsOf(id)).filter((turn) => turn.role === 'user').map((turn) => turn.content.length)).toEqual([
      2000,
    ]);
  });

  test('S542-08 the analyses wait for a finished interview, and an analysis address that isn’t one is not found', async ({
    page,
  }) => {
    await testedPerson(page, 'not-yet');
    await page.goto('/brand/analyses');
    await expect(page).toHaveURL(/\/brand\/interview$/);
    await atQuestion(page, 1);
    for (const path of ['/brand/analyses/not-an-id', '/brand/analyses/00000000-0000-4000-8000-000000000000']) {
      await page.goto(path);
      await expect(notFoundText(page), path).toBeVisible();
    }
  });

  test('S542-09 an answer from a page behind another tab is refused, and Reload goes on where the person is', async ({
    page,
    context,
  }) => {
    const { id } = await testedPerson(page, 'two-tabs');
    await page.goto('/brand/interview');
    await atQuestion(page, 1);
    const other = await context.newPage();
    await other.goto('/brand/interview');
    await atQuestion(other, 1);
    await answer(other, 'From the second tab.');
    await atQuestion(other, 2);
    await answer(page, 'From the first tab.');
    await expect(alertOf(page)).toContainText('Your interview changed in another tab.');
    await alertOf(page).getByRole('button', { name: 'Reload' }).click();
    await atQuestion(page, 2);
    expect((await turnsOf(id)).filter((turn) => turn.role === 'user').map((turn) => turn.content)).toEqual([
      'From the second tab.',
    ]);
  });

  test('S542-10 the brand AI is busy as the interview starts: a calm message, Try again, then the questions', async ({
    page,
  }) => {
    const { id, client } = await testedPerson(page, 'busy', `${MARKERS.busy} Be known for clear writing`);
    await page.goto('/brand/interview');
    await expect(alertOf(page)).toContainText('Xomoni’s brand AI is busy just now. Try again in a minute');
    await expect(alertOf(page)).not.toContainText('429');
    expect(await turnsOf(id)).toEqual([]);
    await client.from('brand_profiles').update({ goal: 'Be known for clear writing' }).eq('user_id', id);
    await alertOf(page).getByRole('button', { name: 'Try again' }).click();
    await atQuestion(page, 1);
    expect(await turnsOf(id)).toHaveLength(6);
  });

  test('S542-11 the brand AI times out on the analyses: each says so with Try again, and nothing is kept', async ({
    page,
  }) => {
    const { id, client } = await testedPerson(page, 'timeout');
    await finishedInterview(client, [`${MARKERS.timeout} Clear docs.`]);
    await page.goto('/brand/analyses');
    for (const name of ALL_CARDS) {
      const alert = card(page, name).getByRole('alert');
      await expect(alert).toContainText('busy just now. Try again in a minute');
      await expect(alert.getByRole('button', { name: 'Try again' })).toBeVisible();
    }
    expect(await analysesOf(id)).toEqual([]);
  });

  test('S542-12 an answer from the brand AI that isn’t JSON: try again, with none of its words shown', async ({
    page,
  }) => {
    const { id, client } = await testedPerson(page, 'invalid-json');
    await finishedInterview(client, [`${MARKERS.invalidJson} Clear docs.`]);
    await page.goto('/brand/analyses');
    for (const name of ALL_CARDS)
      await expect(card(page, name).getByRole('alert')).toContainText('didn’t come out right this time. Try again.');
    await expect(page.getByText('This is not JSON')).toHaveCount(0);
    expect(await analysesOf(id)).toEqual([]);
  });

  test('S542-13 once the day’s AI calls run out, the analysis made is kept and the others come back tomorrow', async ({
    page,
  }) => {
    const { id, client } = await testedPerson(page, 'budget');
    await finishedInterview(client);
    await useAiCalls(id, 1);
    await page.goto('/brand/analyses');
    await expect(
      card(page, 'Archetype analysis').getByRole('link', { name: 'Read your archetype analysis' }),
    ).toBeVisible();
    for (const name of ['Personality analysis', 'Professional analysis'] as const)
      await expect(card(page, name).getByRole('alert')).toContainText('Come back tomorrow');
    expect((await analysesOf(id)).map((row) => row.kind)).toEqual(['archetype']);
    await freeAiCalls(id);
    await card(page, 'Personality analysis').getByRole('button', { name: 'Try again' }).click();
    await expect(
      card(page, 'Personality analysis').getByRole('link', { name: 'Read your personality analysis' }),
    ).toBeVisible();
    await expect(card(page, 'Professional analysis').getByRole('alert')).toBeVisible();
    await expect(card(page, 'Archetype analysis').getByRole('link')).toBeVisible();
    expect((await analysesOf(id)).map((row) => row.kind).sort()).toEqual(['archetype', 'personality']);
  });

  test('S542-14 a visitor who isn’t signed in is sent to sign in, and back to the interview after', async ({
    page,
  }) => {
    const { email } = await testedPerson(page, 'signed-out');
    await page.context().clearCookies();
    await page.goto('/brand/analyses');
    await expect(page).toHaveURL(/\/login\?next=%2Fbrand%2Fanalyses$/);
    await page.goto('/brand/interview');
    await expect(page).toHaveURL(/\/login\?next=%2Fbrand%2Finterview$/);
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Sign in');
    await expect(page).toHaveURL(/\/brand\/interview$/);
    await atQuestion(page, 1);
  });

  test('S542-15 another person’s analysis is not found, and nothing of it is shown', async ({ page, browser }) => {
    const { id, client } = await testedPerson(page, 'owner');
    await finishedInterview(client);
    await page.goto('/brand/analyses');
    await allReady(page);
    const [mine] = await analysesOf(id);
    const other = await browser.newContext();
    const stranger = await other.newPage();
    await brandPerson(stranger, 'stranger');
    await stranger.goto(`/brand/analyses/${mine?.id ?? 'missing'}`);
    await expect(notFoundText(stranger)).toBeVisible();
    await expect(stranger.getByText(/fake AI/)).toHaveCount(0);
    await other.close();
  });

  test('S542-16 with the brand book switched off, the interview, the analyses and an analysis answer 404', async ({
    page,
    context,
  }) => {
    const { id, client } = await testedPerson(page, 'switched-off');
    await finishedInterview(client);
    await page.goto('/brand/analyses');
    await allReady(page);
    const [one] = await analysesOf(id);
    await context.addCookies([{ name: 'xomoni-e2e-brand-book', value: 'off', url: new URL(page.url()).origin }]);
    for (const path of ['/brand/interview', '/brand/analyses', `/brand/analyses/${one?.id ?? 'missing'}`]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(notFoundText(page), path).toBeVisible();
    }
  });

  test('S542-17 an answer that looks like HTML is kept as typed and shown as text, never run', async ({ page }) => {
    const { id } = await testedPerson(page, 'html-answer');
    const html = '<img src=x onerror="document.title=\'pwned\'"><script>document.title="pwned"</script>';
    await page.goto('/brand/interview');
    await atQuestion(page, 1);
    await answer(page, html);
    for (let number = 2; number <= 6; number++) {
      await atQuestion(page, number);
      await answer(page, `Answer ${String(number)}.`);
    }
    await expect(page).toHaveURL(/\/brand\/analyses$/);
    expect((await turnsOf(id)).find((turn) => turn.role === 'user')?.content).toBe(html);
    await page.goto('/brand/interview');
    const answers = page.getByRole('region', { name: 'Your answers' });
    await expect(answers.getByText(html)).toBeVisible();
    await expect(answers.locator('img')).toHaveCount(0);
    expect(await page.title()).not.toBe('pwned');
  });

  test('S542-18 before all four tests are done there is no way to the interview, and its address leads back', async ({
    page,
  }) => {
    await brandPerson(page, 'not-tested');
    await page.goto('/brand/start');
    const form = page.getByRole('form', { name: 'Start your brand book' });
    await hydrated(form.getByRole('button', { name: 'Agree and continue' }));
    await form.getByLabel('What do you want your brand to do for you?').fill('Be known for clear writing');
    await form.getByLabel('Your role').fill('Technical writer');
    await form.getByRole('radio', { name: 'Mid-career' }).check();
    await form.getByRole('checkbox', { name: 'I am 18 or over.' }).check();
    await form.getByRole('checkbox', { name: /I agree to how my brand data is used/ }).check();
    await form.getByRole('button', { name: 'Agree and continue' }).click();
    await expect(page).toHaveURL(/\/brand\/tests$/);
    await expect(testCard(page, FIXTURE_TESTS.archetypes)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Go on to your interview' })).toHaveCount(0);
    // The tests' build has the five tests on, so the interview's address leads to them (#635).
    await page.goto('/brand/interview');
    await expect(page).toHaveURL(/\/brand\/tests\/v2$/);
  });

  test('S542-19 the first visit writes the questions once; reloading asks for none again', async ({ page }) => {
    const { id } = await testedPerson(page, 'first-visit');
    await page.goto('/brand/interview');
    await atQuestion(page, 1);
    await expect(page.getByRole('progressbar')).toBeVisible();
    expect(await turnsOf(id)).toEqual(FAKE_QUESTIONS.map((content) => ({ role: 'assistant', content })));
    await page.reload();
    await atQuestion(page, 1);
    expect(await turnsOf(id)).toHaveLength(6);
  });

  test('S542-20 Cancel on Retake the interview changes nothing', async ({ page }) => {
    const { id, client } = await testedPerson(page, 'cancel-retake');
    await finishedInterview(client);
    await takeTest(client, 'values', 2);
    await page.goto('/brand/interview');
    await (await hydrated(page.getByRole('button', { name: 'Retake the interview' }))).click();
    await page.getByRole('dialog', { name: 'Retake the interview?' }).getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Your answers' })).toContainText('My answer 6.');
    await page.reload();
    await expect(page.getByText(/Your interview is done/)).toBeVisible();
    expect(await turnsOf(id)).toHaveLength(12);
  });

  test('S542-21 Cancel on Update my analyses makes nothing, and they stay out of date', async ({ page }) => {
    const { id, client } = await testedPerson(page, 'cancel-update');
    await finishedInterview(client);
    await page.goto('/brand/analyses');
    await allReady(page);
    await takeTest(client, 'big-five', 2);
    await page.reload();
    await (await hydrated(page.getByRole('button', { name: 'Update my analyses' }))).click();
    await page.getByRole('dialog', { name: 'Update your analyses?' }).getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(card(page, 'Archetype analysis').getByText('Out of date')).toBeVisible();
    expect(await analysesOf(id)).toHaveLength(3);
  });

  test('S542-22 the interview by keyboard only: Tab to the answer, type, Enter on Save, focus on the next question', async ({
    page,
  }) => {
    const { id } = await testedPerson(page, 'keyboard');
    await page.goto('/brand/interview');
    await atQuestion(page, 1);
    await hydrated(answerBox(page));
    await answerBox(page).focus();
    await page.keyboard.type('Typed with the keyboard.');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Save and continue' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 2, name: FAKE_QUESTIONS[1] })).toBeFocused();
    expect((await turnsOf(id)).filter((turn) => turn.role === 'user').map((turn) => turn.content)).toEqual([
      'Typed with the keyboard.',
    ]);
  });

  test('S542-23 no serious accessibility violation on the analyses, one analysis and the interview, light and dark', async ({
    page,
  }) => {
    const { client } = await testedPerson(page, 'axe');
    await finishedInterview(client);
    await page.goto('/brand/analyses');
    await allReady(page);
    const read = card(page, 'Archetype analysis').getByRole('link', { name: 'Read your archetype analysis' });
    const href = (await read.getAttribute('href')) ?? '';
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const path of ['/brand/analyses', href]) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expectNoSeriousA11yViolations(page);
      }
    }
    // A retaken test: the finished interview offers a retake, whose first question shows its message.
    await takeTest(client, 'values', 2);
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto('/brand/interview');
      await expect(page.getByRole('region', { name: 'Your answers' })).toBeVisible();
      await expectNoSeriousA11yViolations(page);
    }
    await (await hydrated(page.getByRole('button', { name: 'Retake the interview' }))).click();
    await page
      .getByRole('dialog', { name: 'Retake the interview?' })
      .getByRole('button', { name: 'Retake the interview' })
      .click();
    await atQuestion(page, 1);
    await page.getByRole('button', { name: 'Save and continue' }).click();
    await expect(page.getByText('Write an answer before you go on.')).toBeVisible();
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await expectNoSeriousA11yViolations(page);
    }
  });

  test.describe('on a 390 px phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('S542-24 on a phone, the interview, the analyses and an analysis fit the screen and answer to touch', async ({
      page,
    }) => {
      const { client } = await testedPerson(page, 'phone');
      const fits = async () => {
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, page.url()).toBeLessThanOrEqual(0);
      };
      await page.goto('/brand/interview');
      await atQuestion(page, 1);
      await fits();
      await (await hydrated(answerBox(page))).fill('Answered on a phone.');
      await page.getByRole('button', { name: 'Save and continue' }).tap();
      await atQuestion(page, 2);
      await finishedInterview(client);
      await page.goto('/brand/analyses');
      await allReady(page);
      await fits();
      await card(page, 'Professional analysis').getByRole('link', { name: 'Read your professional analysis' }).tap();
      await expect(page.getByRole('heading', { level: 1, name: 'Professional analysis' })).toBeVisible();
      await fits();
    });
  });

  test('S542-25 closing the tab mid-interview keeps every answer, and the interview opens at the next question', async ({
    page,
    context,
  }) => {
    const { id } = await testedPerson(page, 'resume');
    await page.goto('/brand/interview');
    await atQuestion(page, 1);
    await answer(page, 'First answer.');
    await atQuestion(page, 2);
    await answer(page, 'Second answer.');
    await atQuestion(page, 3);
    await page.close();
    const again = await context.newPage();
    await again.goto('/brand/interview');
    await atQuestion(again, 3);
    const turns = await turnsOf(id);
    expect(turns.filter((turn) => turn.role === 'assistant')).toHaveLength(6);
    expect(turns.filter((turn) => turn.role === 'user').map((turn) => turn.content)).toEqual([
      'First answer.',
      'Second answer.',
    ]);
  });

  test('S542-26 an analysis made before the tab closed is kept, and the page makes only the missing ones', async ({
    page,
  }) => {
    const { id, client } = await testedPerson(page, 'resume-analyses');
    await finishedInterview(client);
    await useAiCalls(id, 1);
    await page.goto('/brand/analyses');
    await expect(
      card(page, 'Archetype analysis').getByRole('link', { name: 'Read your archetype analysis' }),
    ).toBeVisible();
    await page.close();
    await freeAiCalls(id);
    const again = await page.context().newPage();
    await again.goto('/brand/analyses');
    await allReady(again);
    const analyses = await analysesOf(id);
    expect(analyses.map((row) => row.kind).sort()).toEqual(['archetype', 'personality', 'professional']);
  });
});
