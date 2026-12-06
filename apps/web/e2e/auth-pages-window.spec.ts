import type { ElementHandle, Locator, Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { createConfirmedUser } from './support/admin';
import {
  NEW_PASSWORD,
  PASSWORD,
  expectRoadmap,
  passwordInput,
  signIn,
  signOut,
  signUp,
  submit,
  uniqueEmail,
} from './support/flows';
import { confirmLink, emailsTo, waitForEmail } from './support/mailpit';
import { expect, test } from './support/test';
import { totp } from './support/totp';
import { apiEnroll, apiSignIn } from './support/two-factor';

// Forgot password and the other pages around signing in, painted as the sign-in window is (#606, ADR-0059). *Forgot
// password?* in the sign-in window over a page changes that window in place; opened directly, and for every page that
// stood on the old card (the new password, the code, an emailed link, /welcome, /connect, the emails' stop pages), the
// window stands on a page of its own. What each page does is unchanged and keeps its own tests (e2e/auth.spec.ts,
// e2e/two-factor.spec.ts, e2e/welcome.spec.ts, e2e/connect.spec.ts); these scenarios prove the window, and that the
// pages still do it there.
// Scenarios: docs/scenarios/606-auth-pages-window.md.

/** The painting's ink, as the browser reports it. */
const INK = 'rgb(16, 48, 42)';

/** A phone held upright. */
const PHONE = { width: 390, height: 844 };

const RESET_SUBJECT = 'Reset your Xomoni password';
const WRONG = 'That email and password don’t match an account.';

/** The pages that are the window on a page of its own, each with its title and the small line over it. */
const PAGES = [
  ['/forgot-password', 'Reset your password', 'Lost the key?'],
  ['/auth/confirm?token_hash=abc&type=signup', 'Confirm your email address', 'Almost there'],
  ['/welcome', 'Welcome to Xomoni', 'Thanks for installing'],
  ['/connect', 'Connect this browser', 'One click'],
  ['/weekly-email/stop', 'Weekly email', 'Your emails'],
  ['/health-alert/stop', 'Alerts when X warns your account', 'Your emails'],
] as const;

/** The window over a page: the dialog, whatever it holds. */
const dialog = (page: Page) => page.getByRole('dialog');
const signInWindow = (page: Page) => page.getByRole('dialog', { name: 'Sign in to Xomoni' });
const forgotWindow = (page: Page) => page.getByRole('dialog', { name: 'Reset your password' });
/** The window on a page of its own. */
const pageWindow = (page: Page) => page.locator('[data-auth-window="page"]');
const email = (scope: Page | Locator) => scope.getByRole('textbox', { name: 'Email', exact: true });
const send = (scope: Page | Locator) => scope.getByRole('button', { name: 'Send reset link' });
/** The header's *Sign in*. */
const headerSignIn = (page: Page) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Sign in', exact: true });
/** A part of the door painted in the window. */
const part = (scope: Page | Locator, name: string) =>
  scope.locator(`[data-door-vignette] [data-part="${name}"]`).first();
/** The form's message on a page of its own (Next.js also renders a route announcer with role="alert"). */
const pageAlert = (page: Page) => page.getByRole('main').getByRole('alert');

/** A computed style of an element. */
const style = (locator: Locator, property: 'color' | 'backgroundColor') =>
  locator.evaluate((element, name) => getComputedStyle(element)[name], property);

/** How far the page scrolls sideways: none when it fits the screen (see e2e/sign-in-window.spec.ts). */
const sideways = (page: Page) =>
  page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));

/**
 * Gives the page, from the start, the room a desktop browser's scrollbar takes. While a window is open, Fluent keeps
 * that room (`scrollbar-gutter: stable`), so the page doesn't widen as its scrollbar goes. Headless Chromium hides its
 * scrollbars yet keeps the room, so there, and in no browser a person uses, the page would narrow as a window opens,
 * reflow under it, and be put back only by scroll anchoring, now and then a line off (#606: 22 px on Linux).
 */
async function keepScrollbarRoom(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.documentElement.style.scrollbarGutter = 'stable';
  });
}

/** An element of the page, held while a window is open over it. */
type Mark = ElementHandle<HTMLElement | SVGElement>;

/**
 * Where an element of the page is on the screen, from the top: what a person sees of how far the page is scrolled.
 * Read through a handle taken while the page was in view: with a window open, the page is hidden from assistive
 * technology, and a locator by role no longer finds anything in it.
 */
const topOnScreen = (mark: Mark) => mark.evaluate((element) => element.getBoundingClientRect().top);

/**
 * Whether the page is where it was: `mark`, a part of it, is at `before` on the screen. Not the page's own scroll
 * offset, which reads some pixels less while a window stops the page scrolling though nothing on the screen moves.
 */
async function expectInPlace(mark: Mark, before: number): Promise<void> {
  expect(Math.abs((await topOnScreen(mark)) - before)).toBeLessThanOrEqual(2);
}

/** Opens the sign-in window over `path` by the header's *Sign in*. */
async function openSignIn(page: Page, path = '/'): Promise<Locator> {
  await page.goto(path);
  await headerSignIn(page).click();
  await expect(signInWindow(page)).toBeVisible();
  return signInWindow(page);
}

/** Opens the *Forgot password?* window over the home page: the sign-in window, then its *Forgot password?*. */
async function openForgot(page: Page): Promise<Locator> {
  const win = await openSignIn(page);
  await win.getByRole('link', { name: 'Forgot password?' }).click();
  await expect(forgotWindow(page)).toBeVisible();
  return forgotWindow(page);
}

/** Types `address` in the window and presses *Send reset link* once the security check lets it. */
async function sendTo(page: Page, address: string): Promise<void> {
  await email(forgotWindow(page)).fill(address);
  await submit(page, 'Send reset link');
}

/** A new confirmed account's email. */
async function account(label: string): Promise<string> {
  const address = uniqueEmail(label);
  await createConfirmedUser(address, PASSWORD);
  return address;
}

/** Asks for a reset link from the window over the home page and opens the emailed link: the confirm window. */
async function openResetLink(page: Page, address: string): Promise<string> {
  await openForgot(page);
  await sendTo(page, address);
  await expect(forgotWindow(page).getByText('Check your inbox')).toBeVisible();
  const link = confirmLink((await waitForEmail(address, RESET_SUBJECT)).html);
  await page.goto(link);
  return link;
}

test.describe('the pages around signing in, in the sign-in window (#606)', { tag: '@task-606' }, () => {
  test('S606-01 Forgot password? changes the sign-in window in place: the door, the title, one email field, the page still behind', async ({
    page,
  }) => {
    const win = await openForgot(page);

    await expect(page).toHaveURL(/\/forgot-password$/);
    await expect(dialog(page)).toHaveCount(1);
    await expect(page.locator('[data-auth-window="dialog"]')).toHaveCount(1);
    await expect(win.getByText('Lost the key?')).toBeVisible();
    await expect(win.getByRole('heading', { level: 2, name: 'Reset your password' })).toBeVisible();
    await expect(part(win, 'door')).toBeVisible();
    await expect(part(win, 'door-light')).toBeVisible();
    await expect(email(win)).toBeVisible();
    await expect(win.getByRole('button', { name: /Google/ })).toHaveCount(0);
    await expect(passwordInput(page)).toHaveCount(0);
    // The home page is still there, under the window.
    await expect(page.locator('main h1').first()).toBeAttached();
    expect(await sideways(page)).toBe(0);
  });

  test('S606-02 a reset link asked for from the window is sent: the window says to check the inbox, and the email arrives', async ({
    page,
  }) => {
    const address = await account('pages-send');
    const win = await openForgot(page);
    await sendTo(page, address);

    await expect(win.getByRole('status')).toContainText('Check your inbox');
    await expect(win.getByText(`If ${address} has a Xomoni account`)).toBeVisible();
    await expect(page).toHaveURL(/\/forgot-password$/);
    await expect(win.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
    const message = await waitForEmail(address, RESET_SUBJECT);
    expect(confirmLink(message.html)).toContain('type=recovery');
  });

  test('S606-03 the emailed link opens the window twice more, to continue and to choose a new password, which then signs in', async ({
    page,
  }) => {
    const address = await account('pages-reset');
    await openResetLink(page, address);

    // The link's own page: the window, worded for a reset. Opening it used nothing up.
    const confirm = pageWindow(page);
    await expect(confirm.getByText('A new key')).toBeVisible();
    await expect(confirm.getByRole('heading', { level: 1, name: 'Reset your password' })).toBeVisible();
    await expect(part(confirm, 'door')).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    await confirm.getByRole('button', { name: 'Continue' }).click();

    await expect(page).toHaveURL(/\/reset-password$/);
    const reset = pageWindow(page);
    await expect(reset.getByRole('heading', { level: 1, name: 'Choose a new password' })).toBeVisible();
    await expect(part(reset, 'door')).toBeVisible();
    await passwordInput(page, 'New password').fill(NEW_PASSWORD);
    await reset.getByRole('button', { name: 'Save new password' }).click();
    await expect(page).toHaveURL(/\/account\?password=updated$/);
    await expect(page.getByText('Your new password is saved.')).toBeVisible();

    // Read back by signing in: the old password opens nothing, the new one opens the account.
    await signOut(page);
    await signIn(page, address, PASSWORD);
    await expect(pageAlert(page)).toHaveText(WRONG);
    await signIn(page, address, NEW_PASSWORD);
    await expectRoadmap(page);
  });

  test('S606-04 opened directly, /forgot-password is the same window on a page of its own, and its way back is the sign-in page', async ({
    page,
  }) => {
    await page.goto('/forgot-password');
    const win = pageWindow(page);

    await expect(dialog(page)).toHaveCount(0);
    await expect(page.locator('main[data-auth-page]')).toBeVisible();
    await expect(win.getByRole('heading', { level: 1, name: 'Reset your password' })).toBeVisible();
    await expect(win.getByText('Lost the key?')).toBeVisible();
    await expect(part(win, 'door')).toBeVisible();
    await expect(part(win, 'stairs')).toBeVisible();
    await expect(send(win)).toBeEnabled({ timeout: 30_000 });
    expect(await sideways(page)).toBe(0);

    await win.getByRole('link', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in to Xomoni' })).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);

    // And from the sign-in page, Forgot password? is a page again: no window over a window.
    await page.getByRole('link', { name: 'Forgot password?' }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Reset your password' })).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
  });

  test('S606-05 Remembered it? changes the window back to the sign-in, and one step Back closes whichever is open', async ({
    page,
  }) => {
    const win = await openForgot(page);
    await win.getByRole('link', { name: 'Sign in', exact: true }).click();

    await expect(signInWindow(page)).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
    await expect(dialog(page)).toHaveCount(1);
    await expect(page.locator('[data-auth-window="dialog"]')).toHaveCount(1);
    await expect(part(signInWindow(page), 'door-light')).toBeVisible();

    await signInWindow(page).getByRole('link', { name: 'Forgot password?' }).click();
    await expect(forgotWindow(page)).toBeVisible();
    // Each change took the last window's place in the history: the page is one step back.
    await page.goBack();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
    await expect(headerSignIn(page)).toBeVisible();
  });

  test('S606-06 the link that confirms a new account opens the window, and one click there opens the account', async ({
    page,
  }) => {
    const address = uniqueEmail('pages-confirm');
    await signUp(page, address);
    const link = confirmLink((await waitForEmail(address, 'Confirm your Xomoni account')).html);
    await page.goto(link);

    const win = pageWindow(page);
    await expect(win.getByText('Almost there')).toBeVisible();
    await expect(win.getByRole('heading', { level: 1, name: 'Confirm your email address' })).toBeVisible();
    await expect(win.getByText('One more click and your Xomoni account is ready.')).toBeVisible();
    await expect(part(win, 'door')).toBeVisible();
    await win.getByRole('button', { name: 'Confirm and continue' }).click();
    await expectRoadmap(page);
  });

  test('S606-07 an account with an authenticator app, signing in from the window: the code page is the window on a page of its own', async ({
    page,
  }) => {
    const address = await account('pages-code');
    const { secret } = await apiEnroll(await apiSignIn(address, PASSWORD));
    const win = await openSignIn(page);
    await email(win).fill(address);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Sign in');

    await expect(page).toHaveURL(/\/login\/two-factor$/);
    await expect(dialog(page)).toHaveCount(0);
    const code = pageWindow(page);
    await expect(code.getByText('One more step')).toBeVisible();
    await expect(code.getByRole('heading', { level: 1, name: 'Two-step verification' })).toBeVisible();
    await expect(part(code, 'door')).toBeVisible();
    await expect(code.getByText(`Signing in as ${address}.`)).toBeVisible();

    await code.getByLabel('6-digit code').fill(totp(secret));
    await code.getByRole('button', { name: 'Verify' }).click();
    await expect(page).toHaveURL(/\/(brand|dashboard)$/, { timeout: 45_000 });
  });

  test('S606-08 /welcome, /connect and the two emails’ stop pages are each the window on a page of its own', async ({
    page,
  }) => {
    for (const [path, title, eyebrow] of PAGES.slice(2)) {
      await page.goto(path);
      const win = pageWindow(page);
      await expect(win.getByRole('heading', { level: 1, name: title }), path).toBeVisible();
      await expect(win.getByText(eyebrow, { exact: true }), path).toBeVisible();
      await expect(part(win, 'door'), path).toBeVisible();
      await expect(page.locator('main[data-auth-page]'), path).toBeVisible();
      await expect(page.getByRole('main').getByRole('link', { name: 'Xomoni', exact: true }), path).toHaveAttribute(
        'href',
        '/',
      );
      await expect(dialog(page), path).toHaveCount(0);
      expect(await sideways(page), path).toBe(0);
    }
  });

  test('S606-09 an address that is no email is refused in the window, and nothing is sent', async ({ page }) => {
    const win = await openForgot(page);
    await sendTo(page, 'not an email');

    await expect(win.getByText('Enter a valid email address')).toBeVisible();
    await expect(email(win)).toHaveAttribute('aria-invalid', 'true');
    await expect(win.getByText('Check your inbox')).toHaveCount(0);
    await expect(page).toHaveURL(/\/forgot-password$/);
  });

  test('S606-10 a new password too short is refused in the window, and the old one still signs in', async ({
    page,
  }) => {
    const address = await account('pages-short');
    await openResetLink(page, address);
    await pageWindow(page).getByRole('button', { name: 'Continue' }).click();
    await expect(page).toHaveURL(/\/reset-password$/);

    await passwordInput(page, 'New password').fill('short');
    await page.getByRole('button', { name: 'Save new password' }).click();
    await expect(pageWindow(page).getByText('Password needs: at least 10 characters')).toBeVisible();
    await expect(page).toHaveURL(/\/reset-password$/);

    // Nothing was saved: the account still opens with the password it had.
    await signOut(page);
    await signIn(page, address, 'short');
    await expect(pageAlert(page)).toHaveText(WRONG);
    await signIn(page, address, PASSWORD);
    await expectRoadmap(page);
  });

  test('S606-11 a link that was tampered with is refused in its window, and a kind it does not know is worded as a confirmation', async ({
    page,
  }) => {
    await page.goto('/auth/confirm?token_hash=abc&type=recovery');
    const win = pageWindow(page);
    await expect(win.getByRole('heading', { level: 1, name: 'Reset your password' })).toBeVisible();
    await win.getByRole('button', { name: 'Continue' }).click();
    await expect(win.getByRole('alert')).toContainText('That link is invalid, already used or expired.');
    await expect(win.getByRole('button', { name: 'Continue' })).toBeDisabled();
    await expect(page).toHaveURL(/\/auth\/confirm\?/);

    await page.goto('/auth/confirm?token_hash=abc&type=__proto__');
    await expect(pageWindow(page).getByRole('heading', { level: 1, name: 'Confirm your email address' })).toBeVisible();
    await expect(pageWindow(page).getByRole('button', { name: 'Confirm and continue' })).toBeVisible();
  });

  test('S606-12 a stop link that isn’t complete says so in its window, and offers nothing to stop', async ({
    page,
  }) => {
    for (const [path, where] of [
      ['/weekly-email/stop', 'Open Reports'],
      ['/health-alert/stop', 'Open Settings'],
    ] as const) {
      await page.goto(path);
      const win = pageWindow(page);
      await expect(win.getByText(/^This link isn’t complete\./), path).toBeVisible();
      await expect(win.getByRole('link', { name: where }), path).toBeVisible();
      await expect(win.getByRole('button'), path).toHaveCount(0);
    }
  });

  test('S606-13 when Supabase can’t be reached, the link’s window says so; after a reload the link, not used up, still works', async ({
    page,
  }) => {
    const address = uniqueEmail('pages-offline');
    await signUp(page, address);
    const link = confirmLink((await waitForEmail(address, 'Confirm your Xomoni account')).html);
    await page.goto(link);
    const win = pageWindow(page);
    await page.route('**/auth/v1/verify**', (route) => route.abort());
    await win.getByRole('button', { name: 'Confirm and continue' }).click();
    await expect(win.getByRole('alert')).toHaveText('Something went wrong on our side. Try again in a moment.');
    await expect(page).toHaveURL(/\/auth\/confirm\?/);

    await page.unroute('**/auth/v1/verify**');
    await page.reload();
    await pageWindow(page).getByRole('button', { name: 'Confirm and continue' }).click();
    await expectRoadmap(page);
  });

  test('S606-14 too many requests are told to wait, in the window', async ({ page }) => {
    const win = await openForgot(page);
    await page.route('**/auth/v1/recover**', (route) =>
      route.fulfill({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify({ code: 429, error_code: 'over_email_send_rate_limit', msg: 'Email rate limit exceeded' }),
      }),
    );
    await sendTo(page, uniqueEmail('pages-limited'));
    await expect(win.getByRole('alert')).toHaveText('Too many attempts. Wait a minute and try again.');
    await expect(win.getByText('Check your inbox')).toHaveCount(0);
  });

  test('S606-15 when the security check can’t load, the window says so and sends nothing; try again loads the page afresh', async ({
    page,
  }) => {
    await page.route('https://challenges.cloudflare.com/**', (route) => route.abort());
    const win = await openForgot(page);
    await expect(win.getByText('The security check didn’t finish.')).toBeVisible({ timeout: 30_000 });
    await expect(send(win)).toBeDisabled();

    // Cloudflare's script never loaded, so only a fresh load fetches it: the same address, now the page of its own.
    await page.unroute('https://challenges.cloudflare.com/**');
    await win.getByRole('button', { name: 'try again' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Reset your password' })).toBeVisible();
    await expect(page).toHaveURL(/\/forgot-password$/);
    await expect(send(page.getByRole('main'))).toBeEnabled({ timeout: 30_000 });
  });

  test('S606-30 a request that can’t reach Supabase is answered as any other is: check your inbox, with no email', async ({
    page,
  }) => {
    const address = await account('pages-unreached');
    const win = await openForgot(page);
    await page.route('**/auth/v1/recover**', (route) => route.abort());
    await sendTo(page, address);

    // Only wrong input, the security check and too many requests are shown: a failure says no more than an account does.
    await expect(win.getByRole('status')).toContainText('Check your inbox');
    await expect(win.getByRole('alert')).toHaveCount(0);
    await page.waitForTimeout(1500);
    expect(await emailsTo(address, RESET_SUBJECT)).toHaveLength(0);
  });

  test('S606-16 an address no account has gets the same answer in the window, and no email', async ({ page }) => {
    const nobody = uniqueEmail('pages-nobody');
    const win = await openForgot(page);
    await sendTo(page, nobody);

    await expect(win.getByRole('status')).toContainText('Check your inbox');
    await expect(win.getByText(`If ${nobody} has a Xomoni account`)).toBeVisible();
    await page.waitForTimeout(2000);
    expect(await emailsTo(nobody, RESET_SUBJECT)).toHaveLength(0);
  });

  test('S606-17 someone signed in gets no forgot-password window: its address opens their own pages', async ({
    page,
  }) => {
    const address = await account('pages-known');
    const win = await openSignIn(page);
    await email(win).fill(address);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Sign in');
    await expect(page).toHaveURL(/\/(brand|dashboard)$/);

    await page.goto('/forgot-password');
    await expect(page).toHaveURL(/\/(brand|dashboard)$/, { timeout: 45_000 });
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Reset your password' })).toHaveCount(0);
  });

  test('S606-18 the window asks only xomoni.com, Supabase and Cloudflare, and the email never reaches the address', async ({
    page,
    baseURL,
  }) => {
    const hosts = new Set<string>();
    page.on('request', (request) => {
      const url = new URL(request.url());
      // Requests over the network only: a `data:` or `blob:` address asks no one.
      if (url.protocol.startsWith('http')) hosts.add(url.host);
    });
    const address = uniqueEmail('pages-private');
    const win = await openForgot(page);
    await sendTo(page, address);
    await expect(win.getByText('Check your inbox')).toBeVisible();

    const site = new URL(baseURL ?? 'http://localhost:3000').host;
    const supabase = new URL(process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321').host;
    expect([...hosts].filter((host) => ![site, supabase, 'challenges.cloudflare.com'].includes(host))).toEqual([]);
    expect(decodeURIComponent(page.url())).not.toContain(address);
    expect(new URL(page.url()).search).toBe('');
  });

  test('S606-19 signed out, the new-password page and the code page lead to the sign-in, on a page of its own', async ({
    page,
  }) => {
    await page.goto('/reset-password');
    await expect(page).toHaveURL(/\/login\?next=%2Freset-password$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in to Xomoni' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Choose a new password' })).toHaveCount(0);
    await expect(dialog(page)).toHaveCount(0);

    await page.goto('/login/two-factor');
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in to Xomoni' })).toBeVisible();
    await expect(page.getByLabel('6-digit code')).toHaveCount(0);
  });

  test('S606-20 a freshly opened forgot-password window is empty: nothing typed in the sign-in is carried over, nothing is wrong', async ({
    page,
  }) => {
    const signInWin = await openSignIn(page);
    await email(signInWin).fill('half@typed.example');
    await passwordInput(page).fill('half typed 1');
    await signInWin.getByRole('link', { name: 'Forgot password?' }).click();
    const win = forgotWindow(page);
    await expect(win).toBeVisible();

    await expect(email(win)).toHaveValue('');
    await expect(win.getByRole('alert')).toHaveCount(0);
    await expect(win.getByRole('status')).toHaveCount(0);
    await expect(email(win)).not.toHaveAttribute('aria-invalid', 'true');
    await expect(send(win)).toBeEnabled({ timeout: 30_000 });
  });

  test.describe('with JavaScript off', () => {
    test.use({ javaScriptEnabled: false });

    test('S606-21 with JavaScript off, /forgot-password is still the window on its page, with a plain link back to the sign-in', async ({
      page,
    }) => {
      await page.goto('/forgot-password');
      const win = pageWindow(page);
      await expect(win.getByRole('heading', { level: 1, name: 'Reset your password' })).toBeVisible();
      await expect(part(win, 'door')).toBeVisible();
      await expect(email(win)).toBeVisible();
      await expect(win.getByRole('link', { name: 'Sign in', exact: true })).toHaveAttribute('href', '/login');
    });
  });

  test('S606-22 Escape closes the forgot-password window: the page is where it was, focus is back on Sign in, nothing typed is kept', async ({
    page,
  }) => {
    await page.goto('/');
    await keepScrollbarRoom(page);
    const closing = page.locator('main').getByRole('link', { name: 'Sign in', exact: true }).last();
    await closing.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(500);
    const mark = await closing.elementHandle();
    const place = await topOnScreen(mark);
    await closing.click();
    await signInWindow(page).getByRole('link', { name: 'Forgot password?' }).click();
    const win = forgotWindow(page);
    await expect(win).toBeVisible();
    await expectInPlace(mark, place);
    await email(win).fill('half@typed.example');

    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
    await expectInPlace(mark, place);
    // The link pressed in the sign-in window went with it: focus returns to what opened the first window.
    await expect(closing).toBeFocused();

    await closing.click();
    await expect(email(signInWindow(page))).toHaveValue('');
    await signInWindow(page).getByRole('link', { name: 'Forgot password?' }).click();
    await expect(email(forgotWindow(page))).toHaveValue('');
  });

  test('S606-23 the Close button and a click beside the window each close it, and an address only typed is sent nothing', async ({
    page,
  }) => {
    const address = await account('pages-closed');
    const win = await openForgot(page);
    await email(win).fill(address);
    await win.getByRole('button', { name: 'Close' }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);

    await headerSignIn(page).click();
    await signInWindow(page).getByRole('link', { name: 'Forgot password?' }).click();
    await expect(forgotWindow(page)).toBeVisible();
    await page.mouse.click(8, 300);
    await expect(dialog(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);

    await page.waitForTimeout(1500);
    expect(await emailsTo(address, RESET_SUBJECT)).toHaveLength(0);
  });

  /** axe on the window over the home page, empty and after sending, then on each page of its own, then on a phone. */
  async function expectAccessible(page: Page, label: string): Promise<void> {
    const win = await openForgot(page);
    await expect(send(win)).toBeEnabled({ timeout: 30_000 });
    await expectNoSeriousA11yViolations(page);

    await sendTo(page, uniqueEmail(label));
    await expect(win.getByText('Check your inbox')).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    for (const [path, title] of PAGES) {
      await page.goto(path);
      await expect(pageWindow(page).getByRole('heading', { level: 1, name: title }), path).toBeVisible();
      await expectNoSeriousA11yViolations(page);
    }

    await page.setViewportSize(PHONE);
    await page.goto('/forgot-password');
    await expect(send(pageWindow(page))).toBeEnabled({ timeout: 30_000 });
    await expectNoSeriousA11yViolations(page);
  }

  test.describe('in light mode', () => {
    test.use({ colorScheme: 'light' });

    test('S606-24 no serious accessibility violation in light mode: the window, the inbox notice, every page of its own, a phone', async ({
      page,
    }) => {
      test.slow();
      await expectAccessible(page, 'pages-axe-light');
    });
  });

  test.describe('in dark mode', () => {
    test.use({ colorScheme: 'dark' });

    test('S606-25 no serious accessibility violation in dark mode, and every page is the same painting: ink words, the orange button', async ({
      page,
    }) => {
      test.slow();
      await expectAccessible(page, 'pages-axe-dark');

      const win = pageWindow(page);
      const button = send(win);
      // A button under the pointer is in its hover colour: move the pointer off the window first.
      await page.mouse.move(0, 0);
      expect(await style(win.getByRole('heading', { level: 1 }), 'color')).toBe(INK);
      expect(await style(win.getByText('Email', { exact: true }), 'color')).toBe(INK);
      expect(await style(email(win), 'color')).toBe(INK);
      await expect.poll(() => style(button, 'backgroundColor')).toBe('rgb(194, 74, 28)');
      expect(await style(button, 'color')).toBe('rgb(255, 248, 238)');
    });
  });

  test('S606-26 with the keyboard alone: Forgot password? moves focus into its window, Tab stays inside, Escape hands it back to Sign in', async ({
    page,
  }) => {
    await page.goto('/');
    await headerSignIn(page).focus();
    await page.keyboard.press('Enter');
    await expect(signInWindow(page)).toBeVisible();
    const forgot = signInWindow(page).getByRole('link', { name: 'Forgot password?' });
    for (let k = 0; k < 8 && !(await forgot.evaluate((link) => link === document.activeElement)); k += 1)
      await page.keyboard.press('Tab');
    await expect(forgot).toBeFocused();
    await page.keyboard.press('Enter');

    const win = forgotWindow(page);
    await expect(win).toBeVisible();
    await expect(email(win)).toBeFocused();
    await expect(send(win)).toBeEnabled({ timeout: 30_000 });

    // Once round the window: every stop is inside it, and the round ends where it began.
    const stops: string[] = [];
    for (let k = 0; k < 8; k += 1) {
      await page.keyboard.press('Tab');
      const stop = await page.evaluate(() => {
        const element = document.activeElement;
        if (!element?.closest('[role="dialog"]')) return 'OUTSIDE';
        return element.getAttribute('aria-label') || element.textContent.trim() || element.getAttribute('name') || '';
      });
      // Cloudflare's own frame, when its check shows one, is a stop too.
      if (stop !== '') stops.push(stop);
      if (stop === 'email') break;
    }
    expect(stops).not.toContain('OUTSIDE');
    expect(stops).toEqual(['Send reset link', 'Sign in', 'Close', 'email']);

    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await expect(headerSignIn(page)).toBeFocused();
  });

  test.describe('on a phone', () => {
    test.use({ viewport: PHONE });

    test('S606-27 on a phone the forgot-password window is a sheet that fits the screen, and every page of its own fits too', async ({
      page,
    }) => {
      const win = await openForgot(page);
      const box = (await win.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(PHONE.height);
      await expect(part(win, 'door')).toBeInViewport();
      await expect(win.getByRole('heading', { level: 2, name: 'Reset your password' })).toBeInViewport();
      await expect(email(win)).toBeInViewport();
      await expect(send(win)).toBeInViewport();
      expect(await sideways(page)).toBe(0);

      for (const [path, title] of PAGES) {
        await page.goto(path);
        const own = pageWindow(page);
        await expect(own.getByRole('heading', { level: 1, name: title }), path).toBeVisible();
        const frame = (await own.boundingBox())!;
        expect(frame.x, path).toBeGreaterThanOrEqual(0);
        expect(frame.x + frame.width, path).toBeLessThanOrEqual(PHONE.width);
        await expect(part(own, 'door'), path).toBeVisible();
        expect(await sideways(page), path).toBe(0);
      }
    });
  });

  test.describe('on a phone, by touch', () => {
    test.use({ viewport: PHONE, hasTouch: true, isMobile: true });

    test('S606-28 on a phone, by touch: a tap on Forgot password? changes the sheet, and the link is sent from it', async ({
      page,
    }) => {
      const address = await account('pages-phone');
      await page.goto('/');
      await headerSignIn(page).tap();
      await expect(signInWindow(page)).toBeVisible();
      await signInWindow(page).getByRole('link', { name: 'Forgot password?' }).tap();
      const win = forgotWindow(page);
      await expect(win).toBeVisible();
      await expect(page.locator('[data-auth-window="dialog"]')).toHaveCount(1);
      await expect(part(win, 'door-light')).toBeInViewport();
      expect(await sideways(page)).toBe(0);

      await email(win).fill(address);
      await expect(send(win)).toBeEnabled({ timeout: 30_000 });
      await send(win).scrollIntoViewIfNeeded();
      await send(win).tap();
      await expect(win.getByText('Check your inbox')).toBeVisible();
      expect(await sideways(page)).toBe(0);
      await waitForEmail(address, RESET_SUBJECT);

      await win.getByRole('button', { name: 'Close' }).tap();
      await expect(dialog(page)).toHaveCount(0);
      await expect(page).toHaveURL(/\/$/);
    });
  });

  test('S606-29 a reload with the forgot-password window open shows the same on a page of its own, and it still sends', async ({
    page,
  }) => {
    const address = await account('pages-reload');
    const win = await openForgot(page);
    await email(win).fill(address);
    await page.reload();

    await expect(page).toHaveURL(/\/forgot-password$/);
    await expect(dialog(page)).toHaveCount(0);
    const own = pageWindow(page);
    await expect(own.getByRole('heading', { level: 1, name: 'Reset your password' })).toBeVisible();
    await expect(email(own)).toHaveValue('');

    await email(own).fill(address);
    await submit(page, 'Send reset link');
    await expect(own.getByText('Check your inbox')).toBeVisible();
    await waitForEmail(address, RESET_SUBJECT);
  });
});
