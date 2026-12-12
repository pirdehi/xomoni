import { randomUUID } from 'node:crypto';
import { expect, type Locator, type Page } from '@playwright/test';
import { confirmLink, waitForEmail } from './mailpit';

/** A password that meets the policy. */
export const PASSWORD = 'first password 1';
/** A second password that meets the policy. */
export const NEW_PASSWORD = 'second password 2';

/** What the sign-in form says when the auth server fails on its side (not a wrong password). */
const SERVER_ERROR = 'Something went wrong on our side. Try again in a moment.';

/** A fresh address per test, so tests never share an account or an inbox. */
export function uniqueEmail(label: string): string {
  // A random suffix from the platform's secure generator: CodeQL rightly flags Math.random near credentials.
  return `e2e-${label}-${Date.now()}-${randomUUID().slice(0, 8)}@xomoni.test`;
}

/**
 * The visible password input (not the "Show password" toggle). Next.js keeps the previous page hidden in
 * the DOM after client navigation, so hidden matches are filtered out.
 */
export const passwordInput = (page: Page, label = 'Password') =>
  page.getByLabel(label, { exact: true }).filter({ visible: true });

/** Clicks a submit button once the Turnstile check has produced a token and enabled it. */
export async function submit(page: Page, name: string | RegExp): Promise<void> {
  const button = page.getByRole('button', { name, exact: typeof name === 'string' });
  await expect(button).toBeEnabled({ timeout: 30_000 });
  await button.click();
}

/** Fills the sign-up form and waits for the "check your inbox" screen. */
export async function signUp(
  page: Page,
  email: string,
  password = PASSWORD,
  name = 'Test Person',
  path = '/signup',
): Promise<void> {
  await page.goto(path);
  await page.getByRole('textbox', { name: 'Name (optional)', exact: true }).fill(name);
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
  await passwordInput(page).fill(password);
  await submit(page, 'Create account');
  await expect(page.getByText('Check your inbox')).toBeVisible();
}

/** Opens the newest emailed link with this subject, confirms it on the /auth/confirm page, and waits for the page it leads to. */
export async function followEmailLink(page: Page, email: string, subject: string, count = 1): Promise<string> {
  const message = await waitForEmail(email, subject, count);
  const link = confirmLink(message.html);
  await page.goto(link);
  await page.getByRole('button', { name: /^(Confirm and continue|Continue|Confirm)$/ }).click();
  // The click verifies the link, then leaves with `location.replace` (#670). Waiting for that page keeps the next step
  // from racing it: a `goto` started first was aborted by the replace, and a URL check could pass on the confirmation
  // page's own address, which ends with the `next` it carries (`…&next=/account?email=confirmed`).
  await page.waitForURL((url) => url.pathname !== '/auth/confirm');
  return link;
}

/**
 * Signs up and confirms the email; ends on the dashboard, signed in. The tests' build has the brand book on, so the new
 * account lands home on the brand roadmap first (#565), and the dashboard is opened from there.
 */
export async function signUpConfirmed(page: Page, email: string, password = PASSWORD): Promise<void> {
  await signUp(page, email, password);
  await followEmailLink(page, email, 'Confirm your Xomoni account');
  await expectRoadmap(page);
  await page.goto('/dashboard');
  await expectDashboard(page);
}

/**
 * Waits until a sign-in that asked for no page has landed home (#565): Your brand roadmap, signed in. The tests' build
 * has the brand book on.
 */
export async function expectRoadmap(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/brand$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Your brand roadmap' })).toBeVisible();
}

/** Waits until a new account has landed on the brand book's start, signed in (#544). */
export async function expectBrandStart(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/brand\/start$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Start your brand book' })).toBeVisible();
}

/**
 * Follows the header's *Sign in*, by `click` or by `tap`: on a computer the main menu's link; below 960 px, where the
 * header shows only *Create account* and *Menu* (#687), *Menu*, then the drawer's *Sign in*.
 */
export async function headerSignInFrom(page: Page, how: 'click' | 'tap' = 'click'): Promise<void> {
  const menu = page.getByRole('banner').getByRole('button', { name: 'Menu', exact: true });
  const signIn = page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Sign in', exact: true });
  // Whichever the screen's width shows, once the page (or a window just closed over it) lets it be seen.
  await expect(menu.or(signIn)).toBeVisible();
  if (await menu.isVisible()) {
    await menu[how]();
    await page.getByRole('dialog', { name: 'Menu' }).getByRole('link', { name: 'Sign in', exact: true })[how]();
    return;
  }
  await signIn[how]();
}

/** Waits until the dashboard has rendered for a signed-in person (not just until the URL changed). */
export async function expectDashboard(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/dashboard$/);
  // The header's account corner names whoever is signed in (#180): its menu on a computer, the avatar's link to the
  // account settings on a phone (#687).
  await expect(
    page
      .getByRole('button', { name: /^Account menu for / })
      .or(page.getByRole('link', { name: /^Account settings for / })),
  ).toBeVisible();
  // The connection's status, either one: this waits for the dashboard to have rendered, not for a connection.
  await expect(liveStatus(page)).toBeVisible();
}

/**
 * The dashboard's connection status, *Live* or *Connecting…*, on the page on show. Next.js keeps up to three earlier
 * pages mounted and hidden (cacheComponents' `<Activity>`, #593), each dashboard frame with its own status: a role
 * query skips the hidden ones, a text query finds them all and fails strict mode.
 */
export function liveStatus(page: Page, text?: 'Live' | 'Connecting…'): Locator {
  return page
    .getByRole('status')
    .filter({ hasText: text === undefined ? /^(Live|Connecting…)$/ : new RegExp(`^${text}$`) });
}

/** Submits the sign-in form. */
export async function signIn(page: Page, email: string, password: string, path = '/login'): Promise<void> {
  await page.goto(path);
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
  await passwordInput(page).fill(password);
  await submit(page, 'Sign in');
}

/**
 * Signs in from the sign-in page and opens the dashboard's Overview, as the dashboard's own tests start. A sign-in that
 * asks for no page lands home (#565): the brand roadmap while the brand book is on, as in the tests' build, or the
 * dashboard itself while a test has it off; from the roadmap, the dashboard is opened.
 *
 * This is a test's setup, not what it proves: when the local stack's auth server answers the password sign-in with a
 * 500 of its own (`unexpected_failure`, seen once under CI's load in run 47800509587, before any password check), the
 * form says "Something went wrong on our side. Try again in a moment.", and the helper does what it says, once. A
 * wrong password, a refused account or a second failure still fails the test.
 */
export async function signInToDashboard(page: Page, email: string, password: string): Promise<void> {
  const home = /\/(brand|dashboard)$/;
  const serverError = page.getByRole('alert').filter({ hasText: SERVER_ERROR, visible: true });
  await signIn(page, email, password);
  await expect
    .poll(async () => home.test(new URL(page.url()).pathname) || (await serverError.count()) > 0, { timeout: 15_000 })
    .toBe(true);
  if (!home.test(new URL(page.url()).pathname)) await submit(page, 'Sign in');
  await expect(page).toHaveURL(home);
  if (new URL(page.url()).pathname !== '/dashboard') await page.goto('/dashboard');
  await expectDashboard(page);
}

/** Signs out from the account page and waits for the home page. */
export async function signOut(page: Page): Promise<void> {
  await page.goto('/account');
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
}
