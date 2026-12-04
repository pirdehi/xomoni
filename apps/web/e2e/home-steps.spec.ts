import type { Locator, Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { expect, test } from './support/test';

// The home page's second section, How it works in the hero's sky (#577): its user scenarios,
// docs/scenarios/577-home-steps.md. The end-to-end build has the brand book switched on, and the home page is static,
// so the section with the switch off (the first three steps *Opening soon*) is proven by the unit tests
// (`modules/landing/ui/home-steps.test.tsx`, `home-page.test.tsx`).

const TITLE = 'From who you are to what you post, in four steps.';
const INTRO =
  'Xomoni starts with you, not with a network: your brand is designed first, and everything you create follows it.';
const STEPS = ['Discover', 'Design', 'Plan', 'Grow'];
const COACH = 'The brand coach is available now: it answers questions about your brand, and nothing else.';

const hero = (page: Page) => page.locator('[data-hero]');
const steps = (page: Page) => page.getByRole('region', { name: TITLE });
const heading = (page: Page) => page.getByRole('heading', { level: 2, name: TITLE });
const cards = (page: Page) =>
  steps(page).getByRole('list', { name: 'How Xomoni works, step by step' }).getByRole('listitem');
const heroClouds = (page: Page) => hero(page).locator('[data-part="cloud-near"]');
const pause = (page: Page) => page.getByRole('button', { name: 'Pause motion' });
const accounts = () => new URL(process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321');

/** An element's box on the page, not the window: the same wherever the page is scrolled. */
const pageBox = (locator: Locator) =>
  locator.evaluate((element) => {
    const r = element.getBoundingClientRect();
    return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height, bottom: r.bottom + scrollY };
  });

/** How far the lowest of the hero's near clouds hangs below the hero, in pixels. */
async function hangsBelowHero(page: Page): Promise<number> {
  const heroBox = await pageBox(hero(page));
  const bottoms = await Promise.all((await heroClouds(page).all()).map(async (cloud) => (await pageBox(cloud)).bottom));
  return Math.max(...bottoms) - heroBox.bottom;
}

/** The page's width beyond the window's, if anything on it is wider than the window. */
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Every animation running on the section's own elements. */
const animationsIn = (section: Locator) =>
  section.evaluate((element) => element.getAnimations({ subtree: true }).map((a) => a.playState));

async function expectAllSteps(page: Page) {
  await expect(heading(page)).toBeVisible();
  await expect(cards(page)).toHaveCount(4);
  await expect(cards(page).getByRole('heading', { level: 3 })).toHaveText(STEPS);
}

test.describe('the home page’s second section: How it works in the hero’s sky (#577)', { tag: '@task-577' }, () => {
  test('S577-01 How it works follows the hero: four glass cards, three available now and Grow coming next', async ({
    page,
  }) => {
    await page.goto('/');
    await expectAllSteps(page);
    await expect(steps(page)).toContainText(INTRO);
    await expect(steps(page).getByText('How it works', { exact: true })).toBeVisible();
    for (const index of [0, 1, 2]) {
      await expect(cards(page).nth(index)).toHaveAttribute('data-status', 'open');
      await expect(cards(page).nth(index)).toContainText(`Step ${String(index + 1)}`);
      await expect(cards(page).nth(index)).toContainText('Available now');
    }
    await expect(cards(page).nth(3)).toHaveAttribute('data-status', 'next');
    await expect(cards(page).nth(3)).toContainText('Coming next');
    await expect(cards(page).nth(3)).toContainText(COACH);
    // Glass: the cards blur the painted sky behind them.
    expect(
      await cards(page)
        .first()
        .evaluate((card) => getComputedStyle(card).backdropFilter),
    ).toContain('blur');
  });

  test('S577-02 the hero’s near clouds carry on over the top of How it works; its stairs end with the hero', async ({
    page,
  }) => {
    await page.goto('/');
    const heroBox = await pageBox(hero(page));
    const stepsBox = await pageBox(steps(page));
    expect(Math.abs(stepsBox.y - heroBox.bottom)).toBeLessThan(1);
    expect(await hangsBelowHero(page)).toBeGreaterThan(40);
    for (const cloud of await heroClouds(page).all())
      expect(await cloud.evaluate((element) => getComputedStyle(element).maskImage)).toBe('none');
    // The stairs and their light fade out above the hero's edge instead of reaching over it.
    for (const name of ['stairs', 'spill'])
      expect(
        await hero(page)
          .locator(`[data-part="${name}"]`)
          .evaluate((element) => getComputedStyle(element).maskImage),
      ).toContain('linear-gradient');
  });

  test('S577-03 on a wide screen the cards climb, each a little higher than the one before', async ({ page }) => {
    await page.goto('/');
    const tops = await Promise.all((await cards(page).all()).map(async (card) => (await pageBox(card)).y));
    for (let i = 1; i < tops.length; i++) expect(tops[i]).toBeLessThan(tops[i - 1]! - 10);
  });

  test('S577-04 the older address /#brand still lands on How it works, clear of the header', async ({ page }) => {
    await page.goto('/#brand');
    await expect(heading(page)).toBeInViewport();
    const bar = (await page.getByRole('banner').boundingBox())!;
    await expect.poll(async () => (await heading(page).boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  });

  test.describe('in a short window', () => {
    test.use({ viewport: { width: 1280, height: 600 } });

    test('S577-05 the hanging clouds end above the section’s words, and nothing scrolls sideways', async ({ page }) => {
      await page.goto('/');
      const heroBox = await pageBox(hero(page));
      const eyebrow = await pageBox(steps(page).getByText('How it works', { exact: true }));
      expect(heroBox.bottom + (await hangsBelowHero(page))).toBeLessThan(eyebrow.y);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  });

  test.describe('in a window between a phone and a wide screen', () => {
    test.use({ viewport: { width: 900, height: 700 } });

    test('S577-06 the cards stand two by two and don’t climb', async ({ page }) => {
      await page.goto('/');
      const boxes = await Promise.all((await cards(page).all()).map((card) => pageBox(card)));
      expect(Math.abs(boxes[0]!.y - boxes[1]!.y)).toBeLessThan(1);
      expect(Math.abs(boxes[2]!.y - boxes[3]!.y)).toBeLessThan(1);
      expect(boxes[2]!.y).toBeGreaterThan(boxes[0]!.y + boxes[0]!.height - 1);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  });

  test('S577-07 without its fonts, How it works shows in the fallback fonts with all four steps', async ({ page }) => {
    await page.route(/\.woff2?(\?|$)/, (route) => route.abort());
    await page.goto('/');
    await expectAllSteps(page);
  });

  test('S577-08 with the site’s scripts failing, the section the server sent is all there, sky and all', async ({
    page,
  }) => {
    await page.route(/\/_next\/static\/chunks\/.*\.js(\?|$)/, (route) => route.abort());
    await page.goto('/');
    await expectAllSteps(page);
    await expect(steps(page).locator('[data-part^="cloud-"]').first()).toBeAttached();
    expect(await hangsBelowHero(page)).toBeGreaterThan(40);
  });

  test('S577-09 with the accounts service unreachable, How it works shows in full', async ({ page }) => {
    await page.route(
      (url) => url.host === accounts().host,
      (route) => route.abort(),
    );
    await page.goto('/');
    await expectAllSteps(page);
    await expect(cards(page).nth(3)).toContainText(COACH);
  });

  test('S577-10 scrolling through How it works asks no other host for anything', async ({ page, baseURL }) => {
    const allowed = new Set([new URL(baseURL!).host, accounts().host]);
    const elsewhere: string[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (/^https?:$/.test(url.protocol) && !allowed.has(url.host)) elsewhere.push(request.url());
    });
    await page.goto('/');
    await steps(page).scrollIntoViewIfNeeded();
    await page.waitForLoadState('networkidle');
    expect(elsewhere).toEqual([]);
  });

  test('S577-11 the server sends the section as static markup: four cards, their statuses, no script', async ({
    page,
  }) => {
    const html = await (await page.request.get('/')).text();
    const start = html.indexOf('<section id="how"');
    expect(start).toBeGreaterThan(-1);
    const section = html.slice(start, html.indexOf('</section>', start));
    expect(section).not.toMatch(/<script|on[a-z]+=|javascript:/i);
    expect(section.match(/<li [^>]*data-status=/g)).toHaveLength(4);
    expect(section).toContain('aria-labelledby="how-title"');
  });

  test('S577-12 the section’s sky takes no focus and is hidden from screen readers, and it stores nothing', async ({
    page,
  }) => {
    await page.goto('/');
    const storage = () =>
      page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length, cookie: document.cookie }));
    const before = await storage();
    await expect(steps(page).locator('a, button, input, [tabindex]')).toHaveCount(0);
    await expect(steps(page).locator('[aria-hidden="true"] [data-part^="cloud-"]').first()).toBeAttached();
    await steps(page).scrollIntoViewIfNeeded();
    await cards(page).first().hover();
    expect(await storage()).toEqual(before);
  });

  test.describe('with JavaScript turned off', () => {
    test.use({ javaScriptEnabled: false });

    test('S577-13 How it works shows every step and where it stands', async ({ page }) => {
      await page.goto('/');
      await expectAllSteps(page);
      await expect(cards(page).nth(0)).toContainText('Available now');
      await expect(cards(page).nth(3)).toContainText('Coming next');
    });
  });

  test('S577-14 a first visit, signed out: the steps say where each stands, with no link and no sign-in asked', async ({
    page,
  }) => {
    await page.goto('/');
    await expectAllSteps(page);
    await expect(steps(page).getByRole('link')).toHaveCount(0);
    await expect(steps(page)).not.toContainText('Sign in');
  });

  test('S577-15 Pause motion stops the clouds hanging over the section; nothing in How it works moves', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(hero(page)).toHaveAttribute('data-motion', 'running');
    expect(await animationsIn(steps(page))).toEqual([]);
    await pause(page).click();
    await expect(hero(page)).toHaveAttribute('data-motion', 'paused');
    for (const cloud of await heroClouds(page).all())
      expect(await cloud.evaluate((element) => getComputedStyle(element).animationPlayState)).toBe('paused');
    await pause(page).click();
    await expect(hero(page)).toHaveAttribute('data-motion', 'running');
  });

  test('S577-16 a card lifts under the pointer and settles back when it leaves', async ({ page }) => {
    await page.goto('/');
    const card = cards(page).first();
    await card.scrollIntoViewIfNeeded();
    const transform = () => card.evaluate((element) => getComputedStyle(element).transform);
    await card.hover();
    await expect.poll(transform).not.toBe('none');
    await page.mouse.move(2, 2);
    await expect.poll(transform).toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
  });

  test('S577-17 a screen reader hears one heading, the named list and four steps, each with its title', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(steps(page)).toHaveAccessibleName(TITLE);
    await expect(steps(page).getByRole('heading', { level: 2 })).toHaveCount(1);
    await expect(cards(page).getByRole('heading', { level: 3 })).toHaveText(STEPS);
    // The emblems are decoration.
    const emblems = await steps(page)
      .locator('li svg')
      .evaluateAll((svgs) => svgs.map((svg) => svg.closest('[aria-hidden="true"]') !== null));
    expect(emblems).toEqual([true, true, true, true]);
  });

  test('S577-18 no serious accessibility violation, in light mode and in dark', async ({ page }) => {
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto('/#how');
      await expect(heading(page)).toBeInViewport();
      await expectNoSeriousA11yViolations(page);
    }
  });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('S577-19 the cards stand one under another, the clouds still hang over the seam, and nothing scrolls sideways', async ({
      page,
    }) => {
      await page.goto('/');
      const boxes = await Promise.all((await cards(page).all()).map((card) => pageBox(card)));
      for (let i = 1; i < boxes.length; i++) expect(boxes[i]!.y).toBeGreaterThan(boxes[i - 1]!.bottom - 1);
      expect(await hangsBelowHero(page)).toBeGreaterThan(20);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  });

  test('S577-20 after a reload at /#how, the steps are in view and the sky is painted the same', async ({ page }) => {
    await page.goto('/#how');
    await expect(heading(page)).toBeInViewport();
    const sky = () =>
      steps(page)
        .locator('[data-part^="cloud-"]')
        .evaluateAll((clouds) => clouds.map((cloud) => (cloud as HTMLElement).getAttribute('style')));
    const before = await sky();
    await page.reload();
    await expect(heading(page)).toBeInViewport();
    expect(await sky()).toEqual(before);
    expect(before.length).toBeGreaterThan(0);
  });
});
