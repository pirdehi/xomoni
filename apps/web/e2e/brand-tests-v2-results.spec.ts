import type { Browser, Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { brandBookOff, brandPerson } from './support/brand';
import { V2_TESTS, seedV2Tests, startV2Test, storedV2Answers, takeOf, v2Person, v2Statement } from './support/brand-v2';
import { PASSWORD, passwordInput, signInToDashboard, submit } from './support/flows';
import { hydrated } from './support/hydration';
import { expect, test } from './support/test';

// The five tests' results pages (#621), against the local stack with the synthetic seed's made-up tests in contract v2:
// the person's latest finished level of a test, scored on the server from the test's full definition
// (`brand_result_input_v2`), as its basic or advanced report, compared with the norm group the address names, with the
// test's sources; the finish-first page before a level is finished; the synthetic sample's results, which read and save
// nothing; and what the site refuses: a visitor, another account, an unknown test, a private written answer, and
// everything while the brand book is off. playwright.config.ts sets BRAND_TESTS_V2=on.
//
// The fixture personality test's norms are of 1,000 people, with two groups. Answering Agree to its four basic
// statements scores Fixture Sky 3.0 (one statement is reversed) and Fixture Sea 4.0; Sky's norm table puts 3.0 at the
// 40th percentile for everyone, the 45th for Synthetic group A and the 35th for Synthetic group B. Sea has no table.

/** The personality test's results page. */
const RESULTS = '/brand/tests/v2/personality/results';

/** The population comparison for the fixture's 1,000 people: exactly 1,000, so never "more than". */
const POPULATION = 'compared with 1,000 people internationally who took this test';

/** What a test with no finished level says. */
const FINISH_FIRST = 'Your results show here once you finish the basic level.';

/** The site's own not-found page. */
const notFoundText = (page: Page) => page.getByText('This page could not be found.');

/** One section of a report, by its title. */
const sectionOf = (page: Page, title: string) => page.getByRole('region', { name: title, exact: true });

/** The comparison group's picker. */
const groupPicker = (page: Page) => page.getByLabel('Compare with');

/** Answers the personality test's statements `from` to `to` (1-based) with `label`, waiting for them to be saved. */
async function answerPersonality(page: Page, label = 'Agree', from = 1, to = 4): Promise<void> {
  await hydrated(v2Statement(page, from).getByRole('radio', { name: label, exact: true }));
  for (let number = from; number <= to; number++)
    await v2Statement(page, number).getByRole('radio', { name: label, exact: true }).check();
  await expect(page.getByText('All answers saved.')).toBeVisible();
}

/** Starts the personality test, answers Agree to its four basic statements and finishes the basic level. */
async function finishPersonalityBasic(page: Page): Promise<void> {
  await startV2Test(page, 'personality', V2_TESTS.personality);
  await answerPersonality(page);
  await page.getByRole('button', { name: 'Finish the basic level' }).click();
  await expect(page.getByRole('heading', { name: 'Basic level done' })).toBeVisible();
}

/** Goes on from a finished basic level to advanced, answers Disagree to its four statements and finishes it. */
async function finishPersonalityAdvanced(page: Page): Promise<void> {
  await (await hydrated(page.getByRole('button', { name: 'Continue to advanced' }))).click();
  await expect(page.getByText('Advanced level').first()).toBeVisible();
  await answerPersonality(page, 'Disagree', 5, 8);
  await page.getByRole('button', { name: 'Finish the advanced level' }).click();
  await expect(page.getByRole('heading', { name: 'Advanced level done' })).toBeVisible();
}

/** Opens the results from a finished level's done state, by its link. */
async function seeResults(page: Page, key = 'personality'): Promise<void> {
  await page.getByRole('link', { name: 'See your results' }).click();
  await expect(page).toHaveURL(new RegExp(`/brand/tests/v2/${key}/results$`));
}

/** Expects the basic report of the fixture personality test, compared with everyone. */
async function expectBasicPersonality(page: Page): Promise<void> {
  await expect(
    page.getByRole('heading', { level: 1, name: 'Fixture personality test: your basic results' }),
  ).toBeVisible();
  const domains = sectionOf(page, 'Your 2 domains');
  await expect(domains).toContainText(`Percentiles: ${POPULATION}.`);
  await expect(domains).toContainText('40th percentile · Your own position: 2nd of your 2 domains');
}

/** A page in a new browser context of `browser` (another device, with no session), closed after `work` whatever happens. */
async function inAnotherBrowser(browser: Browser, work: (page: Page) => Promise<void>): Promise<void> {
  const context = await browser.newContext();
  try {
    await work(await context.newPage());
  } finally {
    await context.close();
  }
}

/** The sample's five tests, each with the title its report starts with. */
const SAMPLES = [
  ['personality', 'Sample: your personality'],
  ['values-why', 'Sample: your values and your why'],
  ['strengths-career', 'Sample: your strengths and careers'],
  ['archetype-shadow', 'Sample: your archetype and shadow'],
  ['brand-perception', 'Sample: how your brand is seen'],
] as const;

/** Opens each sample report, every test at both levels, and runs `check` on it. */
async function eachSample(page: Page, check: () => Promise<void>): Promise<void> {
  for (const [key, title] of SAMPLES)
    for (const level of ['basic', 'advanced'] as const) {
      await page.goto(`/brand/tests/v2/sample/results?test=${key}&level=${level}`);
      await expect(page.getByRole('heading', { level: 1, name: `${title}: your ${level} results` })).toBeVisible();
      await expect(page.getByRole('region', { name: 'Scientific and research sources' })).toBeVisible();
      await check();
    }
}

test.describe('the five tests’ results pages (#621)', { tag: ['@task-621'] }, () => {
  test('S621-01 after the basic level, See your results opens the basic report', async ({ page }) => {
    await v2Person(page, 'results-basic');
    await finishPersonalityBasic(page);
    await seeResults(page);
    await expectBasicPersonality(page);
    const domains = sectionOf(page, 'Your 2 domains');
    await expect(domains).not.toContainText('more than');
    await expect(domains).toContainText('Your own position: 1st of your 2 domains');
    await expect(sectionOf(page, 'Your type lens')).toContainText('Your lens code is');
    const echoes = sectionOf(page, 'Echoes');
    await expect(echoes).toContainText('Synthetic figure');
    await expect(echoes).toContainText('Synthetic character (A synthetic film)');
    await expect(echoes).toContainText('Nobody named here took this test');
    await expect(sectionOf(page, 'What the advanced level adds')).toContainText('Your facets one by one');
    await expect(sectionOf(page, 'Your facets')).toHaveCount(0);
    await expect(page.getByLabel('Compare with')).toHaveValue('');
  });

  test('S621-02 the report ends with its sources, each link nofollow in a new tab, the norms credited once', async ({
    page,
  }) => {
    await v2Person(page, 'results-sources');
    await finishPersonalityBasic(page);
    await seeResults(page);
    const sources = page.getByRole('region', { name: 'Scientific and research sources' });
    await expect(sources.getByRole('listitem')).toHaveCount(3);
    const links = sources.getByRole('link');
    await expect(links).toHaveCount(3);
    for (const link of await links.all()) {
      await expect(link).toHaveAttribute('rel', 'nofollow noopener noreferrer');
      await expect(link).toHaveAttribute('target', '_blank');
    }
    await expect(sources.getByRole('link', { name: /A made-up item pool for tests/ })).toHaveAttribute(
      'href',
      'https://example.com/fixture-item-pool',
    );
    await expect(sources).toContainText('Synthetic credit: a made-up public item pool, used for tests.');
    await expect(page.getByRole('main').getByText(/Synthetic norm sample/)).toHaveCount(1);
    await expect(sources.getByRole('link', { name: /Synthetic norm sample/ })).toHaveAttribute(
      'href',
      'https://example.com/fixture-norms',
    );
  });

  test('S621-03 a comparison group picked goes into the address, and the percentiles are that group’s', async ({
    page,
  }) => {
    await v2Person(page, 'results-group');
    await finishPersonalityBasic(page);
    await seeResults(page);
    await groupPicker(page).selectOption({ label: 'Synthetic group A' });
    await page.getByRole('button', { name: 'Compare', exact: true }).click();
    await expect(page).toHaveURL(/\/brand\/tests\/v2\/personality\/results\?group=f-18-34$/);
    const domains = sectionOf(page, 'Your 2 domains');
    await expect(domains).toContainText(`${POPULATION}, among them only the group Synthetic group A`);
    await expect(domains).toContainText('45th percentile · Your own position: 2nd of your 2 domains');
    await expect(groupPicker(page)).toHaveValue('f-18-34');
  });

  test('S621-04 after the advanced level, the advanced report shows the facets and closed shadow sides', async ({
    page,
  }) => {
    await v2Person(page, 'results-advanced');
    await finishPersonalityBasic(page);
    await finishPersonalityAdvanced(page);
    await seeResults(page);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Fixture personality test: your advanced results' }),
    ).toBeVisible();
    await expect(sectionOf(page, 'Your facets')).toContainText('Fixture Sky: its facets.');
    await expect(sectionOf(page, 'Your facets')).toContainText('Fixture Cloud');
    const shadow = sectionOf(page, 'Your four shadow sides');
    const details = shadow.locator('details');
    await expect(details).not.toHaveAttribute('open');
    await expect(shadow.locator('details > div')).toBeHidden();
    await shadow.locator('summary').click();
    await expect(details).toHaveAttribute('open', '');
    await expect(shadow.locator('details > div')).toBeVisible();
    await expect(sectionOf(page, 'What the advanced level adds')).toHaveCount(0);
  });

  test('S621-05 a take gone on to advanced still shows its basic report until advanced is finished', async ({
    page,
  }) => {
    const { id } = await v2Person(page, 'results-going-on');
    await finishPersonalityBasic(page);
    await (await hydrated(page.getByRole('button', { name: 'Continue to advanced' }))).click();
    await expect(page.getByText('Advanced level').first()).toBeVisible();
    await answerPersonality(page, 'Disagree', 5, 5);
    expect(await takeOf(id, 'personality')).toMatchObject({ level: 'advanced', status: 'in_progress' });
    await page.goto(RESULTS);
    await expectBasicPersonality(page);
    await expect(sectionOf(page, 'What the advanced level adds')).toBeVisible();
    await expect(sectionOf(page, 'Your facets')).toHaveCount(0);
  });

  test('S621-06 the sample’s results switch between its tests and levels, and ask the server for nothing', async ({
    page,
  }) => {
    await brandPerson(page, 'v2-sample-switch');
    const calls: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api/brand/')) calls.push(request.url());
    });
    await page.goto('/brand/tests/v2/sample/results');
    await expect(page.getByText(/^Sample for review/)).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Sample: your personality: your basic results' }),
    ).toBeVisible();
    const switcher = page.getByRole('navigation', { name: 'Sample results' });
    await switcher.getByRole('link', { name: 'Values and why', exact: true }).click();
    await expect(page).toHaveURL(/\/brand\/tests\/v2\/sample\/results\?test=values-why&level=basic$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Sample: your values and your why: your basic results' }),
    ).toBeVisible();
    await switcher.getByRole('link', { name: 'see the advanced report' }).click();
    await expect(page).toHaveURL(/\/brand\/tests\/v2\/sample\/results\?test=values-why&level=advanced$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Sample: your values and your why: your advanced results' }),
    ).toBeVisible();
    await expect(page.getByLabel('Compare with')).toHaveCount(0);
    expect(calls).toEqual([]);
  });

  test('S621-07 an address that names no test of the five is the site’s not-found page', async ({ page }) => {
    await v2Person(page, 'results-unknown');
    for (const path of ['/brand/tests/v2/not-a-test/results', '/brand/tests/v2/Personality/results']) {
      await page.goto(path);
      await expect(notFoundText(page), path).toBeVisible();
      await expect(page.getByRole('heading', { name: /your (basic|advanced) results/ }), path).toHaveCount(0);
    }
  });

  test('S621-08 a group the test hasn’t, or one that isn’t a group, compares with everyone', async ({ page }) => {
    await v2Person(page, 'results-bad-group');
    await finishPersonalityBasic(page);
    for (const query of ['?group=nobody', '?group=%3Cb%3Ex%3C%2Fb%3E', `?group=${'a'.repeat(41)}`]) {
      await page.goto(`${RESULTS}${query}`);
      await expectBasicPersonality(page);
      await expect(sectionOf(page, 'Your 2 domains'), query).not.toContainText('among them only the group');
      await expect(groupPicker(page), query).toHaveValue('');
    }
  });

  test('S621-09 the sample’s results with a test or level it hasn’t show the personality sample at basic', async ({
    page,
  }) => {
    await brandPerson(page, 'v2-sample-bad-query');
    await page.goto('/brand/tests/v2/sample/results?test=not-a-test&level=expert');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Sample: your personality: your basic results' }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'see the advanced report' })).toHaveAttribute(
      'href',
      '/brand/tests/v2/sample/results?test=personality&level=advanced',
    );
  });

  test('S621-10 offline, the closed sections of the results still open and read', async ({ page, context }) => {
    await v2Person(page, 'results-offline');
    await finishPersonalityBasic(page);
    await finishPersonalityAdvanced(page);
    await page.goto(RESULTS);
    const shadow = sectionOf(page, 'Your four shadow sides');
    await expect(shadow).toBeVisible();
    await expect(shadow.locator('details > div')).toBeHidden();
    await context.setOffline(true);
    await shadow.locator('summary').click();
    await expect(shadow.locator('details')).toHaveAttribute('open', '');
    await expect(shadow.locator('details > div')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Fixture personality test: your advanced results');
    await context.setOffline(false);
  });

  test('S621-13 a visitor is sent to sign in, and back to the results once signed in', async ({ page, browser }) => {
    let email = '';
    await inAnotherBrowser(browser, async (setup) => {
      ({ email } = await v2Person(setup, 'results-visitor'));
    });
    await page.goto(RESULTS);
    await expect(page).toHaveURL(/\/login\?next=%2Fbrand%2Ftests%2Fv2%2Fpersonality%2Fresults$/);
    await expect(page.getByText(/percentile/)).toHaveCount(0);
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Sign in');
    await expect(page).toHaveURL(/\/brand\/tests\/v2\/personality\/results$/);
    await expect(page.getByText(FINISH_FIRST)).toBeVisible();
  });

  test('S621-14 another account at the same address sees only its own state, never the first person’s results', async ({
    page,
    browser,
  }) => {
    await v2Person(page, 'results-owner');
    await finishPersonalityBasic(page);
    await seeResults(page);
    await expectBasicPersonality(page);
    await inAnotherBrowser(browser, async (other) => {
      await v2Person(other, 'results-intruder');
      await other.goto(RESULTS);
      await expect(
        other.getByRole('heading', { level: 1, name: 'Fixture personality test: your results' }),
      ).toBeVisible();
      await expect(other.getByText(FINISH_FIRST)).toBeVisible();
      await expect(other.getByText(/percentile|Your lens code/)).toHaveCount(0);
      await expect(sectionOf(other, 'Your 2 domains')).toHaveCount(0);
      await other.goto(`${RESULTS}?group=f-18-34`);
      await expect(other.getByText(FINISH_FIRST)).toBeVisible();
    });
    await page.reload();
    await expectBasicPersonality(page);
  });

  test('S621-15 a written answer kept private never shows on the results page', async ({ page }) => {
    const { id } = await v2Person(page, 'results-private');
    await startV2Test(page, 'values-why', V2_TESTS.values);
    const labels = ['Very much like me', 'Like me', 'A little like me', 'Not like me'];
    await hydrated(v2Statement(page, 1).getByRole('radio', { name: 'Like me', exact: true }));
    for (const [index, label] of labels.entries())
      await v2Statement(page, index + 1)
        .getByRole('radio', { name: label, exact: true })
        .check();
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText('Part 2 of 3')).toBeVisible();
    const pile = (card: string) => page.getByRole('radiogroup', { name: card });
    await pile('Synthetic card 1').getByRole('radio', { name: 'Synthetic pile: very' }).check();
    await pile('Synthetic card 2').getByRole('radio', { name: 'Synthetic pile: some' }).check();
    await pile('Synthetic card 3').getByRole('radio', { name: 'Synthetic pile: less' }).check();
    const ranking = page.getByRole('region', { name: 'Rank your top 2' });
    await ranking.getByRole('button', { name: 'Add Synthetic card 1 to your ranking' }).click();
    await ranking.getByRole('button', { name: 'Add Synthetic card 2 to your ranking' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    const secret = 'A made-up answer only I should read.';
    const box = page.getByRole('textbox', { name: /Synthetic written prompt 1/ });
    await box.fill(secret);
    await box.blur();
    await expect(page.getByText('All answers saved.')).toBeVisible();
    const take = await takeOf(id, 'values-why');
    if (!take) throw new Error('no take of values-why');
    await expect
      .poll(async () => (await storedV2Answers(take.id))['why-basic'])
      .toEqual({ text: secret, private: true });
    await page.getByRole('button', { name: 'Finish the basic level' }).click();
    await expect(page.getByRole('heading', { name: 'Basic level done' })).toBeVisible();
    await seeResults(page, 'values-why');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Fixture values and why test: your basic results' }),
    ).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText(secret);
    await expect(page.getByRole('main')).not.toContainText('Synthetic written prompt 1');
    expect(await page.content()).not.toContain(secret);
  });

  test('S621-16 with the brand book switched off, the results and the sample’s results answer 404', async ({
    page,
    context,
  }) => {
    await v2Person(page, 'results-switched-off');
    await finishPersonalityBasic(page);
    await brandBookOff(context);
    for (const path of [RESULTS, '/brand/tests/v2/sample/results', '/brand/tests/v2/sample/results?level=advanced']) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(notFoundText(page), path).toBeVisible();
      await expect(page.getByText(/percentile/), path).toHaveCount(0);
    }
  });

  test('S621-17 a test started but not finished shows the way to finish it, which opens where it stopped', async ({
    page,
  }) => {
    await v2Person(page, 'results-unfinished');
    await startV2Test(page, 'personality', V2_TESTS.personality);
    await answerPersonality(page, 'Agree', 1, 2);
    await page.goto(RESULTS);
    await expect(page.getByRole('heading', { level: 1, name: 'Fixture personality test: your results' })).toBeVisible();
    await expect(page.getByText(FINISH_FIRST)).toBeVisible();
    await expect(page.getByRole('region', { name: 'Scientific and research sources' })).toBeVisible();
    await page.getByRole('link', { name: 'Go to the test' }).click();
    await expect(page).toHaveURL(/\/brand\/tests\/v2\/personality$/);
    await expect(v2Statement(page, 2).getByRole('radio', { name: 'Agree', exact: true })).toBeChecked();
  });

  test('S621-18 a person who never agreed is sent to the start page', async ({ page }) => {
    await seedV2Tests();
    await brandPerson(page, 'v2-results-no-consent');
    await page.goto(RESULTS);
    await expect(page).toHaveURL(/\/brand\/start$/);
  });

  test('S621-19 Everyone again takes the group out of the comparison', async ({ page }) => {
    await v2Person(page, 'results-everyone');
    await finishPersonalityBasic(page);
    await page.goto(`${RESULTS}?group=f-18-34`);
    await expect(sectionOf(page, 'Your 2 domains')).toContainText('45th percentile');
    await groupPicker(page).selectOption({ label: 'Everyone' });
    await page.getByRole('button', { name: 'Compare', exact: true }).click();
    await expect(page).toHaveURL(/\/brand\/tests\/v2\/personality\/results\?group=$/);
    await expectBasicPersonality(page);
    await expect(sectionOf(page, 'Your 2 domains')).not.toContainText('among them only the group');
  });

  test('S621-20 Back to the test leaves the results with the level still done', async ({ page }) => {
    const { id } = await v2Person(page, 'results-back');
    await finishPersonalityBasic(page);
    await seeResults(page);
    await page.getByRole('link', { name: 'Back to the test' }).click();
    await expect(page).toHaveURL(/\/brand\/tests\/v2\/personality$/);
    await expect(page.getByRole('heading', { name: 'Basic level done' })).toBeVisible();
    expect(await takeOf(id, 'personality')).toMatchObject({ level: 'basic', status: 'completed' });
  });

  test('S621-21 a comparison group is picked and compared with the keyboard alone', async ({ page }) => {
    await v2Person(page, 'results-keyboard');
    await finishPersonalityBasic(page);
    await page.goto(RESULTS);
    await expectBasicPersonality(page);
    await groupPicker(page).focus();
    await page.keyboard.type('Synthetic group B');
    await expect(groupPicker(page)).toHaveValue('m-18-34');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Compare', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\?group=m-18-34$/);
    await expect(sectionOf(page, 'Your 2 domains')).toContainText('35th percentile');
  });

  test('S621-22 no serious accessibility violation on a report or the finish-first page, light and dark', async ({
    page,
  }) => {
    await v2Person(page, 'results-axe');
    await finishPersonalityBasic(page);
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const path of [RESULTS, `${RESULTS}?group=f-18-34`, '/brand/tests/v2/values-why/results']) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expectNoSeriousA11yViolations(page, { soft: true });
      }
    }
  });

  test('S621-23 no serious accessibility violation on the sample’s ten reports on a computer', async ({ page }) => {
    test.setTimeout(240_000);
    await brandPerson(page, 'v2-sample-axe');
    await eachSample(page, () => expectNoSeriousA11yViolations(page, { soft: true }));
  });

  test.describe('on a 390 px phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('S621-24 on a phone, each of the sample’s ten reports fits the screen with no serious violation', async ({
      page,
    }) => {
      test.setTimeout(240_000);
      await brandPerson(page, 'v2-sample-phone');
      await eachSample(page, async () => {
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect.soft(overflow, page.url()).toBeLessThanOrEqual(0);
        await expectNoSeriousA11yViolations(page, { soft: true });
      });
    });
  });

  test('S621-25 another device signed in to the same account reads the same results', async ({ page, browser }) => {
    const { email } = await v2Person(page, 'results-two-devices');
    await finishPersonalityBasic(page);
    await inAnotherBrowser(browser, async (laptop) => {
      await signInToDashboard(laptop, email, PASSWORD);
      await laptop.goto(`${RESULTS}?group=f-18-34`);
      await expect(sectionOf(laptop, 'Your 2 domains')).toContainText('45th percentile');
      await laptop.goto(RESULTS);
      await expectBasicPersonality(laptop);
    });
    await page.goto(RESULTS);
    await expectBasicPersonality(page);
  });
});
