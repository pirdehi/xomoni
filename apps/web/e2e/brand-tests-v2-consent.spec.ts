import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { createConfirmedUser, makeSuperadmin } from './support/admin';
import { rest } from './support/brand';
import { auditLinesOf } from './support/brand-journey';
import { consentsOf, giveV2Consent, storedV2Answers, takeOf, v2Person } from './support/brand-v2';
import { PASSWORD, passwordInput, signInToDashboard, submit, uniqueEmail } from './support/flows';
import { hydrated } from './support/hydration';
import { expect, test } from './support/test';
import { apiSignIn } from './support/two-factor';
import { CONSENT_V2_VERSIONS } from '../src/modules/brand/domain/consent-v2';

// The five tests' consent and safety (docs/scenarios/622-tests-v2-consent-safety.md, #622, ADR-0061), against the local
// stack with the synthetic seed's made-up tests: the five tests' consent on their overview (18 or over, versioned,
// asked again when the words change), the mood checks' and an opt-in section's consents at the section's gate, the
// support card from the two moods, the consents listed and withdrawn on /account (each withdrawal deleting what it
// covered), the download holding them, the super-admin's view withholding moods and private writing, and what the site
// refuses: another account, a visitor, a box left empty, and every failure keeping the data as it was.

const SHADOW_TEST = 'Fixture archetype and shadow test';
const SECTION = 'section:archetype-shadow:shadow';
const SECTION_NAME = `${SHADOW_TEST}: Fixture shadow section`;
const TESTS = `tests ${CONSENT_V2_VERSIONS.tests}`;
const MOOD = `mood ${CONSENT_V2_VERSIONS.mood}`;
const SECTION_CONSENT = `${SECTION} ${CONSENT_V2_VERSIONS.section}`;

/** The page's own message (Next.js's route announcer is an alert too, outside the page's main). */
const alertOf = (page: Page) => page.getByRole('main').getByRole('alert').filter({ visible: true });
const consentForm = (page: Page) => page.getByRole('form', { name: 'Before your five tests' });
const consentsCard = (page: Page) => page.getByRole('region', { name: 'Your consents to the five tests' });
const activeList = (page: Page) => page.getByRole('list', { name: 'Active consents' });
const withdrawButton = (page: Page, name: string) => page.getByRole('button', { name: `Withdraw: ${name}` });
const withdrawDialog = (page: Page) => page.getByRole('dialog', { name: 'Withdraw your consent?' });
const openButton = (page: Page) => page.getByRole('button', { name: 'Open this section' });
const supportCard = (page: Page) => page.getByRole('status', { name: 'Take a moment' });

/** Ticks the boxes of the five tests' consent form named in `boxes` and sends it. */
async function agree(page: Page, boxes: ('adult' | 'agree')[] = ['adult', 'agree']): Promise<void> {
  const form = consentForm(page);
  await hydrated(form.getByRole('button', { name: 'Agree and see my tests' }));
  if (boxes.includes('adult')) await form.getByRole('checkbox', { name: 'I am 18 or over.', exact: true }).check();
  if (boxes.includes('agree'))
    await form.getByRole('checkbox', { name: 'I agree to how the five tests use my answers.' }).check();
  await form.getByRole('button', { name: 'Agree and see my tests' }).click();
}

/**
 * Starts the fixture archetype and shadow test, moves the take to advanced and answers everything before its opt-in
 * section with the service-role key (the database checks each answer as the page's would be), then opens the test's
 * page, which picks up at the section's gate. The take's id.
 */
async function atShadowGate(page: Page, userId: string): Promise<string> {
  await page.goto('/brand/tests/v2/archetype-shadow');
  await (await hydrated(page.getByRole('button', { name: 'Start the basic level' }))).click();
  await expect(page.getByText('Part 1 of', { exact: false })).toBeVisible();
  const found = await takeOf(userId, 'archetype-shadow');
  if (!found) throw new Error('no take');
  await rest(`brand_test_sessions?id=eq.${found.id}`, { method: 'PATCH', body: { level: 'advanced' } });
  const answers: Record<string, unknown> = {
    a01: 4,
    a02: 4,
    a03: 4,
    a04: 4,
    a05: 4,
    a06: 4,
    sc1: ['sc1a'],
    fc01: { most: 'fc01a', least: 'fc01b' },
  };
  for (const [key, value] of Object.entries(answers))
    await rest('brand_test_answers', {
      method: 'POST',
      body: { session_id: found.id, item_key: key, value },
      prefer: 'return=minimal',
    });
  await page.goto('/brand/tests/v2/archetype-shadow');
  await expect(page.getByRole('heading', { level: 2, name: 'Fixture shadow section' })).toBeVisible();
  return found.id;
}

/** Ticks every box at the gate (the section's own, 18 or over, and the mood checks' when asked) and opens it. */
async function openSection(page: Page): Promise<void> {
  await hydrated(openButton(page));
  for (const box of await page.getByRole('main').getByRole('checkbox').all()) await box.check();
  await openButton(page).click();
  await expect(page.getByRole('radiogroup', { name: 'Synthetic mood question before.' })).toBeVisible();
}

/** Chooses `label` for the mood `which` and waits for it to be saved. */
async function mood(page: Page, which: 'before' | 'after', label: string): Promise<void> {
  await page
    .getByRole('radiogroup', { name: `Synthetic mood question ${which}.` })
    .getByRole('radio', { name: label, exact: true })
    .check();
  await expect(page.getByText('All answers saved.')).toBeVisible();
}

/** A person with the five tests' consent, at the shadow section opened, the mood before given; their id and take. */
async function inSection(page: Page, label: string): Promise<{ id: string; email: string; session: string }> {
  const person = await v2Person(page, label);
  const session = await atShadowGate(page, person.id);
  await openSection(page);
  await mood(page, 'before', 'Good');
  return { ...person, session };
}

test.describe('the five tests’ consent and safety (#622)', { tag: ['@task-622'] }, () => {
  test.describe.configure({ timeout: 90_000 });

  test('S622-01 a person agrees to the five tests, 18 or over, and the consent is stored with its version', async ({
    page,
  }) => {
    const { id } = await v2Person(page, 'agree', { testsConsent: false });
    await page.goto('/brand/tests/v2');
    await expect(page.getByRole('heading', { level: 1, name: 'Before your five tests' })).toBeVisible();
    await expect(page.getByText(/not a health, psychological or clinical assessment/)).toBeVisible();
    await expect(page.getByText(/not for hiring, selection/)).toBeVisible();
    await agree(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Your five brand tests' })).toBeVisible();
    expect(await consentsOf(id)).toEqual([TESTS + ' active']);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Your five brand tests' })).toBeVisible();
  });

  test('S622-02 an opt-in section asks for the mood checks in a box of its own, and gives both consents', async ({
    page,
  }) => {
    const { id } = await v2Person(page, 'gate');
    const session = await atShadowGate(page, id);
    await expect(page.getByRole('group', { name: 'The mood checks' })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'I agree to the mood checks.' })).toBeVisible();
    await openSection(page);
    expect(await consentsOf(id)).toEqual([TESTS + ' active', MOOD + ' active', SECTION_CONSENT + ' active']);
    await expect
      .poll(async () => (await storedV2Answers(session)).shadow)
      .toEqual({ optIn: true, adult: true, confirmed: ['opt-in'] });
  });

  test('S622-03 the account page lists each active consent, after a reload and in a second tab', async ({
    page,
    context,
  }) => {
    const { id } = await v2Person(page, 'list');
    await giveV2Consent(id, 'mood');
    await giveV2Consent(id, SECTION);
    await page.goto('/account');
    await expect(activeList(page).getByRole('listitem')).toHaveCount(3);
    await expect(activeList(page)).toContainText('The five tests');
    await expect(activeList(page)).toContainText('The mood checks');
    await expect(activeList(page)).toContainText(SECTION_NAME);
    await expect(consentsCard(page)).toContainText('18 or over confirmed');
    await page.reload();
    await expect(activeList(page).getByRole('listitem')).toHaveCount(3);
    const second = await context.newPage();
    await second.goto('/account');
    await expect(activeList(second).getByRole('listitem')).toHaveCount(3);
  });

  test('S622-04 withdrawing a section’s consent deletes what was written in it, and nothing else', async ({ page }) => {
    const { id, session } = await inSection(page, 'withdraw-section');
    await page.getByRole('textbox', { name: /Synthetic shadow prompt 1/ }).fill('A made-up reflection.');
    await page.getByRole('textbox', { name: /Synthetic shadow prompt 1/ }).blur();
    await expect(page.getByText('All answers saved.')).toBeVisible();
    await page.goto('/account');
    await (await hydrated(withdrawButton(page, SECTION_NAME))).click();
    await expect(withdrawDialog(page)).toContainText('deletes everything you answered in this section');
    await withdrawDialog(page).getByRole('button', { name: 'Withdraw and delete' }).click();
    await expect(consentsCard(page).getByRole('status')).toContainText('Withdrawn.');
    await expect(withdrawButton(page, SECTION_NAME)).toHaveCount(0);
    const left = await storedV2Answers(session);
    expect(Object.keys(left).sort()).toEqual(['a01', 'a02', 'a03', 'a04', 'a05', 'a06', 'fc01', 'sc1']);
    expect(await consentsOf(id)).toEqual([TESTS + ' active', MOOD + ' active', SECTION_CONSENT + ' withdrawn']);
    await page.reload();
    await expect(activeList(page).getByRole('listitem')).toHaveCount(2);
  });

  test('S622-05 when the words change, the overview asks again, and agreeing renews the consent', async ({ page }) => {
    const { id } = await v2Person(page, 'renew', { testsConsent: false });
    await giveV2Consent(id, 'tests', 'tests-2020-01-01');
    await page.goto('/brand/tests/v2/personality');
    await expect(page).toHaveURL(/\/brand\/tests\/v2$/);
    await expect(page.getByText(/The words above changed since you last agreed/)).toBeVisible();
    await agree(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Your five brand tests' })).toBeVisible();
    expect(await consentsOf(id)).toEqual(['tests tests-2020-01-01 renewed', TESTS + ' active']);
  });

  test('S622-06 the form says which box is empty, and stores nothing', async ({ page }) => {
    const { id } = await v2Person(page, 'no-age', { testsConsent: false });
    await page.goto('/brand/tests/v2');
    await agree(page, ['agree']);
    await expect(consentForm(page).getByText('The five tests are for people 18 or over.')).toBeVisible();
    await consentForm(page).getByRole('checkbox', { name: 'I agree to how the five tests use my answers.' }).uncheck();
    await agree(page, []);
    await expect(consentForm(page).getByText('Agree to how the five tests use your answers to go on.')).toBeVisible();
    expect(await consentsOf(id)).toEqual([]);
    await page.goto('/brand/tests/v2/personality');
    await expect(page).toHaveURL(/\/brand\/tests\/v2$/);
  });

  test('S622-07 a section stays shut until the mood checks’ box is ticked too', async ({ page }) => {
    const { id } = await v2Person(page, 'no-mood');
    await atShadowGate(page, id);
    await hydrated(openButton(page));
    await page.getByRole('checkbox', { name: 'Synthetic: I choose to go on.' }).check();
    await page.getByRole('checkbox', { name: 'I am 18 or over.', exact: true }).check();
    await expect(openButton(page)).toHaveAttribute('aria-disabled', 'true');
    await openButton(page).click({ force: true });
    await expect(page.getByRole('radiogroup', { name: 'Synthetic mood question before.' })).toHaveCount(0);
    expect(await consentsOf(id)).toEqual([TESTS + ' active']);
  });

  test('S622-08 on the renewal form, a box left empty keeps the old consent as it was', async ({ page }) => {
    const { id } = await v2Person(page, 'renew-empty', { testsConsent: false });
    await giveV2Consent(id, 'tests', 'tests-2020-01-01');
    await page.goto('/brand/tests/v2');
    await agree(page, ['adult']);
    await expect(consentForm(page).getByText('Agree to how the five tests use your answers to go on.')).toBeVisible();
    expect(await consentsOf(id)).toEqual(['tests tests-2020-01-01 active']);
  });

  test('S622-09 the network fails as a person agrees: nothing is stored, and trying again works', async ({ page }) => {
    const { id } = await v2Person(page, 'agree-offline', { testsConsent: false });
    await page.goto('/brand/tests/v2');
    await page.route('**/brand/tests/v2', (route) =>
      route.request().method() === 'POST' ? route.abort('internetdisconnected') : route.fallback(),
    );
    await agree(page);
    await expect(alertOf(page)).toContainText('couldn’t save');
    expect(await consentsOf(id)).toEqual([]);
    await page.unrouteAll();
    await consentForm(page).getByRole('button', { name: 'Agree and see my tests' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Your five brand tests' })).toBeVisible();
    expect(await consentsOf(id)).toEqual([TESTS + ' active']);
  });

  test('S622-10 a withdrawal that fails keeps the consent and says so', async ({ page }) => {
    const { id } = await v2Person(page, 'withdraw-offline');
    await page.goto('/account');
    await page.route('**/account', (route) =>
      route.request().method() === 'POST' ? route.abort('internetdisconnected') : route.fallback(),
    );
    await (await hydrated(withdrawButton(page, 'The five tests'))).click();
    await withdrawDialog(page).getByRole('button', { name: 'Withdraw and delete' }).click();
    await expect(consentsCard(page).getByRole('alert')).toContainText('couldn’t save');
    await expect(withdrawButton(page, 'The five tests')).toBeVisible();
    expect(await consentsOf(id)).toEqual([TESTS + ' active']);
  });

  test('S622-11 opening a section fails on the network: it stays shut, and nothing is stored', async ({ page }) => {
    const { id } = await v2Person(page, 'gate-offline');
    const session = await atShadowGate(page, id);
    await page.route('**/brand/tests/v2/archetype-shadow', (route) =>
      route.request().method() === 'POST' ? route.abort('internetdisconnected') : route.fallback(),
    );
    await hydrated(openButton(page));
    for (const box of await page.getByRole('main').getByRole('checkbox').all()) await box.check();
    await openButton(page).click();
    await expect(alertOf(page)).toContainText('couldn’t save');
    await expect(page.getByRole('radiogroup', { name: 'Synthetic mood question before.' })).toHaveCount(0);
    expect(await consentsOf(id)).toEqual([TESTS + ' active']);
    expect((await storedV2Answers(session)).shadow).toBeUndefined();
  });

  test('S622-12 another account reads none of a person’s consents, on the page or through the database', async ({
    page,
    browser,
  }) => {
    const { id } = await v2Person(page, 'owner');
    await giveV2Consent(id, 'mood');
    const otherEmail = uniqueEmail('brand-v2-reader');
    await createConfirmedUser(otherEmail, PASSWORD);
    const other = await browser.newPage();
    await signInToDashboard(other, otherEmail, PASSWORD);
    await other.goto('/account');
    // The cards render together, after the account's own: once Sessions shows, so would the consents.
    await expect(other.getByRole('region', { name: 'Sessions' })).toBeVisible();
    await expect(consentsCard(other)).toHaveCount(0);
    const client = await apiSignIn(otherEmail, PASSWORD);
    const read = await client.from('brand_consents').select('id').eq('user_id', id);
    expect(read.data ?? []).toEqual([]);
    expect((await client.rpc('brand_my_consents')).data).toEqual([]);
    await other.close();
  });

  test('S622-13 a visitor is sent to sign in, and can give no consent through the database', async ({ browser }) => {
    const visitor = await browser.newPage();
    await visitor.goto('/brand/tests/v2');
    await expect(visitor).toHaveURL(/\/login\?next=/);
    const response = await fetch(`${process.env.SUPABASE_URL ?? ''}/rest/v1/rpc/brand_give_consent`, {
      method: 'POST',
      headers: {
        apikey: process.env.SUPABASE_PUBLISHABLE_KEY ?? '',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ scope: 'tests', version: CONSENT_V2_VERSIONS.tests, adult: true }),
    });
    expect([401, 403, 404]).toContain(response.status);
    await visitor.close();
  });

  test('S622-14 nobody changes another person’s consent, nor their own directly', async ({ page, browser }) => {
    const { id, email } = await v2Person(page, 'forger');
    // The other person signs in in a browser of their own: one context holds one session.
    const victimPage = await browser.newPage();
    const victim = await v2Person(victimPage, 'victim');
    const client = await apiSignIn(email, PASSWORD);
    const forged = await client.from('brand_consents').update({ version: 'forged' }).eq('user_id', victim.id);
    expect(forged.error).not.toBeNull();
    const own = await client.from('brand_consents').update({ version: 'forged' }).eq('user_id', id);
    expect(own.error).not.toBeNull();
    const added = await client
      .from('brand_consents')
      .insert({ user_id: victim.id, scope: 'mood', version: 'v', adult: true });
    expect(added.error).not.toBeNull();
    expect(await consentsOf(victim.id)).toEqual([TESTS + ' active']);
    expect(await consentsOf(id)).toEqual([TESTS + ' active']);
    await victimPage.close();
  });

  test('S622-15 a withdrawal ends only the caller’s own consent', async ({ page, browser }) => {
    const { email } = await v2Person(page, 'withdrawer');
    const keeperPage = await browser.newPage();
    const keeper = await v2Person(keeperPage, 'keeper');
    const client = await apiSignIn(email, PASSWORD);
    const first = await client.rpc('brand_withdraw_consent', { scope: 'tests' });
    expect(first.data).toBe(true);
    const again = await client.rpc('brand_withdraw_consent', { scope: 'tests' });
    expect(again.data).toBe(false);
    const bad = await client.rpc('brand_withdraw_consent', { scope: 'everything' });
    expect(bad.error?.hint).toBe('bad_scope');
    expect(await consentsOf(keeper.id)).toEqual([TESTS + ' active']);
    await keeperPage.close();
  });

  test('S622-16 a section’s answer without its consent is refused, and nothing is stored', async ({ page }) => {
    const { id } = await v2Person(page, 'no-section');
    const session = await atShadowGate(page, id);
    const response = await page.request.post('/api/brand/v2/answers', {
      headers: { Origin: new URL(page.url()).origin, 'Content-Type': 'application/json' },
      data: JSON.stringify({
        test: 'archetype-shadow',
        sessionId: session,
        answers: { shadow: { optIn: true, adult: true, confirmed: ['opt-in'] } },
      }),
    });
    expect(response.status()).toBeGreaterThanOrEqual(400);
    expect(response.status()).toBeLessThan(500);
    expect((await storedV2Answers(session)).shadow).toBeUndefined();
  });

  test('S622-17 someone who never agreed to the five tests sees no consents on their account', async ({ page }) => {
    await v2Person(page, 'never', { testsConsent: false });
    await page.goto('/account');
    await expect(page.getByRole('region', { name: 'Your brand data' })).toBeVisible();
    await expect(consentsCard(page)).toHaveCount(0);
  });

  test('S622-18 before agreeing, the overview is the consent form and a test sends the person back to it', async ({
    page,
  }) => {
    await v2Person(page, 'first', { testsConsent: false });
    await page.goto('/brand/tests/v2');
    await expect(consentForm(page)).toBeVisible();
    await expect(page.getByRole('region', { name: /^\d\. Fixture / })).toHaveCount(0);
    await page.goto('/brand/tests/v2/archetype-shadow');
    await expect(page).toHaveURL(/\/brand\/tests\/v2$/);
    await expect(consentForm(page)).toBeVisible();
  });

  test('S622-19 Keep it changes nothing; withdrawing the five tests deletes every take of them', async ({ page }) => {
    const { id } = await v2Person(page, 'withdraw-all');
    await atShadowGate(page, id);
    await page.goto('/account');
    await (await hydrated(withdrawButton(page, 'The five tests'))).click();
    await expect(withdrawDialog(page)).toContainText('deletes every answer you gave to the five tests');
    await withdrawDialog(page).getByRole('button', { name: 'Keep it' }).click();
    await expect(withdrawDialog(page)).toHaveCount(0);
    expect(await consentsOf(id)).toEqual([TESTS + ' active']);
    expect(await takeOf(id, 'archetype-shadow')).not.toBeNull();

    await withdrawButton(page, 'The five tests').click();
    await withdrawDialog(page).getByRole('button', { name: 'Withdraw and delete' }).click();
    await expect(consentsCard(page)).toContainText('You have no active consent to the five tests.');
    expect(await takeOf(id, 'archetype-shadow')).toBeNull();
    expect(await consentsOf(id)).toEqual([TESTS + ' withdrawn']);
    await page.goto('/brand/tests/v2');
    await expect(consentForm(page)).toBeVisible();
  });

  test('S622-20 skipping a section gives no consent and stores only the skip', async ({ page }) => {
    const { id } = await v2Person(page, 'skip');
    const session = await atShadowGate(page, id);
    await (await hydrated(page.getByRole('button', { name: 'Skip this section' }))).click();
    await expect(page.getByText('You skipped this section.')).toBeVisible();
    await expect.poll(async () => (await storedV2Answers(session)).shadow).toEqual({ optIn: false });
    expect(await consentsOf(id)).toEqual([TESTS + ' active']);
  });

  test('S622-21 the consent form, the gate and the account card work by keyboard alone, with no serious violation', async ({
    page,
  }) => {
    const { id } = await v2Person(page, 'keyboard', { testsConsent: false });
    await page.goto('/brand/tests/v2');
    const adult = consentForm(page).getByRole('checkbox', { name: 'I am 18 or over.', exact: true });
    await hydrated(consentForm(page).getByRole('button', { name: 'Agree and see my tests' }));
    await expectNoSeriousA11yViolations(page);
    await adult.focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'Your five brand tests' })).toBeVisible();
    await atShadowGate(page, id);
    await expectNoSeriousA11yViolations(page);
    await page.goto('/account');
    await expect(consentsCard(page)).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await (await hydrated(withdrawButton(page, 'The five tests'))).focus();
    await page.keyboard.press('Enter');
    await expect(withdrawDialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(withdrawDialog(page)).toHaveCount(0);
    expect(await consentsOf(id)).toEqual([TESTS + ' active']);
  });

  test('S622-22 the support card is announced with the helpline when the mood drops, and stays calm otherwise', async ({
    page,
  }) => {
    await inSection(page, 'support');
    await expect(supportCard(page)).toHaveCount(0);
    await mood(page, 'after', 'Okay');
    await expect(supportCard(page)).toHaveCount(0);
    await mood(page, 'after', 'Low');
    await expect(supportCard(page)).toBeVisible();
    await expect(supportCard(page)).toContainText('local emergency number');
    const link = supportCard(page).getByRole('link', { name: 'Find a helpline near you' });
    await expect(link).toHaveAttribute('href', 'https://findahelpline.com');
    await expect(link).toHaveAttribute('target', '_blank');
    await expectNoSeriousA11yViolations(page);
  });

  test('S622-23 a low mood before the section shows the card above it at once', async ({ page }) => {
    const { id } = await v2Person(page, 'low-before');
    await atShadowGate(page, id);
    await openSection(page);
    await mood(page, 'before', 'Very low');
    await expect(supportCard(page)).toBeVisible();
    await expect(supportCard(page)).toContainText('you may want to skip it or come back another day');
  });

  test.describe('on a 390 px phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('S622-24 on a phone, the consent form, the gate and the account card fit the screen', async ({ page }) => {
      const { id } = await v2Person(page, 'phone', { testsConsent: false });
      const fits = async () => {
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, page.url()).toBeLessThanOrEqual(0);
      };
      await page.goto('/brand/tests/v2');
      await expect(consentForm(page)).toBeVisible();
      await fits();
      await agree(page);
      await expect(page.getByRole('heading', { level: 1, name: 'Your five brand tests' })).toBeVisible();
      await atShadowGate(page, id);
      await fits();
      await page.goto('/account');
      await expect(consentsCard(page)).toBeVisible();
      await fits();
    });
  });

  test('S622-25 signed out and in again, the consents are kept and the mood checks aren’t asked again', async ({
    page,
    browser,
  }) => {
    const { email, id } = await inSection(page, 'again');
    await mood(page, 'after', 'Good');
    await rest(
      `brand_test_answers?session_id=eq.${(await takeOf(id, 'archetype-shadow'))?.id ?? ''}&item_key=in.(shadow,mood-before,mood-after)`,
      {
        method: 'DELETE',
      },
    );
    const later = await browser.newPage();
    await signInToDashboard(later, email, PASSWORD);
    await later.goto('/account');
    await expect(activeList(later).getByRole('listitem')).toHaveCount(3);
    await later.goto('/brand/tests/v2/archetype-shadow');
    await expect(later.getByRole('heading', { level: 2, name: 'Fixture shadow section' })).toBeVisible();
    await expect(later.getByText('You agreed to the mood checks.')).toBeVisible();
    await expect(later.getByRole('checkbox', { name: 'I agree to the mood checks.' })).toHaveCount(0);
    await later.close();
  });

  test('S622-26 the download holds every consent, and each answer of the five tests with its words', async ({
    page,
  }) => {
    const { session } = await inSection(page, 'download');
    await page.goto('/account');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      (await hydrated(page.getByRole('button', { name: 'Download my brand data' }))).click(),
    ]);
    const body = JSON.parse(await readFile(await download.path(), 'utf8')) as {
      consents: { scope: string; adult: boolean }[];
      tests: { id: string; level: string | null; answers: { item_key: string; text: unknown; value: unknown }[] }[];
    };
    expect(body.consents.map((c) => [c.scope, c.adult])).toEqual([
      ['tests', true],
      ['mood', true],
      [SECTION, true],
    ]);
    const take = body.tests.find((t) => t.id === session);
    expect(take?.level).toBe('advanced');
    expect(take?.answers.find((a) => a.item_key === 'mood-before')).toMatchObject({
      text: 'Synthetic mood question before.',
      value: 4,
    });
    expect(JSON.stringify(body)).not.toContain('fixture-owl');
  });

  test('S622-27 the super-admin sees the consents and the take, never a mood, and each look is logged', async ({
    page,
    browser,
  }) => {
    const { id, session } = await inSection(page, 'watched');
    const adminEmail = uniqueEmail('brand-v2-admin');
    const adminId = await createConfirmedUser(adminEmail, PASSWORD);
    await makeSuperadmin(adminId);
    const admin = await browser.newPage();
    await admin.goto(`/product/login?next=${encodeURIComponent(`/product/users/${id}`)}`);
    await admin.getByRole('textbox', { name: 'Email', exact: true }).fill(adminEmail);
    await passwordInput(admin).fill(PASSWORD);
    await submit(admin, 'Open the console');
    const consents = admin.getByRole('region', { name: 'Consents to the five tests', exact: true });
    await expect(consents.getByRole('row')).toHaveCount(4);
    await expect(consents).toContainText('The mood checks');
    const take = admin
      .getByRole('region', { name: 'Tests', exact: true })
      .getByRole('article', { name: new RegExp(`^${SHADOW_TEST},`) });
    await expect(take).toContainText('Advanced level');
    await take.getByRole('button', { name: `Show answers to ${SHADOW_TEST}` }).click();
    const answers = take.getByRole('region', { name: `${SHADOW_TEST}: answers` });
    await expect(answers.getByRole('row', { name: /Synthetic mood question before\./ })).toContainText(
      'Withheld: a mood check',
    );
    await expect
      .poll(async () => (await auditLinesOf(adminId)).map((line) => line.action))
      .toContain('view_brand_answers');
    const lines = await auditLinesOf(adminId);
    expect(lines.find((line) => line.action === 'view_brand_answers')?.detail).toEqual({ session_id: session });
    await admin.close();
  });
});
