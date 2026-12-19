import type { Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { createConfirmedUser } from './support/admin';
import { brandBookOff, brandPerson, seedBrandStage } from './support/brand';
import {
  V2_TESTS,
  giveV2Consent,
  postV2Answers,
  seedV2Tests,
  startV2Test,
  storedV2Answers,
  takeOf,
  v2Person,
  v2Statement,
  v2Step,
} from './support/brand-v2';
import { PASSWORD, passwordInput, signInToDashboard, submit, uniqueEmail } from './support/flows';
import { hydrated } from './support/hydration';
import { expect, test } from './support/test';

// The five tests' pages (#617), against the local stack with the synthetic seed's made-up tests in contract v2: the
// overview, a test started at basic, every answer saved as it is given under the contract's keys and picked up where it
// stopped, a level finished with its done state, the same take continued to advanced (open to everyone until the
// payment task, #620), a gated section with its opt-in, mood checks and support card,
// the sources list, and what the site refuses: an answer that doesn't fit, another person's take, a visitor, and
// everything while the brand book is off. playwright.config.ts sets BRAND_TESTS_V2=on.

/** The page's own message (Next.js's route announcer is an alert too, outside the page's main). */
const alertOf = (page: Page) => page.getByRole('main').getByRole('alert').filter({ visible: true });

/** The site's own not-found page. */
const notFoundText = (page: Page) => page.getByText('This page could not be found.');

/** Answers the personality test's four basic statements with `label`, waiting for each to be saved. */
async function answerPersonality(page: Page, label = 'Agree', count = 4): Promise<void> {
  await hydrated(v2Statement(page, 1).getByRole('radio', { name: label, exact: true }));
  for (let number = 1; number <= count; number++)
    await v2Statement(page, number).getByRole('radio', { name: label, exact: true }).check();
  await expect(page.getByText('All answers saved.')).toBeVisible();
}

/** The take of `key` of the person signed in as `id`; fails when there is none. */
async function take(id: string, key: string) {
  const found = await takeOf(id, key);
  if (!found) throw new Error(`no take of ${key}`);
  return found;
}

test.describe('the five tests’ pages (#617)', { tag: ['@task-617'] }, () => {
  test('S617-01 a person starts a test at basic, and each answer is stored as given', async ({ page }) => {
    const { id } = await v2Person(page, 'start');
    await startV2Test(page, 'personality', V2_TESTS.personality);
    await expect(page.getByText('Basic level').first()).toBeVisible();
    await answerPersonality(page, 'Agree', 2);
    const found = await take(id, 'personality');
    expect(found.level).toBe('basic');
    await expect.poll(() => storedV2Answers(found.id)).toEqual({ p01: 4, p02: 4 });
    await page.reload();
    await expect(v2Statement(page, 2).getByRole('radio', { name: 'Agree', exact: true })).toBeChecked();
  });

  test('S617-02 cards are sorted, then ranked, and a prompt is written, each kept under its key', async ({ page }) => {
    const { id } = await v2Person(page, 'cards');
    await startV2Test(page, 'values-why', V2_TESTS.values);
    const intro = page.getByText("Synthetic test data. Not Xomoni's values test.");
    await expect(intro).toBeVisible();
    for (let number = 1; number <= 4; number++)
      await v2Statement(page, number).getByRole('radio', { name: 'Like me', exact: true }).check();
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText('Part 2 of 3')).toBeVisible();
    // The test's intro opens its first page only.
    await expect(intro).toHaveCount(0);
    const pile = (card: string) => page.getByRole('radiogroup', { name: card });
    await pile('Synthetic card 1').getByRole('radio', { name: 'Synthetic pile: very' }).check();
    await expect(pile('Synthetic card 2').getByRole('radio', { name: 'Synthetic pile: very (full)' })).toBeDisabled();
    await pile('Synthetic card 2').getByRole('radio', { name: 'Synthetic pile: some' }).check();
    await pile('Synthetic card 3').getByRole('radio', { name: 'Synthetic pile: less' }).check();
    const ranking = page.getByRole('region', { name: 'Rank your top 2' });
    await ranking.getByRole('button', { name: 'Add Synthetic card 2 to your ranking' }).click();
    await ranking.getByRole('button', { name: 'Add Synthetic card 1 to your ranking' }).click();
    await ranking.getByRole('button', { name: 'Move Synthetic card 1 up' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('textbox', { name: /Synthetic written prompt 1/ }).fill('A made-up answer.');
    await page.getByRole('textbox', { name: /Synthetic written prompt 1/ }).blur();
    await expect(page.getByText('All answers saved.')).toBeVisible();
    const found = await take(id, 'values-why');
    await expect
      .poll(() => storedV2Answers(found.id))
      .toEqual({
        v01: 5,
        v02: 5,
        v03: 5,
        v04: 5,
        'c-amber': 'very',
        'c-basil': 'some',
        'c-cedar': 'less',
        'value-cards': { order: ['c-amber', 'c-basil'] },
        'why-basic': { text: 'A made-up answer.', private: true },
      });
  });

  test('S617-03 finishing basic shows it done, the way on to advanced with no paywall, and the test’s sources', async ({
    page,
  }) => {
    const { id } = await v2Person(page, 'finish');
    await startV2Test(page, 'personality', V2_TESTS.personality);
    await answerPersonality(page);
    await page.getByRole('button', { name: 'Finish the basic level' }).click();
    const done = page.getByRole('region', { name: 'Basic level done' });
    await expect(done).toBeVisible();
    await expect(done).toContainText('4 more questions');
    await expect(done.getByRole('button', { name: 'Continue to advanced' })).toBeEnabled();
    await expect(done.getByRole('link', { name: V2_TESTS.values })).toHaveAttribute(
      'href',
      '/brand/tests/v2/values-why',
    );
    await expect(page.getByRole('main')).not.toContainText(/[$€£]|Available with|locked/i);
    const sources = page.getByRole('region', { name: 'Scientific and research sources' });
    const link = sources.getByRole('link').first();
    await expect(link).toHaveAttribute('rel', 'nofollow noopener noreferrer');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(sources).toContainText('Synthetic credit');
    expect(await take(id, 'personality')).toMatchObject({ level: 'basic', status: 'completed' });
  });

  test('S617-04 an answer changed replaces the old one, after a reload too', async ({ page }) => {
    const { id } = await v2Person(page, 'change');
    await startV2Test(page, 'personality', V2_TESTS.personality);
    await answerPersonality(page, 'Agree', 1);
    await v2Statement(page, 1).getByRole('radio', { name: 'Disagree', exact: true }).check();
    await expect(page.getByText('All answers saved.')).toBeVisible();
    await page.reload();
    await expect(v2Statement(page, 1).getByRole('radio', { name: 'Disagree', exact: true })).toBeChecked();
    await expect.poll(async () => storedV2Answers((await take(id, 'personality')).id)).toEqual({ p01: 2 });
  });

  test('S617-05 an emptied answer is cleared from the database, and a skip undone', async ({ page }) => {
    const { id } = await v2Person(page, 'clear');
    await startV2Test(page, 'values-why', V2_TESTS.values);
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    const box = page.getByRole('textbox', { name: /Synthetic written prompt 1/ });
    await box.fill('Soon gone.');
    await box.blur();
    await expect(page.getByText('All answers saved.')).toBeVisible();
    await box.fill('');
    await box.blur();
    await page.getByRole('button', { name: 'Skip this question' }).click();
    await expect(page.getByText('You skipped this question.')).toBeVisible();
    await page.getByRole('button', { name: 'Answer it instead' }).click();
    await expect(page.getByText('All answers saved.')).toBeVisible();
    await expect.poll(async () => storedV2Answers((await take(id, 'values-why')).id)).toEqual({});
  });

  test('S617-06 an answer off the scale is refused with 422 and nothing is stored', async ({ page }) => {
    const { id } = await v2Person(page, 'off-scale');
    await startV2Test(page, 'personality', V2_TESTS.personality);
    const { id: session } = await take(id, 'personality');
    const refused = await postV2Answers(page, { test: 'personality', sessionId: session, answers: { p01: 9 } });
    expect(refused.status()).toBe(422);
    expect(await refused.json()).toMatchObject({ problems: { p01: 'Choose one point of the scale.' } });
    await expect.poll(() => storedV2Answers(session)).toEqual({});
  });

  test('S617-07 an advanced question, a card ranked from the wrong pile, or a score is refused', async ({ page }) => {
    const { id } = await v2Person(page, 'refusals');
    await startV2Test(page, 'values-why', V2_TESTS.values);
    const { id: session } = await take(id, 'values-why');
    const write = (answers: unknown) => postV2Answers(page, { test: 'values-why', sessionId: session, answers });
    const advanced = await write({ v05: 3 });
    expect(advanced.status()).toBe(422);
    expect(await advanced.json()).toMatchObject({ problems: { v05: 'This question is part of the advanced level.' } });
    const ranked = await write({ 'c-cedar': 'less', 'value-cards': { order: ['c-cedar'] } });
    expect(ranked.status()).toBe(422);
    expect(await ranked.json()).toMatchObject({ problems: { 'value-cards': 'Rank only cards from the piles shown.' } });
    const scored = await postV2Answers(page, {
      test: 'values-why',
      sessionId: session,
      answers: { v01: 3 },
      scores: { amber: 100 },
    });
    expect(scored.status()).toBe(400);
    await expect.poll(() => storedV2Answers(session)).toEqual({});
  });

  test('S617-08 finishing with questions left says how many, and the level stays open', async ({ page }) => {
    const { id } = await v2Person(page, 'left');
    await startV2Test(page, 'personality', V2_TESTS.personality);
    await answerPersonality(page, 'Agree', 3);
    await page.getByRole('button', { name: 'Finish the basic level' }).click();
    await expect(alertOf(page)).toContainText('Answer every question to finish: 1 is left.');
    // The one left is named, as a link to it.
    await alertOf(page)
      .getByRole('button', { name: /^4\. Synthetic/ })
      .click();
    await expect(v2Statement(page, 4).getByRole('radio').first()).toBeFocused();
    expect(await take(id, 'personality')).toMatchObject({ status: 'in_progress' });
  });

  test('S617-09 offline, an answer stays chosen with Try again, and is saved once back online', async ({
    page,
    context,
  }) => {
    const { id } = await v2Person(page, 'offline');
    await startV2Test(page, 'personality', V2_TESTS.personality);
    await hydrated(v2Statement(page, 1).getByRole('radio', { name: 'Agree', exact: true }));
    await context.setOffline(true);
    await v2Statement(page, 1).getByRole('radio', { name: 'Agree', exact: true }).check();
    await expect(alertOf(page)).toContainText('We couldn’t save that.');
    await expect(v2Statement(page, 1).getByRole('radio', { name: 'Agree', exact: true })).toBeChecked();
    await context.setOffline(false);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('All answers saved.')).toBeVisible();
    await expect.poll(async () => storedV2Answers((await take(id, 'personality')).id)).toEqual({ p01: 4 });
  });

  test('S617-10 a change the server can’t save keeps the old answer stored, and Try again saves the new', async ({
    page,
  }) => {
    const { id } = await v2Person(page, 'server-down');
    await startV2Test(page, 'personality', V2_TESTS.personality);
    await answerPersonality(page, 'Agree', 1);
    await page.route('**/api/brand/v2/answers', (route) =>
      route.fulfill({
        status: 503,
        json: {
          ok: false,
          error: 'We couldn’t save that. Check your connection and try again; your answers are kept.',
        },
      }),
    );
    await v2Statement(page, 1).getByRole('radio', { name: 'Neutral', exact: true }).check();
    await expect(alertOf(page)).toContainText('your answers are kept');
    const { id: session } = await take(id, 'personality');
    await expect.poll(() => storedV2Answers(session)).toEqual({ p01: 4 });
    await page.unroute('**/api/brand/v2/answers');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('All answers saved.')).toBeVisible();
    await expect.poll(() => storedV2Answers(session)).toEqual({ p01: 3 });
  });

  test('S617-11 too many writes says to wait, then the answer is saved by itself', async ({ page }) => {
    const { id } = await v2Person(page, 'slow-down');
    await startV2Test(page, 'personality', V2_TESTS.personality);
    let refused = false;
    await page.route('**/api/brand/v2/answers', async (route) => {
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
    await (await hydrated(v2Statement(page, 3).getByRole('radio', { name: 'Neutral', exact: true }))).check();
    await expect(alertOf(page)).toContainText('You’re answering faster than we can save.');
    await expect(page.getByText('All answers saved.')).toBeVisible();
    await expect.poll(async () => storedV2Answers((await take(id, 'personality')).id)).toEqual({ p03: 3 });
  });

  test('S617-12 a visitor is sent to sign in and back, and the route refuses them', async ({ page }) => {
    await seedV2Tests();
    const email = uniqueEmail('brand-v2-visitor');
    // Agreed already, as the person a link to a test is for: one who never agreed is sent to the start page after
    // signing in, which S617-17 proves.
    const userId = await createConfirmedUser(email, PASSWORD);
    await seedBrandStage(userId, 'started');
    // And to the five tests' own consent (#622), which a test's page asks for on the overview otherwise.
    await giveV2Consent(userId, 'tests');
    await page.goto('/brand/tests/v2/personality');
    await expect(page).toHaveURL(/\/login\?next=%2Fbrand%2Ftests%2Fv2%2Fpersonality$/);
    const refused = await postV2Answers(page, {
      test: 'personality',
      sessionId: '00000000-0000-4000-a000-000000000001',
      answers: { p01: 3 },
    });
    expect(refused.status()).toBe(401);
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Sign in');
    await expect(page).toHaveURL(/\/brand\/tests\/v2\/personality$/);
    await expect(page.getByRole('heading', { level: 1, name: V2_TESTS.personality })).toBeVisible();
  });

  test('S617-13 another person sees nothing of a take, and can’t write in it', async ({ page, browser }) => {
    const { id } = await v2Person(page, 'owner');
    await startV2Test(page, 'personality', V2_TESTS.personality);
    await answerPersonality(page, 'Agree', 1);
    const { id: session } = await take(id, 'personality');

    const otherContext = await browser.newContext();
    const other = await otherContext.newPage();
    try {
      await v2Person(other, 'intruder');
      await other.goto('/brand/tests/v2/personality');
      await expect(other.getByRole('button', { name: 'Start the basic level' })).toBeVisible();
      await expect(other.getByRole('radio', { checked: true })).toHaveCount(0);
      const write = await postV2Answers(other, { test: 'personality', sessionId: session, answers: { p01: 1 } });
      expect(write.status()).toBe(404);
    } finally {
      await otherContext.close();
    }
    await expect.poll(() => storedV2Answers(session)).toEqual({ p01: 4 });
  });

  test('S617-14 with the brand book switched off, the five tests’ pages and route answer 404', async ({
    page,
    context,
  }) => {
    const { id } = await v2Person(page, 'switched-off');
    await startV2Test(page, 'personality', V2_TESTS.personality);
    const { id: session } = await take(id, 'personality');
    await brandBookOff(context);
    for (const path of ['/brand/tests/v2', '/brand/tests/v2/personality', '/brand/tests/v2/sample']) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(notFoundText(page), path).toBeVisible();
    }
    const write = await postV2Answers(page, { test: 'personality', sessionId: session, answers: { p01: 3 } });
    expect(write.status()).toBe(404);
    await expect.poll(() => storedV2Answers(session)).toEqual({});
  });

  test('S617-15 the route refuses a post from another site', async ({ page }) => {
    const { id } = await v2Person(page, 'cross-site');
    await startV2Test(page, 'personality', V2_TESTS.personality);
    const { id: session } = await take(id, 'personality');
    const refused = await postV2Answers(
      page,
      { test: 'personality', sessionId: session, answers: { p01: 3 } },
      'https://evil.example',
    );
    expect(refused.status()).toBe(403);
    await expect.poll(() => storedV2Answers(session)).toEqual({});
  });

  test('S617-16 before any test, each of the five is not started, with Start', async ({ page }) => {
    await v2Person(page, 'first-visit');
    await page.goto('/brand/tests');
    await page.getByRole('link', { name: 'See your five tests' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Your five brand tests' })).toBeVisible();
    const cards = page.getByRole('region', { name: /^Fixture / });
    await expect(cards).toHaveCount(5);
    for (const card of await cards.all()) {
      await expect(card.getByText('Not started')).toBeVisible();
      await expect(card.getByRole('link', { name: /^Start/ })).toBeVisible();
    }
    // On a computer the sidebar lists My brand's places: their phone tabs stay hidden after a move between pages.
    await expect(page.getByRole('navigation', { name: 'My brand' }).getByRole('list')).toBeHidden();
    // A link followed from far down a test's intro opens the overview at its top, not part way down under the header.
    await cards
      .first()
      .getByRole('link', { name: /^Start/ })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: V2_TESTS.personality })).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await (await hydrated(page.getByRole('link', { name: 'Back to your tests' }))).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Your five brand tests' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await expect(page.getByRole('navigation', { name: 'My brand' }).getByRole('list')).toBeHidden();
  });

  test('S617-17 a person who never agreed is sent to the start page', async ({ page }) => {
    await seedV2Tests();
    await brandPerson(page, 'v2-no-consent');
    await page.goto('/brand/tests/v2');
    await expect(page).toHaveURL(/\/brand\/start$/);
    // While the five are on, the start page announces them, with their times, not the four.
    await expect(page.getByText(/Five tests follow\./)).toBeVisible();
    await expect(page.getByText(/Four short tests/)).toHaveCount(0);
    await page.goto('/brand/tests/v2/personality');
    await expect(page).toHaveURL(/\/brand\/start$/);
  });

  test('S617-18 Save and finish later goes back to the tests, and Continue opens where it stopped', async ({
    page,
  }) => {
    await v2Person(page, 'later');
    await startV2Test(page, 'values-why', V2_TESTS.values);
    for (let number = 1; number <= 4; number++)
      await v2Statement(page, number).getByRole('radio', { name: 'Somewhat like me', exact: true }).check();
    await expect(page.getByText('All answers saved.')).toBeVisible();
    await page.getByRole('link', { name: 'Save and finish later' }).click();
    const card = page.getByRole('region', { name: 'Fixture values and why test', exact: true });
    await expect(card.getByText('Basic in progress')).toBeVisible();
    await expect(card).toContainText('Basic: 5 of 9 answered');
    await card.getByRole('link', { name: /Continue/ }).click();
    await expect(page.getByText('Part 2 of 3')).toBeVisible();
  });

  test('S617-19 the sample saves nothing, whatever is answered in it', async ({ page }) => {
    await v2Person(page, 'sample');
    const posts: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api/brand/')) posts.push(request.url());
    });
    await page.goto('/brand/tests/v2/sample?view=test');
    await expect(page.getByText(/^Sample for review/)).toBeVisible();
    await (await hydrated(page.getByRole('radio', { name: 'Like me', exact: true }).first())).check();
    await expect(page.getByText('All answers saved.')).toBeVisible();
    expect(posts).toEqual([]);
  });

  test('S617-20 a test is answered and finished with the keyboard alone', async ({ page }) => {
    await v2Person(page, 'keyboard');
    await startV2Test(page, 'personality', V2_TESTS.personality);
    const first = await hydrated(v2Statement(page, 1).getByRole('radio', { name: 'Strongly disagree', exact: true }));
    await first.focus();
    for (let number = 1; number <= 4; number++) {
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await expect(v2Statement(page, number).getByRole('radio', { name: 'Neutral', exact: true })).toBeChecked();
      await page.keyboard.press('Tab');
    }
    await expect(page.getByText('All answers saved.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Finish the basic level' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Basic level done' })).toBeVisible();
  });

  test('S617-21 no serious accessibility violation on the overview, a test and its done state, light and dark', async ({
    page,
  }) => {
    // A test answered, then six pages each scanned by axe: about 64 s in Edge on CI's runners since Xomoni's button
    // joined every brand page (#748), over the 60 s limit, as with S544-20 (#706). Every scan stays as strict.
    test.slow();
    await v2Person(page, 'axe');
    await startV2Test(page, 'values-why', V2_TESTS.values);
    await page.goto('/brand/tests/v2/personality');
    await (await hydrated(page.getByRole('button', { name: 'Start the basic level' }))).click();
    await answerPersonality(page);
    await page.getByRole('button', { name: 'Finish the basic level' }).click();
    await expect(page.getByRole('heading', { name: 'Basic level done' })).toBeVisible();
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const path of ['/brand/tests/v2', '/brand/tests/v2/values-why', '/brand/tests/v2/personality']) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expectNoSeriousA11yViolations(page);
      }
    }
  });

  test.describe('on a 390 px phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('S617-22 on a phone, the overview and a test fit the screen and answer to touch', async ({ page }) => {
      const { id } = await v2Person(page, 'phone');
      const fits = async () => {
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, page.url()).toBeLessThanOrEqual(0);
      };
      await page.goto('/brand/tests/v2');
      await expect(page.getByRole('heading', { level: 1, name: 'Your five brand tests' })).toBeVisible();
      await fits();
      await startV2Test(page, 'values-why', V2_TESTS.values);
      await fits();
      await v2Statement(page, 1).getByRole('radio', { name: 'Like me', exact: true }).tap();
      await expect(page.getByText('All answers saved.')).toBeVisible();
      await page.getByRole('button', { name: 'Next' }).tap();
      await page
        .getByRole('radiogroup', { name: 'Synthetic card 1' })
        .getByRole('radio', { name: 'Synthetic pile: some' })
        .tap();
      await expect(page.getByText('All answers saved.')).toBeVisible();
      await fits();
      await expect
        .poll(async () => storedV2Answers((await take(id, 'values-why')).id))
        .toEqual({ v01: 5, 'c-amber': 'some' });
    });
  });

  test('S617-23 another device signed in to the same account reads the answers and goes on where they stopped', async ({
    page,
    browser,
  }) => {
    const { email } = await v2Person(page, 'two-devices');
    await startV2Test(page, 'personality', V2_TESTS.personality);
    await answerPersonality(page, 'Agree', 3);

    const laptop = await browser.newContext();
    const again = await laptop.newPage();
    try {
      await signInToDashboard(again, email, PASSWORD);
      await again.goto('/brand/tests/v2/personality');
      for (let number = 1; number <= 3; number++)
        await expect(v2Statement(again, number).getByRole('radio', { name: 'Agree', exact: true })).toBeChecked();
      await expect(v2Statement(again, 4).getByRole('radio', { checked: true })).toHaveCount(0);
    } finally {
      await laptop.close();
    }
  });

  test('S617-24 another person can’t clear an answer in a take that isn’t theirs', async ({ page, browser }) => {
    const { id } = await v2Person(page, 'keeper');
    await startV2Test(page, 'personality', V2_TESTS.personality);
    await answerPersonality(page, 'Agree', 2);
    const { id: session } = await take(id, 'personality');

    const otherContext = await browser.newContext();
    const other = await otherContext.newPage();
    try {
      await v2Person(other, 'eraser');
      const clear = await postV2Answers(other, { test: 'personality', sessionId: session, answers: { p01: null } });
      expect(clear.status()).toBe(404);
    } finally {
      await otherContext.close();
    }
    await expect.poll(() => storedV2Answers(session)).toEqual({ p01: 4, p02: 4 });
  });

  test('S617-25 after basic, the same take continues to advanced, every basic answer kept', async ({ page }) => {
    const { id } = await v2Person(page, 'advanced');
    await startV2Test(page, 'personality', V2_TESTS.personality);
    await answerPersonality(page);
    await page.getByRole('button', { name: 'Finish the basic level' }).click();
    const basic = await take(id, 'personality');
    await (await hydrated(page.getByRole('button', { name: 'Continue to advanced' }))).click();
    await expect(page.getByText('Advanced level').first()).toBeVisible();
    await expect(page.getByText('4 of 8 answered')).toBeVisible();
    await expect(v2Statement(page, 1).getByRole('radio', { name: 'Agree', exact: true })).toBeChecked();
    for (let number = 5; number <= 8; number++)
      await v2Statement(page, number).getByRole('radio', { name: 'Disagree', exact: true }).check();
    await expect(page.getByText('All answers saved.')).toBeVisible();
    await page.getByRole('button', { name: 'Finish the advanced level' }).click();
    await expect(page.getByRole('heading', { name: 'Advanced level done' })).toBeVisible();
    expect(await take(id, 'personality')).toEqual({ id: basic.id, level: 'advanced', status: 'completed' });
    await expect
      .poll(() => storedV2Answers(basic.id))
      .toEqual({ p01: 4, p02: 4, p03: 4, p04: 4, p05: 2, p06: 2, p07: 2, p08: 2 });
  });

  test('S617-26 a gated section opens after its boxes, checks the mood before and after, and offers support', async ({
    page,
  }) => {
    const { id } = await v2Person(page, 'gated');
    await startV2Test(page, 'archetype-shadow', 'Fixture archetype and shadow test');
    for (let number = 1; number <= 4; number++)
      await v2Statement(page, number).getByRole('radio', { name: 'Agree', exact: true }).check();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('radio', { name: 'Synthetic option 2' }).check();
    await expect(page.getByText('All answers saved.')).toBeVisible();
    await page.getByRole('button', { name: 'Finish the basic level' }).click();
    await (await hydrated(page.getByRole('button', { name: 'Continue to advanced' }))).click();
    await expect(page.getByText('Advanced level').first()).toBeVisible();
    for (let step = 0; step < 3; step++) await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Fixture shadow section' })).toBeVisible();
    const open = page.getByRole('button', { name: 'Open this section' });
    await expect(open).toHaveAttribute('aria-disabled', 'true');
    // One age box, the page's own, beside the section's confirmation.
    await expect(page.getByRole('checkbox', { name: /18/ })).toHaveCount(1);
    for (const box of await page.getByRole('checkbox').all()) await box.check();
    await open.click();
    await page
      .getByRole('radiogroup', { name: 'Synthetic mood question before.' })
      .getByRole('radio', { name: 'Good', exact: true })
      .check();
    await page.getByRole('textbox', { name: /Synthetic shadow prompt 1/ }).fill('A made-up reflection.');
    await page.getByRole('textbox', { name: /Synthetic shadow prompt 1/ }).blur();
    await page
      .getByRole('radiogroup', { name: 'Synthetic mood question after.' })
      .getByRole('radio', { name: 'Low', exact: true })
      .check();
    const support = page.getByRole('status', { name: 'Take a moment' });
    await expect(support).toBeVisible();
    await expect(support.getByRole('link', { name: 'Find a helpline near you' })).toHaveAttribute(
      'href',
      'https://findahelpline.com',
    );
    await expect(page.getByText('All answers saved.')).toBeVisible();
    const { id: session } = await take(id, 'archetype-shadow');
    await expect
      .poll(async () => {
        const answers = await storedV2Answers(session);
        return [answers.shadow, answers['mood-before'], answers.irritation, answers['mood-after']];
      })
      .toEqual([
        { optIn: true, adult: true, confirmed: ['opt-in'] },
        4,
        { text: 'A made-up reflection.', private: true },
        2,
      ]);
  });

  /** Takes the archetype fixture to its gated section at advanced, the section's boxes not yet ticked. */
  async function toShadowSection(page: Page): Promise<void> {
    await startV2Test(page, 'archetype-shadow', 'Fixture archetype and shadow test');
    for (let number = 1; number <= 4; number++)
      await v2Statement(page, number).getByRole('radio', { name: 'Agree', exact: true }).check();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('radio', { name: 'Synthetic option 2' }).check();
    await expect(page.getByText('All answers saved.')).toBeVisible();
    await page.getByRole('button', { name: 'Finish the basic level' }).click();
    await (await hydrated(page.getByRole('button', { name: 'Continue to advanced' }))).click();
    await expect(page.getByText('Advanced level').first()).toBeVisible();
    for (let step = 0; step < 3; step++) await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Fixture shadow section' })).toBeVisible();
  }

  test('S617-27 a save refused for too many writes across a gated section loses no answer, and keeps their order', async ({
    page,
  }) => {
    const { id } = await v2Person(page, 'throttled');
    await toShadowSection(page);
    // The opt-in's write is held a moment, then refused as too many writes: the mood and a question inside are
    // answered meanwhile, as in the walk-through that lost them (2026-12-08).
    const writes: string[][] = [];
    let refused = false;
    await page.route('**/api/brand/v2/answers', async (route) => {
      const keys = Object.keys((route.request().postDataJSON() as { answers: Record<string, unknown> }).answers);
      writes.push(keys);
      if (refused || !keys.includes('shadow')) return route.fallback();
      refused = true;
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      return route.fulfill({
        status: 429,
        headers: { 'Retry-After': '1' },
        json: {
          ok: false,
          error: 'You’re answering faster than we can save. Wait a few seconds; your answers are kept.',
        },
      });
    });
    for (const box of await page.getByRole('checkbox').all()) await box.check();
    await page.getByRole('button', { name: 'Open this section' }).click();
    await page
      .getByRole('radiogroup', { name: 'Synthetic mood question before.' })
      .getByRole('radio', { name: 'Good', exact: true })
      .check();
    await v2Statement(page, 1).getByRole('radio').nth(3).check();
    await expect(alertOf(page)).toContainText('You’re answering faster than we can save.');
    await expect(page.getByText('All answers saved.')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Open this section first.')).toHaveCount(0);
    const { id: session } = await take(id, 'archetype-shadow');
    await expect
      .poll(async () => {
        const answers = await storedV2Answers(session);
        return [answers.shadow, answers['mood-before'], answers.t01];
      })
      .toEqual([{ optIn: true, adult: true, confirmed: ['opt-in'] }, 4, 4]);
    // Nothing inside the section was ever sent ahead of its opt-in.
    for (const keys of writes.slice(1))
      if (keys.includes('shadow')) expect(keys.indexOf('shadow'), keys.join(',')).toBe(0);
    // The progress counts what is saved: the opt-in, the mood and the question.
    await page.reload();
    await expect(v2Statement(page, 1).getByRole('radio').nth(3)).toBeChecked();
  });

  test('S617-28 a big part is split over pages, numbered on, and a take opens on the page where it stopped', async ({
    page,
  }) => {
    await v2Person(page, 'pages');
    await startV2Test(page, 'strengths-career', 'Fixture strengths and interests test');
    await expect(page.getByText('Part 1 of 2 · Page 1 of 2')).toBeVisible();
    await expect(v2Statement(page, 15)).toBeVisible();
    await expect(v2Statement(page, 16)).toHaveCount(0);
    for (let number = 1; number <= 15; number++)
      await v2Statement(page, number).getByRole('radio', { name: 'Agree', exact: true }).check();
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText('Part 1 of 2 · Page 2 of 2')).toBeVisible();
    await expect(v2Step(page)).toBeFocused();
    await expect(v2Statement(page, 1)).toHaveCount(0);
    await v2Statement(page, 16).getByRole('radio', { name: 'Agree', exact: true }).check();
    await expect(page.getByText('All answers saved.')).toBeVisible();
    await page.reload();
    await expect(page.getByText('Part 1 of 2 · Page 2 of 2')).toBeVisible();
    await expect(v2Statement(page, 16).getByRole('radio', { name: 'Agree', exact: true })).toBeChecked();
    await expect(page.getByText('16 of 33 answered')).toBeVisible();
  });

  test('S617-29 an optional prompt left empty counts as skipped at Finish, and the level finishes', async ({
    page,
  }) => {
    const { id } = await v2Person(page, 'optional');
    await startV2Test(page, 'values-why', V2_TESTS.values);
    for (let number = 1; number <= 4; number++)
      await v2Statement(page, number).getByRole('radio', { name: 'Like me', exact: true }).check();
    await page.getByRole('button', { name: 'Next' }).click();
    const pile = (card: string) => page.getByRole('radiogroup', { name: card });
    await pile('Synthetic card 1').getByRole('radio', { name: 'Synthetic pile: very' }).check();
    await pile('Synthetic card 2').getByRole('radio', { name: 'Synthetic pile: some' }).check();
    await pile('Synthetic card 3').getByRole('radio', { name: 'Synthetic pile: less' }).check();
    const ranking = page.getByRole('region', { name: 'Rank your top 2' });
    await ranking.getByRole('button', { name: 'Add Synthetic card 1 to your ranking' }).click();
    await ranking.getByRole('button', { name: 'Add Synthetic card 2 to your ranking' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('textbox', { name: /Synthetic written prompt 1/ })).toHaveValue('');
    await page.getByRole('button', { name: 'Finish the basic level' }).click();
    await expect(page.getByRole('heading', { name: 'Basic level done' })).toBeVisible();
    const found = await take(id, 'values-why');
    expect(found).toMatchObject({ status: 'completed' });
    expect((await storedV2Answers(found.id))['why-basic']).toEqual({ skipped: true });
  });

  test('S617-30 forced choice is a table, each statement once, a radio group per column, by keyboard', async ({
    page,
  }) => {
    await v2Person(page, 'forced-choice');
    await page.goto('/brand/tests/v2/sample?view=test');
    for (let step = 0; step < 3; step++) await (await hydrated(page.getByRole('button', { name: 'Next' }))).click();
    await expect(v2Step(page)).toHaveText('Most and least like you');
    const table = page.getByRole('table', { name: 'Group 1' });
    await expect(table.getByRole('columnheader')).toHaveText(['Statement', 'Most like me', 'Least like me']);
    await expect(page.getByText('Sample: I push to finish first.')).toHaveCount(1);
    const most = (text: string) => page.getByRole('radio', { name: `Most like me ${text}` });
    await most('Sample: I make sure everyone is heard.').focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowDown');
    await expect(most('Sample: I push to finish first.')).toBeChecked();
    await expect(page.getByRole('radio', { name: 'Least like me Sample: I push to finish first.' })).toBeDisabled();
    const least = page.getByRole('radio', { name: 'Least like me Sample: I keep my options open.' });
    await least.focus();
    await page.keyboard.press('Space');
    await expect(least).toBeChecked();
    await expectNoSeriousA11yViolations(page);
  });
});
