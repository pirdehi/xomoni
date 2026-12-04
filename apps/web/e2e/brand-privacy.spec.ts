import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Download, Locator, Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { createConfirmedUser } from './support/admin';
import { PASSWORD, signInToDashboard } from './support/flows';
import { expect, test } from './support/test';
import { apiSignIn } from './support/two-factor';
import { BRAND_CONSENT_VERSION } from '../src/modules/brand/domain/start';

// Privacy, terms and consent for brand data, and downloading and deleting it (docs/scenarios/547-brand-privacy.md,
// #547, ADR-0050): the privacy policy's #brand-book section, the terms' clause, and *Your brand data* on /account,
// shown only to someone with brand data. Each person's brand data is made as /brand/start makes it, with their own
// session: `brand_start` with the website's consent version, then an interview answer and a coach question. The
// database is read with the local stack's service-role key only to check what is left after a deletion.

const CONSENT_VERSION = BRAND_CONSENT_VERSION;
const api = () => process.env.SUPABASE_URL ?? '';

/** A fresh address per test, from a secure random id. */
const freshEmail = (label: string) => `e2e-brand-${label}-${randomUUID()}@xomoni.test`;

/** What a person gave the brand book, each value marked with `who` so a file can be checked for whose it is. */
interface BrandPerson {
  email: string;
  userId: string;
  goal: string;
}

/** A confirmed account with brand data of its own (a profile and consent, an interview answer, a coach question). */
async function personWithBrandData(label: string, { full = true }: { full?: boolean } = {}): Promise<BrandPerson> {
  const email = freshEmail(label);
  const userId = await createConfirmedUser(email, PASSWORD);
  const client = await apiSignIn(email, PASSWORD);
  const goal = `${label}-goal-${randomUUID().slice(0, 8)}`;
  const started = await client.rpc('brand_start', {
    goal,
    role: `${label}-role`,
    career_stage: 'Mid-career',
    consent_version: CONSENT_VERSION,
  });
  if (started.error) throw new Error(`brand_start: ${started.error.message}`);
  if (full) {
    const interview = await client.from('brand_interview_turns').insert({ role: 'user', content: `${label}-answer` });
    if (interview.error) throw new Error(`interview: ${interview.error.message}`);
    const coach = await client
      .from('brand_coach_messages')
      .insert({ role: 'user', content: `${label}-question`, in_domain: true });
    if (coach.error) throw new Error(`coach: ${coach.error.message}`);
  }
  return { email, userId, goal };
}

/** How many brand profiles `userId` has, read with the service-role key: what a test checks, never what a page sees. */
async function profilesOf(userId: string): Promise<number> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  const response = await fetch(`${api()}/rest/v1/brand_profiles?user_id=eq.${userId}&select=user_id`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  return ((await response.json()) as unknown[]).length;
}

/** Signs in and opens the account page. */
async function openAccount(page: Page, email: string) {
  await signInToDashboard(page, email, PASSWORD);
  await page.goto('/account');
  await expect(page.getByRole('heading', { level: 2, name: 'Delete account' })).toBeVisible();
}

const brandCard = (page: Page) => page.getByRole('region', { name: 'Your brand data' });
const downloadButton = (page: Page) => page.getByRole('button', { name: 'Download my brand data' });
const deleteButton = (page: Page) => page.getByRole('button', { name: 'Delete my brand data' });
const deleteDialog = (page: Page) => page.getByRole('dialog', { name: 'Delete your brand data?' });
const confirmField = (dialog: Locator) => dialog.getByLabel('Type delete to confirm');
const confirmButton = (dialog: Locator) => dialog.getByRole('button', { name: 'Delete brand data' });

/** Presses *Download my brand data* and returns the file the browser saved, read as JSON. */
async function downloadExport(page: Page): Promise<{ download: Download; body: Record<string, unknown> }> {
  const [download] = await Promise.all([page.waitForEvent('download'), downloadButton(page).click()]);
  const path = await download.path();
  const body = JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>;
  return { download, body };
}

/** The route's answer to a fetch from the page, as the account page asks it. */
async function exportFromPage(page: Page, query = ''): Promise<{ status: number; body: unknown }> {
  return page.evaluate(async (url) => {
    const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
    return { status: response.status, body: (await response.json()) as unknown };
  }, `/api/brand/export${query}`);
}

/** Opens the deletion dialog and types `word`. */
async function openAndType(page: Page, word: string): Promise<Locator> {
  await deleteButton(page).click();
  const dialog = deleteDialog(page);
  await expect(dialog).toBeVisible();
  await confirmField(dialog).fill(word);
  return dialog;
}

const TODAY = () => new Date().toISOString().slice(0, 10);

/** axe over the account page with the card, after a download, with the dialog open, and over both policies. */
async function checkAccessibility(page: Page) {
  const ana = await personWithBrandData('ana');
  await openAccount(page, ana.email);
  await expect(brandCard(page)).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await downloadExport(page);
  await expect(brandCard(page).getByRole('status')).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await openAndType(page, 'delete');
  await expectNoSeriousA11yViolations(page);
  await page.keyboard.press('Escape');
  await page.goto('/privacy#brand-book');
  await expectNoSeriousA11yViolations(page);
  await page.goto('/terms');
  await expectNoSeriousA11yViolations(page);
}

test.describe('brand data: privacy, terms, download and delete (#547)', { tag: ['@task-547'] }, () => {
  test('S547-01 the account card’s link opens the privacy policy at its brand book section', async ({ page }) => {
    const ana = await personWithBrandData('ana');
    await openAccount(page, ana.email);
    await brandCard(page).getByRole('link', { name: 'How your brand data is kept' }).click();
    await expect(page).toHaveURL(/\/privacy#brand-book$/);
    const heading = page.getByRole('heading', { level: 2, name: 'If you use the brand book' });
    await expect(heading).toBeInViewport();
    await expect(heading).toHaveAttribute('id', 'brand-book');
    // Opened by its address, it lands there too.
    await page.goto('/');
    await page.goto('/privacy#brand-book');
    await expect(heading).toBeInViewport();
    await expect(page.locator('#brand-book + p + ul')).toContainText('Z.ai');
  });

  test('S547-02 a person with brand data downloads all of it as one dated JSON file', async ({ page }) => {
    const ana = await personWithBrandData('ana');
    await openAccount(page, ana.email);
    await expect(brandCard(page)).toBeVisible();
    const { download, body } = await downloadExport(page);
    expect(download.suggestedFilename()).toBe(`xomoni-brand-data-${TODAY()}.json`);
    expect(body).toMatchObject({
      format: 'xomoni-brand-export',
      version: 1,
      profile: { goal: ana.goal, role: 'ana-role', stage: 'started', consent_version: CONSENT_VERSION },
      interview: [{ role: 'user', content: 'ana-answer' }],
      coach: [{ role: 'user', content: 'ana-question', in_domain: true }],
    });
    await expect(brandCard(page).getByRole('status')).toHaveText(
      `Your download has started: xomoni-brand-data-${TODAY()}.json`,
    );
  });

  test('S547-03 deleting removes the brand data, and the card is gone after a reload', async ({ page }) => {
    const ana = await personWithBrandData('ana');
    await openAccount(page, ana.email);
    const dialog = await openAndType(page, 'delete');
    await confirmButton(dialog).click();
    await expect(brandCard(page).getByRole('status')).toContainText('Your brand data is deleted from Xomoni’s server');
    await expect(downloadButton(page)).toHaveCount(0);
    expect(await profilesOf(ana.userId)).toBe(0);
    await page.reload();
    await expect(page.getByRole('heading', { level: 2, name: 'Delete account' })).toBeVisible();
    await expect(brandCard(page)).toHaveCount(0);
    // The account itself stays: the page still names it.
    await expect(page.getByRole('heading', { level: 2, name: 'Sign-in email' })).toBeVisible();
  });

  test('S547-04 the terms say the brand book’s rules and link to its privacy section', async ({ page }) => {
    await page.goto('/terms');
    const clause = page.getByRole('heading', { level: 2, name: 'The brand book' });
    await expect(clause).toBeVisible();
    const main = page.getByRole('main');
    await expect(main).toContainText('You must be 18 or over.');
    await expect(main).toContainText('written by an AI from what you give it');
    await expect(main).toContainText('not a psychological, medical or other professional assessment');
    await expect(main).toContainText('is your decision and your responsibility');
    await main.locator('a[href="/privacy#brand-book"]').click();
    await expect(page).toHaveURL(/\/privacy#brand-book$/);
    await expect(page.getByRole('heading', { level: 2, name: 'If you use the brand book' })).toBeInViewport();
  });

  test('S547-05 typing DELETE in capitals keeps the deletion locked', async ({ page }) => {
    const ana = await personWithBrandData('ana');
    await openAccount(page, ana.email);
    const dialog = await openAndType(page, 'DELETE');
    await expect(confirmButton(dialog)).toBeDisabled();
    await confirmField(dialog).press('Enter');
    await expect(dialog).toBeVisible();
    expect(await profilesOf(ana.userId)).toBe(1);
  });

  test('S547-06 a word with spaces or cut short keeps the deletion locked', async ({ page }) => {
    const ana = await personWithBrandData('ana');
    await openAccount(page, ana.email);
    const dialog = await openAndType(page, ' delete ');
    await expect(confirmButton(dialog)).toBeDisabled();
    await confirmField(dialog).fill('delet');
    await expect(confirmButton(dialog)).toBeDisabled();
    await confirmField(dialog).press('Enter');
    await confirmField(dialog).fill('delete');
    await expect(confirmButton(dialog)).toBeEnabled();
    await page.keyboard.press('Escape');
    expect(await profilesOf(ana.userId)).toBe(1);
  });

  test('S547-07 the download answers only a GET: another method is refused', async ({ page }) => {
    const ana = await personWithBrandData('ana');
    await openAccount(page, ana.email);
    const answer = await page.evaluate(async () => {
      const response = await fetch('/api/brand/export', { method: 'POST', body: '{"user_id":"someone"}' });
      return { status: response.status, disposition: response.headers.get('content-disposition') };
    });
    expect(answer.status).toBe(405);
    expect(answer.disposition).toBeNull();
    expect(await profilesOf(ana.userId)).toBe(1);
  });

  test('S547-08 when the server can’t prepare the file, the card says so and nothing downloads', async ({ page }) => {
    const ana = await personWithBrandData('ana');
    await openAccount(page, ana.email);
    await page.route('**/api/brand/export', (route) =>
      route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"down"}' }),
    );
    let downloaded = false;
    page.on('download', () => (downloaded = true));
    await downloadButton(page).click();
    await expect(brandCard(page).getByRole('alert')).toHaveText(
      'We couldn’t prepare your brand data just now. Try again in a moment.',
    );
    expect(downloaded).toBe(false);
    await expect(downloadButton(page)).toBeEnabled();
  });

  test('S547-09 when the network fails, the download says to check the connection', async ({ page }) => {
    const ana = await personWithBrandData('ana');
    await openAccount(page, ana.email);
    await page.route('**/api/brand/export', (route) => route.abort('internetdisconnected'));
    await downloadButton(page).click();
    await expect(brandCard(page).getByRole('alert')).toHaveText(
      'We couldn’t reach Xomoni. Check your connection and try again.',
    );
    await page.unroute('**/api/brand/export');
    const { body } = await downloadExport(page);
    expect(body).toMatchObject({ profile: { goal: ana.goal } });
  });

  test('S547-10 when the deletion can’t reach the server, nothing is deleted and the card says so', async ({
    page,
  }) => {
    const ana = await personWithBrandData('ana');
    await openAccount(page, ana.email);
    await page.route('**/account', (route) =>
      route.request().method() === 'POST' ? route.abort('internetdisconnected') : route.continue(),
    );
    const dialog = await openAndType(page, 'delete');
    await confirmButton(dialog).click();
    await expect(brandCard(page).getByRole('alert')).toContainText('We couldn’t reach Xomoni.');
    expect(await profilesOf(ana.userId)).toBe(1);
    await page.unroute('**/account');
    await page.reload();
    await expect(brandCard(page)).toBeVisible();
  });

  test('S547-11 a visitor is sent to sign in, and the download gives them nothing', async ({ page }) => {
    await page.goto('/account');
    await expect(page).toHaveURL(/\/login\?next=%2Faccount$/);
    await page.goto('/');
    const answer = await exportFromPage(page);
    expect(answer.status).toBe(401);
    expect(answer.body).toEqual({ error: 'Your session has ended. Sign in again to download your brand data.' });
  });

  test('S547-12 each person’s download holds only their own data, whatever the address says', async ({ page }) => {
    const ana = await personWithBrandData('ana');
    const bo = await personWithBrandData('bo');
    await openAccount(page, ana.email);
    const { body } = await downloadExport(page);
    const text = JSON.stringify(body);
    expect(text).toContain(ana.goal);
    expect(text).not.toContain(bo.goal);
    expect(text).not.toContain('bo-answer');
    const pointed = await exportFromPage(page, `?user_id=${bo.userId}&user=${bo.userId}`);
    expect(pointed.status).toBe(200);
    expect(JSON.stringify(pointed.body)).toContain(ana.goal);
    expect(JSON.stringify(pointed.body)).not.toContain(bo.goal);
  });

  test('S547-13 another site can’t make the signed-in browser download the brand data', async ({ page }) => {
    const ana = await personWithBrandData('ana');
    await openAccount(page, ana.email);
    // The browser's own cookies, sent as another site's page would send them.
    const response = await page.request.get('/api/brand/export', { headers: { origin: 'https://evil.example' } });
    expect(response.status()).toBe(403);
    expect(response.headers()['content-disposition']).toBeUndefined();
    expect(await response.text()).not.toContain(ana.goal);
  });

  test('S547-14 a sixth download within ten minutes is refused, with when to try again', async ({ page }) => {
    const ana = await personWithBrandData('ana');
    await openAccount(page, ana.email);
    for (let i = 0; i < 5; i++) await downloadExport(page);
    await downloadButton(page).click();
    await expect(brandCard(page).getByRole('alert')).toHaveText(
      'You downloaded your brand data 5 times in the last 10 minutes. Try again in a few minutes.',
    );
    const refused = await page.request.get('/api/brand/export', { headers: { origin: new URL(page.url()).origin } });
    expect(refused.status()).toBe(429);
    expect(Number(refused.headers()['retry-after'])).toBeGreaterThan(0);
  });

  test('S547-15 a session ended in another tab gets no file, and is told to sign in again', async ({
    page,
    context,
  }) => {
    const ana = await personWithBrandData('ana');
    await openAccount(page, ana.email);
    await context.clearCookies();
    let downloaded = false;
    page.on('download', () => (downloaded = true));
    await downloadButton(page).click();
    await expect(brandCard(page).getByRole('alert')).toHaveText(
      'Your session has ended. Sign in again to download your brand data.',
    );
    expect(downloaded).toBe(false);
  });

  test('S547-16 someone with no brand data sees no brand data card', async ({ page }) => {
    const email = freshEmail('none');
    await createConfirmedUser(email, PASSWORD);
    await openAccount(page, email);
    await expect(page.getByRole('heading', { level: 2, name: 'Sign-in email' })).toBeVisible();
    await expect(brandCard(page)).toHaveCount(0);
    await expect(downloadButton(page)).toHaveCount(0);
    // The route, asked anyway, gives an empty export: there is nothing of anyone's in it.
    const answer = await exportFromPage(page);
    expect(answer.status).toBe(200);
    expect(answer.body).toMatchObject({ profile: null, tests: [], interview: [], books: [], coach: [] });
  });

  test('S547-17 a person who only gave their consent downloads their profile and empty lists', async ({ page }) => {
    const cy = await personWithBrandData('cy', { full: false });
    await openAccount(page, cy.email);
    const { body } = await downloadExport(page);
    expect(body).toMatchObject({
      profile: { goal: cy.goal, consent_version: CONSENT_VERSION },
      tests: [],
      interview: [],
      analyses: [],
      books: [],
      coach: [],
    });
  });

  test('S547-18 Cancel closes the dialog, deletes nothing, and the field starts empty again', async ({ page }) => {
    const ana = await personWithBrandData('ana');
    await openAccount(page, ana.email);
    const dialog = await openAndType(page, 'delete');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    expect(await profilesOf(ana.userId)).toBe(1);
    await deleteButton(page).click();
    await expect(confirmField(deleteDialog(page))).toHaveValue('');
    await expect(confirmButton(deleteDialog(page))).toBeDisabled();
  });

  test('S547-19 Escape closes the dialog and the brand data stays after a reload', async ({ page }) => {
    const ana = await personWithBrandData('ana');
    await openAccount(page, ana.email);
    const dialog = await openAndType(page, 'delete');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await page.reload();
    await expect(brandCard(page)).toBeVisible();
    expect(await profilesOf(ana.userId)).toBe(1);
  });

  test('S547-20 the keyboard alone downloads and deletes the brand data', async ({ page }) => {
    const ana = await personWithBrandData('ana');
    await openAccount(page, ana.email);
    await downloadButton(page).focus();
    const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
    expect(download.suggestedFilename()).toBe(`xomoni-brand-data-${TODAY()}.json`);
    await page.keyboard.press('Tab');
    await expect(deleteButton(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(confirmField(deleteDialog(page))).toBeFocused();
    await page.keyboard.type('delete');
    await page.keyboard.press('Enter');
    await expect(brandCard(page).getByRole('status')).toContainText('Your brand data is deleted');
    expect(await profilesOf(ana.userId)).toBe(0);
  });

  test.describe('in light mode', () => {
    test.use({ colorScheme: 'light' });

    test('S547-21 the card, its dialog and the policies have no serious accessibility violation in light mode', async ({
      page,
    }) => {
      await checkAccessibility(page);
    });
  });

  test.describe('in dark mode', () => {
    test.use({ colorScheme: 'dark' });

    test('S547-22 the card, its dialog and the policies have no serious accessibility violation in dark mode', async ({
      page,
    }) => {
      await checkAccessibility(page);
    });
  });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('S547-23 at a phone’s width the card fits, and downloading and the privacy section work', async ({ page }) => {
      const ana = await personWithBrandData('ana');
      await openAccount(page, ana.email);
      // Below the account's other cards: scrolled to, both buttons show whole.
      await downloadButton(page).scrollIntoViewIfNeeded();
      await expect(downloadButton(page)).toBeInViewport();
      await expect(deleteButton(page)).toBeVisible();
      const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(wide).toBe(false);
      const { body } = await downloadExport(page);
      expect(body).toMatchObject({ profile: { goal: ana.goal } });
      await page.goto('/privacy#brand-book');
      await expect(page.getByRole('heading', { level: 2, name: 'If you use the brand book' })).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
    });
  });

  test('S547-24 a deletion lasts: signed out and in again, there is no card and the export is empty', async ({
    page,
  }) => {
    const ana = await personWithBrandData('ana');
    await openAccount(page, ana.email);
    const dialog = await openAndType(page, 'delete');
    await confirmButton(dialog).click();
    await expect(brandCard(page).getByRole('status')).toBeVisible();
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    await openAccount(page, ana.email);
    await expect(brandCard(page)).toHaveCount(0);
    const answer = await exportFromPage(page);
    expect(answer.body).toMatchObject({ profile: null, interview: [], coach: [] });
  });

  test('S547-25 the card shows the same in a second tab and after a reload, until the data is deleted', async ({
    page,
    context,
  }) => {
    const ana = await personWithBrandData('ana');
    await openAccount(page, ana.email);
    const second = await context.newPage();
    await second.goto('/account');
    await expect(brandCard(second)).toBeVisible();
    await page.reload();
    await expect(brandCard(page)).toBeVisible();
    const dialog = await openAndType(page, 'delete');
    await confirmButton(dialog).click();
    await expect(brandCard(page).getByRole('status')).toBeVisible();
    await second.reload();
    await expect(second.getByRole('heading', { level: 2, name: 'Delete account' })).toBeVisible();
    await expect(brandCard(second)).toHaveCount(0);
  });
});
