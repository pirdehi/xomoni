import type { Locator, Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { createConfirmedUser, makeSuperadmin } from './support/admin';
import { PASSWORD, passwordInput, submit, uniqueEmail } from './support/flows';
import { expect, test } from './support/test';

// The console's sign-in at /product/login, painted as the home page is (#603, ADR-0058): the hero's sky, door, stairs
// and traveller behind it, the form on a glass card, the same in light and dark. What the sign-in does is unchanged
// (#516, e2e/admin-console.spec.ts); these scenarios prove it still does it on the painted page.
// Scenarios: docs/scenarios/603-console-sign-in.md.

const SIGN_IN = '/product/login';

/** The one answer for wrong details and for an account that isn't a super-admin. */
const REFUSED = 'These details don’t open the console.';

/** The painting's ink, as the browser reports it. */
const INK = 'rgb(16, 48, 42)';

/** A phone held upright. */
const PHONE = { width: 390, height: 844 };

const main = (page: Page) => page.getByRole('main');
const title = (page: Page) => page.getByRole('heading', { level: 1, name: 'Xomoni console' });
const email = (page: Page) => page.getByRole('textbox', { name: 'Email', exact: true });
const open = (page: Page) => page.getByRole('button', { name: 'Open the console' });
/** The form's own message (Next.js's route announcer is an alert too, outside the page's main). */
const formAlert = (page: Page) => main(page).getByRole('alert');
/** A part of the scene behind the page. */
const part = (page: Page, name: string) => main(page).locator(`[data-part="${name}"]`).first();

/** A computed style of an element. */
const style = (locator: Locator, property: 'color' | 'backgroundColor' | 'animationPlayState') =>
  locator.evaluate((element, name) => getComputedStyle(element)[name], property);

/** How far the page scrolls sideways: 0 when it fits the screen. */
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Fills the form and presses *Open the console* once the security check lets it. */
async function signIn(page: Page, address: string, password: string, path = SIGN_IN): Promise<void> {
  await page.goto(path);
  await email(page).fill(address);
  await passwordInput(page).fill(password);
  await submit(page, 'Open the console');
}

/** A new super-admin's email. */
async function superadmin(label: string): Promise<string> {
  const address = uniqueEmail(label);
  await makeSuperadmin(await createConfirmedUser(address, PASSWORD));
  return address;
}

test.describe('the console’s sign-in, painted as the home page is (#603)', { tag: '@task-603' }, () => {
  test('S603-01 the page is the home page’s painting: the door, the stairs and the traveller, the form on glass', async ({
    page,
  }) => {
    await page.goto(SIGN_IN);
    await expect(title(page)).toBeVisible();
    await expect(main(page)).toContainText('For Xomoni’s team');
    await expect(main(page)).toContainText('Sign in with your Xomoni account.');
    for (const name of ['door', 'door-light', 'stairs', 'traveller']) await expect(part(page, name)).toBeInViewport();
    // The form is beside the door, never over it.
    const [form, door] = await Promise.all([open(page).boundingBox(), part(page, 'door').boundingBox()]);
    expect(form && door && form.x + form.width < door.x).toBe(true);
    await expect(email(page)).toBeInViewport();
    await expect(open(page)).toBeInViewport();
    expect(await sideways(page)).toBe(0);
  });

  test('S603-02 a super-admin signs in and the console opens', async ({ page }) => {
    await signIn(page, await superadmin('sky-admin'), PASSWORD);
    await expect(page).toHaveURL(/\/product$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
  });

  test('S603-03 sent here from a console page, a super-admin is taken back to it', async ({ page }) => {
    const address = await superadmin('sky-next');
    await page.goto('/product/users');
    await expect(page).toHaveURL(/\/product\/login\?next=%2Fproduct%2Fusers$/);
    await expect(title(page)).toBeVisible();
    await email(page).fill(address);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Open the console');
    await expect(page).toHaveURL((url) => url.pathname === '/product/users');
  });

  test('S603-04 someone who isn’t on the team is shown the way to their own sign-in', async ({ page }) => {
    await page.goto(SIGN_IN);
    await expect(main(page)).toContainText('Not on the team?');
    await main(page).getByRole('link', { name: 'Sign in to your account' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  });

  test('S603-05 a wrong password is refused on the card, and the page stays', async ({ page }) => {
    const address = await superadmin('sky-wrong');
    await signIn(page, address, 'not the password 1');
    await expect(formAlert(page)).toHaveText(REFUSED);
    await expect(page).toHaveURL(/\/product\/login$/);
    await expect(email(page)).toHaveValue(address);
    await expect(title(page)).toBeVisible();
  });

  test('S603-06 with nothing typed, the form asks for an email and a password', async ({ page }) => {
    await page.goto(SIGN_IN);
    await submit(page, 'Open the console');
    await expect(formAlert(page)).toHaveText('Enter your email and password.');
    await expect(page).toHaveURL(/\/product\/login$/);
  });

  test('S603-07 with only an email typed, the form asks for both', async ({ page }) => {
    await page.goto(SIGN_IN);
    await email(page).fill(uniqueEmail('sky-half'));
    await submit(page, 'Open the console');
    await expect(formAlert(page)).toHaveText('Enter your email and password.');
  });

  test('S603-08 an email no account has gets the same answer as a wrong password', async ({ page }) => {
    await signIn(page, uniqueEmail('sky-nobody'), PASSWORD);
    await expect(formAlert(page)).toHaveText(REFUSED);
  });

  test('S603-09 when Supabase can’t be reached, the form says so and nothing opens', async ({ page }) => {
    const address = await superadmin('sky-offline');
    await page.route('**/auth/v1/token**', (route) => route.abort());
    await signIn(page, address, PASSWORD);
    await expect(formAlert(page)).toHaveText('Something went wrong on our side. Try again in a moment.');
    await expect(page).toHaveURL(/\/product\/login$/);

    // Once it is back, the same form opens the console.
    await page.unroute('**/auth/v1/token**');
    await submit(page, 'Open the console');
    await expect(page).toHaveURL(/\/product$/);
  });

  test('S603-10 too many attempts are told to wait', async ({ page }) => {
    await page.route('**/auth/v1/token**', (route) =>
      route.fulfill({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify({ code: 429, error_code: 'over_request_rate_limit', msg: 'Request rate limit reached' }),
      }),
    );
    await signIn(page, uniqueEmail('sky-limited'), PASSWORD);
    await expect(formAlert(page)).toHaveText('Too many attempts. Wait a minute and try again.');
  });

  test('S603-11 when the security check can’t load, the form says so and offers a retry', async ({ page }) => {
    await page.route('https://challenges.cloudflare.com/**', (route) => route.abort());
    await page.goto(SIGN_IN);
    await expect(page.getByText('The security check didn’t finish.')).toBeVisible({ timeout: 30_000 });
    await expect(open(page)).toBeDisabled();
    // The painting and the form are there all the same.
    await expect(part(page, 'door')).toBeInViewport();
    await expect(email(page)).toBeVisible();

    await page.unroute('https://challenges.cloudflare.com/**');
    await page.getByRole('button', { name: 'try again' }).click();
    await expect(open(page)).toBeEnabled({ timeout: 30_000 });
  });

  test('S603-12 an ordinary account is refused exactly like a wrong password, and signed out again', async ({
    page,
  }) => {
    const address = uniqueEmail('sky-stranger');
    await createConfirmedUser(address, PASSWORD);
    await signIn(page, address, PASSWORD);
    await expect(formAlert(page)).toHaveText(REFUSED);
    await expect(page).toHaveURL(/\/product\/login$/);

    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
  });

  test('S603-13 a next that leaves the site is not followed: the console’s overview opens', async ({ page }) => {
    await signIn(page, await superadmin('sky-evil'), PASSWORD, `${SIGN_IN}?next=https%3A%2F%2Fevil.example%2F`);
    await expect(page).toHaveURL('http://localhost:3000/product');
  });

  test('S603-14 the painting, its fonts and the logo come from xomoni.com, and the password never reaches the address', async ({
    page,
    baseURL,
  }) => {
    const hosts = new Set<string>();
    page.on('request', (request) => {
      const url = new URL(request.url());
      // Requests over the network only: a `data:` or `blob:` address asks no one.
      if (url.protocol.startsWith('http')) hosts.add(url.host);
    });
    const address = await superadmin('sky-private');
    await signIn(page, address, 'not the password 1');
    await expect(formAlert(page)).toHaveText(REFUSED);

    const site = new URL(baseURL ?? 'http://localhost:3000').host;
    const supabase = new URL(process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321').host;
    // The site itself, Supabase Auth for the sign-in, and Cloudflare for the security check: no font or image service.
    expect([...hosts].filter((host) => ![site, supabase, 'challenges.cloudflare.com'].includes(host))).toEqual([]);
    await expect(passwordInput(page)).toHaveAttribute('type', 'password');
    expect(page.url()).not.toContain('password');
    expect(new URL(page.url()).search).toBe('');
  });

  test('S603-15 on a first visit the fields are empty, nothing is wrong, and the button waits for the security check', async ({
    page,
  }) => {
    await page.goto(SIGN_IN);
    await expect(email(page)).toHaveValue('');
    await expect(passwordInput(page)).toHaveValue('');
    await expect(formAlert(page)).toHaveCount(0);
    await expect(open(page)).toBeEnabled({ timeout: 30_000 });
    await expect(main(page).getByText('Running a quick security check…')).toHaveCount(0);
  });

  test.describe('with JavaScript turned off', () => {
    test.use({ javaScriptEnabled: false });

    test('S603-16 the painting, the title and the way to the other sign-in show, with a note to turn JavaScript on', async ({
      page,
    }) => {
      await page.goto(SIGN_IN);
      await expect(title(page)).toBeVisible();
      await expect(part(page, 'door')).toBeVisible();
      await expect(part(page, 'traveller')).toBeVisible();
      // Playwright's text matchers skip <noscript>, so its note is read from the element itself.
      const note = main(page).locator('noscript p');
      await expect(note).toBeVisible();
      expect(await note.evaluate((element) => element.textContent)).toContain('Turn on JavaScript to continue');
      await expect(main(page).getByRole('link', { name: 'Sign in to your account' })).toHaveAttribute('href', '/login');
    });
  });

  test('S603-17 after a refusal, trying again clears the message, and the right password opens the console', async ({
    page,
  }) => {
    const address = await superadmin('sky-retry');
    await signIn(page, address, 'not the password 1');
    await expect(formAlert(page)).toHaveText(REFUSED);

    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Open the console');
    await expect(page).toHaveURL(/\/product$/);
    await expect(page.getByText(REFUSED)).toHaveCount(0);
  });

  test('S603-18 the password can be shown and hidden again', async ({ page }) => {
    await page.goto(SIGN_IN);
    await passwordInput(page).fill(PASSWORD);
    await expect(passwordInput(page)).toHaveAttribute('type', 'password');
    await main(page).getByRole('button', { name: 'Show password' }).click();
    await expect(passwordInput(page)).toHaveAttribute('type', 'text');
    await expect(passwordInput(page)).toHaveValue(PASSWORD);
    await main(page).getByRole('button', { name: 'Hide password' }).click();
    await expect(passwordInput(page)).toHaveAttribute('type', 'password');
  });

  test('S603-19 leaving by the logo goes home, still signed out', async ({ page }) => {
    await page.goto(SIGN_IN);
    await email(page).fill(uniqueEmail('sky-leaving'));
    await main(page).getByRole('link', { name: 'Xomoni', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/product');
    await expect(page).toHaveURL(/\/product\/login\?next=%2Fproduct$/);
    await expect(email(page)).toHaveValue('');
  });

  test('S603-20 with the keyboard alone: the logo, the email, the password, its switch, the button, then the link', async ({
    page,
  }) => {
    const address = await superadmin('sky-keys');
    await page.goto(SIGN_IN);
    await expect(open(page)).toBeEnabled({ timeout: 30_000 });

    await page.keyboard.press('Tab');
    await expect(main(page).getByRole('link', { name: 'Xomoni', exact: true })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(email(page)).toBeFocused();
    await page.keyboard.type(address);
    await page.keyboard.press('Tab');
    await expect(passwordInput(page)).toBeFocused();
    await page.keyboard.type(PASSWORD);
    await page.keyboard.press('Tab');
    await expect(main(page).getByRole('button', { name: 'Show password' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(open(page)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(main(page).getByRole('link', { name: 'Sign in to your account' })).toBeFocused();

    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/product$/);
  });

  /** axe's look at the page as it opens, with a refusal shown, and at a phone's width. */
  async function expectAccessible(page: Page, label: string): Promise<void> {
    await page.goto(SIGN_IN);
    await expect(open(page)).toBeEnabled({ timeout: 30_000 });
    await expectNoSeriousA11yViolations(page);

    await email(page).fill(uniqueEmail(label));
    await passwordInput(page).fill(PASSWORD);
    await open(page).click();
    await expect(formAlert(page)).toHaveText(REFUSED);
    await expectNoSeriousA11yViolations(page);

    await page.setViewportSize(PHONE);
    await expect(title(page)).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  }

  test.describe('in light mode', () => {
    test.use({ colorScheme: 'light' });

    test('S603-21 no serious accessibility violation in light mode, on a computer and a phone, with a refusal shown', async ({
      page,
    }) => {
      await expectAccessible(page, 'sky-axe-light');
    });
  });

  test.describe('in dark mode', () => {
    test.use({ colorScheme: 'dark' });

    test('S603-22 no serious accessibility violation in dark mode, on a computer and a phone, with a refusal shown', async ({
      page,
    }) => {
      await expectAccessible(page, 'sky-axe-dark');
    });
  });

  test.describe('on a dark system', () => {
    test.use({ colorScheme: 'dark' });

    test('S603-23 the page is the same painting: the words stay in its ink, the button in its orange', async ({
      page,
    }) => {
      await page.goto(SIGN_IN);
      await expect(open(page)).toBeEnabled({ timeout: 30_000 });
      expect(await style(title(page), 'color')).toBe(INK);
      expect(await style(main(page).getByText('Email', { exact: true }), 'color')).toBe(INK);
      expect(await style(email(page), 'color')).toBe(INK);
      expect(await style(main(page).getByRole('link', { name: 'Xomoni', exact: true }), 'color')).toBe(INK);
      expect(await style(main(page).getByRole('link', { name: 'Sign in to your account' }), 'color')).toBe(INK);
      // The button fades from its disabled grey to the orange once the security check enables it: read it settled.
      await expect.poll(() => style(open(page), 'backgroundColor')).toBe('rgb(194, 74, 28)');
      expect(await style(open(page), 'color')).toBe('rgb(255, 248, 238)');
    });
  });

  test('S603-24 nothing on the page moves, so there is nothing to pause', async ({ page }) => {
    await page.goto(SIGN_IN);
    await expect(part(page, 'cloud-near')).toBeVisible();
    for (const name of ['cloud-near', 'cloud-far', 'halo', 'door-light'])
      expect(await style(part(page, name), 'animationPlayState'), name).toBe('paused');
    await expect(page.locator('[data-motion]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /motion/i })).toHaveCount(0);
  });

  test.describe('on a phone', () => {
    test.use({ viewport: PHONE });

    test('S603-25 the title, the door, the traveller and the first field are on the first screen, and nothing scrolls sideways', async ({
      page,
    }) => {
      await page.goto(SIGN_IN);
      await expect(title(page)).toBeInViewport();
      for (const name of ['door', 'traveller']) await expect(part(page, name)).toBeInViewport();
      await expect(email(page)).toBeInViewport();
      expect(await sideways(page)).toBe(0);
      // The scene is above the form, not behind it.
      const [door, field] = await Promise.all([part(page, 'door').boundingBox(), email(page).boundingBox()]);
      expect(door && field && door.y < field.y).toBe(true);

      await page.setViewportSize({ width: 320, height: 640 });
      await expect(title(page)).toBeVisible();
      expect(await sideways(page)).toBe(0);
      await open(page).scrollIntoViewIfNeeded();
      await expect(open(page)).toBeInViewport();
    });
  });

  test('S603-26 a super-admin already signed in goes straight on, after a reload too', async ({ page }) => {
    await signIn(page, await superadmin('sky-stays'), PASSWORD);
    await expect(page).toHaveURL(/\/product$/);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
    await page.goto(SIGN_IN);
    await expect(page).toHaveURL(/\/product$/);
  });

  test('S603-27 a reload after a refusal starts the form afresh', async ({ page }) => {
    await signIn(page, uniqueEmail('sky-afresh'), PASSWORD);
    await expect(formAlert(page)).toHaveText(REFUSED);
    await page.reload();
    await expect(title(page)).toBeVisible();
    await expect(formAlert(page)).toHaveCount(0);
    await expect(passwordInput(page)).toHaveValue('');
  });
});
