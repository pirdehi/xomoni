import type { Locator, Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import {
  ARCHETYPE_STATEMENTS,
  FIXTURE_TESTS,
  answerStatements,
  brandPerson,
  finishTest,
  openTest,
  startBrand,
  testCard,
} from './support/brand';
import { hydrated } from './support/hydration';
import { expect, test } from './support/test';

// The tests' cards in Sky material (#690), against the local stack with the synthetic seed's made-up tests: each card's
// painted picture beside its text (a band above it on a narrow card), the sun that marks the next test, the one primary
// action on the page, and the wondering traveller before the first test. The pictures are decoration: hidden from
// screen readers, drawn by the server, still for a person who asks for less motion, and never a request of their own.

/** Each fixture test's title and the picture its card carries. */
const PICTURES = [
  [FIXTURE_TESTS.archetypes, 'dial'],
  [FIXTURE_TESTS.bigFive, 'rays'],
  [FIXTURE_TESTS.values, 'path'],
  [FIXTURE_TESTS.professional, 'map'],
] as const;

/** The sun's mark on the page: which card it is on and what it reads. */
const marker = (page: Page) => page.locator('[data-next-test]');

/** The page's primary actions (Fluent's buttons and the site's button links both say their appearance). */
const primaries = (page: Page) => page.getByRole('main').locator('[data-appearance="primary"]');

/** The picture of the card `title`. */
const pictureOf = (page: Page, title: string) => testCard(page, title).locator('[data-test-art]');

/** How many animations run inside `locator`'s element. */
const animations = (locator: Locator) =>
  locator.evaluate((node) => node.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length);

/** The trait inventory finished with every statement "Agree". */
async function finishTraits(page: Page): Promise<void> {
  await openTest(page, FIXTURE_TESTS.bigFive);
  await answerStatements(page, 1, 4, 'Agree');
  await finishTest(page);
  await page.goto('/brand/tests');
}

/** The archetypes finished with every statement "Agree". */
async function finishArchetypes(page: Page): Promise<void> {
  await openTest(page, FIXTURE_TESTS.archetypes);
  await answerStatements(page, 1, ARCHETYPE_STATEMENTS, 'Agree');
  await finishTest(page);
  await page.goto('/brand/tests');
}

/** The next test is `title`, marked `text`, and its `action` is the page's one primary action. */
async function expectNext(page: Page, title: string, text: string, action: string): Promise<void> {
  await expect(marker(page)).toHaveCount(1);
  await expect(testCard(page, title).locator('[data-next-test]')).toHaveText(text);
  await expect(primaries(page)).toHaveCount(1);
  await expect(testCard(page, title).locator('[data-appearance="primary"]')).toHaveAccessibleName(`${action} ${title}`);
}

test.describe('the tests’ cards in Sky material (#690)', { tag: ['@task-690'] }, () => {
  test('S690-01 before any test, each card has its picture, and the first is marked Start here', async ({ page }) => {
    await brandPerson(page, 'art-first');
    await startBrand(page);
    for (const [title, name] of PICTURES) {
      await expect(testCard(page, title).getByRole('heading', { level: 2 })).toHaveText(title);
      await expect(pictureOf(page, title)).toHaveAttribute('data-test-art', name);
      await expect(pictureOf(page, title)).toBeVisible();
      // Beside the text, on its right, on a computer.
      const art = (await pictureOf(page, title).boundingBox())!;
      const heading = (await testCard(page, title).getByRole('heading', { level: 2 }).boundingBox())!;
      expect(art.x).toBeGreaterThan(heading.x + heading.width);
      expect(Math.round(art.width)).toBe(232);
    }
    await expectNext(page, FIXTURE_TESTS.archetypes, 'Start here', 'Start');
  });

  test('S690-02 once a test is finished, the next one is Your next test, its Start the one primary', async ({
    page,
  }) => {
    await brandPerson(page, 'art-next');
    await startBrand(page);
    await finishArchetypes(page);
    await expectNext(page, FIXTURE_TESTS.bigFive, 'Your next test', 'Start');
    const done = testCard(page, FIXTURE_TESTS.archetypes);
    await expect(done.locator('[data-next-test]')).toHaveCount(0);
    await expect(done.getByRole('link', { name: /See results/ })).toHaveAttribute('data-appearance', 'secondary');
  });

  test('S690-03 the pictures move while the page is open', async ({ page }) => {
    await brandPerson(page, 'art-moves');
    await startBrand(page);
    for (const [title] of PICTURES) expect(await animations(pictureOf(page, title)), title).toBeGreaterThan(0);
    expect(await animations(page.locator('[data-test-art="wonder"]'))).toBeGreaterThan(0);
  });

  test('S690-04 a test finished out of order leaves the mark on the first unfinished one', async ({ page }) => {
    await brandPerson(page, 'art-order');
    await startBrand(page);
    await finishTraits(page);
    await expectNext(page, FIXTURE_TESTS.archetypes, 'Your next test', 'Start');
    await expect(testCard(page, FIXTURE_TESTS.bigFive).getByText('Done', { exact: true })).toBeVisible();
  });

  test('S690-05 pressing a picture starts nothing and leads nowhere', async ({ page }) => {
    await brandPerson(page, 'art-press');
    await startBrand(page);
    for (const [title] of PICTURES) await (await hydrated(pictureOf(page, title))).click();
    await expect(page).toHaveURL(/\/brand\/tests$/);
    for (const [title] of PICTURES) await expect(testCard(page, title).getByText('Not started')).toBeVisible();
  });

  test('S690-06 a retake under way makes the done test the next one again, with Continue', async ({ page }) => {
    await brandPerson(page, 'art-retake');
    await startBrand(page);
    await finishArchetypes(page);
    await openTest(page, FIXTURE_TESTS.archetypes, 'retake');
    await page.goto('/brand/tests');
    await expectNext(page, FIXTURE_TESTS.archetypes, 'Your next test', 'Continue');
    await expect(testCard(page, FIXTURE_TESTS.archetypes).getByRole('link', { name: /See results/ })).toHaveAttribute(
      'data-appearance',
      'secondary',
    );
  });

  test('S690-07 with the fonts out of reach, the cards keep their pictures and fit the screen', async ({ page }) => {
    await brandPerson(page, 'art-fonts');
    await startBrand(page);
    await page.route(/\.(woff2?|ttf|otf)(\?.*)?$/, (route) => route.abort());
    await page.reload();
    for (const [title] of PICTURES) await expect(pictureOf(page, title)).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('S690-08 the server’s page already holds every picture and the mark, before any script runs', async ({
    page,
  }) => {
    await brandPerson(page, 'art-server');
    await startBrand(page);
    // The page as the server sends it, with the person's cookies: the pictures are drawn there, not by a script.
    const response = await page.request.get('/brand/tests');
    expect(response.status()).toBe(200);
    const html = await response.text();
    for (const [, name] of PICTURES) expect(html).toContain(`data-test-art="${name}"`);
    expect(html).toContain('data-next-test="start-here"');
    expect(html).toContain('data-test-art="wonder"');
  });

  test('S690-09 with images blocked, the pictures still show: they are drawn in the page', async ({ page }) => {
    await brandPerson(page, 'art-images');
    await startBrand(page);
    await page.route(/\.(png|jpe?g|gif|webp|avif|svg)(\?.*)?$/, (route) => route.abort());
    await page.reload();
    for (const [title] of PICTURES) {
      await expect(pictureOf(page, title)).toBeVisible();
      await expect(pictureOf(page, title).locator('svg').first()).toBeVisible();
    }
  });

  test('S690-10 the pictures ask nothing of the network and store nothing', async ({ page, context }) => {
    await brandPerson(page, 'art-quiet');
    await startBrand(page);
    const cookies = (await context.cookies()).map((cookie) => cookie.name).sort();
    const stored = () => page.evaluate(() => [localStorage.length, sessionStorage.length]);
    const before = await stored();
    const requests: string[] = [];
    page.on('request', (request) => requests.push(request.url()));
    await page.reload();
    await expect(pictureOf(page, FIXTURE_TESTS.professional)).toBeVisible();
    await page.waitForTimeout(1500);
    // Nothing in a picture can ask for a file: no image, no link, and every url() points inside the picture itself.
    for (const [title] of PICTURES) {
      const art = pictureOf(page, title);
      await expect(art.locator('image, use, [href], [src]')).toHaveCount(0);
      const html = await art.innerHTML();
      for (const [, target] of html.matchAll(/url\(([^)]*)\)/g)) expect(target).toMatch(/^#/);
    }
    expect(requests.every((url) => new URL(url).hostname === 'localhost' || url.includes('127.0.0.1'))).toBe(true);
    expect((await context.cookies()).map((cookie) => cookie.name).sort()).toEqual(cookies);
    expect(await stored()).toEqual(before);
  });

  test('S690-11 the pictures hold no link, no text and nothing a screen reader or the keyboard reaches', async ({
    page,
  }) => {
    await brandPerson(page, 'art-inert');
    await startBrand(page);
    for (const [title] of PICTURES) {
      const art = pictureOf(page, title);
      await expect(art).toHaveAttribute('aria-hidden', 'true');
      await expect(art.locator('a, button, input, [tabindex]')).toHaveCount(0);
      expect((await art.textContent())?.trim()).toBe('');
    }
    const tree = await page.getByRole('main').ariaSnapshot();
    expect(tree).not.toMatch(/\bimg\b/);
  });

  test('S690-12 a visitor is sent to sign in, and sees no card', async ({ page }) => {
    await page.goto('/brand/tests');
    await expect(page).toHaveURL(/\/login\?next=%2Fbrand%2Ftests$/);
    await expect(page.locator('[data-test-card], [data-test-art]')).toHaveCount(0);
  });

  test('S690-13 before any test, the note has the wondering traveller beside it', async ({ page }) => {
    await brandPerson(page, 'art-note');
    await startBrand(page);
    const note = page.getByText('You haven’t started a test yet', { exact: false });
    await expect(note).toBeVisible();
    const traveller = page.locator('[data-test-art="wonder"]');
    await expect(traveller).toBeVisible();
    await expect(traveller).toHaveAttribute('aria-hidden', 'true');
    const [art, text] = [(await traveller.boundingBox())!, (await note.boundingBox())!];
    expect(art.x + art.width).toBeLessThanOrEqual(text.x);
  });

  test('S690-14 without consent, the tests page leads to the start, with no card or picture', async ({ page }) => {
    await brandPerson(page, 'art-consent');
    await page.goto('/brand/tests');
    await expect(page).toHaveURL(/\/brand\/start$/);
    await expect(page.locator('[data-test-card], [data-test-art]')).toHaveCount(0);
  });

  test('S690-15 cancelling a retake leaves the mark and the primary action where they were', async ({ page }) => {
    await brandPerson(page, 'art-cancel');
    await startBrand(page);
    await finishArchetypes(page);
    const card = testCard(page, FIXTURE_TESTS.archetypes);
    await (await hydrated(card.getByRole('button', { name: `Retake ${FIXTURE_TESTS.archetypes}` }))).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expectNext(page, FIXTURE_TESTS.bigFive, 'Your next test', 'Start');
  });

  test('S690-16 Save and finish later returns to the cards, the first now Your next test with Continue', async ({
    page,
  }) => {
    await brandPerson(page, 'art-later');
    await startBrand(page);
    await openTest(page, FIXTURE_TESTS.archetypes);
    await answerStatements(page, 1, 2, 'Agree');
    await page.getByRole('link', { name: 'Save and finish later' }).click();
    await expect(page).toHaveURL(/\/brand\/tests$/);
    await expectNext(page, FIXTURE_TESTS.archetypes, 'Your next test', 'Continue');
    await expect(page.locator('[data-test-art="wonder"]')).toHaveCount(0);
  });

  test('S690-17 no serious accessibility violation on the cards, light and dark', async ({ page }) => {
    await brandPerson(page, 'art-axe');
    await startBrand(page);
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto('/brand/tests');
      await expect(pictureOf(page, FIXTURE_TESTS.archetypes)).toBeVisible();
      await expectNoSeriousA11yViolations(page);
    }
  });

  test.describe('asking for less motion', () => {
    test.use({ reducedMotion: 'reduce' });

    test('S690-18 with less motion asked for, nothing moves and each picture shows its whole still', async ({
      page,
    }) => {
      await brandPerson(page, 'art-still');
      await startBrand(page);
      for (const [title] of PICTURES) expect(await animations(pictureOf(page, title)), title).toBe(0);
      expect(await animations(page.locator('[data-test-art="wonder"]'))).toBe(0);
      // The map's light rests past the end of the route, so its whole dashed line shows.
      const offset = await pictureOf(page, FIXTURE_TESTS.professional)
        .locator('[data-sweep]')
        .first()
        .evaluate((node) => getComputedStyle(node).strokeDashoffset);
      expect(offset).toMatch(/^-300(px)?$/);
    });
  });

  test.describe('on a 390 px phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('S690-19 on a phone, each picture is a band above its card’s text, and the page fits', async ({ page }) => {
      await brandPerson(page, 'art-phone');
      await startBrand(page);
      for (const [title] of PICTURES) {
        const art = (await pictureOf(page, title).boundingBox())!;
        const heading = (await testCard(page, title).getByRole('heading', { level: 2 }).boundingBox())!;
        expect(Math.round(art.height), title).toBe(140);
        expect(art.y + art.height, title).toBeLessThanOrEqual(heading.y);
        expect(art.width, title).toBeGreaterThan(heading.width);
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      await (await hydrated(page.getByRole('button', { name: `Start ${FIXTURE_TESTS.archetypes}` }))).tap();
      await expect(page).toHaveURL(/\/brand\/tests\/[0-9a-f-]{36}$/);
    });
  });

  test('S690-20 after a reload and in a second tab, the mark stays on the next test', async ({ page, context }) => {
    await brandPerson(page, 'art-reload');
    await startBrand(page);
    await finishArchetypes(page);
    await page.reload();
    await expectNext(page, FIXTURE_TESTS.bigFive, 'Your next test', 'Start');
    const second = await context.newPage();
    await second.goto('/brand/tests');
    await expectNext(second, FIXTURE_TESTS.bigFive, 'Your next test', 'Start');
  });
});
