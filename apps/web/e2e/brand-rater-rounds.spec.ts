import type { Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { expectNoSeriousA11yViolations } from './support/a11y';
import {
  PERCEPTION_RESULTS,
  answerAsVisitor,
  answersOf,
  closeRoundApi,
  fixtureAnswers,
  linkList,
  linksOf,
  makeForm,
  makeLinks,
  makeLinksOnPage,
  openLink,
  openRaters,
  perceptionTaken,
  raterPerson,
  roundsOf,
} from './support/brand-raters';
import { hydrated } from './support/hydration';
import { expect, test } from './support/test';

// Close the round (#637, ADR-0066), against the local stack with the synthetic rater form and the fixture perception
// test. The person closes their round on /brand/raters, after a confirmation: every link still waiting ends, the round
// takes no answer again, and only then, with three answers or more, does their perception report show others' view,
// pooled, once. Links made after closing start a new round. Answers are sent as a visitor through the database's
// function, as the rater page's route does; the rater page itself is #619's (brand-raters.spec.ts).

/** The progress card's heading. */
const progress = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 2, name });

/** The page's *Close the round* button, outside the dialog. */
const closeButton = (page: Page) => page.getByRole('button', { name: 'Close the round' });

/** The confirmation dialog. */
const closeDialog = (page: Page) => page.getByRole('dialog', { name: 'Close this round?' });

/** A person with `links` links made through the API, `answered` of them answered as visitors; their id and client. */
async function personWith(page: Page, label: string, links: number, answered: number, labels: string[] = []) {
  const person = await raterPerson(page, label);
  const made = await makeLinks(person.client, links, labels);
  for (const [i, link] of made.slice(0, answered).entries())
    expect(await answerAsVisitor(link.token, fixtureAnswers(`Secret story ${String(i)}`))).toBeNull();
  return { ...person, made };
}

/** Opens the page, presses *Close the round* and confirms it in the dialog. */
async function closeOnPage(page: Page): Promise<void> {
  await openRaters(page);
  await (await hydrated(closeButton(page))).click();
  await closeDialog(page).getByRole('button', { name: 'Close the round' }).click();
  await expect(closeDialog(page)).toHaveCount(0);
}

/** The report's *How others see you* section. */
const othersSection = (page: Page) => page.getByRole('region', { name: 'How others see you', exact: true });

test.describe('close the round (#637)', { tag: ['@task-637'] }, () => {
  test('S637-01 a person closes their round after confirming: the waiting link ends, the answers stay', async ({
    page,
  }) => {
    const { id } = await personWith(page, 'rounds-close', 4, 3, ['Ana', 'Ben', 'Cy', 'Dee']);
    await openRaters(page);
    await expect(progress(page, '3 people answered')).toBeVisible();
    await expect(page.getByText(/Enough people answered\. Close the round/)).toBeVisible();
    await (await hydrated(closeButton(page))).click();
    const dialog = closeDialog(page);
    await expect(dialog).toContainText('Every link still waiting stops working at once');
    await expect(dialog).toContainText(
      'Their view, pooled from 3 people, then goes into your perception report, once.',
    );
    await dialog.getByRole('button', { name: 'Close the round' }).click();
    await expect(progress(page, 'Round closed: 3 people answered')).toBeVisible();
    await expect(page.getByText(/Their view, pooled, is in your brand perception report/)).toBeVisible();
    await expect(linkList(page).getByRole('listitem').filter({ hasText: 'Dee' }).getByText('Closed')).toBeVisible();
    await expect(closeButton(page)).toHaveCount(0);
    expect((await linksOf(id)).map((l) => l.status)).toEqual(['answered', 'answered', 'answered', 'revoked']);
    expect((await roundsOf(id)).map((r) => r.closed_at !== null)).toEqual([true]);
    expect(await answersOf(id)).toHaveLength(3);
  });

  test('S637-02 once closed with three answers, the perception report shows others’ view, pooled', async ({ page }) => {
    const { id, client } = await personWith(page, 'rounds-report', 3, 3);
    await perceptionTaken(id);
    expect(await closeRoundApi(client)).toBeNull();
    await page.goto(PERCEPTION_RESULTS);
    await expect(othersSection(page)).toContainText('From 3 people, read together: no single answer is shown.');
    await expect(page.getByText(/Secret story/)).toHaveCount(0);
  });

  test('S637-03 links made after closing start a new round, with ten links of its own', async ({ page }) => {
    const { id, client } = await personWith(page, 'rounds-new', 10, 4);
    expect(await closeRoundApi(client)).toBeNull();
    await openRaters(page);
    const form = makeForm(page);
    await expect(form.getByText('Your last round is closed: the links you make now start a new round.')).toBeVisible();
    await expect(form.getByLabel('How many links?')).toContainText('10');
    await makeLinksOnPage(page, 2, ['Eve', 'Fay']);
    await expect(page.getByRole('textbox', { name: 'Eve: its address' })).toBeVisible();
    await page.reload();
    await expect(progress(page, '0 of 3 answers so far')).toBeVisible();
    await expect(linkList(page).getByRole('listitem')).toHaveText([/^Eve/, /^Fay/]);
    await expect(page.getByText('Your last round’s view stays in your report until you close this one.')).toBeVisible();
    expect((await roundsOf(id)).map((r) => r.closed_at !== null)).toEqual([true, false]);
  });

  test('S637-04 closing with two answers warns first, then shows nothing, here and in the report', async ({ page }) => {
    const { id } = await personWith(page, 'rounds-two', 3, 2);
    await perceptionTaken(id);
    await openRaters(page);
    await (await hydrated(closeButton(page))).click();
    await expect(closeDialog(page)).toContainText('Only 2 people answered: with fewer than three, nothing of what');
    await closeDialog(page).getByRole('button', { name: 'Close the round' }).click();
    await expect(progress(page, 'Round closed: 2 people answered')).toBeVisible();
    await expect(
      page.getByText(/Fewer than three people answered, so nothing of what they said is shown/),
    ).toBeVisible();
    await page.goto(PERCEPTION_RESULTS);
    await expect(othersSection(page)).toContainText('The round closed with 2 answers');
    await expect(othersSection(page)).not.toContainText('read together');
  });

  test('S637-05 a round closed in another tab can’t be closed again: the dialog says so', async ({ page }) => {
    const { id, client } = await personWith(page, 'rounds-twice', 3, 1);
    await openRaters(page);
    await (await hydrated(closeButton(page))).click();
    expect(await closeRoundApi(client)).toBeNull();
    await closeDialog(page).getByRole('button', { name: 'Close the round' }).click();
    await expect(closeDialog(page).getByRole('alert')).toContainText('There is no open round to close.');
    expect(await closeRoundApi(client)).toEqual({ hint: 'no_round', code: 'P0001' });
    expect(await roundsOf(id)).toHaveLength(1);
  });

  test('S637-06 a link that was waiting when the round closed says it is closed and takes no answer', async ({
    page,
  }) => {
    const { id, client, made } = await personWith(page, 'rounds-late', 2, 0);
    expect(await closeRoundApi(client)).toBeNull();
    await openLink(page, made[0]?.token ?? '');
    await expect(page.getByRole('heading', { level: 1, name: 'This link is closed' })).toBeVisible();
    expect(await answerAsVisitor(made[1]?.token ?? '', fixtureAnswers('Too late'))).toBe('closed');
    expect(await answersOf(id)).toEqual([]);
  });

  test('S637-07 when closing can’t reach the server, the round stays open and the dialog says so', async ({ page }) => {
    const { id } = await personWith(page, 'rounds-offline', 3, 1);
    await openRaters(page);
    await page.route('**/brand/raters', (route) =>
      route.request().method() === 'POST' ? route.abort('internetdisconnected') : route.continue(),
    );
    await (await hydrated(closeButton(page))).click();
    await closeDialog(page).getByRole('button', { name: 'Close the round' }).click();
    await expect(closeDialog(page).getByRole('alert')).toContainText('The round wasn’t closed: the connection failed.');
    await page.unroute('**/brand/raters');
    expect((await roundsOf(id)).map((r) => r.closed_at)).toEqual([null]);
    expect((await linksOf(id)).map((l) => l.status)).toEqual(['answered', 'open', 'open']);
  });

  test('S637-08 when making a new round’s links can’t reach the server, no round opens', async ({ page }) => {
    const { id, client } = await personWith(page, 'rounds-new-offline', 1, 0);
    expect(await closeRoundApi(client)).toBeNull();
    await openRaters(page);
    await page.route('**/brand/raters', (route) =>
      route.request().method() === 'POST' ? route.abort('internetdisconnected') : route.continue(),
    );
    await makeLinksOnPage(page, 3);
    await expect(page.getByText(/Your links weren’t made: the connection failed/)).toBeVisible();
    await page.unroute('**/brand/raters');
    expect(await roundsOf(id)).toHaveLength(1);
    expect(await linksOf(id)).toHaveLength(1);
  });

  test('S637-09 another account can’t close the person’s round: it has none of its own to close', async ({
    page,
    browser,
  }) => {
    const { id } = await personWith(page, 'rounds-owner', 3, 1);
    const context = await browser.newContext();
    const { client: stranger } = await raterPerson(await context.newPage(), 'rounds-stranger');
    expect(await closeRoundApi(stranger)).toEqual({ hint: 'no_round', code: 'P0001' });
    expect((await roundsOf(id)).map((r) => r.closed_at)).toEqual([null]);
    expect((await linksOf(id)).map((l) => l.status)).toEqual(['answered', 'open', 'open']);
    await context.close();
  });

  test('S637-10 a visitor with no account can’t close any round', async ({ page }) => {
    const { id } = await personWith(page, 'rounds-visitor', 1, 0);
    const visitor = createClient(process.env.SUPABASE_URL ?? '', process.env.SUPABASE_PUBLISHABLE_KEY ?? '', {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error } = await visitor.rpc('brand_rater_close_round');
    expect(error?.code).toBe('42501');
    expect((await roundsOf(id)).map((r) => r.closed_at)).toEqual([null]);
  });

  test('S637-11 while the round is open, the report shows only a count, however many answered', async ({ page }) => {
    const { id } = await personWith(page, 'rounds-open-report', 4, 4);
    await perceptionTaken(id);
    await page.goto(PERCEPTION_RESULTS);
    await expect(othersSection(page)).toContainText('4 answered so far. Their view shows once you close the round');
    await expect(othersSection(page)).not.toContainText('read together');
    await expect(page.getByText(/Secret story/)).toHaveCount(0);
  });

  test('S637-12 a rater who withdraws after the round closed takes their answer out, under three nothing shows', async ({
    page,
  }) => {
    const { id, client, made } = await personWith(page, 'rounds-withdraw', 3, 3);
    await perceptionTaken(id);
    expect(await closeRoundApi(client)).toBeNull();
    const visitor = createClient(process.env.SUPABASE_URL ?? '', process.env.SUPABASE_PUBLISHABLE_KEY ?? '', {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    expect((await visitor.rpc('brand_rater_withdraw', { token: made[0]?.token ?? '' })).data).toBe(true);
    expect(await answersOf(id)).toHaveLength(2);
    await page.goto(PERCEPTION_RESULTS);
    await expect(othersSection(page)).toContainText('The round closed with 2 answers');
  });

  test('S637-13 a person who made no link has no round to close', async ({ page }) => {
    await raterPerson(page, 'rounds-empty');
    await openRaters(page);
    await expect(progress(page, 'No links yet')).toBeVisible();
    await expect(closeButton(page)).toHaveCount(0);
  });

  test('S637-14 before any round, the report says how others’ view opens', async ({ page }) => {
    const { id } = await raterPerson(page, 'rounds-empty-report');
    await perceptionTaken(id);
    await page.goto(PERCEPTION_RESULTS);
    await expect(othersSection(page)).toContainText(
      'Invite people who know your work. Their view shows once you close the round with at least 3 answers.',
    );
  });

  test('S637-15 Keep it open leaves the round open and its links waiting', async ({ page }) => {
    const { id } = await personWith(page, 'rounds-keep', 2, 0);
    await openRaters(page);
    await (await hydrated(closeButton(page))).click();
    await closeDialog(page).getByRole('button', { name: 'Keep it open' }).click();
    await expect(closeDialog(page)).toHaveCount(0);
    await expect(progress(page, '0 of 3 answers so far')).toBeVisible();
    expect((await roundsOf(id)).map((r) => r.closed_at)).toEqual([null]);
    expect((await linksOf(id)).map((l) => l.status)).toEqual(['open', 'open']);
  });

  test('S637-16 Escape closes the dialog and closes nothing', async ({ page }) => {
    const { id } = await personWith(page, 'rounds-escape', 1, 0);
    await openRaters(page);
    await (await hydrated(closeButton(page))).click();
    await expect(closeDialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(closeDialog(page)).toHaveCount(0);
    expect((await roundsOf(id)).map((r) => r.closed_at)).toEqual([null]);
  });

  test('S637-17 the round is closed with the keyboard alone', async ({ page }) => {
    const { id } = await personWith(page, 'rounds-keyboard', 3, 3);
    await openRaters(page);
    const button = await hydrated(closeButton(page));
    await button.focus();
    await page.keyboard.press('Enter');
    const confirm = closeDialog(page).getByRole('button', { name: 'Close the round' });
    await expect(closeDialog(page)).toBeVisible();
    await confirm.focus();
    await page.keyboard.press('Enter');
    await expect(progress(page, 'Round closed: 3 people answered')).toBeVisible();
    expect((await roundsOf(id)).map((r) => r.closed_at !== null)).toEqual([true]);
  });

  test('S637-18 the page with its dialog open, and once closed, has no serious accessibility violation', async ({
    page,
  }) => {
    await personWith(page, 'rounds-a11y', 3, 3);
    await openRaters(page);
    await (await hydrated(closeButton(page))).click();
    await expect(closeDialog(page)).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await closeDialog(page).getByRole('button', { name: 'Close the round' }).click();
    await expect(progress(page, 'Round closed: 3 people answered')).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('S637-19 at a phone’s width the button is a full target and a closed round fits with no sideways scroll', async ({
      page,
    }) => {
      await personWith(page, 'rounds-phone', 3, 3);
      await openRaters(page);
      expect((await (await hydrated(closeButton(page))).boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      await closeOnPage(page);
      await expect(progress(page, 'Round closed: 3 people answered')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
    });
  });

  test('S637-20 a closed round stays closed after a reload and in a second tab', async ({ page }) => {
    const { client } = await personWith(page, 'rounds-lasts', 3, 3);
    expect(await closeRoundApi(client)).toBeNull();
    await openRaters(page);
    await expect(progress(page, 'Round closed: 3 people answered')).toBeVisible();
    await page.reload();
    await expect(progress(page, 'Round closed: 3 people answered')).toBeVisible();
    const second = await page.context().newPage();
    await openRaters(second);
    await expect(progress(second, 'Round closed: 3 people answered')).toBeVisible();
    await expect(closeButton(second)).toHaveCount(0);
  });

  test('S637-21 a new round’s view pools its own answers only, never the earlier round’s', async ({ page }) => {
    const { id, client } = await personWith(page, 'rounds-second', 3, 3);
    await perceptionTaken(id);
    expect(await closeRoundApi(client)).toBeNull();
    const next = await makeLinks(client, 4);
    for (const link of next) expect(await answerAsVisitor(link.token, fixtureAnswers('Second round'))).toBeNull();
    await page.goto(PERCEPTION_RESULTS);
    await expect(othersSection(page)).toContainText('From 3 people, read together');
    expect(await closeRoundApi(client)).toBeNull();
    await page.reload();
    await expect(othersSection(page)).toContainText('From 4 people, read together');
  });
});
