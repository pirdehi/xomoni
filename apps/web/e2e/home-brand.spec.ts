import type { Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { expect, test } from './support/test';

// The home page as Your Brand Management System (#528): its user scenarios, docs/scenarios/528-home-brand-system.md.

const H1 = 'Run your personal brand as one system, starting with X.';
const STEPS = [
  'Bring your record',
  'Find your brand',
  'Get your brand book',
  'Clean up what doesn’t fit',
  'Plan, draft and schedule',
  'A daily AI agent',
];

const main = (page: Page) => page.getByRole('main');
const brand = (page: Page) => page.getByRole('region', { name: /^From your own record to a brand/ });
const steps = (page: Page) => page.getByRole('list', { name: 'The brand system, step by step' }).getByRole('listitem');
const faq = (page: Page) => page.getByRole('region', { name: 'Questions people ask first.' });
const question = (page: Page, name: string) => faq(page).getByRole('button', { name });

/** The page's width beyond the window's, if anything on it is wider than the window. */
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('the home page: Your Brand Management System (#528)', { tag: '@task-528' }, () => {
  test('S528-01 opens with the new title, who it is for, what works today and what is planned', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('Xomoni — Your Brand Management System');
    await expect(page.getByRole('heading', { level: 1, name: H1 })).toBeVisible();
    await expect(main(page)).toContainText('Your Brand Management System · Free and open source');
    await expect(main(page)).toContainText('For founders and freelancers who grow their business on LinkedIn and X');
    await expect(main(page)).toContainText('on X today, it finds what you have posted');
    await expect(main(page)).toContainText('LinkedIn, your brand book and a daily AI agent are planned next.');
  });

  test('S528-02 the brand system follows the hero: six steps, three started on X and three planned', async ({
    page,
  }) => {
    await page.goto('/');
    const sections = main(page).locator('section[id]');
    await expect(sections.first()).toHaveAttribute('id', 'brand');
    await expect(steps(page).getByRole('heading', { level: 3 })).toHaveText(STEPS);
    await expect(steps(page).getByText('Started on X')).toHaveCount(3);
    for (const index of [0, 3, 5]) {
      await expect(steps(page).nth(index)).toHaveAttribute('data-status', 'begun');
      await expect(steps(page).nth(index).getByText('On X today', { exact: true })).toBeVisible();
    }
    for (const index of [1, 2, 4]) {
      await expect(steps(page).nth(index)).toHaveAttribute('data-status', 'planned');
      await expect(steps(page).nth(index).getByText('Planned', { exact: true })).toBeVisible();
      await expect(steps(page).nth(index)).not.toContainText('today');
    }
    await expect(steps(page).nth(4)).toContainText('You approve each post and its time');
  });

  test('S528-03 the places: X today, LinkedIn next by its official routes only, the rest later', async ({ page }) => {
    await page.goto('/');
    const places = page.getByRole('list', { name: 'Places' }).getByRole('listitem');
    await expect(places).toHaveCount(3);
    await expect(places.nth(0)).toHaveAttribute('data-status', 'today');
    await expect(places.nth(1)).toHaveAttribute('data-status', 'next');
    await expect(places.nth(1).getByRole('heading', { level: 3 })).toHaveText('LinkedIn');
    await expect(places.nth(1)).toContainText('not available yet');
    await expect(places.nth(1)).toContainText('LinkedIn’s official data export');
    await expect(places.nth(1)).toContainText('Xomoni never runs on LinkedIn’s pages.');
    await expect(places.nth(2)).toHaveAttribute('data-status', 'later');
    await expect(places.nth(2)).toContainText('Instagram, your email and what search shows for your name');
    await expect(main(page)).toContainText(
      'not affiliated with, endorsed by or sponsored by X Corp. or LinkedIn Corporation.',
    );
  });

  test('S528-04 Will Xomoni post for me? says not today, and later only what the person approves', async ({ page }) => {
    await page.goto('/');
    await question(page, 'Will Xomoni post for me?').click();
    await expect(faq(page)).toContainText('Not today: Xomoni never posts in your name.');
    await expect(faq(page)).toContainText('you approve each post and its time');
    await expect(faq(page)).toContainText('through LinkedIn’s or X’s official API');
  });

  test('S528-05 an old link to #what still lands on the five pillars, now what works today', async ({ page }) => {
    await page.goto('/#what');
    const what = page.getByRole('region', { name: /^Find\sit, understand\sit/ });
    await expect(what).toHaveAttribute('id', 'what');
    await expect(what).toContainText('What works today');
    await expect(what.getByText('On X today', { exact: true })).toHaveCount(5);
    await expect(what.getByRole('heading', { level: 2 })).toBeInViewport();
  });

  test('S528-06 a link to #brand opens at the brand system, its heading clear of the header', async ({ page }) => {
    await page.goto('/#brand');
    const heading = brand(page).getByRole('heading', { level: 2 });
    await expect(heading).toBeInViewport();
    const header = (await page.getByRole('banner').boundingBox())!;
    await expect.poll(async () => (await heading.boundingBox())!.y).toBeGreaterThanOrEqual(header.y + header.height);
  });

  test('S528-07 referral and campaign parameters change nothing, and nothing of them is added to the install link', async ({
    page,
  }) => {
    await page.goto('/?ref=linkedin&utm_source=x&utm_campaign=launch');
    await expect(page.getByRole('heading', { level: 1, name: H1 })).toBeVisible();
    await expect(steps(page)).toHaveCount(STEPS.length);
    const installs = main(page).getByRole('link', { name: 'Get the extension' });
    await expect(installs).toHaveCount(2);
    for (const install of await installs.all()) await expect(install).toHaveAttribute('href', '/install');
  });

  test('S528-08 without the screenshot, the story and its actions are all there', async ({ page }) => {
    await page.route(/\/screens\/|\/_next\/image/, (route) => route.abort());
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: H1 })).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Get the extension' }).first()).toBeVisible();
    await expect(steps(page)).toHaveCount(STEPS.length);
    await expect(main(page).locator('img')).toHaveAttribute('alt', /^Xomoni’s Home for an X account/);
  });

  test.describe('with the site’s scripts failing', () => {
    test('S528-09 the page the server sent still tells the story and leads to the install guide', async ({ page }) => {
      await page.route('**/_next/static/chunks/**', (route) => route.abort());
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1, name: H1 })).toBeVisible();
      await expect(steps(page)).toHaveCount(STEPS.length);
      await expect(steps(page).getByText('Started on X')).toHaveCount(3);
      await expect(page.getByRole('list', { name: 'Places' }).getByRole('listitem')).toHaveCount(3);
      const install = main(page).getByRole('link', { name: 'Get the extension' }).first();
      await expect(install).toHaveAttribute('href', '/install');
    });
  });

  test('S528-10 with the accounts service unreachable, the page shows in full and the header offers Sign in', async ({
    page,
  }) => {
    const accounts = new URL(process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321');
    await page.route(
      (url) => url.host === accounts.host,
      (route) => route.abort(),
    );
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: H1 })).toBeVisible();
    await expect(page.getByRole('banner').getByRole('link', { name: 'Sign in' })).toBeVisible();
    await expect(steps(page)).toHaveCount(STEPS.length);
    await expect(faq(page)).toBeVisible();
  });

  test('S528-11 reading the whole page asks nothing of X, LinkedIn or any other site', async ({ page, baseURL }) => {
    const allowed = new Set([
      new URL(baseURL!).host,
      new URL(process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321').host,
    ]);
    const elsewhere: string[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (/^https?:$/.test(url.protocol) && !allowed.has(url.host)) elsewhere.push(request.url());
    });
    await page.goto('/');
    for (const name of await faq(page).getByRole('button').allTextContents()) await question(page, name).click();
    await page.getByRole('contentinfo').scrollIntoViewIfNeeded();
    await page.waitForLoadState('networkidle');
    expect(elsewhere).toEqual([]);
  });

  test('S528-12 nothing planned can be started: the brand section has no link, button or form', async ({ page }) => {
    await page.goto('/');
    await expect(steps(page)).toHaveCount(STEPS.length);
    await expect(brand(page).getByRole('link')).toHaveCount(0);
    await expect(brand(page).getByRole('button')).toHaveCount(0);
    await expect(brand(page).locator('form, input, textarea, select')).toHaveCount(0);
  });

  test('S528-13 the dashboard is the only picture: no platform’s logo on a step or a place', async ({ page }) => {
    await page.goto('/');
    await expect(main(page).locator('img')).toHaveCount(1);
    await expect(main(page).getByRole('img')).toHaveCount(1);
    // The steps' and places' icons are generic and hidden from screen readers; none is an image of its own.
    await expect(brand(page).locator('svg:not([aria-hidden="true"])')).toHaveCount(0);
    await expect(main(page)).not.toContainText('𝕏');
  });

  test('S528-14 with no store listing yet, both install buttons lead to /install', async ({ page }) => {
    await page.goto('/');
    const installs = main(page).getByRole('link', { name: 'Get the extension' });
    await expect(installs).toHaveCount(2);
    for (const install of await installs.all()) await expect(install).toHaveAttribute('href', '/install');
    await expect(main(page)).toContainText('Chrome Web Store listing coming soon.');
    await installs.first().click();
    await expect(page).toHaveURL(/\/install$/);
  });

  test('S528-15 a first-time visitor is offered Sign in, and learns anyone with X can use what works today', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('banner').getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    await expect(main(page).getByRole('link', { name: 'Sign in to your dashboard' })).toHaveAttribute('href', '/login');
    await question(page, 'Who is Xomoni for?').click();
    await expect(faq(page)).toContainText('Anyone with an X account can use what works today.');
  });

  test('S528-16 an opened answer closes again, and the one opened before it stays open', async ({ page }) => {
    await page.goto('/');
    const post = question(page, 'Will Xomoni post for me?');
    const ai = question(page, 'Does an AI read my posts?');
    await post.click();
    await ai.click();
    await expect(faq(page)).toContainText('no AI reads them');
    await ai.click();
    await expect(ai).toHaveAttribute('aria-expanded', 'false');
    await expect(faq(page)).not.toContainText('no AI reads them');
    await expect(post).toHaveAttribute('aria-expanded', 'true');
    await expect(faq(page)).toContainText('Not today: Xomoni never posts in your name.');
  });

  test('S528-17 back from the risks page returns to the home page, at its title', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('note', { name: 'The risk' }).getByRole('link', { name: 'Read the risks' }).click();
    await expect(page).toHaveURL(/\/risks$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { level: 1, name: H1 })).toBeVisible();
  });

  test('S528-18 no serious accessibility violation, in light mode and in dark', async ({ page }) => {
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto('/');
      await expect(steps(page)).toHaveCount(STEPS.length);
      await expectNoSeriousA11yViolations(page);
    }
  });

  test('S528-19 keyboard only: the hero’s actions by Tab, named steps, and a question by Enter and Space', async ({
    page,
  }) => {
    await page.goto('/');
    const reached: string[] = [];
    for (let i = 0; i < 40 && !reached.includes('Sign in to your dashboard'); i++) {
      await page.keyboard.press('Tab');
      reached.push(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.innerText.trim() ?? ''));
    }
    expect(reached).toContain('Get the extension');
    expect(reached.indexOf('Sign in to your dashboard')).toBeGreaterThan(reached.indexOf('Get the extension'));
    await expect(page.getByRole('list', { name: 'The brand system, step by step' })).toBeVisible();

    const ai = question(page, 'Does an AI read my posts?');
    await ai.focus();
    await page.keyboard.press('Enter');
    await expect(ai).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Space');
    await expect(ai).toHaveAttribute('aria-expanded', 'false');
  });

  test.describe('on a phone, in dark mode', () => {
    test.use({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });

    test('S528-20 the steps stand one under another, and nothing is wider than the screen', async ({ page }) => {
      await page.goto('/');
      await expect(steps(page)).toHaveCount(STEPS.length);
      const lefts = await steps(page).evaluateAll((items) => items.map((item) => item.getBoundingClientRect().left));
      expect(new Set(lefts).size).toBe(1);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  });

  test('S528-21 a second tab at #brand opens there, with nothing kept of the first: its question is closed', async ({
    page,
    context,
  }) => {
    await page.goto('/');
    const post = question(page, 'Will Xomoni post for me?');
    await post.click();
    await expect(post).toHaveAttribute('aria-expanded', 'true');

    const second = await context.newPage();
    await second.goto('/#brand');
    await expect(brand(second).getByRole('heading', { level: 2 })).toBeInViewport();
    await expect(question(second, 'Will Xomoni post for me?')).toHaveAttribute('aria-expanded', 'false');
    await second.close();
    await expect(post).toHaveAttribute('aria-expanded', 'true');
  });
});
