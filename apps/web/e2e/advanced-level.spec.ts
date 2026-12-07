import type { APIRequestContext, Page } from '@playwright/test';
import {
  TEST_ADVANCED_FOUNDING_DISCOUNT,
  TEST_PRODUCTS,
  TEST_WEBHOOK_SECRET,
  orderEvent,
  signTestEvent,
} from '../test/fakes/polar';
import { expectNoSeriousA11yViolations } from './support/a11y';
import {
  advancedOrdersOf,
  applyAdvancedOrder,
  createConfirmedUser,
  foundingTaken,
  setBillingLive,
  setFoundingCap,
} from './support/admin';
import { PASSWORD, signIn, signInToDashboard, signOut, uniqueEmail } from './support/flows';
import { hydrated } from './support/hydration';
import { FAKE_POLAR_PORT, type FakePolarServer, startFakePolar } from './support/polar';
import { expect, test } from './support/test';

// The advanced level of the brand tests, bought once on Polar (docs/scenarios/620-advanced-level.md, #620, ADR-0042 as
// amended): the billing page's section, the fake Polar's checkout and its signed order events, and the orders in the
// local Supabase. Sales are open in every test here, and closed again after; each test has founding seats left, and the
// cap goes back to its 100 after. Nothing leaves the computer: the site's server asks the fake Polar on 127.0.0.1:4010.

const WEBHOOK = 'http://localhost:3000/api/billing/webhook';
const DAY = 86_400_000;

let polar: FakePolarServer | null = null;

/** Starts the fake Polar where the site's server looks for it; `deliver: false` holds its events back. */
async function playPolar(deliver = true) {
  polar = await startFakePolar({ webhookUrl: WEBHOOK, port: FAKE_POLAR_PORT, deliver });
  return polar;
}

/** A new account, signed in on `page`; returns its user id and email. */
async function signedIn(page: Page, label: string): Promise<{ userId: string; email: string }> {
  const email = uniqueEmail(label);
  const userId = await createConfirmedUser(email, PASSWORD);
  await signInToDashboard(page, email, PASSWORD);
  return { userId, email };
}

/** Six calendar months after `at`, in UTC, as the website and the database count them. */
function sixMonths(at: Date): Date {
  const end = new Date(at);
  const day = end.getUTCDate();
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + 6);
  const last = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  end.setUTCDate(Math.min(day, last));
  return end;
}

/** The date as the page writes it. */
const written = (date: Date) =>
  date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });

/** Gives `userId` an order of the advanced level bought `daysAgo` days ago, as Polar's webhook would. */
async function giveOrder(
  userId: string,
  {
    daysAgo = 10,
    kind = 'full',
    id = `ord_${userId.slice(0, 8)}_${kind}_${daysAgo}`,
  }: { daysAgo?: number; kind?: 'full' | 'refresh'; id?: string } = {},
) {
  const bought = new Date(Date.now() - daysAgo * DAY);
  await applyAdvancedOrder({
    webhook_id: `seed_${id}_${Date.now()}`,
    event_type: 'order.paid',
    event_at: bought.toISOString(),
    order_id: id,
    user_id: userId,
    kind,
    purchased_at: bought.toISOString(),
    valid_until: sixMonths(bought).toISOString(),
  });
  return { id, bought };
}

/** POSTs a signed delivery to the webhook as bytes, so its signature still matches; returns status and answer. */
async function post(request: APIRequestContext, body: string, headers: Record<string, string>) {
  const response = await request.post('/api/billing/webhook', {
    data: Buffer.from(body, 'utf8'),
    headers: { ...headers, 'content-type': 'application/json' },
  });
  return { status: response.status(), result: ((await response.json()) as { result: string }).result };
}

/** The section of the billing page. */
const section = (page: Page) => page.getByRole('region', { name: 'Advanced tests' });
/** The page's own message of failure: Next.js's route announcer is an alert too, outside `main`. */
const alert = (page: Page) => page.getByRole('main').getByRole('alert');

/** Opens /account/billing and waits for React to drive the page. */
async function billingPage(page: Page, query = '') {
  await page.goto(`/account/billing${query}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Billing' })).toBeVisible();
  await expect(section(page)).toBeVisible();
  await hydrated(page.getByRole('button', { name: 'Refresh', exact: true }));
}

/** Presses a button of the section once React drives it. */
async function press(page: Page, name: string) {
  await (await hydrated(section(page).getByRole('button', { name }))).click();
}

test.beforeEach(async () => {
  await setBillingLive(true);
  // Seats left for this test, whatever earlier runs on this stack bought.
  await setFoundingCap((await foundingTaken()) + 10);
});

test.afterEach(async () => {
  await polar?.close();
  polar = null;
  await setBillingLive(false);
  await setFoundingCap(100);
});

test.describe('buying the advanced level (#620)', () => {
  test(
    'S620-01 a person buys the advanced level at the founding price, and it is active for six months',
    { tag: ['@task-620'] },
    async ({ page }) => {
      const fake = await playPolar();
      const { userId } = await signedIn(page, 'adv-buy');
      await billingPage(page);
      await expect(section(page)).toContainText('A founding price for the first beta buyers, while seats last.');
      await press(page, 'Buy the advanced level');
      await expect(page.getByRole('heading', { name: 'Checkout (fake Polar)' })).toBeVisible();
      expect(fake.checkouts).toMatchObject([
        {
          externalCustomerId: userId,
          productId: TEST_PRODUCTS.POLAR_PRODUCT_ADVANCED,
          discountId: TEST_ADVANCED_FOUNDING_DISCOUNT,
        },
      ]);
      const paidAt = new Date();
      await page.getByRole('link', { name: 'Pay' }).click();
      await expect(page).toHaveURL(/\/account\/billing\?checkout=advanced/);
      await expect(section(page)).toContainText(`Active until ${written(sixMonths(paidAt))}.`);
      await expect(section(page)).toContainText('Bought at the founding price.');
      await expect(section(page).getByRole('button')).toHaveCount(0);
      const orders = await advancedOrdersOf(userId);
      expect(orders).toMatchObject([{ kind: 'full', founding: true, refunded_at: null }]);
      expect(fake.deliveries.map((delivery) => delivery.status)).toEqual([200]);
    },
  );

  test(
    'S620-02 a level that ran out is marked out of date, and a refresh opens it again',
    { tag: ['@task-620'] },
    async ({ page }) => {
      const fake = await playPolar();
      const { userId } = await signedIn(page, 'adv-refresh');
      const { bought } = await giveOrder(userId, { daysAgo: 200 });
      await billingPage(page);
      await expect(section(page)).toContainText(`Out of date since ${written(sixMonths(bought))}.`);
      await expect(section(page)).toContainText('Your advanced results stay readable, marked out of date.');
      await expect(section(page)).toContainText('A refresh costs half the price');
      await expect(section(page)).not.toContainText('founding price');
      await press(page, 'Refresh the advanced level');
      await expect(page.getByRole('heading', { name: 'Checkout (fake Polar)' })).toBeVisible();
      expect(fake.checkouts).toMatchObject([
        { productId: TEST_PRODUCTS.POLAR_PRODUCT_ADVANCED_REFRESH, discountId: null },
      ]);
      const paidAt = new Date();
      await page.getByRole('link', { name: 'Pay' }).click();
      await expect(section(page)).toContainText(`Active until ${written(sixMonths(paidAt))}.`);
      expect((await advancedOrdersOf(userId)).map((order) => order.kind)).toEqual(['full', 'refresh']);
    },
  );

  test('S620-03 a refund at Polar ends the level at once', { tag: ['@task-620'] }, async ({ page, request }) => {
    const { userId } = await signedIn(page, 'adv-refund');
    const { id, bought } = await giveOrder(userId, { daysAgo: 3 });
    await billingPage(page);
    await expect(section(page)).toContainText('Active until');
    const refund = signTestEvent(
      orderEvent('order.refunded', userId, {
        productId: TEST_PRODUCTS.POLAR_PRODUCT_ADVANCED,
        id,
        status: 'refunded',
        createdAt: bought,
      }),
    );
    expect(await post(request, refund.body, refund.headers)).toEqual({ status: 200, result: 'applied' });
    await page.reload();
    await expect(section(page)).toContainText('You haven’t bought the advanced level.');
    expect((await advancedOrdersOf(userId))[0]!.refunded_at).not.toBeNull();
  });
});

test.describe('what the advanced level refuses (#620)', () => {
  test('S620-04 a refresh with no purchase before it opens nothing', { tag: ['@task-620'] }, async ({ page }) => {
    const { userId } = await signedIn(page, 'adv-refresh-alone');
    await giveOrder(userId, { daysAgo: 1, kind: 'refresh' });
    await billingPage(page);
    await expect(section(page)).toContainText('You haven’t bought the advanced level.');
    await expect(section(page).getByRole('button', { name: 'Buy the advanced level' })).toBeVisible();
  });

  test('S620-05 a partial refund keeps the level', { tag: ['@task-620'] }, async ({ page, request }) => {
    const { userId } = await signedIn(page, 'adv-partial');
    const { id, bought } = await giveOrder(userId, { daysAgo: 2 });
    const partial = signTestEvent(
      orderEvent('order.refunded', userId, {
        productId: TEST_PRODUCTS.POLAR_PRODUCT_ADVANCED,
        id,
        status: 'partially_refunded',
        createdAt: bought,
      }),
    );
    expect(await post(request, partial.body, partial.headers)).toEqual({
      status: 202,
      result: 'skipped:partial_refund',
    });
    await billingPage(page);
    await expect(section(page)).toContainText(`Active until ${written(sixMonths(bought))}.`);
  });

  test(
    'S620-06 once the founding seats are taken, the level sells at the full price',
    { tag: ['@task-620'] },
    async ({ page }) => {
      const fake = await playPolar();
      await setFoundingCap(0);
      await signedIn(page, 'adv-cap');
      await billingPage(page);
      await expect(section(page)).not.toContainText('founding price');
      await press(page, 'Buy the advanced level');
      await expect(page.getByRole('heading', { name: 'Checkout (fake Polar)' })).toBeVisible();
      expect(fake.checkouts).toMatchObject([{ productId: TEST_PRODUCTS.POLAR_PRODUCT_ADVANCED, discountId: null }]);
    },
  );

  test(
    'S620-07 with Polar unreachable, nothing is bought and the page says so',
    { tag: ['@task-620'] },
    async ({ page }) => {
      const fake = await playPolar();
      const { userId } = await signedIn(page, 'adv-down');
      await billingPage(page);
      fake.api.failNext('server');
      await press(page, 'Buy the advanced level');
      await expect(alert(page)).toContainText('We couldn’t reach Polar, our payment provider. Nothing was charged.');
      await expect(page).toHaveURL(/\/account\/billing$/);
      expect(await advancedOrdersOf(userId)).toEqual([]);
    },
  );

  test(
    'S620-08 when Polar’s event is late, the page confirms, and Refresh brings the order',
    { tag: ['@task-620'] },
    async ({ page }) => {
      await playPolar(false);
      const { userId } = await signedIn(page, 'adv-late');
      await billingPage(page);
      await press(page, 'Buy the advanced level');
      await page.getByRole('link', { name: 'Pay' }).click();
      await expect(section(page).getByRole('status')).toContainText('Confirming your payment…');
      expect(await advancedOrdersOf(userId)).toEqual([]);
      await (await hydrated(page.getByRole('button', { name: 'Refresh', exact: true }))).click();
      await expect(page.getByText('Your plan is up to date with Polar.')).toBeVisible();
      await page.reload();
      await expect(section(page)).toContainText('Active until');
      expect(await advancedOrdersOf(userId)).toHaveLength(1);
    },
  );

  test(
    'S620-09 when Polar refuses the site’s token, the page says payments aren’t set up',
    { tag: ['@task-620'] },
    async ({ page }) => {
      const fake = await playPolar();
      await signedIn(page, 'adv-refused');
      await billingPage(page);
      fake.api.failNext('unauthorized');
      await press(page, 'Buy the advanced level');
      await expect(alert(page)).toContainText('Payments aren’t set up on this site yet.');
      expect(fake.checkouts).toEqual([]);
    },
  );
});

test.describe('who may buy and see it (#620)', () => {
  test(
    'S620-10 a visitor sent to Billing signs in first, and buys nothing',
    { tag: ['@task-620'] },
    async ({ page }) => {
      await page.goto('/account/billing');
      await expect(page).toHaveURL(/\/login\?next=(%2F|\/)account(%2F|\/)billing$/);
      await expect(page.getByRole('region', { name: 'Advanced tests' })).toHaveCount(0);
    },
  );

  test('S620-11 each person sees only their own advanced level', { tag: ['@task-620'] }, async ({ page }) => {
    const someone = await createConfirmedUser(uniqueEmail('adv-someone'), PASSWORD);
    await giveOrder(someone, { daysAgo: 1 });
    await signedIn(page, 'adv-other');
    await billingPage(page);
    await expect(section(page)).toContainText('You haven’t bought the advanced level.');
    await expect(section(page)).not.toContainText('Active until');
  });

  test(
    'S620-12 a forged order is refused, and gives nobody the level',
    { tag: ['@task-620'] },
    async ({ page, request }) => {
      const { userId } = await signedIn(page, 'adv-forged');
      const event = orderEvent('order.paid', userId, { productId: TEST_PRODUCTS.POLAR_PRODUCT_ADVANCED_REFRESH });
      const signed = signTestEvent(event);
      const forged = signed.body.replace(
        TEST_PRODUCTS.POLAR_PRODUCT_ADVANCED_REFRESH,
        TEST_PRODUCTS.POLAR_PRODUCT_ADVANCED,
      );
      expect(await post(request, forged, signed.headers)).toEqual({ status: 401, result: 'bad_signature' });
      const other = signTestEvent(event, { secret: `${TEST_WEBHOOK_SECRET}_not` });
      expect((await post(request, other.body, other.headers)).status).toBe(401);
      expect((await post(request, JSON.stringify(event), {})).status).toBe(401);
      expect(await advancedOrdersOf(userId)).toEqual([]);
      await billingPage(page);
      await expect(section(page)).toContainText('You haven’t bought the advanced level.');
    },
  );

  test('S620-13 the same order delivered twice counts once', { tag: ['@task-620'] }, async ({ request }) => {
    const userId = await createConfirmedUser(uniqueEmail('adv-replay'), PASSWORD);
    const event = orderEvent('order.paid', userId, {
      productId: TEST_PRODUCTS.POLAR_PRODUCT_ADVANCED,
      at: new Date(Date.now() - 60_000),
    });
    const signed = signTestEvent(event);
    expect(await post(request, signed.body, signed.headers)).toEqual({ status: 200, result: 'applied' });
    expect(await post(request, signed.body, signed.headers)).toEqual({ status: 200, result: 'ignored' });
    expect(await advancedOrdersOf(userId)).toHaveLength(1);
  });
});

test.describe('first visits and leaving (#620)', () => {
  test(
    'S620-14 a new account sees the level not bought, with what it is and how to buy it',
    { tag: ['@task-620'] },
    async ({ page }) => {
      await signedIn(page, 'adv-new');
      await billingPage(page);
      await expect(section(page)).toContainText('The basic level of each test is free.');
      await expect(section(page)).toContainText('not a subscription, valid for six months');
      await expect(section(page)).toContainText('You haven’t bought the advanced level.');
      await expect(section(page)).toContainText('The price, with any tax where you live, is shown on Polar’s checkout');
      await expect(section(page)).not.toContainText(/[$€£]\s?\d/);
    },
  );

  test(
    'S620-15 before sales open, the level is a preview and nothing is sold',
    { tag: ['@task-620'] },
    async ({ page }) => {
      await setBillingLive(false);
      await signedIn(page, 'adv-preview');
      await billingPage(page);
      await expect(section(page)).toContainText('The advanced level isn’t on sale yet.');
      await expect(section(page).getByRole('button')).toHaveCount(0);
    },
  );

  test('S620-16 going back from Polar’s checkout buys nothing', { tag: ['@task-620'] }, async ({ page }) => {
    await playPolar();
    const { userId } = await signedIn(page, 'adv-back');
    await billingPage(page);
    await press(page, 'Buy the advanced level');
    await page.getByRole('link', { name: 'Back' }).click();
    await expect(page).toHaveURL(/\/account\/billing$/);
    await expect(section(page)).toContainText('You haven’t bought the advanced level.');
    expect(await advancedOrdersOf(userId)).toEqual([]);
  });

  test('S620-17 going back and buying again keeps the founding seat', { tag: ['@task-620'] }, async ({ page }) => {
    const fake = await playPolar();
    await signedIn(page, 'adv-again');
    // One seat left: the second checkout must find this person's own hold, not a free seat.
    await setFoundingCap((await foundingTaken()) + 1);
    await billingPage(page);
    await press(page, 'Buy the advanced level');
    await page.getByRole('link', { name: 'Back' }).click();
    await hydrated(section(page).getByRole('button', { name: 'Buy the advanced level' }));
    await press(page, 'Buy the advanced level');
    await expect(page.getByRole('heading', { name: 'Checkout (fake Polar)' })).toBeVisible();
    expect(fake.checkouts.map((checkout) => checkout.discountId)).toEqual([
      TEST_ADVANCED_FOUNDING_DISCOUNT,
      TEST_ADVANCED_FOUNDING_DISCOUNT,
    ]);
  });
});

test.describe('every person, every screen (#620)', () => {
  test('S620-18 the keyboard alone buys the advanced level', { tag: ['@task-620'] }, async ({ page }) => {
    await playPolar();
    await signedIn(page, 'adv-keyboard');
    await billingPage(page);
    const target = await hydrated(section(page).getByRole('button', { name: 'Buy the advanced level' }));
    for (let i = 0; i < 40 && !(await target.evaluate((node) => node === document.activeElement)); i++)
      await page.keyboard.press('Tab');
    await expect(target).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Checkout (fake Polar)' })).toBeVisible();
  });

  test(
    'S620-19 no serious accessibility violation, not bought, active and out of date',
    { tag: ['@task-620'] },
    async ({ page }) => {
      const { userId } = await signedIn(page, 'adv-a11y');
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme });
        await billingPage(page);
        await expectNoSeriousA11yViolations(page, { soft: true });
      }
      await giveOrder(userId, { daysAgo: 200, id: `ord_${userId.slice(0, 8)}_old` });
      await billingPage(page);
      await expect(section(page)).toContainText('Out of date since');
      await expectNoSeriousA11yViolations(page, { soft: true });
      await giveOrder(userId, { daysAgo: 1, kind: 'refresh' });
      await billingPage(page);
      await expect(section(page)).toContainText('Active until');
      await expectNoSeriousA11yViolations(page, { soft: true });
    },
  );

  test(
    'S620-20 on a phone, the section fits the screen and its button is in reach',
    { tag: ['@task-620'] },
    async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await signedIn(page, 'adv-phone');
      await billingPage(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(
        0,
      );
      const button = section(page).getByRole('button', { name: 'Buy the advanced level' });
      await button.scrollIntoViewIfNeeded();
      await expect(button).toBeInViewport();
      await expectNoSeriousA11yViolations(page, { soft: true });
    },
  );

  test(
    'S620-21 the level is the same after a reload, in a second tab, and after signing in again',
    { tag: ['@task-620'] },
    async ({ page, context }) => {
      const { userId, email } = await signedIn(page, 'adv-persist');
      const { bought } = await giveOrder(userId, { daysAgo: 5 });
      const line = `Active until ${written(sixMonths(bought))}.`;
      await billingPage(page);
      await expect(section(page)).toContainText(line);
      await page.reload();
      await expect(section(page)).toContainText(line);
      const second = await context.newPage();
      await second.goto('/account/billing');
      await expect(section(second)).toContainText(line);
      await second.close();
      await signOut(page);
      await signIn(page, email, PASSWORD, '/login?next=%2Faccount%2Fbilling');
      await expect(page).toHaveURL(/\/account\/billing$/);
      await expect(section(page)).toContainText(line);
    },
  );
});
