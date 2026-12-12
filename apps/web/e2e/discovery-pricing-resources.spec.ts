import type { Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { applyBillingEvent, createConfirmedUser, setBillingLive } from './support/admin';
import { PASSWORD, signInToDashboard, uniqueEmail } from './support/flows';
import { hydrated } from './support/hydration';
import { ALONE } from './support/parallel';
import { FAKE_POLAR, FAKE_POLAR_PORT, type FakePolarServer, SITE_WEBHOOK, startFakePolar } from './support/polar';
import { expect, test } from './support/test';

// Discovery, a default Pricing page and Resources (#688). Its user scenarios: docs/scenarios/688-discovery-pricing-
// resources.md. The end-to-end build has the brand book and the five tests on, so Discovery says Available now; with
// either off it says Opening soon, which the unit tests prove (`modules/landing/ui/services-page.test.tsx`). The build
// also shows the pages for paid plans (`BILLING_PAGES=1`), so /pricing links the terms of sale here; that /pricing is
// public without them, and links them only with them, is proven by the unit tests (`modules/billing`). Sales are closed
// unless an `ALONE` test opens them, as the maintainer does, and closes them again.

const DISCOVERY = '/services/discovery';
const DISCOVERY_TITLE = 'Know yourself first, then your brand.';
const SIGN_UP = '/signup?next=%2Fbrand%2Fstart';
const PHONE = { width: 390, height: 844 };
const PAGES = [
  [DISCOVERY, DISCOVERY_TITLE],
  ['/pricing', 'Plans'],
  ['/resources', 'Learn to build your brand'],
] as const;

const main = (page: Page) => page.getByRole('main');
const h1 = (page: Page) => page.getByRole('heading', { level: 1 });
const region = (page: Page, name: string) => main(page).getByRole('region', { name, exact: true });
/** One plan's card on /pricing. */
const plan = (page: Page, name: string) => region(page, name);
/** The buttons and links drawn with the half sun: the page's one main action. */
const sunned = (page: Page) =>
  main(page)
    .locator('a, button')
    .filter({ has: page.locator('[data-sky-icon="sun-mark"]') });

/** How far the page is wider than its window, in pixels: 0 or less when nothing sticks out. */
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Opens `path` and expects the site's not-found page, with a 404 status. */
async function expect404(page: Page, path: string) {
  const response = await page.goto(path);
  expect(response?.status(), path).toBe(404);
  await expect(page.getByText('This page could not be found.')).toBeVisible();
}

/** Opens /pricing and waits for React to drive its Free plan's link. */
async function pricing(page: Page) {
  await page.goto('/pricing');
  await expect(h1(page)).toHaveText('Plans');
  await hydrated(plan(page, 'Free').getByRole('link'));
}

/** A new account, signed in on `page`; returns its user id. */
async function signedIn(page: Page, label: string): Promise<string> {
  const email = uniqueEmail(label);
  const userId = await createConfirmedUser(email, PASSWORD);
  await signInToDashboard(page, email, PASSWORD);
  return userId;
}

test.describe('Discovery (#688)', { tag: ['@task-688'] }, () => {
  test('S688-01 Discovery is first on the hub, and its page tells the five tests with where each stands', async ({
    page,
  }) => {
    await page.goto('/services');
    const cards = region(page, 'One journey, four steps').getByRole('listitem');
    await expect(cards.first().getByRole('heading', { level: 3 })).toHaveText('Discovery');
    await cards.first().getByRole('link', { name: 'Discovery' }).click();
    await expect(page).toHaveURL(/\/services\/discovery$/);
    await expect(h1(page)).toHaveText(DISCOVERY_TITLE);
    await expect(region(page, DISCOVERY_TITLE).locator('span[data-status]')).toHaveText('Available now');
    const gets = region(page, 'What you get').getByRole('listitem');
    await expect(gets.getByRole('heading')).toHaveText([
      'Personality',
      'Values and why',
      'Strengths and career',
      'Archetype and shadow',
      'Brand perception',
    ]);
    await expect(region(page, 'Basic, and Advanced').locator('span[data-status]')).toHaveText([
      'Available now',
      'Coming next',
    ]);
    await expect(region(page, DISCOVERY_TITLE).getByRole('link', { name: 'Get your brand book' })).toHaveAttribute(
      'href',
      SIGN_UP,
    );
    // No price on a service's page: the prices are /pricing's alone.
    await expect(main(page)).not.toContainText(/[$€£]\s?\d/);
  });

  test('S688-04 an address near Discovery’s answers 404', async ({ page }) => {
    for (const path of ['/services/discovery/extra', '/services/Discovery', '/services/discovery-tests'])
      await expect404(page, path);
  });

  test('S688-09 with the network gone after the page loads, Discovery’s questions still open', async ({
    page,
    context,
  }) => {
    await page.goto(DISCOVERY);
    await expect(h1(page)).toBeVisible();
    await context.setOffline(true);
    const question = region(page, 'Questions').getByText('Is it a psychological test?');
    await question.click();
    await expect(region(page, 'Questions').getByText(/not a psychological assessment or a diagnosis/)).toBeVisible();
    await context.setOffline(false);
  });
});

test.describe('Pricing, sales closed (#688)', { tag: ['@task-688'] }, () => {
  test('S688-02 a visitor sees Free, Plus and Pro, their prices, what each includes and what is always free', async ({
    page,
  }) => {
    await pricing(page);
    await expect(main(page).getByText('Pricing', { exact: true })).toBeVisible();
    await expect(plan(page, 'Free')).toContainText('$0');
    await expect(plan(page, 'Plus')).toContainText('$9 a month');
    await expect(plan(page, 'Pro')).toContainText('$19 a month');
    await expect(plan(page, 'Free')).toContainText('Discovery, the basic level');
    await expect(plan(page, 'Plus')).toContainText('All 20 sections, written with our brand AI');
    await expect(plan(page, 'Pro')).toContainText('Everything in Plus');
    await expect(main(page)).toContainText('Always free, on every plan');
    await expect(main(page)).toContainText(
      'Payments by Polar. The price, with any tax where you live, is shown before you pay.',
    );
    // Plus is the plan the page puts first: its 2 px night edge.
    expect(await plan(page, 'Plus').evaluate((el) => getComputedStyle(el).boxShadow)).toMatch(/0px 0px 0px 2px/);
    await plan(page, 'Free').getByRole('link', { name: 'Create your account' }).click();
    await expect(page).toHaveURL(/\/signup$/);
  });

  test('S688-06 a Coming soon button turned into a submit button in the page still buys nothing', async ({ page }) => {
    await pricing(page);
    const soon = plan(page, 'Plus').getByRole('button', { name: 'Plus: coming soon' });
    await soon.evaluate((button) => {
      button.removeAttribute('aria-disabled');
      button.setAttribute('type', 'submit');
    });
    await soon.click();
    await expect(page).toHaveURL(/\/pricing$/);
    await expect(page.getByRole('button', { name: /^Buy/ })).toHaveCount(0);
    // There is no form behind it: nothing names a plan to the server.
    await expect(main(page).locator('form')).toHaveCount(0);
    await expect(main(page).locator('input[name="plan"]')).toHaveCount(0);
  });

  test('S688-07 with the page’s scripts blocked, the plans, their prices and Coming soon are all still there', async ({
    page,
  }) => {
    await page.route('**/_next/static/chunks/**', (route) => route.abort());
    await page.goto('/pricing');
    await expect(h1(page)).toHaveText('Plans');
    for (const name of ['Free', 'Plus', 'Pro']) await expect(plan(page, name)).toBeVisible();
    await expect(plan(page, 'Pro').getByRole('button', { name: 'Pro: coming soon' })).toBeVisible();
    await expect(main(page)).toContainText('Paid plans aren’t on sale yet.');
  });

  test('S688-15 a new account on Free sees its plan marked, the way to its dashboard, and nothing to buy yet', async ({
    page,
  }) => {
    await signedIn(page, 'pricing-new');
    await pricing(page);
    await expect(plan(page, 'Free').getByText('Your plan')).toBeVisible();
    await plan(page, 'Free').getByRole('link', { name: 'Go to your dashboard' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await pricing(page);
    for (const name of ['Plus', 'Pro'])
      await expect(plan(page, name).getByRole('button', { name: `${name}: coming soon` })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
  });

  test('S688-18 with the keyboard alone, every plan’s button is reached and named, and Coming soon does nothing', async ({
    page,
  }) => {
    await pricing(page);
    const order = [
      plan(page, 'Free').getByRole('link', { name: 'Create your account' }),
      plan(page, 'Plus').getByRole('button', { name: 'Plus: coming soon' }),
      plan(page, 'Pro').getByRole('button', { name: 'Pro: coming soon' }),
    ];
    await order[0]!.focus();
    for (const next of order.slice(1)) {
      await page.keyboard.press('Tab');
      await expect(next).toBeFocused();
      await page.keyboard.press('Enter');
      await page.keyboard.press('Space');
      await expect(page).toHaveURL(/\/pricing$/);
    }
    await expect(sunned(page)).toHaveCount(0);
  });

  test('S688-21 a signed-in person’s plan is the same after a reload and in a second tab', async ({
    page,
    context,
  }) => {
    await signedIn(page, 'pricing-persist');
    await pricing(page);
    await expect(plan(page, 'Free').getByText('Your plan')).toBeVisible();
    await page.reload();
    await expect(plan(page, 'Free').getByText('Your plan')).toBeVisible();
    const second = await context.newPage();
    await second.goto('/pricing');
    await expect(plan(second, 'Free').getByText('Your plan')).toBeVisible();
    await expect(plan(second, 'Plus').getByText('Your plan')).toHaveCount(0);
    await second.close();
  });
});

test.describe('Pricing, each person’s own plan (#688)', { tag: ['@task-688'] }, () => {
  test('S688-24 another account’s plan never shows to a visitor or to another person', async ({ page }) => {
    const someone = await createConfirmedUser(uniqueEmail('pricing-someone'), PASSWORD);
    await applyBillingEvent({
      webhook_id: `seed_${someone}_${Date.now()}`,
      event_type: 'subscription.updated',
      event_at: new Date().toISOString(),
      user_id: someone,
      tier: 'pro',
      status: 'active',
      source: 'subscription',
      valid_until: new Date(Date.now() + 20 * 86_400_000).toISOString(),
    });
    await pricing(page);
    await expect(main(page).getByText('Your plan')).toHaveCount(0);
    await signedIn(page, 'pricing-other');
    await pricing(page);
    await expect(plan(page, 'Free').getByText('Your plan')).toBeVisible();
    await expect(plan(page, 'Pro').getByText('Your plan')).toHaveCount(0);
  });
});

test.describe(
  'Pricing, nothing reaches Polar while sales are closed (#688)',
  { tag: ['@task-688'], ...FAKE_POLAR },
  () => {
    let polar: FakePolarServer | null = null;
    test.afterEach(async () => {
      await polar?.close();
      polar = null;
    });

    test('S688-10 a signed-out visitor who clicks Plus or Pro never reaches a checkout', async ({ page }) => {
      polar = await startFakePolar({ webhookUrl: SITE_WEBHOOK, port: FAKE_POLAR_PORT });
      await pricing(page);
      for (const name of ['Plus', 'Pro']) {
        await plan(page, name)
          .getByRole('button', { name: `${name}: coming soon` })
          .click({ force: true });
        await expect(page).toHaveURL(/\/pricing$/);
      }
      await expect(page.getByRole('heading', { name: 'Checkout (fake Polar)' })).toHaveCount(0);
      expect(polar.checkouts).toEqual([]);
      expect(polar.api.requests).toEqual([]);
    });
  },
);

test.describe('Pricing, sales open (#688)', { tag: ['@task-688', ALONE.tag], lock: ALONE.lock }, () => {
  let polar: FakePolarServer | null = null;
  test.beforeEach(async () => {
    await setBillingLive(true);
  });
  test.afterEach(async () => {
    await polar?.close();
    polar = null;
    await setBillingLive(false);
  });

  test('S688-11 a visitor’s Plus asks them to sign in first, and never opens a checkout', async ({ page }) => {
    polar = await startFakePolar({ webhookUrl: SITE_WEBHOOK, port: FAKE_POLAR_PORT });
    await pricing(page);
    const signIn = plan(page, 'Plus').getByRole('link', { name: 'Sign in to buy Plus' });
    await expect(signIn).toHaveAttribute('href', '/login?next=%2Fpricing');
    await expect(page.getByRole('button', { name: /^Buy/ })).toHaveCount(0);
    expect(polar.checkouts).toEqual([]);
  });

  test('S688-16 closing the sign-in window opened from Plus leaves the plans as they were, nothing bought', async ({
    page,
  }) => {
    polar = await startFakePolar({ webhookUrl: SITE_WEBHOOK, port: FAKE_POLAR_PORT });
    await pricing(page);
    await (await hydrated(plan(page, 'Plus').getByRole('link', { name: 'Sign in to buy Plus' }))).click();
    await expect(page.getByRole('dialog', { name: 'Sign in to Xomoni' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page).toHaveURL(/\/pricing$/);
    await expect(h1(page)).toHaveText('Plans');
    expect(polar.checkouts).toEqual([]);
  });

  test('S688-22 a person on Free has one main action, Plus’s, and it opens Polar’s checkout', async ({ page }) => {
    polar = await startFakePolar({ webhookUrl: SITE_WEBHOOK, port: FAKE_POLAR_PORT });
    const userId = await signedIn(page, 'pricing-buy');
    await pricing(page);
    await expect(page.getByRole('radiogroup', { name: 'Billing period' })).toBeVisible();
    await expect(sunned(page)).toHaveCount(1);
    await expect(sunned(page)).toHaveAccessibleName('Buy Plus, monthly');
    await expect(region(page, '30 days of Plus')).toBeVisible();
    await (await hydrated(plan(page, 'Plus').getByRole('button', { name: 'Buy Plus, monthly' }))).click();
    await expect(page.getByRole('heading', { name: 'Checkout (fake Polar)' })).toBeVisible();
    expect(polar.checkouts).toMatchObject([{ externalCustomerId: userId }]);
  });

  test('S688-23 a person who pays sees their plan and manages it, with nothing to buy again', async ({ page }) => {
    const userId = await signedIn(page, 'pricing-pays');
    await applyBillingEvent({
      webhook_id: `seed_${userId}_${Date.now()}`,
      event_type: 'subscription.updated',
      event_at: new Date().toISOString(),
      user_id: userId,
      tier: 'pro',
      status: 'active',
      source: 'subscription',
      valid_until: new Date(Date.now() + 20 * 86_400_000).toISOString(),
    });
    await pricing(page);
    await expect(plan(page, 'Pro').getByText('Your plan', { exact: true })).toBeVisible();
    await expect(plan(page, 'Pro').getByRole('link', { name: 'Manage your plan' })).toHaveAttribute(
      'href',
      '/account/billing',
    );
    await expect(page.getByRole('button', { name: /^Buy/ })).toHaveCount(0);
  });
});

test.describe('Resources (#688)', { tag: ['@task-688'] }, () => {
  test('S688-03 a visitor sees the blog, the podcast and videos, each coming soon, and a card leads to its section', async ({
    page,
  }) => {
    await page.goto('/resources');
    await expect(h1(page)).toHaveText('Learn to build your brand');
    const cards = main(page).getByRole('list', { name: 'Channels' }).getByRole('listitem');
    await expect(cards.getByRole('heading', { level: 2 })).toHaveText(['Blog', 'Podcast', 'Videos']);
    for (const card of await cards.all()) await expect(card).toContainText('Coming soon');
    await cards.nth(1).getByRole('link', { name: 'Podcast' }).click();
    await expect(page).toHaveURL(/\/resources#podcast$/);
    await expect(region(page, 'Podcast')).toBeInViewport();
    await expect(region(page, 'Podcast')).toContainText('The first episodes are being recorded.');
  });

  test('S688-05 an address under Resources, or a plan’s own address, answers 404', async ({ page }) => {
    for (const path of ['/resources/blog', '/resources/podcast/1', '/pricing/plus']) await expect404(page, path);
  });

  test('S688-08 with the fonts failing to load, Resources and Pricing fall back to the system’s and stay readable', async ({
    page,
  }) => {
    await page.route('**/*.woff2', (route) => route.abort());
    for (const [path, title] of PAGES.slice(1)) {
      await page.goto(path);
      await expect(h1(page)).toHaveText(title);
      expect(await overflow(page), path).toBeLessThanOrEqual(0);
    }
  });

  test('S688-14 each channel says honestly it has nothing yet, and lists nothing invented', async ({ page }) => {
    await page.goto('/resources');
    const expected = [
      ['Blog', 'The first articles are being written. They will appear here, newest first.'],
      ['Podcast', 'The first episodes are being recorded. Listen here or in your podcast app.'],
      ['Videos', 'The first videos are being made. Watch them here, with captions.'],
    ] as const;
    for (const [name, text] of expected) {
      await expect(region(page, name)).toContainText(text);
      await expect(region(page, name).getByRole('list')).toHaveCount(0);
      await expect(region(page, name).getByRole('link')).toHaveCount(0);
    }
    const hrefs = await main(page)
      .getByRole('link')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
    expect(hrefs).toEqual(['#blog', '#podcast', '#videos']);
  });

  test('S688-17 Back after following a channel’s card returns to Resources, with no page in between', async ({
    page,
  }) => {
    await page.goto('/pricing');
    await page.goto('/resources');
    await main(page).getByRole('link', { name: 'Videos' }).click();
    await expect(page).toHaveURL(/#videos$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/resources$/);
    await expect(h1(page)).toHaveText('Learn to build your brand');
    await page.goBack();
    await expect(page).toHaveURL(/\/pricing$/);
  });
});

test.describe('All three pages (#688)', { tag: ['@task-688'] }, () => {
  test('S688-12 a visitor’s visit to the three pages stores nothing and sets no cookie', async ({ page, context }) => {
    for (const [path, title] of PAGES) {
      await page.goto(path);
      await expect(h1(page)).toHaveText(title);
    }
    expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
    expect((await context.cookies()).filter((c) => !c.name.startsWith('__vercel'))).toEqual([]);
  });

  test('S688-13 nothing is asked of another site: every file of the three pages comes from xomoni.com itself', async ({
    page,
    baseURL,
  }) => {
    const origins = new Set<string>();
    page.on('request', (request) => origins.add(new URL(request.url()).origin));
    for (const [path, title] of PAGES) {
      await page.goto(path);
      await expect(h1(page)).toHaveText(title);
    }
    expect([...origins].filter((origin) => origin.startsWith('http'))).toEqual([new URL(baseURL!).origin]);
  });

  test('S688-19 no serious accessibility violation on the three pages, in light and dark', async ({ page }) => {
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      for (const [path, title] of PAGES) {
        await page.goto(path);
        await expect(h1(page)).toHaveText(title);
        await expectNoSeriousA11yViolations(page, { soft: true });
      }
    }
  });

  test.describe('on a phone', () => {
    test.use({ viewport: PHONE });

    test('S688-20 the three pages fit the phone, with the plans and the channels one under another', async ({
      page,
    }) => {
      for (const [path, title] of PAGES) {
        await page.goto(path);
        await expect(h1(page)).toHaveText(title);
        expect(await overflow(page), path).toBeLessThanOrEqual(0);
      }
      await page.goto('/pricing');
      const free = await plan(page, 'Free').boundingBox();
      const plus = await plan(page, 'Plus').boundingBox();
      expect(plus!.y).toBeGreaterThan(free!.y + free!.height - 1);
      expect(Math.abs(plus!.x - free!.x)).toBeLessThan(2);
      await page.goto('/resources');
      const cards = main(page).getByRole('list', { name: 'Channels' }).getByRole('listitem');
      const [blog, podcast] = [await cards.nth(0).boundingBox(), await cards.nth(1).boundingBox()];
      expect(podcast!.y).toBeGreaterThan(blog!.y + blog!.height - 1);
    });
  });
});
