import type { BrowserContext, Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { createConfirmedUser } from './support/admin';
import { PASSWORD, signInToDashboard, signOut, uniqueEmail } from './support/flows';
import { hydrated } from './support/hydration';
import { expect, test } from './support/test';

// The site is light for anyone not signed in; a signed-in person chooses Light, Dark or System under Appearance on
// their account page, and the choice holds while they are signed in (docs/scenarios/640-light-by-default.md, #640,
// ADR-0065). The choice is kept in this browser's localStorage under `xomoni-theme:<account id>`; the head script draws
// it before the first paint only while the `xomoni-signed-in` marker and Supabase's session cookie are both there.
// Pages are checked by what a person sees: the body's background (Sky material's mist #F3F5F8 in light, its night
// ground #161B3D in dark, ADR-0064), with `<html data-theme>` as the page's own word for the theme drawn.

const KEY = 'xomoni-theme';
const MARKER = 'xomoni-signed-in';
const LIGHT_BODY = 'rgb(243, 245, 248)';
const DARK_BODY = 'rgb(22, 27, 61)';
const PHONE = { width: 390, height: 844 };
/** An account id of no one here: what a leftover or forged marker would hold. */
const SOMEONE = '4b7c1f3e-0000-4000-8000-000000000640';

/** The theme the page shows: `<html data-theme>` and the body's background. */
async function drawn(page: Page) {
  return page.evaluate(() => ({
    theme: document.documentElement.getAttribute('data-theme'),
    body: getComputedStyle(document.body).backgroundColor,
  }));
}

/** Expects the page to show `theme`, both by its attribute and by what is painted. */
async function expectDrawn(page: Page, theme: 'light' | 'dark') {
  await expect.poll(() => drawn(page)).toEqual({ theme, body: theme === 'dark' ? DARK_BODY : LIGHT_BODY });
}

/** The marker cookie's value in `context`; undefined when there is none. */
async function marker(context: BrowserContext) {
  return (await context.cookies()).find((cookie) => cookie.name === MARKER)?.value;
}

/** A new account, signed in on `page`; resolves once the page has marked the browser signed in. Returns its id. */
async function signInFresh(page: Page, label = 'theme') {
  const email = uniqueEmail(label);
  const id = await createConfirmedUser(email, PASSWORD);
  await signInToDashboard(page, email, PASSWORD);
  await expect.poll(() => marker(page.context())).toBe(id);
  return { email, id };
}

/** The account page's theme switch, once React drives it. */
async function appearance(page: Page) {
  await page.goto('/account');
  const group = page.getByRole('region', { name: 'Appearance' }).getByRole('radiogroup', { name: 'Theme' });
  await hydrated(group.getByRole('radio', { name: 'Light' }));
  return group;
}

/** Stores each `key → value` before any page of the site runs, once per test. */
async function storeBeforeLoad(page: Page, entries: Record<string, string>) {
  await page.addInitScript((stored) => {
    if (window.localStorage.getItem('e2e-seeded')) return;
    for (const [key, value] of Object.entries(stored)) window.localStorage.setItem(key, value);
    window.localStorage.setItem('e2e-seeded', '1');
  }, entries);
}

/** Stops the site's JavaScript bundles, so the page shows only what its HTML and head script draw: the first paint. */
async function withoutBundles(page: Page) {
  await page.route('**/_next/static/**/*.js', (route) => route.abort());
}

/** Expects the footer to hold no theme control. */
async function expectNoFooterSwitch(page: Page) {
  const footer = page.getByRole('contentinfo');
  await expect(footer).toBeVisible();
  await expect(footer.getByRole('radiogroup')).toHaveCount(0);
  await expect(footer.getByRole('radio')).toHaveCount(0);
  await expect(footer.locator('[data-theme-switch]')).toHaveCount(0);
}

test.describe('the site is light; the signed-in person chooses (#640)', { tag: ['@task-640'] }, () => {
  test.describe.configure({ timeout: 90_000 });
  test.use({ colorScheme: 'dark' });

  test('S640-01 a visitor on a dark system sees the site light, and the footer has no theme control', async ({
    page,
  }) => {
    await page.goto('/privacy');
    await expectDrawn(page, 'light');
    await expectNoFooterSwitch(page);
    await page.goto('/');
    await expectNoFooterSwitch(page);
  });

  test('S640-02 a signed-in person chooses Dark under Appearance: the page and the next are dark', async ({ page }) => {
    const { id } = await signInFresh(page);
    const group = await appearance(page);
    await group.getByRole('radio', { name: 'Dark' }).check();
    await expectDrawn(page, 'dark');
    expect(await page.evaluate((key) => localStorage.getItem(key), `${KEY}:${id}`)).toBe('dark');
    await page.goto('/privacy');
    await expectDrawn(page, 'dark');
    await expectNoFooterSwitch(page);
  });

  test('S640-03 a signed-in person chooses System: dark here, light on a light system', async ({ page }) => {
    await signInFresh(page);
    await (await appearance(page)).getByRole('radio', { name: 'System' }).check();
    await expectDrawn(page, 'dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await expectDrawn(page, 'light');
  });

  test('S640-04 signed out, a stored Dark is ignored: the site is light', async ({ page, context }) => {
    // A browser where someone chose Dark, then signed out; the marker even left behind, but no session.
    await storeBeforeLoad(page, { [`${KEY}:${SOMEONE}`]: 'dark', [KEY]: 'dark' });
    await page.goto('/privacy');
    await context.addCookies([{ name: MARKER, value: SOMEONE, url: page.url() }]);
    await page.reload();
    await expectDrawn(page, 'light');
    await withoutBundles(page);
    await page.goto('/terms');
    await expectDrawn(page, 'light');
  });

  test('S640-05 signed in with Dark, the page is dark from its first paint, through a reload and a second tab', async ({
    page,
    context,
  }) => {
    await signInFresh(page);
    await (await appearance(page)).getByRole('radio', { name: 'Dark' }).check();
    await page.reload();
    await expectDrawn(page, 'dark');
    const second = await context.newPage();
    await withoutBundles(second);
    await second.goto('/risks');
    await expectDrawn(second, 'dark');
  });

  test('S640-06 signing out makes the site light again; signing back in brings the choice back', async ({
    page,
    context,
  }) => {
    const { email, id } = await signInFresh(page);
    await (await appearance(page)).getByRole('radio', { name: 'Dark' }).check();
    await expectDrawn(page, 'dark');
    await signOut(page);
    await expectDrawn(page, 'light');
    expect(await marker(context)).toBeUndefined();
    await page.goto('/privacy');
    await expectDrawn(page, 'light');
    // The choice stays in this browser for the person's next sign-in, unread while they are out.
    expect(await page.evaluate((key) => localStorage.getItem(key), `${KEY}:${id}`)).toBe('dark');
    await signInToDashboard(page, email, PASSWORD);
    await expect.poll(() => marker(context)).toBe(id);
    await page.goto('/privacy');
    await expectDrawn(page, 'dark');
  });

  test('S640-07 the marker without a session draws light, whatever it names', async ({ page, context }) => {
    await storeBeforeLoad(page, { [`${KEY}:${SOMEONE}`]: 'dark' });
    await page.goto('/privacy');
    await context.addCookies([{ name: MARKER, value: SOMEONE, url: page.url() }]);
    await withoutBundles(page);
    await page.reload();
    await expectDrawn(page, 'light');
  });

  test('S640-08 another account signing in on this browser doesn’t take the first one’s Dark', async ({ page }) => {
    await signInFresh(page, 'theme-first');
    await (await appearance(page)).getByRole('radio', { name: 'Dark' }).check();
    await expectDrawn(page, 'dark');
    await signOut(page);
    await signInFresh(page, 'theme-second');
    await page.goto('/privacy');
    await expectDrawn(page, 'light');
    await expect((await appearance(page)).getByRole('radio', { name: 'Light' })).toBeChecked();
  });

  test('S640-09 an unknown stored value (neon) shows the site light, with Light chosen', async ({ page }) => {
    const { id } = await signInFresh(page);
    await page.evaluate((key) => localStorage.setItem(key, 'neon'), `${KEY}:${id}`);
    await page.goto('/privacy');
    await expectDrawn(page, 'light');
    await expect((await appearance(page)).getByRole('radio', { name: 'Light' })).toBeChecked();
  });

  test('S640-10 a stored value in other letters (DARK) or as JSON is not a choice: the site stays light', async ({
    page,
  }) => {
    const { id } = await signInFresh(page);
    for (const value of ['DARK', JSON.stringify('dark')]) {
      await page.evaluate(([key, stored]) => localStorage.setItem(key, stored), [`${KEY}:${id}`, value] as const);
      await page.goto('/privacy');
      await expectDrawn(page, 'light');
    }
  });

  test('S640-11 a marker that is not an account id draws light, and no storage is read under it', async ({
    page,
    context,
  }) => {
    await signInFresh(page);
    await page.evaluate((key) => localStorage.setItem(key, 'dark'), `${KEY}:`);
    await context.addCookies([{ name: MARKER, value: '../../x', url: page.url() }]);
    await withoutBundles(page);
    await page.goto('/privacy');
    await expectDrawn(page, 'light');
  });

  test('S640-12 storage that refuses the theme’s key shows the site light, and the switch still works', async ({
    page,
  }) => {
    const { id } = await signInFresh(page);
    // Only the theme's key is refused, so the test proves the theme's own fallback, not the rest of the site's.
    await page.addInitScript((key) => {
      const getItem = Storage.prototype.getItem;
      Storage.prototype.getItem = function (this: Storage, name: string) {
        if (name === key) throw new DOMException('denied', 'SecurityError');
        return getItem.call(this, name);
      };
    }, `${KEY}:${id}`);
    const group = await appearance(page);
    await expectDrawn(page, 'light');
    await group.getByRole('radio', { name: 'Dark' }).check();
    await expectDrawn(page, 'dark');
  });

  test('S640-13 a browser that refuses to save the choice still changes the page, which opens light again', async ({
    page,
  }) => {
    const { id } = await signInFresh(page);
    await page.addInitScript((key) => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (this: Storage, name: string, value: string) {
        if (name === key) throw new DOMException('full', 'QuotaExceededError');
        setItem.call(this, name, value);
      };
    }, `${KEY}:${id}`);
    const group = await appearance(page);
    await group.getByRole('radio', { name: 'Dark' }).check();
    await expectDrawn(page, 'dark');
    await expect(group.getByRole('radio', { name: 'Dark' })).toBeChecked();
    await page.reload();
    await expectDrawn(page, 'light');
  });

  test('S640-14 System draws light when the browser can’t say its mode', async ({ page }) => {
    const { id } = await signInFresh(page);
    await page.evaluate((key) => localStorage.setItem(key, 'system'), `${KEY}:${id}`);
    // Only the dark-mode question is refused, so the test proves the theme's own fallback, not the rest of the site's.
    await page.addInitScript(() => {
      const matchMedia = window.matchMedia.bind(window);
      window.matchMedia = (query: string) => {
        if (query === '(prefers-color-scheme: dark)') throw new Error('no answer');
        return matchMedia(query);
      };
    });
    await page.goto('/privacy');
    await expectDrawn(page, 'light');
  });

  test('S640-15 the head script runs under the Content-Security-Policy and Trusted Types with nothing blocked', async ({
    page,
  }) => {
    // The test's own guard fails it on any CSP or Trusted Types violation on the site (`support/test.ts`).
    await signInFresh(page);
    await (await appearance(page)).getByRole('radio', { name: 'Dark' }).check();
    await page.goto('/privacy');
    await expectDrawn(page, 'dark');
    await page.reload();
    await expectDrawn(page, 'dark');
  });

  test('S640-16 the choice never leaves the browser: no request or cookie carries it', async ({ page, context }) => {
    await signInFresh(page);
    const carried: string[] = [];
    page.on('request', (request) => {
      const text = `${request.url()} ${request.postData() ?? ''} ${request.headers().cookie ?? ''}`;
      if (text.includes(KEY) || /\b(dark|system)\b/.test(request.headers().cookie ?? '')) carried.push(request.url());
    });
    await (await appearance(page)).getByRole('radio', { name: 'Dark' }).check();
    await page.goto('/terms');
    await expectDrawn(page, 'dark');
    expect(carried).toEqual([]);
    const names = (await context.cookies()).map((cookie) => cookie.name);
    expect(names.some((name) => name.startsWith(KEY))).toBe(false);
  });

  test('S640-17 a first visit writes nothing: no stored choice and no marker', async ({ page, context }) => {
    await page.goto('/');
    await hydrated(page.getByRole('contentinfo').getByRole('link', { name: 'Terms', exact: true }));
    expect(
      await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('xomoni-theme'))),
    ).toEqual([]);
    expect(await marker(context)).toBeUndefined();
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-theme-preference'))).toBe('light');
  });

  test('S640-18 a signed-in person who hasn’t chosen sees light, with Light chosen and nothing stored', async ({
    page,
  }) => {
    const { id } = await signInFresh(page);
    const group = await appearance(page);
    await expectDrawn(page, 'light');
    await expect(group.getByRole('radio', { name: 'Light' })).toBeChecked();
    expect(await page.evaluate((key) => localStorage.getItem(key), `${KEY}:${id}`)).toBeNull();
  });

  test('S640-19 going back to Light undoes Dark, and stays after a reload', async ({ page }) => {
    const { id } = await signInFresh(page);
    const group = await appearance(page);
    await group.getByRole('radio', { name: 'Dark' }).check();
    await expectDrawn(page, 'dark');
    await group.getByRole('radio', { name: 'Light' }).check();
    await expectDrawn(page, 'light');
    await page.reload();
    await expectDrawn(page, 'light');
    expect(await page.evaluate((key) => localStorage.getItem(key), `${KEY}:${id}`)).toBe('light');
  });

  test('S640-20 leaving System for Light stops following the system', async ({ page }) => {
    await signInFresh(page);
    const group = await appearance(page);
    await group.getByRole('radio', { name: 'System' }).check();
    await expectDrawn(page, 'dark');
    await group.getByRole('radio', { name: 'Light' }).check();
    await expectDrawn(page, 'light');
    await page.emulateMedia({ colorScheme: 'light' });
    await page.emulateMedia({ colorScheme: 'dark' });
    await expectDrawn(page, 'light');
  });

  test('S640-21 the switch works by keyboard alone, as one radio group named Theme', async ({ page }) => {
    await signInFresh(page);
    const group = await appearance(page);
    const light = group.getByRole('radio', { name: 'Light' });
    await light.focus();
    await expect(light).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(group.getByRole('radio', { name: 'Dark' })).toBeFocused();
    await expect(group.getByRole('radio', { name: 'Dark' })).toBeChecked();
    await expectDrawn(page, 'dark');
    await page.keyboard.press('ArrowRight');
    await expect(group.getByRole('radio', { name: 'System' })).toBeChecked();
  });

  test('S640-22 the account page has no serious accessibility violation in either theme', async ({ page }) => {
    await signInFresh(page);
    const group = await appearance(page);
    await expectNoSeriousA11yViolations(page);
    await group.getByRole('radio', { name: 'Dark' }).check();
    await expectDrawn(page, 'dark');
    await expectNoSeriousA11yViolations(page);
  });

  test.describe('on a phone', () => {
    test.use({ viewport: PHONE });

    test('S640-23 on a phone the Appearance switch is in reach and works', async ({ page }) => {
      await signInFresh(page);
      const dark = (await appearance(page)).getByRole('radio', { name: 'Dark' });
      await dark.scrollIntoViewIfNeeded();
      await expect(dark).toBeInViewport();
      await dark.check();
      await expectDrawn(page, 'dark');
    });
  });

  test('S640-24 the home page’s painting is the same in either theme', async ({ page }) => {
    const hero = () =>
      page.evaluate(() => {
        const section = document.querySelector('main section');
        const look = section ? getComputedStyle(section) : null;
        return look ? [look.backgroundImage, look.backgroundColor, look.color].join(' | ') : null;
      });
    await page.goto('/');
    await expectDrawn(page, 'light');
    const light = await hero();
    expect(light).not.toBeNull();
    await signInFresh(page);
    await (await appearance(page)).getByRole('radio', { name: 'Dark' }).check();
    await page.goto('/');
    await expectDrawn(page, 'dark');
    expect(await hero()).toBe(light);
  });
});
