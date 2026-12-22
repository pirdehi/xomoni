import type { Locator, Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { createConfirmedUser } from './support/admin';
import {
  expectRoadmap,
  headerSignInFrom,
  PASSWORD,
  passwordInput,
  signIn,
  signOut,
  signUp,
  submit,
  uniqueEmail,
} from './support/flows';
import { confirmLink, waitForEmail } from './support/mailpit';
import { expect, test } from './support/test';
import { msUntilNextStep, totp } from './support/totp';
import { apiEnroll, apiSignIn } from './support/two-factor';

// The email confirmation and the two-step code in a modal (#608, ADR-0059). After the password in the sign-in window
// over a page, the code window takes its place over the same page. Opened directly (after the sign-in page of its own,
// Google, a redirect or a reload), the code page, and every emailed link's page, stand in a dialog over the home page's
// painting. What the code and the links do is unchanged and keeps its own tests (e2e/two-factor.spec.ts,
// e2e/auth.spec.ts); these scenarios prove the windows, and that the code and the links still work there.
// Scenarios: docs/scenarios/608-confirm-and-code-windows.md.

/** The painting's ink, as the browser reports it. */
const INK = 'rgb(16, 48, 42)';

/** A phone held upright. */
const PHONE = { width: 390, height: 844 };

const CODE_TITLE = 'Two-step verification';
const UNREACHABLE = 'Something went wrong on our side. Try again in a moment.';
const CONFIRM_SUBJECT = 'Confirm your Xomoni account';

/** Any window's dialog: over a page, or over the painting. */
const dialog = (page: Page) => page.getByRole('dialog');
const signInWindow = (page: Page) => page.getByRole('dialog', { name: 'Sign in to Xomoni' });
/** The code window over a page: the slot's dialog. */
const codeWindow = (page: Page) => page.getByRole('dialog', { name: CODE_TITLE });
/** The dialog over the hero's painting, a page of its own. */
const paintingPage = (page: Page) => page.locator('[data-auth-dialog-page]');
const overPainting = (page: Page) => paintingPage(page).getByRole('dialog');
const codeField = (scope: Page | Locator) => scope.getByLabel('6-digit code');
/** The header's *Sign in*. */
const headerSignIn = (page: Page) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Sign in', exact: true });
/** A part of the door painted in a window. */
const part = (scope: Page | Locator, name: string) =>
  scope.locator(`[data-door-vignette] [data-part="${name}"]`).first();

/** A computed style of an element. */
const style = (locator: Locator, property: 'color' | 'backgroundColor' | 'backgroundImage') =>
  locator.evaluate((element, name) => getComputedStyle(element)[name], property);

/** How far the page scrolls sideways: none when it fits the screen (see e2e/sign-in-window.spec.ts). */
const sideways = (page: Page) =>
  page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));

/** A new confirmed account's email. */
async function account(label: string): Promise<string> {
  const address = uniqueEmail(label);
  await createConfirmedUser(address, PASSWORD);
  return address;
}

/** A confirmed account with an authenticator app: its email and the app's secret. */
async function withApp(label: string): Promise<{ address: string; secret: string }> {
  const address = await account(label);
  const { secret } = await apiEnroll(await apiSignIn(address, PASSWORD));
  return { address, secret };
}

/** The app's code, far enough from the end of its 30-second step to be typed and checked within it. */
async function freshCode(secret: string): Promise<string> {
  if (msUntilNextStep() < 4_000) await new Promise((resolve) => setTimeout(resolve, msUntilNextStep() + 200));
  return totp(secret);
}

/** Opens the sign-in window over `path` and signs in there with the password: the code window takes its place. */
async function passwordInWindow(page: Page, address: string, path = '/'): Promise<Locator> {
  await page.goto(path);
  await headerSignInFrom(page);
  const win = signInWindow(page);
  await expect(win).toBeVisible();
  await win.getByRole('textbox', { name: 'Email', exact: true }).fill(address);
  await passwordInput(page).fill(PASSWORD);
  await submit(page, 'Sign in');
  await expect(codeWindow(page)).toBeVisible();
  return codeWindow(page);
}

/** Types `code` in the window and presses Verify. */
async function verify(win: Locator, code: string): Promise<void> {
  await codeField(win).fill(code);
  await win.getByRole('button', { name: 'Verify' }).click();
}

/** A new account's confirmation link, the account made by the sign-up page. */
async function signUpLink(page: Page, label: string): Promise<{ address: string; link: string }> {
  const address = uniqueEmail(label);
  await signUp(page, address);
  return { address, link: confirmLink((await waitForEmail(address, CONFIRM_SUBJECT)).html) };
}

/** A person's own pages, where a finished sign-in lands. */
const OWN_PAGES = /\/(journey|dashboard)$/;

test.describe('the email confirmation and the code in a modal (#608)', { tag: '@task-608' }, () => {
  test('S608-01 after the password in the window over a page, the code window takes its place over that same page', async ({
    page,
  }) => {
    const { address } = await withApp('code-over-page');
    const win = await passwordInWindow(page, address, '/risks');

    await expect(page).toHaveURL(/\/login\/two-factor$/);
    await expect(dialog(page)).toHaveCount(1);
    await expect(page.locator('[data-auth-window="dialog"]')).toHaveCount(1);
    await expect(win.getByText('One more step')).toBeVisible();
    await expect(win.getByRole('heading', { level: 2, name: CODE_TITLE })).toBeVisible();
    await expect(part(win, 'door')).toBeVisible();
    await expect(part(win, 'door-light')).toBeVisible();
    await expect(win.getByText(`Signing in as ${address}.`)).toBeVisible();
    // The page is still behind it: neither the code's page of its own nor the painting.
    await expect(page.locator('main h1').first()).toBeAttached();
    await expect(paintingPage(page)).toHaveCount(0);
    expect(await sideways(page)).toBe(0);
  });

  test('S608-02 the code from the app, in that window, opens the person’s own pages, and the window is gone', async ({
    page,
  }) => {
    const { address, secret } = await withApp('code-in-window');
    const win = await passwordInWindow(page, address);

    await verify(win, await freshCode(secret));

    await expect(page).toHaveURL(OWN_PAGES, { timeout: 45_000 });
    await expect(dialog(page)).toHaveCount(0);
  });

  test('S608-03 a new account’s confirmation link opens its window in a dialog over the painting, and confirms the account', async ({
    page,
  }) => {
    const { address, link } = await signUpLink(page, 'confirm-painting');
    await page.goto(link);

    const win = overPainting(page);
    await expect(win).toHaveAccessibleName('Confirm your email address');
    await expect(win).toHaveAttribute('aria-modal', 'true');
    await expect(win.getByText('Almost there')).toBeVisible();
    await expect(win.getByRole('heading', { level: 1, name: 'Confirm your email address' })).toBeVisible();
    await expect(part(win, 'door')).toBeVisible();
    // Behind it, the home page's painting: its traveller on the stairs.
    await expect(paintingPage(page).locator('[data-part="traveller"]')).toBeVisible();
    await expect(page.locator('[data-auth-window="page"]')).toHaveCount(0);

    await win.getByRole('button', { name: 'Confirm and continue' }).click();
    await expectRoadmap(page);

    // Read back: the account is confirmed, so its password signs in.
    await signOut(page);
    await signIn(page, address, PASSWORD);
    await expectRoadmap(page);
  });

  test('S608-04 opened directly, as after the sign-in page of its own, the code page is the window over the painting, and the code works there', async ({
    page,
  }) => {
    const { address, secret } = await withApp('code-painting');
    await signIn(page, address, PASSWORD);

    await expect(page).toHaveURL(/\/login\/two-factor$/);
    const win = overPainting(page);
    await expect(win).toHaveAccessibleName(CODE_TITLE);
    await expect(win.getByRole('heading', { level: 1, name: CODE_TITLE })).toBeVisible();
    await expect(win.getByText(`Signing in as ${address}.`)).toBeVisible();
    // A page of its own, loaded anew: not a window over the sign-in page.
    await expect(page.locator('[data-auth-window="dialog"]')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Sign in to Xomoni' })).toHaveCount(0);

    await verify(win, await freshCode(secret));
    await expect(page).toHaveURL(OWN_PAGES, { timeout: 45_000 });
  });

  test('S608-05 a reset link’s window over the painting continues to the new password, which loads anew in its place', async ({
    page,
  }) => {
    const address = await account('reset-painting');
    await page.goto('/forgot-password');
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill(address);
    await submit(page, 'Send reset link');
    await expect(page.getByText('Check your inbox')).toBeVisible();
    await page.goto(confirmLink((await waitForEmail(address, 'Reset your Xomoni password')).html));

    const win = overPainting(page);
    await expect(win).toHaveAccessibleName('Reset your password');
    await expect(win.getByText('A new key')).toBeVisible();
    await win.getByRole('button', { name: 'Continue' }).click();

    await expect(page).toHaveURL(/\/reset-password$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Choose a new password' })).toBeVisible();
    await expect(paintingPage(page)).toHaveCount(0);
    // The used link left the history with its page: Back doesn't return to it.
    await page.goBack();
    await expect(page).not.toHaveURL(/\/auth\/confirm/);
  });

  test('S608-06 a wrong code is refused in the window over the page, which stays, its field empty for the next', async ({
    page,
  }) => {
    const { address } = await withApp('code-wrong');
    const win = await passwordInWindow(page, address);

    await verify(win, '000000');

    await expect(win.getByRole('alert')).toContainText('That code didn’t work');
    await expect(page).toHaveURL(/\/login\/two-factor$/);
    await expect(codeField(win)).toHaveValue('');
    await expect(dialog(page)).toHaveCount(1);
  });

  test('S608-07 a code with letters or too few digits is refused at its field, and nothing is sent', async ({
    page,
  }) => {
    const { address } = await withApp('code-shape');
    const win = await passwordInWindow(page, address);
    let asked = 0;
    page.on('request', (request) => {
      if (request.url().includes('/auth/v1/factors/')) asked += 1;
    });

    await verify(win, '12ab5');
    await expect(win.getByText('The code has only numbers')).toBeVisible();
    await verify(win, '123');
    await expect(win.getByText('The code has 6 digits')).toBeVisible();

    await expect(codeField(win)).toHaveAttribute('aria-invalid', 'true');
    expect(asked).toBe(0);
  });

  test('S608-08 a confirmation link that was tampered with confirms nothing: its dialog says so, and the account still waits', async ({
    page,
  }) => {
    const { address, link } = await signUpLink(page, 'confirm-tampered');
    const tampered = link.replace(
      /token_hash=([^&]+)/,
      (_match, hash: string) => `token_hash=${hash.slice(0, -4)}${hash.endsWith('0000') ? '1111' : '0000'}`,
    );
    await page.goto(tampered);

    const win = overPainting(page);
    await win.getByRole('button', { name: 'Confirm and continue' }).click();
    await expect(win.getByRole('alert')).toContainText('That link is invalid, already used or expired.');
    await expect(win.getByRole('button', { name: 'Confirm and continue' })).toBeDisabled();

    // Nothing changed: the password doesn't sign in an account that isn't confirmed.
    await signIn(page, address, PASSWORD);
    await expect(page.getByRole('main').getByRole('alert')).toContainText('Confirm your email address first.');
  });

  test('S608-09 when Supabase can’t be reached, the code window says so and stays; once it is back, a code signs in', async ({
    page,
  }) => {
    const { address, secret } = await withApp('code-offline');
    const win = await passwordInWindow(page, address);
    await page.route('**/auth/v1/factors/**', (route) => route.abort());

    await verify(win, await freshCode(secret));
    await expect(win.getByRole('alert')).toHaveText(UNREACHABLE);
    await expect(page).toHaveURL(/\/login\/two-factor$/);

    await page.unroute('**/auth/v1/factors/**');
    await verify(win, await freshCode(secret));
    await expect(page).toHaveURL(OWN_PAGES, { timeout: 45_000 });
  });

  test('S608-10 too many attempts are told to wait, in the code window', async ({ page }) => {
    const { address, secret } = await withApp('code-limited');
    const win = await passwordInWindow(page, address);
    await page.route('**/auth/v1/factors/**', (route) =>
      route.fulfill({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify({ code: 429, error_code: 'over_request_rate_limit', msg: 'Request rate limit reached' }),
      }),
    );

    await verify(win, await freshCode(secret));

    await expect(win.getByRole('alert')).toHaveText('Too many attempts. Wait a minute and try again.');
    await expect(page).toHaveURL(/\/login\/two-factor$/);
  });

  test('S608-11 opened directly, the code page over the painting tells the same failure and keeps its place', async ({
    page,
  }) => {
    const { address, secret } = await withApp('code-painting-offline');
    await signIn(page, address, PASSWORD);
    const win = overPainting(page);
    await expect(win).toHaveAccessibleName(CODE_TITLE);
    await page.route('**/auth/v1/factors/**', (route) => route.abort());

    await verify(win, await freshCode(secret));

    await expect(win.getByRole('alert')).toHaveText(UNREACHABLE);
    await expect(page).toHaveURL(/\/login\/two-factor$/);
    await expect(win).toBeVisible();
  });

  test('S608-12 someone whose sign-in owes no code gets no code window: its address opens their own pages', async ({
    page,
  }) => {
    const address = await account('code-not-owed');
    await signIn(page, address, PASSWORD);
    await expectRoadmap(page);

    await page.goto('/login/two-factor');

    await expect(page).toHaveURL(OWN_PAGES, { timeout: 45_000 });
    await expect(codeField(page)).toHaveCount(0);
    await expect(dialog(page)).toHaveCount(0);
  });

  test('S608-13 the code reaches only Supabase: the window asks no other site, and the code is never in the address', async ({
    page,
    baseURL,
  }) => {
    const hosts = new Set<string>();
    const addresses: string[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      // Requests over the network only: a `data:` or `blob:` address asks no one.
      if (url.protocol.startsWith('http')) hosts.add(url.host);
    });
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) addresses.push(frame.url());
    });
    const { address, secret } = await withApp('code-private');
    const win = await passwordInWindow(page, address);

    const code = await freshCode(secret);
    await verify(win, code);
    await expect(page).toHaveURL(OWN_PAGES, { timeout: 45_000 });

    const site = new URL(baseURL ?? 'http://localhost:3000').host;
    const supabase = new URL(process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321').host;
    expect([...hosts].filter((host) => ![site, supabase, 'challenges.cloudflare.com'].includes(host))).toEqual([]);
    for (const url of addresses) expect(url).not.toContain(code);
  });

  test('S608-14 opening an emailed link uses nothing up: closed and opened again, it still confirms the account', async ({
    page,
  }) => {
    const { link } = await signUpLink(page, 'confirm-reopen');
    await page.goto(link);
    await overPainting(page).getByRole('link', { name: 'Close' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(paintingPage(page)).toHaveCount(0);

    await page.goto(link);
    await overPainting(page).getByRole('button', { name: 'Confirm and continue' }).click();
    await expectRoadmap(page);
  });

  test('S608-15 a next that leaves the site is not followed once the code is given', async ({ page }) => {
    const { address, secret } = await withApp('code-next');
    await signIn(page, address, PASSWORD, '/login?next=https%3A%2F%2Fevil.example%2F');
    await expect(page).toHaveURL(/\/login\/two-factor$/);

    await verify(overPainting(page), await freshCode(secret));

    await expect(page).toHaveURL(/^http:\/\/localhost:3000\/(journey|dashboard)$/, { timeout: 45_000 });
  });

  test('S608-16 a freshly opened code window has an empty field with the focus, and nothing wrong', async ({
    page,
  }) => {
    const { address } = await withApp('code-fresh');
    const win = await passwordInWindow(page, address);

    await expect(codeField(win)).toHaveValue('');
    await expect(codeField(win)).toBeFocused();
    await expect(win.getByRole('alert')).toHaveCount(0);
    await expect(codeField(win)).not.toHaveAttribute('aria-invalid', 'true');
    await expect(win.getByText('Lost your authenticator app?')).toBeVisible();
  });

  test('S608-17 the code page over the painting starts empty too, and the painting behind it holds nothing to reach', async ({
    page,
  }) => {
    const { address } = await withApp('code-painting-fresh');
    await signIn(page, address, PASSWORD);
    const win = overPainting(page);

    await expect(codeField(win)).toHaveValue('');
    await expect(codeField(win)).toBeFocused();
    await expect(win.getByRole('alert')).toHaveCount(0);
    await expect(paintingPage(page).locator('[aria-hidden="true"] :is(a, button, input, [tabindex])')).toHaveCount(0);
  });

  test('S608-18 Escape on the code window returns to the page underneath, and the sign-in is not finished', async ({
    page,
  }) => {
    const { address } = await withApp('code-escape');
    await passwordInWindow(page, address, '/risks');

    await page.keyboard.press('Escape');

    await expect(dialog(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/risks$/);
    // Without the code, the account's pages still ask for it.
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login\/two-factor$/);
  });

  test('S608-19 the Close button of the code page over the painting goes to the home page, and the code is still owed', async ({
    page,
  }) => {
    const { address } = await withApp('code-close');
    await signIn(page, address, PASSWORD);

    await overPainting(page).getByRole('link', { name: 'Close' }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(paintingPage(page)).toHaveCount(0);
    await expect(page.locator('main h1').first()).toBeVisible();
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login\/two-factor$/);
  });

  test('S608-20 Sign out in the code window ends the unfinished sign-in: the account’s pages ask to sign in again', async ({
    page,
  }) => {
    const { address } = await withApp('code-sign-out');
    const win = await passwordInWindow(page, address);

    await win.getByRole('button', { name: 'Sign out' }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(dialog(page)).toHaveCount(0);
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
  });

  test('S608-21 with the keyboard alone: the password’s Enter moves focus to the code, Tab stays inside, Escape closes', async ({
    page,
  }) => {
    const { address } = await withApp('code-keyboard');
    await page.goto('/');
    await headerSignIn(page).focus();
    await page.keyboard.press('Enter');
    const signIn = signInWindow(page);
    await expect(signIn).toBeVisible();
    await signIn.getByRole('textbox', { name: 'Email', exact: true }).fill(address);
    await passwordInput(page).fill(PASSWORD);
    await expect(signIn.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled({ timeout: 30_000 });
    await passwordInput(page).press('Enter');

    const win = codeWindow(page);
    await expect(win).toBeVisible();
    await expect(codeField(win)).toBeFocused();

    // Once round the window: every stop is inside it, and the round ends where it began.
    const stops: string[] = [];
    for (let k = 0; k < 10; k += 1) {
      await page.keyboard.press('Tab');
      const stop = await page.evaluate(() => {
        const element = document.activeElement;
        if (!element?.closest('[role="dialog"]')) return 'OUTSIDE';
        return element.getAttribute('aria-label') || element.textContent.trim() || element.getAttribute('name') || '';
      });
      if (stop !== '') stops.push(stop);
      if (stop === 'code') break;
    }
    expect(stops).not.toContain('OUTSIDE');
    expect(stops).toEqual(['Verify', 'Lost your authenticator app?', 'Sign out', 'Close', 'code']);

    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
  });

  /** axe on the code window over a page, the code page over the painting, and an emailed link's page. */
  async function expectAccessible(page: Page, label: string): Promise<void> {
    const { address } = await withApp(`${label}-code`);
    await passwordInWindow(page, address);
    await expectNoSeriousA11yViolations(page);

    await page.goto('/login/two-factor');
    await expect(overPainting(page)).toHaveAccessibleName(CODE_TITLE);
    await expectNoSeriousA11yViolations(page);

    await page.goto('/auth/confirm?token_hash=abc&type=signup');
    await expect(overPainting(page)).toHaveAccessibleName('Confirm your email address');
    await expectNoSeriousA11yViolations(page);
  }

  test.describe('in light mode', () => {
    test.use({ colorScheme: 'light' });

    test('S608-22 no serious accessibility violation in light mode: the code over a page and over the painting, and a link’s page', async ({
      page,
    }) => {
      test.slow();
      await expectAccessible(page, 'modal-axe-light');
    });
  });

  test.describe('in dark mode', () => {
    test.use({ colorScheme: 'dark' });

    test('S608-23 no serious accessibility violation in dark mode, and the dialog over the painting is the same painting: ink words, the orange button', async ({
      page,
    }) => {
      test.slow();
      await expectAccessible(page, 'modal-axe-dark');

      const win = overPainting(page);
      const button = win.getByRole('button', { name: 'Confirm and continue' });
      // A button under the pointer is in its hover colour: move the pointer off the window first.
      await page.mouse.move(0, 0);
      expect(await style(win.getByRole('heading', { level: 1 }), 'color')).toBe(INK);
      await expect.poll(() => style(button, 'backgroundColor')).toBe('rgb(194, 74, 28)');
      expect(await style(button, 'color')).toBe('rgb(255, 248, 238)');
    });
  });

  test.describe('on a phone', () => {
    test.use({ viewport: PHONE });

    test('S608-24 on a phone, the code window over the page is a sheet that fits, and the dialog over the painting fits too, its sky behind it', async ({
      page,
    }) => {
      const { address } = await withApp('code-phone');
      const win = await passwordInWindow(page, address);
      const box = (await win.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(PHONE.height);
      await expect(codeField(win)).toBeInViewport();
      await expect(win.getByRole('button', { name: 'Verify' })).toBeInViewport();
      expect(await sideways(page)).toBe(0);

      await page.goto('/auth/confirm?token_hash=abc&type=signup');
      const over = overPainting(page);
      const sheet = (await over.boundingBox())!;
      expect(sheet.x).toBeGreaterThanOrEqual(0);
      expect(sheet.x + sheet.width).toBeLessThanOrEqual(PHONE.width);
      await expect(over.getByRole('button', { name: 'Confirm and continue' })).toBeInViewport();
      await expect(over.getByRole('link', { name: 'Close' })).toBeInViewport();
      // The hero's sky fills the screen behind the dialog, as on a computer.
      expect(await style(paintingPage(page).locator('[aria-hidden="true"]').first(), 'backgroundImage')).toContain(
        'linear-gradient',
      );
      expect(await sideways(page)).toBe(0);
    });
  });

  test('S608-25 a reload with the code window open shows the same window over the painting, and the code still signs in', async ({
    page,
  }) => {
    const { address, secret } = await withApp('code-reload');
    await passwordInWindow(page, address);

    await page.reload();

    await expect(page).toHaveURL(/\/login\/two-factor$/);
    const win = overPainting(page);
    await expect(win).toHaveAccessibleName(CODE_TITLE);
    await expect(page.locator('[data-auth-window="dialog"]')).toHaveCount(0);
    await verify(win, await freshCode(secret));
    await expect(page).toHaveURL(OWN_PAGES, { timeout: 45_000 });
  });
});
