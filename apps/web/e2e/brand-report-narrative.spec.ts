import type { Browser, Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { JsonValue } from '../src/modules/brand/domain/answers-v2';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { MARKERS, freeAiCalls, rest, seedBrandPrompts, useAiCalls } from './support/brand-ai';
import { finishV2Basic, v2Person } from './support/brand-v2';
import { PASSWORD, signInToDashboard } from './support/flows';
import { hydrated } from './support/hydration';
import { expect, test } from './support/test';
import { apiSignIn } from './support/two-factor';

// The five tests' reports in the brand AI's words (#636, ADR-0070), against the local stack with the synthetic seed's
// made-up tests and prompts. The site runs with the fake AI (playwright.config.ts), which writes a report's words from
// the facts it is given, one made-up sentence per section, each naming its fact; it plays a failure for a marker in
// the person's own shared words, here the brand perception test's "who your audience is". A person finishes a level
// through the database's own functions, as the test pages would, only quicker; the results page does the rest.

/** The personality test's results page. */
const RESULTS = '/brand/tests/v2/personality/results';

/** The brand perception test's results page. */
const PERCEPTION = '/brand/tests/v2/brand-perception/results';

/** What the fake AI's summary and a section's sentence say after a fact's name. */
const SUMMARY_WORDS = 'is in your report, in words made up by the fake AI for tests.';
const SECTION_WORDS = 'is in this part of it, in words made up by the fake AI for tests.';

/** What the page says while the words are written, and when they couldn't be. */
const WRITING = 'Xomoni’s brand AI is putting your report into words.';
const FALLBACK = 'Your report shows from your scores alone this time';
const RETRY = 'Try the words again';

/** What a test with no finished level says. */
const FINISH_FIRST = 'Your results show here once you finish the basic level.';

/** The narrative's own section, first on the page. */
const words = (page: Page) => page.getByRole('region', { name: 'Your report in words', exact: true });

/** One section of a report, by its title. */
const sectionOf = (page: Page, title: string) => page.getByRole('region', { name: title, exact: true });

/** A stored narrative, read with the service-role key. */
interface StoredRow {
  session_id: string;
  level: string;
  facts_digest: string;
  content: { summary: { text: string; facts: string[] }[]; sections: unknown[] };
  updated_at: string;
}

/** The person's stored narratives, read with the service-role key. */
const narrativesOf = (userId: string) =>
  rest<StoredRow[]>(
    `brand_report_narratives?user_id=eq.${userId}&select=session_id,level,facts_digest,content,updated_at`,
    { method: 'GET' },
  );

/** The person's brand AI calls for a report's words, oldest first, read with the service-role key. */
const reportCalls = (userId: string) =>
  rest<{ purpose: string; ok: boolean }[]>(
    `brand_ai_usage?user_id=eq.${userId}&purpose=like.report.*&select=purpose,ok&order=created_at.asc,id.asc`,
    { method: 'GET' },
  );

/**
 * A new person signed in on `page`, agreed to the brand book and the five tests, who finished the basic level of each
 * of `tests` (personality by default); `given` answers some questions their way. Their id, email and own API client.
 */
async function finished(
  page: Page,
  label: string,
  tests: readonly string[] = ['personality'],
  given: Readonly<Record<string, Readonly<Record<string, JsonValue>>>> = {},
): Promise<{ id: string; email: string; client: SupabaseClient }> {
  await seedBrandPrompts();
  const person = await v2Person(page, `narrative-${label}`);
  const client = await apiSignIn(person.email, PASSWORD);
  for (const key of tests) await finishV2Basic(client, key, given[key] ?? {});
  return { ...person, client };
}

/** A person whose perception report quotes their own words, `audience`, which may carry a fake AI marker. */
const perceptionWith = (page: Page, label: string, audience: string) =>
  finished(page, label, ['brand-perception'], { 'brand-perception': { audience: { text: audience } } });

/** Opens `path` and waits for the brand AI's words. */
async function openWithWords(page: Page, path = RESULTS): Promise<void> {
  await page.goto(path);
  await expect(words(page)).toContainText(SUMMARY_WORDS);
}

/** A page in a new browser context of `browser`, closed after `work` whatever happens. */
async function inAnotherBrowser(browser: Browser, work: (page: Page) => Promise<void>): Promise<void> {
  const context = await browser.newContext();
  try {
    await work(await context.newPage());
  } finally {
    await context.close();
  }
}

/** Makes the page's Server Action calls to `path` fail on the network until undone. */
async function dropActions(page: Page, path = RESULTS): Promise<() => Promise<void>> {
  const handler = async (route: Parameters<Parameters<Page['route']>[1]>[0]) => {
    if (route.request().method() === 'POST') await route.abort('failed');
    else await route.continue();
  };
  await page.route(`**${path}`, handler);
  return () => page.unroute(`**${path}`, handler);
}

test.describe('the five tests’ reports in the brand AI’s words (#636)', { tag: ['@task-636'] }, () => {
  test('S636-01 opening a finished report writes its words once and keeps them with their facts’ digest', async ({
    page,
  }) => {
    const { id } = await finished(page, 'create');
    await openWithWords(page);
    await expect(words(page)).toContainText('Written by Xomoni’s brand AI from your scores and your own words');
    await expect(words(page)).toContainText('Based on:');
    await expect(sectionOf(page, 'Your 2 domains')).toBeVisible();
    const rows = await narrativesOf(id);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.level).toBe('basic');
    expect(rows[0]?.facts_digest).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0]?.content.summary[0]?.text).toContain(SUMMARY_WORDS);
    expect(await reportCalls(id)).toEqual([{ purpose: 'report.basic', ok: true }]);
  });

  test('S636-02 each open section starts with its sentence, above the scores and readings it rests on', async ({
    page,
  }) => {
    await finished(page, 'sections');
    await openWithWords(page);
    const domains = sectionOf(page, 'Your 2 domains');
    await expect(domains.locator('[data-narrative]')).toContainText(SECTION_WORDS);
    await expect(domains.locator('[data-narrative]')).toContainText('Based on:');
    await expect(domains).toContainText('Your own position');
    await expect(sectionOf(page, 'Echoes').locator('[data-narrative]')).toContainText(SECTION_WORDS);
    // The words come first on the page, after the lead.
    await expect(page.locator('section[id^="results-"]').first()).toHaveAttribute('id', 'results-narrative');
  });

  test('S636-03 another of the five tests gets words of its own, and the sample gets none', async ({ page }) => {
    const { id } = await finished(page, 'second-test', ['personality', 'values-why']);
    await openWithWords(page, '/brand/tests/v2/values-why/results');
    await openWithWords(page);
    expect((await narrativesOf(id)).map((row) => row.level)).toEqual(['basic', 'basic']);
    await page.goto('/brand/tests/v2/sample/results?test=personality&level=basic');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Sample: your personality');
    await expect(words(page)).toHaveCount(0);
    expect(await reportCalls(id)).toHaveLength(2);
  });

  test('S636-04 after a reload the kept words show at once, with no new call to the brand AI', async ({ page }) => {
    const { id } = await finished(page, 'reload');
    await openWithWords(page);
    await page.reload();
    await expect(words(page)).toContainText(SUMMARY_WORDS);
    await expect(page.getByText(WRITING)).toHaveCount(0);
    expect(await reportCalls(id)).toHaveLength(1);
  });

  test('S636-05 another device signed in to the same account reads the same words, asking for none', async ({
    page,
    browser,
  }) => {
    const { id, email } = await finished(page, 'two-devices');
    await openWithWords(page);
    const kept = await words(page).textContent();
    await inAnotherBrowser(browser, async (laptop) => {
      await signInToDashboard(laptop, email, PASSWORD);
      await laptop.goto(RESULTS);
      await expect(words(laptop)).toHaveText(kept ?? '');
    });
    expect(await reportCalls(id)).toHaveLength(1);
  });

  test('S636-06 words written from facts that changed since are written again, replacing the old ones', async ({
    page,
  }) => {
    const { id } = await finished(page, 'update');
    await openWithWords(page);
    const [first] = await narrativesOf(id);
    // As when the report's facts change (a raters' round closed, a section withdrawn): the old digest no longer fits.
    await rest(`brand_report_narratives?user_id=eq.${id}`, {
      method: 'PATCH',
      body: { facts_digest: 'f'.repeat(64) },
      prefer: 'return=minimal',
    });
    await openWithWords(page);
    const [again] = await narrativesOf(id);
    expect(again?.facts_digest).toBe(first?.facts_digest);
    expect(Date.parse(again?.updated_at ?? '')).toBeGreaterThan(Date.parse(first?.updated_at ?? ''));
    expect(await narrativesOf(id)).toHaveLength(1);
    expect(await reportCalls(id)).toHaveLength(2);
  });

  test('S636-07 before a level is finished there are no words, and the brand AI isn’t asked', async ({ page }) => {
    await seedBrandPrompts();
    const { id } = await v2Person(page, 'narrative-empty');
    await page.goto(RESULTS);
    await expect(page.getByText(FINISH_FIRST)).toBeVisible();
    await expect(words(page)).toHaveCount(0);
    await expect(page.getByText(WRITING)).toHaveCount(0);
    expect(await reportCalls(id)).toEqual([]);
    expect(await narrativesOf(id)).toEqual([]);
  });

  test('S636-08 on the first open the report from the scores shows at once, while its words are written', async ({
    page,
  }) => {
    await finished(page, 'first-open');
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(`**${RESULTS}`, async (route) => {
      if (route.request().method() === 'POST') await held;
      await route.continue();
    });
    await page.goto(RESULTS);
    await expect(page.getByRole('status').filter({ hasText: WRITING })).toBeVisible();
    await expect(sectionOf(page, 'Your 2 domains')).toContainText('Your own position');
    await expect(words(page)).toHaveCount(0);
    release();
    await expect(words(page)).toContainText(SUMMARY_WORDS);
    await expect(page.getByText(WRITING)).toHaveCount(0);
  });

  test('S636-09 compared with a group, the report shows without the words, which are for everyone', async ({
    page,
  }) => {
    const { id } = await finished(page, 'group');
    await page.goto(`${RESULTS}?group=f-18-34`);
    await expect(sectionOf(page, 'Your 2 domains')).toContainText('percentile');
    await expect(page.getByLabel('Compare with')).toHaveValue('f-18-34');
    await expect(words(page)).toHaveCount(0);
    await expect(page.getByText(WRITING)).toHaveCount(0);
    expect(await reportCalls(id)).toEqual([]);
    await openWithWords(page);
  });

  test('S636-10 kept words that no longer pass the checks are never shown, and are written again', async ({ page }) => {
    const { id } = await finished(page, 'tampered');
    await openWithWords(page);
    const [row] = await narrativesOf(id);
    const fact = row?.content.summary[0]?.facts[0] ?? 'f1';
    const tampered = { summary: [{ text: 'You show a clinical disorder.', facts: [fact] }], sections: [] };
    await rest(`brand_report_narratives?user_id=eq.${id}`, {
      method: 'PATCH',
      body: { content: tampered },
      prefer: 'return=minimal',
    });
    await page.goto(RESULTS);
    await expect(words(page)).toContainText(SUMMARY_WORDS);
    await expect(page.getByText('clinical disorder')).toHaveCount(0);
    expect((await narrativesOf(id))[0]?.content.summary[0]?.text).toContain(SUMMARY_WORDS);
  });

  test('S636-11 an answer from the brand AI that isn’t usable leaves the report from the scores, keeping nothing', async ({
    page,
  }) => {
    const { id } = await perceptionWith(page, 'unusable', `${MARKERS.invalidJson} Founders of small teams.`);
    await page.goto(PERCEPTION);
    await expect(page.getByText(FALLBACK)).toBeVisible();
    await expect(words(page)).toHaveCount(0);
    await expect(sectionOf(page, 'In your words')).toContainText('Founders of small teams.');
    expect(await narrativesOf(id)).toEqual([]);
    expect(await reportCalls(id)).toEqual([
      { purpose: 'report.basic', ok: false },
      { purpose: 'report.basic', ok: false },
    ]);
  });

  test('S636-12 with the brand AI unreachable, the whole report shows from the scores, with a way to try again', async ({
    page,
  }) => {
    const { id } = await perceptionWith(page, 'unreachable', `${MARKERS.upstream} Founders of small teams.`);
    await page.goto(PERCEPTION);
    await expect(page.getByText(FALLBACK)).toBeVisible();
    await expect(page.getByRole('button', { name: RETRY })).toBeVisible();
    await expect(words(page)).toHaveCount(0);
    for (const title of ['Where you are and where you want to go', 'In your words'])
      await expect(sectionOf(page, title)).toBeVisible();
    await expect(page.locator('[data-narrative]')).toHaveCount(0);
    expect(await narrativesOf(id)).toEqual([]);
  });

  test('S636-13 over today’s brand AI allowance, no call is made and the report shows from the scores', async ({
    page,
  }) => {
    const { id } = await finished(page, 'budget');
    await useAiCalls(id, 0);
    await page.goto(RESULTS);
    await expect(page.getByText(FALLBACK)).toBeVisible();
    await expect(sectionOf(page, 'Your 2 domains')).toBeVisible();
    expect(await reportCalls(id)).toEqual([]);
    expect(await narrativesOf(id)).toEqual([]);
    await freeAiCalls(id);
    await (await hydrated(page.getByRole('button', { name: RETRY }))).click();
    await expect(words(page)).toContainText(SUMMARY_WORDS);
    expect(await narrativesOf(id)).toHaveLength(1);
  });

  test('S636-14 when the network drops the request, the report stays, and trying again writes the words', async ({
    page,
  }) => {
    const { id } = await finished(page, 'network');
    const undo = await dropActions(page);
    await page.goto(RESULTS);
    await expect(page.getByText(FALLBACK)).toBeVisible();
    expect(await narrativesOf(id)).toEqual([]);
    await undo();
    await page.getByRole('button', { name: RETRY }).click();
    await expect(words(page)).toContainText(SUMMARY_WORDS);
    expect(await narrativesOf(id)).toHaveLength(1);
  });

  test('S636-15 another account sees only its own state at the same address, and reads none of the words', async ({
    page,
    browser,
  }) => {
    const { id } = await finished(page, 'owner');
    await openWithWords(page);
    await inAnotherBrowser(browser, async (other) => {
      const intruder = await v2Person(other, 'narrative-intruder');
      await other.goto(RESULTS);
      await expect(other.getByText(FINISH_FIRST)).toBeVisible();
      await expect(words(other)).toHaveCount(0);
      const client = await apiSignIn(intruder.email, PASSWORD);
      const { data, error } = await client.from('brand_report_narratives').select('session_id');
      expect(error).toBeNull();
      expect(data).toEqual([]);
    });
    expect(await narrativesOf(id)).toHaveLength(1);
  });

  test('S636-16 another account can’t write over the words of a take that isn’t theirs', async ({ page, browser }) => {
    const { id } = await finished(page, 'overwrite-owner');
    await openWithWords(page);
    const [row] = await narrativesOf(id);
    await inAnotherBrowser(browser, async (other) => {
      const intruder = await v2Person(other, 'narrative-overwriter');
      const client = await apiSignIn(intruder.email, PASSWORD);
      const saved = await client.rpc('brand_save_report_narrative', {
        session_id: row?.session_id ?? '',
        level: 'basic',
        facts_digest: 'a'.repeat(64),
        content: { summary: [], sections: [] },
        model: 'x',
        prompt_version: 1,
      });
      expect(saved.error?.code).toBe('P0002');
      const updated = await client
        .from('brand_report_narratives')
        .update({ content: { summary: [] } })
        .eq('session_id', row?.session_id ?? '');
      expect(updated.error).not.toBeNull();
    });
    expect(await narrativesOf(id)).toEqual([row]);
  });

  test('S636-17 another account can’t delete the words, and a signed-out visitor reads none of them', async ({
    page,
    browser,
  }) => {
    const { id } = await finished(page, 'delete-owner');
    await openWithWords(page);
    const [row] = await narrativesOf(id);
    await inAnotherBrowser(browser, async (other) => {
      const intruder = await v2Person(other, 'narrative-deleter');
      const client = await apiSignIn(intruder.email, PASSWORD);
      const deleted = await client
        .from('brand_report_narratives')
        .delete()
        .eq('session_id', row?.session_id ?? '');
      expect(deleted.error).not.toBeNull();
    });
    const anon = await fetch(
      `${process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321'}/rest/v1/brand_report_narratives?select=session_id`,
      { headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY ?? '' } },
    );
    expect(anon.ok ? ((await anon.json()) as unknown[]).length : 0).toBe(0);
    expect(await narrativesOf(id)).toEqual([row]);
  });

  test('S636-18 a visitor is sent to sign in, and the words show once they are back', async ({ page, browser }) => {
    let email = '';
    await inAnotherBrowser(browser, async (setup) => {
      ({ email } = await finished(setup, 'visitor'));
      await openWithWords(setup);
    });
    await page.goto(RESULTS);
    await expect(page).toHaveURL(/\/login\?next=%2Fbrand%2Ftests%2Fv2%2Fpersonality%2Fresults$/);
    await expect(page.getByText(SUMMARY_WORDS)).toHaveCount(0);
    await signInToDashboard(page, email, PASSWORD);
    await openWithWords(page);
  });

  test('S636-19 cancelling Delete my brand data keeps the words', async ({ page }) => {
    const { id } = await finished(page, 'delete-cancel');
    await openWithWords(page);
    await page.goto('/account');
    await (await hydrated(page.getByRole('button', { name: 'Delete my brand data' }))).click();
    const dialog = page.getByRole('dialog', { name: 'Delete your brand data?' });
    await dialog.getByLabel('Type delete to confirm').fill('delete');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    expect(await narrativesOf(id)).toHaveLength(1);
    await openWithWords(page);
  });

  test('S636-20 confirming Delete my brand data deletes the words with the rest', async ({ page }) => {
    const { id } = await finished(page, 'delete-confirm');
    await openWithWords(page);
    await page.goto('/account');
    await (await hydrated(page.getByRole('button', { name: 'Delete my brand data' }))).click();
    const dialog = page.getByRole('dialog', { name: 'Delete your brand data?' });
    await dialog.getByLabel('Type delete to confirm').fill('delete');
    await dialog.getByRole('button', { name: 'Delete brand data' }).click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => narrativesOf(id)).toEqual([]);
  });

  test('S636-21 withdrawing the five tests’ consent deletes the takes and their words', async ({ page }) => {
    const { id } = await finished(page, 'withdraw');
    await openWithWords(page);
    await page.goto('/account');
    await (await hydrated(page.getByRole('button', { name: 'Withdraw: The five tests' }))).click();
    await page
      .getByRole('dialog', { name: 'Withdraw your consent?' })
      .getByRole('button', { name: 'Withdraw and delete' })
      .click();
    await expect(page.getByRole('region', { name: 'Your consents to the five tests' })).toContainText(
      'You have no active consent to the five tests.',
    );
    expect(await narrativesOf(id)).toEqual([]);
  });

  test('S636-22 no serious accessibility violation on a report with its words, light and dark', async ({ page }) => {
    await finished(page, 'axe');
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await openWithWords(page);
      await expectNoSeriousA11yViolations(page, { soft: true });
    }
  });

  test('S636-23 by keyboard alone, Try the words again writes them, and the status says what happened', async ({
    page,
  }) => {
    await finished(page, 'keyboard');
    const undo = await dropActions(page);
    await page.goto(RESULTS);
    await expect(page.getByRole('status').filter({ hasText: FALLBACK })).toBeVisible();
    await undo();
    const retry = await hydrated(page.getByRole('button', { name: RETRY }));
    await retry.focus();
    await expect(retry).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(words(page)).toContainText(SUMMARY_WORDS);
    await expect(page.getByText(FALLBACK)).toHaveCount(0);
    await expectNoSeriousA11yViolations(page, { soft: true });
  });

  test.describe('on a 390 px phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('S636-24 on a phone, the report with its words fits the screen', async ({ page }) => {
      await finished(page, 'phone');
      await openWithWords(page);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      const box = await words(page).boundingBox();
      expect(box?.width ?? Infinity).toBeLessThanOrEqual(390);
    });
  });
});
