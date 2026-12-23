import type { ElementHandle, Locator, Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { createConfirmedUser } from './support/admin';
import {
  expectRoadmap,
  followEmailLink,
  headerSignInFrom,
  PASSWORD,
  passwordInput,
  submit,
  uniqueEmail,
} from './support/flows';
import { expect, test } from './support/test';

// The sign-in window (#605, ADR-0059): *Sign in* and the way to an account, on any page, open a window over that page,
// a small piece of the home page's painting with Google first; `/login` and `/signup` opened directly are the same
// window on a page of its own. What signing in and signing up do is unchanged (e2e/auth.spec.ts); these scenarios
// prove the window, and that they still do it there.
// Scenarios: docs/scenarios/605-sign-in-window.md.

/** The painting's ink, as the browser reports it. */
const INK = 'rgb(16, 48, 42)';

/** A phone held upright. */
const PHONE = { width: 390, height: 844 };

const WRONG = 'That email and password don’t match an account.';

/** The window over a page: the dialog, whatever it holds. */
const dialog = (page: Page) => page.getByRole('dialog');
const signInWindow = (page: Page) => page.getByRole('dialog', { name: 'Sign in to Xomoni' });
const signUpWindow = (page: Page) => page.getByRole('dialog', { name: 'Create your Xomoni account' });
/** The home page's own title, behind the window: one of the hero's four questions. */
const homeTitle = (page: Page) => page.locator('main h1').first();
const email = (scope: Page | Locator) => scope.getByRole('textbox', { name: 'Email', exact: true });
const google = (scope: Page | Locator) => scope.getByRole('button', { name: /^(Continue|Sign up) with Google$/ });
const signInButton = (scope: Page | Locator) => scope.getByRole('button', { name: 'Sign in', exact: true });
/** The header's *Sign in*. */
const headerSignIn = (page: Page) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Sign in', exact: true });
/** A part of the door painted in the window. */
const part = (scope: Page | Locator, name: string) =>
  scope.locator(`[data-door-vignette] [data-part="${name}"]`).first();

/** A computed style of an element. */
const style = (locator: Locator, property: 'color' | 'backgroundColor') =>
  locator.evaluate((element, name) => getComputedStyle(element)[name], property);

/**
 * How far the page scrolls sideways: none when it fits the screen. While the window is open the page's own scrollbar is
 * gone and its room kept, so where scrollbars take room (Windows, Linux) the page is narrower than the screen and this
 * is below zero.
 */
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

/** Opens the sign-in window over `path` by the header's *Sign in*, and waits for the security check. */
async function openSignIn(page: Page, path = '/'): Promise<Locator> {
  await page.goto(path);
  await headerSignInFrom(page);
  await expect(signInWindow(page)).toBeVisible();
  return signInWindow(page);
}

/** Opens the sign-up window over the home page: the sign-in window, then its way to an account. */
async function openSignUp(page: Page): Promise<Locator> {
  const win = await openSignIn(page);
  await win.getByRole('link', { name: 'Create an account' }).click();
  await expect(signUpWindow(page)).toBeVisible();
  return signUpWindow(page);
}

/** Fills the sign-in window and presses *Sign in* once the security check lets it. */
async function signInThere(page: Page, address: string, password: string): Promise<void> {
  const win = signInWindow(page);
  await email(win).fill(address);
  await passwordInput(page).fill(password);
  await submit(page, 'Sign in');
}

/** A new confirmed account's email. */
async function account(label: string): Promise<string> {
  const address = uniqueEmail(label);
  await createConfirmedUser(address, PASSWORD);
  return address;
}

test.describe('the sign-in window (#605)', { tag: '@task-605' }, () => {
  test('S605-01 Sign in opens a window over the home page: the door, the title, Google first, the page still behind', async ({
    page,
  }) => {
    const win = await openSignIn(page);
    await expect(page).toHaveURL(/\/login$/);
    await expect(win).toHaveAttribute('aria-modal', 'true');
    await expect(win.getByText('Welcome back')).toBeVisible();
    for (const name of ['door', 'door-light', 'stairs']) await expect(part(win, name)).toBeInViewport();

    // Google, then "or", then email and password.
    const top = async (locator: Locator) => (await locator.boundingBox())!.y;
    expect(await top(google(win))).toBeLessThan(await top(win.getByRole('separator')));
    expect(await top(win.getByRole('separator'))).toBeLessThan(await top(email(win)));
    await expect(google(win)).toHaveText('Continue with Google');

    // The home page is still there, behind the window.
    await expect(homeTitle(page)).toBeAttached();
    await expect(page.locator('[data-hero]')).toBeAttached();
    expect(await sideways(page)).toBe(0);
  });

  test('S605-02 signing in from the window opens the person’s own pages, and the window is gone', async ({ page }) => {
    const address = await account('window-in');
    await openSignIn(page);
    await signInThere(page, address, PASSWORD);

    await expect(page).toHaveURL(/\/(journey|dashboard)$/);
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Account menu for / })).toBeVisible();
  });

  test('S605-03 signing up from the window sends the confirmation link, and the link opens the new account', async ({
    page,
  }) => {
    const address = uniqueEmail('window-up');
    const win = await openSignUp(page);
    await expect(page).toHaveURL(/\/signup$/);
    await win.getByRole('textbox', { name: 'Name (optional)', exact: true }).fill('Window Visitor');
    await email(win).fill(address);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Create account');

    // The answer is in the window, over the same page.
    await expect(win.getByText('Check your inbox')).toBeVisible();
    await expect(win.getByText(address)).toBeVisible();
    await expect(homeTitle(page)).toBeAttached();

    await followEmailLink(page, address, 'Confirm your Xomoni account');
    await expectRoadmap(page);
  });

  test('S605-04 Continue with Google, the first button of the sign-in window, starts at Google', async ({ page }) => {
    const win = await openSignIn(page);
    await win.getByRole('button', { name: 'Continue with Google' }).click();
    // The address's origin, not a pattern anywhere in it.
    await page.waitForURL((url) => url.origin === 'https://accounts.google.com');
  });

  test('S605-05 Sign up with Google, the first button of the sign-up window, starts at Google', async ({ page }) => {
    const win = await openSignUp(page);
    await expect(google(win)).toHaveText('Sign up with Google');
    await google(win).click();
    await page.waitForURL((url) => url.origin === 'https://accounts.google.com');
  });

  test('S605-06 the two windows change places over the same page, and Back closes whichever is open', async ({
    page,
  }) => {
    const signUp = await openSignUp(page);
    await expect(dialog(page)).toHaveCount(1);
    await signUp.getByRole('link', { name: 'Sign in', exact: true }).click();
    await expect(signInWindow(page)).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
    await expect(dialog(page)).toHaveCount(1);
    // The window that left is out of the document, not only out of sight: its title and its paint, found by their
    // ids, would be found before this one's. So this door is painted: its light is its own gradient.
    await expect(page.locator('[data-auth-window="dialog"]')).toHaveCount(1);
    await expect(page.locator('[id="auth-dialog-title"]')).toHaveCount(1);
    await expect(page.locator('[id="dialog-door-door-light"]')).toHaveCount(1);
    await expect(part(page, 'door-light')).toBeInViewport();

    // One step back is the page, not the other window.
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(dialog(page)).toHaveCount(0);
    await expect(homeTitle(page)).toBeVisible();
  });

  test('S605-07 opened directly, /login and /signup are the same window on a page of its own, Google first', async ({
    page,
  }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in to Xomoni' })).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    const main = page.getByRole('main');
    await expect(main.getByRole('link', { name: 'Xomoni', exact: true })).toBeVisible();
    await expect(part(main, 'door')).toBeInViewport();
    await expect(google(main)).toHaveText('Continue with Google');

    // The way to an account is the other page, not a window over this one.
    await main.getByRole('link', { name: 'Create an account' }).click();
    await expect(page).toHaveURL(/\/signup$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Create your Xomoni account' })).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    await expect(google(page.getByRole('main'))).toHaveText('Sign up with Google');
    expect(await sideways(page)).toBe(0);
  });

  test('S605-08 the window opens over another page too, and closing returns to it', async ({ page }) => {
    const win = await openSignIn(page, '/risks');
    await expect(page).toHaveURL(/\/login$/);
    await win.getByRole('button', { name: 'Close' }).click();
    await expect(page).toHaveURL(/\/risks$/);
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('S605-09 a wrong password is refused in the window, which stays over the page', async ({ page }) => {
    const address = await account('window-wrong');
    const win = await openSignIn(page);
    await signInThere(page, address, 'not the password 1');

    await expect(win.getByRole('alert')).toHaveText(WRONG);
    await expect(page).toHaveURL(/\/login$/);
    await expect(homeTitle(page)).toBeAttached();
  });

  test('S605-10 with nothing typed, the sign-in window asks for an email and a password', async ({ page }) => {
    const win = await openSignIn(page);
    await submit(page, 'Sign in');

    await expect(win.getByText('Enter your email address')).toBeVisible();
    await expect(win.getByText('Enter your password')).toBeVisible();
    await expect(email(win)).toHaveAttribute('aria-invalid', 'true');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('S605-11 a password too weak makes no account: the sign-up window says what it needs', async ({ page }) => {
    const address = uniqueEmail('window-weak');
    const win = await openSignUp(page);
    await email(win).fill(address);
    await passwordInput(page).fill('short1');
    await submit(page, 'Create account');

    await expect(win.getByText('Check your inbox')).toHaveCount(0);
    await expect(passwordInput(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(page).toHaveURL(/\/signup$/);

    // Nothing was made: that email and password open no account.
    await win.getByRole('link', { name: 'Sign in', exact: true }).click();
    await signInThere(page, address, 'short1');
    await expect(signInWindow(page).getByRole('alert')).toHaveText(WRONG);
  });

  test('S605-12 an address that is no email is refused in the sign-up window', async ({ page }) => {
    const win = await openSignUp(page);
    await email(win).fill('not an email');
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Create account');

    await expect(win.getByText('Enter a valid email address')).toBeVisible();
    await expect(win.getByText('Check your inbox')).toHaveCount(0);
  });

  test('S605-13 when Supabase can’t be reached, the window says so and stays; once it is back, the same form signs in', async ({
    page,
  }) => {
    const address = await account('window-offline');
    const win = await openSignIn(page);
    await page.route('**/auth/v1/token**', (route) => route.abort());
    await signInThere(page, address, PASSWORD);
    await expect(win.getByRole('alert')).toHaveText('Something went wrong on our side. Try again in a moment.');
    await expect(page).toHaveURL(/\/login$/);

    await page.unroute('**/auth/v1/token**');
    await submit(page, 'Sign in');
    await expect(page).toHaveURL(/\/(journey|dashboard)$/);
  });

  test('S605-14 too many attempts are told to wait, in the window', async ({ page }) => {
    const win = await openSignIn(page);
    await page.route('**/auth/v1/token**', (route) =>
      route.fulfill({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify({ code: 429, error_code: 'over_request_rate_limit', msg: 'Request rate limit reached' }),
      }),
    );
    await signInThere(page, uniqueEmail('window-limited'), PASSWORD);
    await expect(win.getByRole('alert')).toHaveText('Too many attempts. Wait a minute and try again.');
  });

  test('S605-15 when the security check can’t load, the window says so; Google needs no check, and try again loads the sign-in afresh', async ({
    page,
  }) => {
    await page.route('https://challenges.cloudflare.com/**', (route) => route.abort());
    const win = await openSignIn(page);
    await expect(win.getByText('The security check didn’t finish.')).toBeVisible({ timeout: 30_000 });
    await expect(signInButton(win)).toBeDisabled();
    await expect(google(win)).toBeEnabled();

    // Cloudflare's script never loaded, so only a fresh load fetches it: the same address, now the page of its own.
    await page.unroute('https://challenges.cloudflare.com/**');
    await win.getByRole('button', { name: 'try again' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in to Xomoni' })).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
    await expect(signInButton(page.getByRole('main'))).toBeEnabled({ timeout: 30_000 });
  });

  test('S605-16 when Google refuses, the person is back on the sign-in page with the reason first', async ({
    page,
  }) => {
    await page.goto('/auth/callback?error=access_denied');
    await expect(page).toHaveURL(/\/login\?error=/);
    await expect(dialog(page)).toHaveCount(0);
    const main = page.getByRole('main');
    const alert = main.getByRole('alert');
    await expect(alert).toHaveText('Sign-in with the provider didn’t complete. Try again.');
    const top = async (locator: Locator) => (await locator.boundingBox())!.y;
    expect(await top(alert)).toBeLessThan(await top(google(main)));
  });

  test('S605-17 a next that leaves the site is not followed, and is not passed on to the other window', async ({
    page,
  }) => {
    const address = await account('window-evil');
    await page.goto('/login?next=https%3A%2F%2Fevil.example%2F');
    const main = page.getByRole('main');
    await expect(main.getByRole('link', { name: 'Create an account' })).toHaveAttribute('href', '/signup');

    await email(main).fill(address);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Sign in');
    await expect(page).toHaveURL(/^http:\/\/localhost:3000\/(journey|dashboard)$/);
  });

  test('S605-18 the window asks only xomoni.com, Supabase and Cloudflare, and the password never reaches the address', async ({
    page,
    baseURL,
  }) => {
    const hosts = new Set<string>();
    page.on('request', (request) => {
      const url = new URL(request.url());
      // Requests over the network only: a `data:` or `blob:` address asks no one.
      if (url.protocol.startsWith('http')) hosts.add(url.host);
    });
    const address = await account('window-private');
    const win = await openSignIn(page);
    await signInThere(page, address, 'not the password 1');
    await expect(win.getByRole('alert')).toHaveText(WRONG);

    const site = new URL(baseURL ?? 'http://localhost:3000').host;
    const supabase = new URL(process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321').host;
    // No font or image service, and Google only once its button is pressed.
    expect([...hosts].filter((host) => ![site, supabase, 'challenges.cloudflare.com'].includes(host))).toEqual([]);
    await expect(passwordInput(page)).toHaveAttribute('type', 'password');
    expect(page.url()).not.toContain('password');
    expect(new URL(page.url()).search).toBe('');
  });

  test('S605-19 an email no account has gets the same answer as a wrong password', async ({ page }) => {
    const win = await openSignIn(page);
    await signInThere(page, uniqueEmail('window-nobody'), PASSWORD);
    await expect(win.getByRole('alert')).toHaveText(WRONG);
  });

  test('S605-20 someone already signed in gets no window: a link to the sign-in opens their own pages', async ({
    page,
  }) => {
    const address = await account('window-known');
    await openSignIn(page);
    await signInThere(page, address, PASSWORD);
    await expect(page).toHaveURL(/\/(journey|dashboard)$/);

    await page.goto('/');
    // The home page's closing section still offers Sign in; the header shows the account.
    await page.locator('main').getByRole('link', { name: 'Sign in', exact: true }).last().click();
    // The proxy answers the window's address with their own pages; a first visit to one takes a moment to build.
    await expect(page).toHaveURL(/\/(journey|dashboard)$/, { timeout: 45_000 });
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Sign in to Xomoni' })).toHaveCount(0);
  });

  test('S605-21 a freshly opened window has empty fields, nothing wrong, and a button that waits for the security check', async ({
    page,
  }) => {
    const win = await openSignIn(page);
    await expect(email(win)).toHaveValue('');
    await expect(passwordInput(page)).toHaveValue('');
    await expect(win.getByRole('alert')).toHaveCount(0);
    await expect(email(win)).not.toHaveAttribute('aria-invalid', 'true');
    await expect(signInButton(win)).toBeEnabled({ timeout: 30_000 });
  });

  test.describe('with JavaScript off', () => {
    test.use({ javaScriptEnabled: false });

    test('S605-22 Sign in leads to the sign-in page, which shows the window and a note to turn JavaScript on', async ({
      page,
    }) => {
      await page.goto('/');
      await expect(headerOrAnySignIn(page)).toHaveAttribute('href', '/login');
      await page.goto('/login');
      await expect(page.getByRole('heading', { level: 1, name: 'Sign in to Xomoni' })).toBeVisible();
      await expect(part(page, 'door')).toBeVisible();
      // Playwright's text matchers skip <noscript>: read it as the browser shows it.
      const note = page.locator('noscript p');
      await expect(note).toBeVisible();
      expect(await note.evaluate((element) => element.textContent)).toContain('Turn on JavaScript to continue');
    });
  });

  test('S605-23 Escape closes the window: the page is where it was, focus is back on Sign in, and nothing typed is kept', async ({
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
    const win = signInWindow(page);
    await expect(win).toBeVisible();
    await expectInPlace(mark, place);
    await email(win).fill('half@typed.example');

    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
    await expectInPlace(mark, place);
    await expect(closing).toBeFocused();

    await closing.click();
    await expect(email(signInWindow(page))).toHaveValue('');
  });

  test('S605-24 the Close button, a click beside the window and the browser’s Back each close it, signed out still', async ({
    page,
  }) => {
    const win = await openSignIn(page);
    await win.getByRole('button', { name: 'Close' }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);

    await headerSignIn(page).click();
    await expect(signInWindow(page)).toBeVisible();
    await page.mouse.click(8, 300);
    await expect(dialog(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);

    await headerSignIn(page).click();
    await expect(signInWindow(page)).toBeVisible();
    await page.goBack();
    await expect(dialog(page)).toHaveCount(0);
    await expect(headerSignIn(page)).toBeVisible();
  });

  test('S605-25 Forgot password? takes the sign-in window’s place (#606), and closing from there returns to the page', async ({
    page,
  }) => {
    const win = await openSignIn(page);
    await email(win).fill('half@typed.example');
    await win.getByRole('link', { name: 'Forgot password?' }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
    const forgot = page.getByRole('dialog', { name: 'Reset your password' });
    await expect(forgot).toBeVisible();
    await expect(dialog(page)).toHaveCount(1);

    // Nothing was signed in or sent: closing is one step back, to the page as it was.
    await forgot.getByRole('button', { name: 'Close' }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
    await expect(headerSignIn(page)).toBeVisible();
  });

  /** axe on both windows over the home page, with a refusal shown, on a computer and a phone. */
  async function expectAccessible(page: Page, label: string): Promise<void> {
    const win = await openSignIn(page);
    await expect(signInButton(win)).toBeEnabled({ timeout: 30_000 });
    await expectNoSeriousA11yViolations(page);

    await signInThere(page, uniqueEmail(label), PASSWORD);
    await expect(win.getByRole('alert')).toHaveText(WRONG);
    await expectNoSeriousA11yViolations(page);

    await win.getByRole('link', { name: 'Create an account' }).click();
    await expect(signUpWindow(page).getByRole('button', { name: 'Create account' })).toBeEnabled({ timeout: 30_000 });
    await expectNoSeriousA11yViolations(page);

    await page.setViewportSize(PHONE);
    await expect(signUpWindow(page)).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  }

  test.describe('in light mode', () => {
    test.use({ colorScheme: 'light' });

    test('S605-26 no serious accessibility violation in light mode: both windows, a refusal shown, a computer and a phone', async ({
      page,
    }) => {
      await expectAccessible(page, 'window-axe-light');
    });
  });

  test.describe('in dark mode', () => {
    test.use({ colorScheme: 'dark' });

    test('S605-27 no serious accessibility violation in dark mode, and the window is the same painting: ink words, the orange button', async ({
      page,
    }) => {
      await expectAccessible(page, 'window-axe-dark');

      await page.setViewportSize({ width: 1280, height: 800 });
      const win = signUpWindow(page);
      const create = win.getByRole('button', { name: 'Create account' });
      // The pointer still rests where the last click was, and a button under it is in its hover colour (as Microsoft
      // Edge lays this window out): move it off the window first.
      await page.mouse.move(0, 0);
      expect(await style(win.getByRole('heading', { level: 2 }), 'color')).toBe(INK);
      expect(await style(win.getByText('Email', { exact: true }), 'color')).toBe(INK);
      expect(await style(email(win), 'color')).toBe(INK);
      expect(await style(google(win), 'color')).toBe(INK);
      await expect.poll(() => style(create, 'backgroundColor')).toBe('rgb(194, 74, 28)');
      expect(await style(create, 'color')).toBe('rgb(255, 248, 238)');
    });
  });

  test('S605-28 with the keyboard alone: focus starts on Google, stays in the window, and Escape hands it back', async ({
    page,
  }) => {
    await page.goto('/');
    await headerSignIn(page).focus();
    await page.keyboard.press('Enter');
    const win = signInWindow(page);
    await expect(win).toBeVisible();
    await expect(google(win)).toBeFocused();
    await expect(signInButton(win)).toBeEnabled({ timeout: 30_000 });

    // Once round the window: every stop is inside it, and the round ends where it began.
    const stops: string[] = [];
    for (let k = 0; k < 12; k += 1) {
      await page.keyboard.press('Tab');
      const stop = await page.evaluate(() => {
        const element = document.activeElement;
        if (!element?.closest('[role="dialog"]')) return 'OUTSIDE';
        return element.getAttribute('aria-label') || element.textContent.trim() || element.getAttribute('name') || '';
      });
      // Cloudflare's own frame, when its check shows one, is a stop too.
      if (stop !== '') stops.push(stop);
      if (stop === 'Continue with Google') break;
    }
    expect(stops).not.toContain('OUTSIDE');
    expect(stops).toEqual([
      'email',
      'password',
      'Show password',
      'Forgot password?',
      'Sign in',
      'Create an account',
      'Terms',
      'Privacy Policy',
      'Close',
      'Continue with Google',
    ]);

    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await expect(headerSignIn(page)).toBeFocused();
  });

  test.describe('on a phone', () => {
    test.use({ viewport: PHONE });

    test('S605-29 the window is a sheet that fits the screen: the title and the door, then Google and the form, nothing sideways', async ({
      page,
    }) => {
      await page.goto('/');
      await headerSignInFrom(page);
      const win = signInWindow(page);
      await expect(win).toBeVisible();
      const box = (await win.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(PHONE.height);
      await expect(part(win, 'door')).toBeInViewport();
      await expect(win.getByRole('heading', { level: 2, name: 'Sign in to Xomoni' })).toBeInViewport();
      await expect(google(win)).toBeInViewport();
      await expect(email(win)).toBeInViewport();
      expect(await sideways(page)).toBe(0);

      // The sign-up is longer than the screen: the sheet scrolls to its button, and the page behind does not move.
      await win.getByRole('link', { name: 'Create an account' }).click();
      const create = signUpWindow(page).getByRole('button', { name: 'Create account' });
      await create.scrollIntoViewIfNeeded();
      await expect(create).toBeInViewport();
      expect(await page.evaluate(() => scrollY)).toBe(0);
      expect(await sideways(page)).toBe(0);
    });
  });

  test.describe('on a phone, by touch', () => {
    test.use({ viewport: PHONE, hasTouch: true, isMobile: true });

    test('S605-32 on a phone, by touch: a tap opens the sheet, signing in works from it, and so does signing up', async ({
      page,
    }) => {
      const address = await account('window-phone');
      await page.goto('/');
      await headerSignInFrom(page, 'tap');
      const win = signInWindow(page);
      await expect(win).toBeVisible();
      expect(await sideways(page)).toBe(0);

      // To the sign-up and back by touch: one sheet at a time, each painted.
      await win.getByRole('link', { name: 'Create an account' }).tap();
      const signUp = signUpWindow(page);
      await expect(signUp).toBeVisible();
      await expect(page.locator('[data-auth-window="dialog"]')).toHaveCount(1);
      await expect(part(signUp, 'door-light')).toBeInViewport();
      const newcomer = uniqueEmail('window-phone-up');
      await email(signUp).fill(newcomer);
      await passwordInput(page).fill(PASSWORD);
      const create = signUp.getByRole('button', { name: 'Create account' });
      await expect(create).toBeEnabled({ timeout: 30_000 });
      await create.scrollIntoViewIfNeeded();
      await create.tap();
      await expect(signUp.getByText('Check your inbox')).toBeVisible();
      await expect(signUp.getByText(newcomer)).toBeVisible();
      expect(await sideways(page)).toBe(0);

      // Close, open again, and sign in.
      await signUp.getByRole('button', { name: 'Close' }).tap();
      await expect(dialog(page)).toHaveCount(0);
      await headerSignInFrom(page, 'tap');
      await expect(win).toBeVisible();
      await email(win).fill(address);
      await passwordInput(page).fill(PASSWORD);
      const signIn = signInButton(win);
      await expect(signIn).toBeEnabled({ timeout: 30_000 });
      await signIn.scrollIntoViewIfNeeded();
      await signIn.tap();
      await expect(page).toHaveURL(/\/(journey|dashboard)$/, { timeout: 45_000 });
      await expect(dialog(page)).toHaveCount(0);
    });
  });

  test.describe('on a short screen', () => {
    test.use({ viewport: { width: 1280, height: 600 } });

    test('S605-30 the sign-up window is never taller than the screen: its form scrolls inside it', async ({ page }) => {
      const win = await openSignUp(page);
      const box = (await win.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(600);
      await expect(part(win, 'door')).toBeInViewport();

      const legal = win.getByRole('link', { name: 'Privacy Policy' });
      await legal.scrollIntoViewIfNeeded();
      await expect(legal).toBeInViewport();
      await expect(win.getByRole('button', { name: 'Close' })).toBeInViewport();
    });
  });

  test('S605-31 a reload with the window open shows the same sign-in on a page of its own, and a sign-in outlasts a reload', async ({
    page,
  }) => {
    const address = await account('window-reload');
    const win = await openSignIn(page);
    await email(win).fill(address);
    await page.reload();

    await expect(page).toHaveURL(/\/login$/);
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in to Xomoni' })).toBeVisible();
    const main = page.getByRole('main');
    await expect(email(main)).toHaveValue('');

    await email(main).fill(address);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Sign in');
    await expect(page).toHaveURL(/\/(journey|dashboard)$/);
    await page.reload();
    await expect(page.getByRole('button', { name: /^Account menu for / })).toBeVisible();
  });
});

/** Any *Sign in* link of the home page, for a browser where the header's own is drawn only once its script has run. */
function headerOrAnySignIn(page: Page): Locator {
  return page.getByRole('link', { name: 'Sign in', exact: true }).first();
}
