import type { Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { expect, test } from './support/test';

// The home page as Your Brand Management System (#528), as #548 rewrote it brand first and the redesign of #577 tells it
// as one story: its user scenarios, docs/scenarios/528-home-brand-system.md. The brand book's own scenarios are in
// brand-home.spec.ts (#548), the redesign's in home-steps.spec.ts (#577).

// The hero's heading since #571: the four questions every personal brand begins with.
const H1 = 'Who am I? What’s my purpose? What are my core values? What’s my legacy?';
const STEPS = ['Your brand book', 'Your content strategy', 'Your publishing rhythm', 'Your digital footprint'];
const TOOLS = [
  'Your post history',
  'Your activity, at a glance',
  'Your archive, kept safe',
  'Replies, from one place',
  'LinkedIn',
];

const main = (page: Page) => page.getByRole('main');
const how = (page: Page) => page.getByRole('region', { name: 'From who you are to what the world sees.' });
// The four steps, then where they lead (#577).
const steps = (page: Page) =>
  how(page)
    .getByRole('list', { name: 'How Xomoni works, step by step' })
    .getByRole('listitem')
    .filter({
      has: page.getByRole('heading', { level: 3, name: new RegExp(`^(${STEPS.join('|')})$`) }),
    });
// The tools are in the digital footprint's chapter since #577.
const tools = (page: Page) => page.getByRole('region', { name: 'Your past, in line with who you are now.' });
const toolCards = (page: Page) => tools(page).getByRole('list', { name: 'Tools' }).getByRole('listitem');
const faq = (page: Page) => page.getByRole('region', { name: 'Questions people ask first.' });
// Each question is a <details> since #577, opened and closed by its summary.
const answer = (page: Page, name: string) =>
  faq(page)
    .locator('details')
    .filter({ has: page.getByRole('heading', { level: 3, name, exact: true }) });
const question = (page: Page, name: string) => answer(page, name).locator('summary');
const risk = (page: Page) => page.getByRole('note', { name: 'The risk' });

/** The page's width beyond the window's, if anything on it is wider than the window. */
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('the home page: Your Brand Management System (#528, #548)', { tag: '@task-528' }, () => {
  test('S528-01 opens brand first: the product, its title, and what Xomoni does for a person’s brand', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('Xomoni — Your Brand Management System');
    await expect(page.getByRole('heading', { level: 1, name: H1 })).toBeVisible();
    const hero = main(page).locator('section').first();
    await expect(hero).toContainText('Personal branding · Your brand book first');
    await expect(hero).toContainText('Xomoni helps you answer them, step by step');
    await expect(main(page)).toContainText('on LinkedIn and X');
    await expect(main(page)).not.toContainText('starting with X');
  });

  test('S528-02 how it works follows the hero: four steps, each with where it stands', async ({ page }) => {
    await page.goto('/');
    const sections = main(page).locator('section[id]');
    await expect(sections.first()).toHaveAttribute('id', 'how');
    await expect(steps(page).getByRole('heading', { level: 3 })).toHaveText(STEPS);
    for (const index of [0, 1]) await expect(steps(page).nth(index)).toHaveAttribute('data-status', 'open');
    await expect(steps(page).nth(2)).toHaveAttribute('data-status', 'next');
    await expect(steps(page).nth(2)).toContainText('Nothing is posted without your approval.');
    await expect(steps(page).nth(3)).toHaveAttribute('data-status', 'x-today');
  });

  test('S528-03 the tools: X’s available today, LinkedIn coming by its official routes only', async ({ page }) => {
    await page.goto('/');
    await expect(toolCards(page).getByRole('heading', { level: 3 })).toHaveText(TOOLS);
    for (const index of [0, 1, 2]) {
      await expect(toolCards(page).nth(index)).toHaveAttribute('data-status', 'x-today');
      await expect(toolCards(page).nth(index)).toContainText('Available on X today');
    }
    const linkedin = toolCards(page).nth(4);
    await expect(linkedin).toHaveAttribute('data-status', 'coming');
    await expect(linkedin).toContainText('Coming');
    await expect(linkedin).toContainText('only through LinkedIn’s official data export and APIs');
    await expect(linkedin).toContainText('Xomoni never runs on LinkedIn’s pages');
    await expect(toolCards(page).nth(3)).toContainText('only after you approve it');
    await expect(tools(page)).toContainText(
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

  test('S528-05 an old link to #what lands on the tools, in the footprint’s chapter', async ({ page }) => {
    await page.goto('/#what');
    await expect(tools(page).getByRole('heading', { level: 2 })).toBeInViewport();
    await expect(toolCards(page).first()).toContainText('Available on X today');
  });

  test('S528-06 an old link to #brand opens at how it works, its heading clear of the header', async ({ page }) => {
    await page.goto('/#brand');
    const heading = how(page).getByRole('heading', { level: 2 });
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
    const install = main(page).getByRole('link', { name: 'Get the extension' });
    await expect(install).toHaveCount(1);
    await expect(install).toHaveAttribute('href', '/install');
  });

  test('S528-08 without the screenshot, the story and its actions are all there', async ({ page }) => {
    await page.route(/\/screens\/|\/_next\/image/, (route) => route.abort());
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: H1 })).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Get the extension' })).toBeVisible();
    await expect(toolCards(page)).toHaveCount(TOOLS.length);
    await expect(main(page).locator('img')).toHaveAttribute('alt', /^Xomoni’s Home for an X account/);
  });

  test.describe('with the site’s scripts failing', () => {
    test('S528-09 the page the server sent still tells the story and leads to the install guide', async ({ page }) => {
      await page.route('**/_next/static/chunks/**', (route) => route.abort());
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1, name: H1 })).toBeVisible();
      await expect(steps(page)).toHaveCount(STEPS.length);
      await expect(toolCards(page).getByText('Available on X today')).toHaveCount(3);
      await expect(main(page).getByRole('link', { name: 'Get the extension' })).toHaveAttribute('href', '/install');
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
    for (const summary of await faq(page).locator('summary').all()) await summary.click();
    await expect(faq(page).locator('details:not([open])')).toHaveCount(0);
    await page.getByRole('contentinfo').scrollIntoViewIfNeeded();
    await page.waitForLoadState('networkidle');
    expect(elsewhere).toEqual([]);
  });

  test('S528-12 nothing coming can be started: no button or form on a step or a tool, and the steps link only to their chapters', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(steps(page)).toHaveCount(STEPS.length);
    for (const part of [how(page), tools(page).getByRole('list', { name: 'Tools' })]) {
      await expect(part.getByRole('button')).toHaveCount(0);
      await expect(part.locator('form, input, textarea, select')).toHaveCount(0);
    }
    await expect(tools(page).getByRole('list', { name: 'Tools' }).getByRole('link')).toHaveCount(0);
    const targets = await how(page)
      .getByRole('link')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
    expect(targets).toEqual(['#brand-book', '#strategy', '#rhythm', '#footprint', '#values']);
  });

  test('S528-13 the dashboard is the only picture: no platform’s logo on a step or a tool', async ({ page }) => {
    await page.goto('/');
    await expect(main(page).locator('img')).toHaveCount(1);
    // The screenshot is in How it works on X, folded since #577.
    await tools(page).locator('summary').filter({ hasText: 'How it works on X' }).click();
    await expect(main(page).getByRole('img')).toHaveCount(1);
    // The steps' and tools' icons are generic and hidden from screen readers; none is an image of its own.
    for (const part of [how(page), tools(page).getByRole('list', { name: 'Tools' })]) {
      const shown = await part
        .locator('svg')
        .evaluateAll((icons) => icons.filter((icon) => !icon.closest('[aria-hidden="true"]')).length);
      expect(shown).toBe(0);
    }
    await expect(main(page)).not.toContainText('𝕏');
  });

  test('S528-14 with no store listing yet, the install button leads to /install', async ({ page }) => {
    await page.goto('/');
    const install = main(page).getByRole('link', { name: 'Get the extension' });
    await expect(install).toHaveCount(1);
    await expect(install).toHaveAttribute('href', '/install');
    await expect(tools(page)).toContainText('Chrome Web Store listing coming soon.');
    await install.click();
    await expect(page).toHaveURL(/\/install$/);
  });

  test('S528-15 a first-time visitor is offered Sign in, and learns anyone with X can use its tools', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('banner').getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    await expect(main(page).getByRole('link', { name: 'Sign in', exact: true }).first()).toHaveAttribute(
      'href',
      '/login',
    );
    await question(page, 'Who is Xomoni for?').click();
    await expect(faq(page)).toContainText('The tools for X work for anyone with an X account.');
  });

  test('S528-16 an opened answer closes again, and the one opened before it stays open', async ({ page }) => {
    await page.goto('/');
    const post = question(page, 'Will Xomoni post for me?');
    const ai = question(page, 'Does an AI read my X posts?');
    await post.click();
    await ai.click();
    await expect(answer(page, 'Does an AI read my X posts?')).toHaveAttribute('open', '');
    await expect(faq(page).getByText(/no AI reads them/)).toBeVisible();
    await ai.click();
    await expect(answer(page, 'Does an AI read my X posts?')).not.toHaveAttribute('open');
    await expect(faq(page).getByText(/no AI reads them/)).toBeHidden();
    await expect(answer(page, 'Will Xomoni post for me?')).toHaveAttribute('open', '');
    await expect(faq(page).getByText(/Not today: Xomoni never posts in your name\./)).toBeVisible();
  });

  test('S528-17 back from the risks page returns to the home page', async ({ page }) => {
    await page.goto('/');
    await expect(risk(page)).toContainText('X’s rules forbid automating its website');
    await risk(page).getByRole('link', { name: 'Read the risks' }).click();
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

  test('S528-19 keyboard only: the hero’s actions, then Get the extension, and a question by Enter and Space', async ({
    page,
  }) => {
    await page.goto('/');
    const reached: string[] = [];
    for (let i = 0; i < 80 && !reached.includes('Get the extension'); i++) {
      await page.keyboard.press('Tab');
      reached.push(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.innerText.trim() ?? ''));
    }
    expect(reached).toContain('Get your brand book');
    expect(reached.indexOf('Get the extension')).toBeGreaterThan(reached.indexOf('Get your brand book'));
    await expect(page.getByRole('list', { name: 'How Xomoni works, step by step' })).toBeVisible();

    const ai = question(page, 'Does an AI read my X posts?');
    await ai.focus();
    await page.keyboard.press('Enter');
    await expect(answer(page, 'Does an AI read my X posts?')).toHaveAttribute('open', '');
    await page.keyboard.press('Space');
    await expect(answer(page, 'Does an AI read my X posts?')).not.toHaveAttribute('open');
  });

  test.describe('on a phone, in dark mode', () => {
    test.use({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });

    test('S528-20 the steps stand one under another, the tools are a row to swipe, and nothing is wider than the screen', async ({
      page,
    }) => {
      await page.goto('/');
      await expect(steps(page).first()).toBeVisible();
      const lefts = await steps(page).evaluateAll((list) => list.map((item) => item.getBoundingClientRect().left));
      expect(new Set(lefts).size).toBe(1);
      // Since #577 the tools scroll sideways on a phone, one card after another in a row of their own.
      const row = tools(page).getByRole('list', { name: 'Tools' });
      await expect(toolCards(page).first()).toBeVisible();
      const tops = await toolCards(page).evaluateAll((list) => list.map((item) => item.getBoundingClientRect().top));
      expect(new Set(tops).size).toBe(1);
      expect(await row.evaluate((list) => list.scrollWidth > list.clientWidth)).toBe(true);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  });

  test('S528-21 a second tab at #how opens there, with nothing kept of the first: its question is closed', async ({
    page,
    context,
  }) => {
    await page.goto('/');
    const post = question(page, 'Will Xomoni post for me?');
    await post.click();
    await expect(answer(page, 'Will Xomoni post for me?')).toHaveAttribute('open', '');

    const second = await context.newPage();
    await second.goto('/#how');
    await expect(how(second).getByRole('heading', { level: 2 })).toBeInViewport();
    await expect(answer(second, 'Will Xomoni post for me?')).not.toHaveAttribute('open');
    await second.close();
    await expect(answer(page, 'Will Xomoni post for me?')).toHaveAttribute('open', '');
  });
});
