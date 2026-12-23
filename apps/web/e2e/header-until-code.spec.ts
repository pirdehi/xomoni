import type { Locator, Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { createConfirmedUser } from './support/admin';
import { headerSignInFrom, PASSWORD, passwordInput, signIn, submit, uniqueEmail } from './support/flows';
import { rewriteSession } from './support/session';
import { expect, test } from './support/test';
import { msUntilNextStep, totp } from './support/totp';
import { apiEnroll, apiSignIn } from './support/two-factor';

// The header shows Sign in until the code (#610, ADR-0036). With the password given but not the code from the account's
// authenticator app, the header offers Sign in, which leads to the code, and shows nothing of the person; the code
// shows their account menu. The pages' own checks are unchanged and keep their tests (e2e/two-factor.spec.ts,
// e2e/confirm-code-window.spec.ts). Scenarios: docs/scenarios/610-header-until-code.md.

const CODE_TITLE = 'Two-step verification';
const UNREACHABLE = 'Something went wrong on our side. Try again in a moment.';
const ACCOUNT_STEP = 'Sign in to xomoni.com, or create a free account';
const SUPABASE = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';

/** A phone held upright. */
const PHONE = { width: 390, height: 844 };

/** A person's own pages, where a finished sign-in lands. */
const OWN_PAGES = /\/(journey|dashboard)$/;

const dialog = (page: Page) => page.getByRole('dialog');
const signInWindow = (page: Page) => page.getByRole('dialog', { name: 'Sign in to Xomoni' });
/** The code window over a page: the slot's dialog. */
const codeWindow = (page: Page) => page.getByRole('dialog', { name: CODE_TITLE });
/** The dialog over the hero's painting, a page of its own. */
const paintingPage = (page: Page) => page.locator('[data-auth-dialog-page]');
const overPainting = (page: Page) => paintingPage(page).getByRole('dialog');
const codeField = (scope: Page | Locator) => scope.getByLabel('6-digit code');
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
/** The header's *Sign in*. */
const headerSignIn = (page: Page) => nav(page).getByRole('link', { name: 'Sign in', exact: true });
/** The header's account menu for `address`. */
const accountMenu = (page: Page, address: string) => page.getByRole('button', { name: `Account menu for ${address}` });
/** The header itself, found in the page even while a window hides the page from assistive technology. */
const header = (page: Page) => page.locator('header').first();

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

/** A person with an app who gave their password in the window over `path`, not the code, and closed the window. */
async function halfSignedIn(page: Page, label: string, path = '/'): Promise<{ address: string; secret: string }> {
  const person = await withApp(label);
  await passwordInWindow(page, person.address, path);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  return person;
}

/** Types `code` in the window and presses Verify. */
async function verify(win: Locator, code: string): Promise<void> {
  await codeField(win).fill(code);
  await win.getByRole('button', { name: 'Verify' }).click();
}

/** The header as a visitor sees it: Sign in, no account menu or Dashboard, and nothing of the person anywhere in it. */
async function expectSignInOnly(page: Page, address: string): Promise<void> {
  await expect(headerSignIn(page)).toBeVisible();
  await expect(page.getByRole('button', { name: /^Account menu for / })).toHaveCount(0);
  await expect(nav(page).getByRole('link', { name: 'Dashboard', exact: true })).toHaveCount(0);
  await expect(header(page)).not.toContainText(address);
  expect(await header(page).innerHTML()).not.toContain(address);
}

/** `token` with `claims` written over its payload, its signature left as it was: what an edited cookie would hold. */
function withClaims(token: string, claims: Record<string, unknown>): string {
  const [head = '', body = '', signature = ''] = token.split('.');
  const payload = { ...(JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as object), ...claims };
  return [head, Buffer.from(JSON.stringify(payload)).toString('base64url'), signature].join('.');
}

test.describe('the header until the code (#610)', { tag: '@task-610' }, () => {
  test('S610-01 after the password, the header shows Sign in, not the person, and still does once the window is closed', async ({
    page,
  }) => {
    const { address } = await withApp('header-half');
    await passwordInWindow(page, address, '/risks');

    // Behind the code window, the header already offers Sign in.
    await expect(header(page).locator('a[href="/login"]')).toHaveText('Sign in');
    await page.keyboard.press('Escape');

    await expect(dialog(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/risks$/);
    await expectSignInOnly(page, address);
  });

  test('S610-02 the header’s Sign in, before the code, opens the code window over the page, and the code signs in', async ({
    page,
  }) => {
    const { address, secret } = await halfSignedIn(page, 'header-to-code', '/risks');

    await headerSignIn(page).click();

    const win = codeWindow(page);
    await expect(win).toBeVisible();
    await expect(page).toHaveURL(/\/login\/two-factor$/);
    await expect(win.getByText(`Signing in as ${address}.`)).toBeVisible();
    await expect(signInWindow(page)).toHaveCount(0);
    await expect(paintingPage(page)).toHaveCount(0);

    await verify(win, await freshCode(secret));
    await expect(page).toHaveURL(OWN_PAGES, { timeout: 45_000 });
    await expect(accountMenu(page, address)).toBeVisible();
    await expect(headerSignIn(page)).toHaveCount(0);
  });

  test('S610-03 another tab follows: Sign in while the code is owed, the account menu once it is given, with no reload', async ({
    page,
    context,
  }) => {
    const { address, secret } = await withApp('header-tabs');
    const win = await passwordInWindow(page, address);
    const other = await context.newPage();
    await other.goto('/');
    await expectSignInOnly(other, address);

    await verify(win, await freshCode(secret));

    await expect(page).toHaveURL(OWN_PAGES, { timeout: 45_000 });
    await expect(accountMenu(other, address)).toBeVisible();
    await expect(headerSignIn(other)).toHaveCount(0);
  });

  test('S610-04 an account without an authenticator app is shown signed in right after its password, as before', async ({
    page,
  }) => {
    const address = await account('header-no-app');
    await page.goto('/');
    await headerSignIn(page).click();
    const win = signInWindow(page);
    await win.getByRole('textbox', { name: 'Email', exact: true }).fill(address);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Sign in');

    await expect(page).toHaveURL(OWN_PAGES, { timeout: 45_000 });
    await expect(accountMenu(page, address)).toBeVisible();
    await expect(codeWindow(page)).toHaveCount(0);
  });

  test('S610-05 after a wrong code the header still shows Sign in', async ({ page }) => {
    const { address } = await withApp('header-wrong-code');
    const win = await passwordInWindow(page, address);

    await verify(win, '000000');
    await expect(win.getByRole('alert')).toContainText('That code didn’t work');
    await page.keyboard.press('Escape');

    await expect(dialog(page)).toHaveCount(0);
    await expectSignInOnly(page, address);
  });

  test('S610-06 a code with letters is refused at its field, nothing is sent, and the header still shows Sign in', async ({
    page,
  }) => {
    const { address } = await withApp('header-code-shape');
    const win = await passwordInWindow(page, address);
    let asked = 0;
    page.on('request', (request) => {
      if (request.url().includes('/auth/v1/factors/')) asked += 1;
    });

    await verify(win, '12ab56');
    await expect(win.getByText('The code has only numbers')).toBeVisible();
    await page.keyboard.press('Escape');

    await expectSignInOnly(page, address);
    expect(asked).toBe(0);
  });

  test('S610-07 a session whose token can’t be read shows Sign in, and opens none of the account’s pages', async ({
    page,
    context,
  }) => {
    const { address, secret } = await withApp('header-damaged');
    await verify(await passwordInWindow(page, address), await freshCode(secret));
    await expect(page).toHaveURL(OWN_PAGES, { timeout: 45_000 });
    await expect(accountMenu(page, address)).toBeVisible();

    await rewriteSession(context, (session) => ({ ...session, access_token: 'not-a-token' }));
    await page.goto('/');

    await expectSignInOnly(page, address);
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
  });

  test('S610-08 when Supabase can’t be reached for the code, the header still shows Sign in; once it is back, the code signs in', async ({
    page,
  }) => {
    const { address, secret } = await withApp('header-offline-code');
    const win = await passwordInWindow(page, address);
    await page.route('**/auth/v1/factors/**', (route) => route.abort());

    await verify(win, await freshCode(secret));
    await expect(win.getByRole('alert')).toHaveText(UNREACHABLE);
    await page.keyboard.press('Escape');
    await expectSignInOnly(page, address);

    await page.unroute('**/auth/v1/factors/**');
    await headerSignIn(page).click();
    await verify(codeWindow(page), await freshCode(secret));
    await expect(page).toHaveURL(OWN_PAGES, { timeout: 45_000 });
    await expect(accountMenu(page, address)).toBeVisible();
  });

  test('S610-09 when Supabase answers that there were too many attempts, the header still shows Sign in', async ({
    page,
  }) => {
    const { address, secret } = await withApp('header-limited');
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
    await page.keyboard.press('Escape');

    await expectSignInOnly(page, address);
  });

  test('S610-10 with Supabase out of reach, a reload still shows Sign in: the header reads the cookie alone', async ({
    page,
    context,
  }) => {
    const { address } = await halfSignedIn(page, 'header-offline-reload');
    await context.route(`${SUPABASE}/**`, (route) => route.abort());

    await page.reload();

    await expectSignInOnly(page, address);
  });

  test('S610-11 before the code, the header holds nothing of the person: no email, name or menu', async ({ page }) => {
    const { address } = await halfSignedIn(page, 'header-private');

    await expectSignInOnly(page, address);
    await expect(header(page)).not.toContainText('Signed in as');
    await expect(header(page).locator('[class*="fui-Avatar"]')).toHaveCount(0);
  });

  test('S610-12 before the code, the account’s pages still ask for it, and the header leads nowhere else', async ({
    page,
  }) => {
    await halfSignedIn(page, 'header-pages');

    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login\/two-factor$/);
    await expect(overPainting(page)).toHaveAccessibleName(CODE_TITLE);
    await page.goto('/account');
    await expect(page).toHaveURL(/\/login\/two-factor\?next=%2Faccount$/);
    await expect(overPainting(page)).toHaveAccessibleName(CODE_TITLE);
  });

  test('S610-13 a token edited to claim the code was given opens none of the account’s pages', async ({
    page,
    context,
  }) => {
    await halfSignedIn(page, 'header-forged');

    await rewriteSession(context, (session) => ({
      ...session,
      access_token: withClaims(String(session.access_token), { aal: 'aal2' }),
    }));
    await page.goto('/dashboard');

    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
    await expect(page.getByRole('textbox', { name: 'Email', exact: true })).toBeVisible();
  });

  test('S610-14 a visitor’s Sign in opens the sign-in window, never the code', async ({ page }) => {
    await page.goto('/');

    await headerSignIn(page).click();

    await expect(signInWindow(page)).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
    await expect(codeWindow(page)).toHaveCount(0);
  });

  test('S610-15 before the code, the getting-started checklist leaves signing in to do; the code ticks it', async ({
    page,
  }) => {
    const { secret } = await halfSignedIn(page, 'header-checklist');
    const step = page.getByRole('region', { name: 'Where you are' }).getByRole('listitem').nth(1);

    await page.goto('/install');
    await expect(step).toHaveText(ACCOUNT_STEP);

    await headerSignIn(page).click();
    await verify(codeWindow(page), await freshCode(secret));
    await expect(page).toHaveURL(OWN_PAGES, { timeout: 45_000 });
    await page.goto('/install');
    await expect(step).toHaveText(`${ACCOUNT_STEP}: done`);
  });

  test('S610-16 Escape on the code window opened from the header puts focus back on the header’s Sign in', async ({
    page,
  }) => {
    const { address } = await halfSignedIn(page, 'header-escape', '/risks');
    await headerSignIn(page).click();
    await codeField(codeWindow(page)).fill('123');

    await page.keyboard.press('Escape');

    await expect(dialog(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/risks$/);
    await expect(headerSignIn(page)).toBeFocused();
    await expectSignInOnly(page, address);
  });

  test('S610-17 Close on the code page over the painting shows the home page with Sign in in its header', async ({
    page,
  }) => {
    const { address } = await withApp('header-close');
    await signIn(page, address, PASSWORD);
    await expect(overPainting(page)).toHaveAccessibleName(CODE_TITLE);

    await overPainting(page).getByRole('link', { name: 'Close' }).click();

    await expect(page).toHaveURL(/\/$/);
    await expectSignInOnly(page, address);
  });

  test('S610-18 Sign out in the code window ends the half sign-in: Sign in then opens the sign-in window', async ({
    page,
  }) => {
    const { address } = await withApp('header-sign-out');
    const win = await passwordInWindow(page, address);

    await win.getByRole('button', { name: 'Sign out' }).click();

    await expect(page).toHaveURL(/\/$/);
    await expectSignInOnly(page, address);
    await headerSignIn(page).click();
    await expect(signInWindow(page)).toBeVisible();
    await expect(codeWindow(page)).toHaveCount(0);
  });

  test('S610-19 with the keyboard alone: Tab reaches the header’s Sign in, Enter opens the code, and the code signs in', async ({
    page,
  }) => {
    const { address, secret } = await halfSignedIn(page, 'header-keyboard');
    await page.goto('/');

    for (let k = 0; k < 40 && !(await headerSignIn(page).evaluate((link) => link === document.activeElement)); k += 1) {
      await page.keyboard.press('Tab');
    }
    await expect(headerSignIn(page)).toBeFocused();
    await page.keyboard.press('Enter');

    const win = codeWindow(page);
    await expect(win).toBeVisible();
    await expect(codeField(win)).toBeFocused();
    await page.keyboard.type(await freshCode(secret));
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(OWN_PAGES, { timeout: 45_000 });
    await expect(accountMenu(page, address)).toBeVisible();
  });

  test('S610-20 axe finds no serious violation on a page whose header waits for the code, in light and dark', async ({
    page,
  }) => {
    const { address } = await halfSignedIn(page, 'header-axe');
    await expectSignInOnly(page, address);

    await expectNoSeriousA11yViolations(page);
    await page.emulateMedia({ colorScheme: 'dark' });
    await expectNoSeriousA11yViolations(page);
  });

  test('S610-21 on a phone, the header’s Sign in before the code opens the code as a sheet that fits', async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    const { address, secret } = await halfSignedIn(page, 'header-phone');
    // On a phone the header's corner is a visitor's, Create account (#687); Sign in is in the drawer.
    await expect(header(page).getByRole('link', { name: 'Create account', exact: true })).toBeVisible();
    await expect(header(page).getByRole('link', { name: /^Account settings for / })).toHaveCount(0);
    expect(await header(page).innerHTML()).not.toContain(address);

    await headerSignInFrom(page);

    const win = codeWindow(page);
    await expect(win).toBeVisible();
    await expect(codeField(win)).toBeInViewport();
    await expect(win.getByRole('button', { name: 'Verify' })).toBeInViewport();
    expect(await sideways(page)).toBe(0);
    await verify(win, await freshCode(secret));
    await expect(page).toHaveURL(OWN_PAGES, { timeout: 45_000 });
  });

  test('S610-22 a reload keeps Sign in until the code, and the account menu after it', async ({ page }) => {
    const { address, secret } = await halfSignedIn(page, 'header-reload');

    await page.reload();
    await expectSignInOnly(page, address);

    await headerSignIn(page).click();
    await verify(codeWindow(page), await freshCode(secret));
    await expect(page).toHaveURL(OWN_PAGES, { timeout: 45_000 });
    await page.goto('/');
    await expect(accountMenu(page, address)).toBeVisible();
    await page.reload();
    await expect(accountMenu(page, address)).toBeVisible();
  });
});
