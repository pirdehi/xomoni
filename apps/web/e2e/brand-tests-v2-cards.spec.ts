import type { Locator, Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { agree, freshAccount } from './support/brand-roadmap';
import { beginV2Test, finishV2Basic, giveV2Consent, seedV2Tests, startV2Test, v2Statement } from './support/brand-v2';
import { PASSWORD, expectRoadmap, signIn } from './support/flows';
import { hydrated } from './support/hydration';
import { expect, test } from './support/test';

// The five tests' cards in Sky material (#712, docs/scenarios/712-five-tests-card-art.md), against the local stack with
// the synthetic seed's made-up five tests (playwright.config.ts turns them on): each card's painted picture beside its
// text (a band above it on a narrow card), the mirror for brand perception, the sun that marks the next test, and the
// one primary action. The pictures are decoration: hidden from screen readers, drawn by the server, still for a person
// who asks for less motion, and never a request of their own. The four tests' cards are #690's.

const OVERVIEW = '/brand/tests/v2';

/** Each fixture test's key, title and the picture its card carries, in the order they are taken. */
const PICTURES = [
  ['personality', 'Fixture personality test', 'rays'],
  ['values-why', 'Fixture values and why test', 'path'],
  ['strengths-career', 'Fixture strengths and interests test', 'map'],
  ['archetype-shadow', 'Fixture archetype and shadow test', 'dial'],
  ['brand-perception', 'Fixture brand perception test', 'mirror'],
] as const;

type Key = (typeof PICTURES)[number][0];

const titleOf = (key: Key) => PICTURES.find(([k]) => k === key)![1];

/** The overview's card of the test `key`. */
const cardOf = (page: Page, key: Key) => page.getByRole('region', { name: titleOf(key), exact: true });

/** The picture of the card of `key`. */
const pictureOf = (page: Page, key: Key) => cardOf(page, key).locator('[data-test-art]');

/** The page's primary actions. */
const primaries = (page: Page) => page.getByRole('main').locator('[data-appearance="primary"]');

/** How many animations run inside `locator`'s element. */
const animations = (locator: Locator) =>
  locator.evaluate((node) => node.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length);

/**
 * A person who agreed to the brand book and the five tests, with the basic level of each test in `finished` done and
 * of each in `begun` started, signed in on `page` and on the five tests' overview.
 */
async function fivePerson(
  page: Page,
  label: string,
  { finished = [], begun = [] }: { finished?: readonly Key[]; begun?: readonly Key[] } = {},
): Promise<{ id: string; client: SupabaseClient }> {
  await seedV2Tests();
  const person = await freshAccount(`712-${label}`);
  await agree(person.client);
  await giveV2Consent(person.id, 'tests');
  for (const key of finished) await finishV2Basic(person.client, key);
  for (const key of begun) await beginV2Test(person.client, key);
  await signIn(page, person.email, PASSWORD);
  await expectRoadmap(page);
  await page.goto(OVERVIEW);
  await expect(page.getByRole('heading', { level: 1, name: 'Your five brand tests' })).toBeVisible();
  return person;
}

/** The next test is `key`, marked `text`, and its `action` is the page's one primary action. */
async function expectNext(page: Page, key: Key, text: string, action: string): Promise<void> {
  await expect(page.locator('[data-next-test]')).toHaveCount(1);
  await expect(cardOf(page, key).locator('[data-next-test]')).toHaveText(text);
  await expect(primaries(page)).toHaveCount(1);
  await expect(cardOf(page, key).locator('[data-appearance="primary"]')).toHaveAccessibleName(
    `${action} ${titleOf(key)}`,
  );
}

test.describe('the five tests’ cards in Sky material (#712)', { tag: ['@task-712'] }, () => {
  test('S712-01 before any test, each card has its picture, and the first is marked Start here', async ({ page }) => {
    await fivePerson(page, 'first');
    for (const [key, title, name] of PICTURES) {
      await expect(cardOf(page, key).getByRole('heading', { level: 2 })).toHaveText(title);
      await expect(pictureOf(page, key)).toHaveAttribute('data-test-art', name);
      await expect(pictureOf(page, key)).toBeVisible();
      const art = (await pictureOf(page, key).boundingBox())!;
      const heading = (await cardOf(page, key).getByRole('heading', { level: 2 }).boundingBox())!;
      expect(art.x, key).toBeGreaterThan(heading.x + heading.width);
      expect(Math.round(art.width), key).toBe(232);
    }
    await expect(pictureOf(page, 'brand-perception').locator('svg').first().locator('[data-glimpse]')).toHaveCount(3);
    await expectNext(page, 'personality', 'Start here', 'Start');
  });

  test('S712-02 once a test is done, the next is Your next test, and the done one opens as secondary', async ({
    page,
  }) => {
    await fivePerson(page, 'next', { finished: ['personality'] });
    await expectNext(page, 'values-why', 'Your next test', 'Start');
    await expect(cardOf(page, 'personality').locator('[data-next-test]')).toHaveCount(0);
    await expect(cardOf(page, 'personality').getByRole('link', { name: /^Open/ })).toHaveAttribute(
      'data-appearance',
      'secondary',
    );
  });

  test('S712-03 the pictures move while the page is open', async ({ page }) => {
    await fivePerson(page, 'moves');
    for (const [key] of PICTURES) expect(await animations(pictureOf(page, key)), key).toBeGreaterThan(0);
  });

  test('S712-04 a test finished out of order leaves the mark on the first not done', async ({ page }) => {
    await fivePerson(page, 'order', { finished: ['values-why'] });
    await expectNext(page, 'personality', 'Your next test', 'Start');
    await expect(cardOf(page, 'values-why').getByText('Basic done')).toBeVisible();
  });

  test('S712-05 pressing a picture starts nothing and leads nowhere', async ({ page }) => {
    await fivePerson(page, 'press');
    for (const [key] of PICTURES) await (await hydrated(pictureOf(page, key))).click();
    await expect(page).toHaveURL(/\/brand\/tests\/v2$/);
    for (const [key] of PICTURES) await expect(cardOf(page, key).getByText('Not started')).toBeVisible();
  });

  test('S712-06 a test begun after a done one is the next, with Continue', async ({ page }) => {
    await fivePerson(page, 'continue', { finished: ['personality'], begun: ['values-why'] });
    await expectNext(page, 'values-why', 'Your next test', 'Continue');
  });

  test('S712-07 with the fonts out of reach, the cards keep their pictures and fit the screen', async ({ page }) => {
    await fivePerson(page, 'fonts');
    await page.route(/\.(woff2?|ttf|otf)(\?.*)?$/, (route) => route.abort());
    await page.reload();
    for (const [key] of PICTURES) await expect(pictureOf(page, key)).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('S712-08 the server’s page already holds every picture and the mark, before any script runs', async ({
    page,
  }) => {
    await fivePerson(page, 'server');
    const response = await page.request.get(OVERVIEW);
    expect(response.status()).toBe(200);
    const html = await response.text();
    for (const [, , name] of PICTURES) expect(html).toContain(`data-test-art="${name}"`);
    expect(html).toContain('data-next-test="start-here"');
  });

  test('S712-09 with images blocked, the pictures still show: they are drawn in the page', async ({ page }) => {
    await fivePerson(page, 'images');
    await page.route(/\.(png|jpe?g|gif|webp|avif|svg)(\?.*)?$/, (route) => route.abort());
    await page.reload();
    for (const [key] of PICTURES) await expect(pictureOf(page, key).locator('svg').first()).toBeVisible();
  });

  test('S712-10 the pictures ask nothing of the network and store nothing', async ({ page, context }) => {
    await fivePerson(page, 'quiet');
    const cookies = (await context.cookies()).map((cookie) => cookie.name).sort();
    const stored = () => page.evaluate(() => [localStorage.length, sessionStorage.length]);
    const before = await stored();
    const requests: string[] = [];
    page.on('request', (request) => requests.push(request.url()));
    await page.reload();
    await expect(pictureOf(page, 'brand-perception')).toBeVisible();
    for (const [key] of PICTURES) {
      const art = pictureOf(page, key);
      await expect(art.locator('image, use, [href], [src]')).toHaveCount(0);
      for (const [, target] of (await art.innerHTML()).matchAll(/url\(([^)]*)\)/g)) expect(target).toMatch(/^#/);
    }
    expect(requests.every((url) => ['localhost', '127.0.0.1'].includes(new URL(url).hostname))).toBe(true);
    expect((await context.cookies()).map((cookie) => cookie.name).sort()).toEqual(cookies);
    expect(await stored()).toEqual(before);
  });

  test('S712-11 the pictures hold no link, no text and nothing a screen reader or the keyboard reaches', async ({
    page,
  }) => {
    await fivePerson(page, 'inert');
    for (const [key] of PICTURES) {
      const art = pictureOf(page, key);
      await expect(art).toHaveAttribute('aria-hidden', 'true');
      await expect(art.locator('a, button, input, [tabindex]')).toHaveCount(0);
      expect((await art.textContent())?.trim()).toBe('');
    }
    expect(await page.getByRole('main').ariaSnapshot()).not.toMatch(/\bimg\b/);
  });

  test('S712-12 a visitor is sent to sign in, and sees no card', async ({ page }) => {
    await seedV2Tests();
    await page.goto(OVERVIEW);
    await expect(page).toHaveURL(/\/login\?next=%2Fbrand%2Ftests%2Fv2$/);
    await expect(page.locator('[data-test-card], [data-test-art]')).toHaveCount(0);
  });

  test('S712-13 before agreeing to the five tests, the page asks for it, with no card or picture', async ({ page }) => {
    await seedV2Tests();
    const person = await freshAccount('712-consent');
    await agree(person.client);
    await signIn(page, person.email, PASSWORD);
    await expectRoadmap(page);
    await page.goto(OVERVIEW);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('[data-test-card], [data-test-art]')).toHaveCount(0);
  });

  test('S712-14 once all five are done, no test is marked and no action is primary', async ({ page }) => {
    await fivePerson(page, 'all', { finished: PICTURES.map(([key]) => key) });
    for (const [key] of PICTURES) await expect(cardOf(page, key).getByText('Basic done')).toBeVisible();
    await expect(page.locator('[data-next-test]')).toHaveCount(0);
    await expect(primaries(page)).toHaveCount(0);
  });

  test('S712-15 Save and finish later returns to the cards, the first now Your next test with Continue', async ({
    page,
  }) => {
    await fivePerson(page, 'later');
    await startV2Test(page, 'personality', titleOf('personality'));
    await (await hydrated(v2Statement(page, 1).getByRole('radio').first())).check();
    await expect(page.getByText('All answers saved.')).toBeVisible();
    await page.getByRole('link', { name: 'Save and finish later' }).click();
    await expect(page).toHaveURL(/\/brand\/tests\/v2$/);
    await expectNext(page, 'personality', 'Your next test', 'Continue');
  });

  test('S712-16 leaving a test’s introduction without starting changes nothing', async ({ page }) => {
    await fivePerson(page, 'leave');
    await cardOf(page, 'personality')
      .getByRole('link', { name: /^Start/ })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: titleOf('personality') })).toBeVisible();
    await (await hydrated(page.getByRole('link', { name: 'Back to your tests' }))).click();
    await expect(page).toHaveURL(/\/brand\/tests\/v2$/);
    await expectNext(page, 'personality', 'Start here', 'Start');
  });

  test('S712-17 no serious accessibility violation on the cards, light and dark', async ({ page }) => {
    await fivePerson(page, 'axe');
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(OVERVIEW);
      await expect(pictureOf(page, 'brand-perception')).toBeVisible();
      await expectNoSeriousA11yViolations(page);
    }
  });

  test.describe('asking for less motion', () => {
    test.use({ reducedMotion: 'reduce' });

    test('S712-18 with less motion asked for, nothing moves, and the mirror holds all three people', async ({
      page,
    }) => {
      await fivePerson(page, 'still');
      for (const [key] of PICTURES) expect(await animations(pictureOf(page, key)), key).toBe(0);
      const people = pictureOf(page, 'brand-perception').locator('svg').first().locator('[data-glimpse]');
      for (const person of await people.all())
        expect(Number(await person.evaluate((node) => getComputedStyle(node).opacity))).toBeGreaterThan(0.4);
    });
  });

  test.describe('on a 390 px phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('S712-19 on a phone, each picture is a band above its card’s text, and the page fits', async ({ page }) => {
      await fivePerson(page, 'phone');
      for (const [key] of PICTURES) {
        const art = (await pictureOf(page, key).boundingBox())!;
        const heading = (await cardOf(page, key).getByRole('heading', { level: 2 }).boundingBox())!;
        expect(Math.round(art.height), key).toBe(140);
        expect(art.y + art.height, key).toBeLessThanOrEqual(heading.y);
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      await (await hydrated(cardOf(page, 'personality').getByRole('link', { name: /^Start/ }))).tap();
      await expect(page.getByRole('heading', { level: 1, name: titleOf('personality') })).toBeVisible();
    });
  });

  test('S712-20 after a reload and in a second tab, the mark stays on the next test', async ({ page, context }) => {
    await fivePerson(page, 'reload', { finished: ['personality'] });
    await page.reload();
    await expectNext(page, 'values-why', 'Your next test', 'Start');
    const second = await context.newPage();
    await second.goto(OVERVIEW);
    await expectNext(second, 'values-why', 'Your next test', 'Start');
  });
});
