import type { Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { createConfirmedUser } from './support/admin';
import { PASSWORD, signInToDashboard, uniqueEmail } from './support/flows';
import { hydrated } from './support/hydration';
import { expect, test } from './support/test';

// The site opens light; the person chooses Dark or System (docs/scenarios/640-light-by-default.md, #640, ADR-0064).
// The choice is kept in this browser's localStorage under `xomoni-theme`, and the head script draws it before the
// first paint. Pages are checked by what a person sees: the body's background (light #f4f4f1, dark #0d0d0d) and the
// page's Fluent background variable, with `<html data-theme>` as the page's own word for the theme drawn.

const KEY = 'xomoni-theme';
const LIGHT_BODY = 'rgb(244, 244, 241)';
const DARK_BODY = 'rgb(13, 13, 13)';
const PHONE = { width: 390, height: 844 };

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

/** The footer's theme switch, once React drives it. */
async function footerSwitch(page: Page) {
  const group = page.getByRole('contentinfo').getByRole('radiogroup', { name: 'Theme' });
  await hydrated(group.getByRole('radio', { name: 'Light' }));
  return group;
}

/** Stores `value` as the choice before any page of the site runs. */
async function storeBeforeLoad(page: Page, value: string) {
  await page.addInitScript(
    ([key, stored]) => {
      if (!window.localStorage.getItem(`${key}-seeded`)) {
        window.localStorage.setItem(key, stored);
        window.localStorage.setItem(`${key}-seeded`, '1');
      }
    },
    [KEY, value] as const,
  );
}

/** Stops the site's JavaScript bundles, so the page shows only what its HTML and head script draw: the first paint. */
async function withoutBundles(page: Page) {
  await page.route('**/_next/static/**/*.js', (route) => route.abort());
}

test.describe('the site opens light (#640)', { tag: ['@task-640'] }, () => {
  test.use({ colorScheme: 'dark' });

  test('S640-01 a visitor on a dark system sees the site light', async ({ page }) => {
    await page.goto('/privacy');
    await expectDrawn(page, 'light');
    await expect((await footerSwitch(page)).getByRole('radio', { name: 'Light' })).toBeChecked();
  });

  test('S640-02 choosing Dark in the footer draws the page dark at once', async ({ page }) => {
    await page.goto('/privacy');
    await (await footerSwitch(page)).getByRole('radio', { name: 'Dark' }).check();
    await expectDrawn(page, 'dark');
    expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBe('dark');
  });

  test('S640-03 choosing System follows the system: dark here, light on a light one', async ({ page }) => {
    await page.goto('/terms');
    await (await footerSwitch(page)).getByRole('radio', { name: 'System' }).check();
    await expectDrawn(page, 'dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await expectDrawn(page, 'light');
  });

  test('S640-04 an unknown stored value shows the site light, with Light chosen', async ({ page }) => {
    await storeBeforeLoad(page, 'neon');
    await page.goto('/privacy');
    await expectDrawn(page, 'light');
    await expect((await footerSwitch(page)).getByRole('radio', { name: 'Light' })).toBeChecked();
  });

  test('S640-05 a stored value in other letters (DARK) is not a choice: the site stays light', async ({ page }) => {
    await storeBeforeLoad(page, 'DARK');
    await page.goto('/privacy');
    await expectDrawn(page, 'light');
  });

  test('S640-23 a value stored as JSON ("dark", quoted) is not a choice: the site stays light', async ({ page }) => {
    await storeBeforeLoad(page, JSON.stringify('dark'));
    await page.goto('/privacy');
    await expectDrawn(page, 'light');
    await expect((await footerSwitch(page)).getByRole('radio', { name: 'Light' })).toBeChecked();
  });

  test('S640-06 storage that refuses the theme’s value still shows the site light, and the switch still works', async ({
    page,
  }) => {
    // Only the theme's key is refused, so the test proves the theme's own fallback, not the rest of the site's.
    await page.addInitScript((key) => {
      const getItem = Storage.prototype.getItem;
      Storage.prototype.getItem = function (this: Storage, name: string) {
        if (name === key) throw new DOMException('denied', 'SecurityError');
        return getItem.call(this, name);
      };
    }, KEY);
    await page.goto('/privacy');
    await expectDrawn(page, 'light');
    await (await footerSwitch(page)).getByRole('radio', { name: 'Dark' }).check();
    await expectDrawn(page, 'dark');
  });

  test('S640-07 the chosen theme is painted even when the site’s scripts never load', async ({ page }) => {
    await storeBeforeLoad(page, 'dark');
    await withoutBundles(page);
    await page.goto('/privacy');
    await expectDrawn(page, 'dark');
  });

  test('S640-08 a browser that refuses to save the choice still changes the page, which opens light again later', async ({
    page,
  }) => {
    await page.addInitScript((key) => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (this: Storage, name: string, value: string) {
        if (name === key) throw new DOMException('full', 'QuotaExceededError');
        setItem.call(this, name, value);
      };
    }, KEY);
    await page.goto('/privacy');
    const group = await footerSwitch(page);
    await group.getByRole('radio', { name: 'Dark' }).check();
    await expectDrawn(page, 'dark');
    await expect(group.getByRole('radio', { name: 'Dark' })).toBeChecked();
    await page.reload();
    await expectDrawn(page, 'light');
  });

  test('S640-09 System draws light when the browser can’t say its mode', async ({ page }) => {
    await storeBeforeLoad(page, 'system');
    await page.addInitScript(() => {
      window.matchMedia = () => {
        throw new Error('no matchMedia');
      };
    });
    await page.goto('/privacy');
    await expectDrawn(page, 'light');
  });

  test('S640-10 the head script runs under the Content-Security-Policy and Trusted Types with nothing blocked', async ({
    page,
  }) => {
    // The test's own guard fails it on any CSP or Trusted Types violation on the site (`support/test.ts`).
    await storeBeforeLoad(page, 'dark');
    await page.goto('/privacy');
    await expectDrawn(page, 'dark');
    await page.reload();
    await expectDrawn(page, 'dark');
  });

  test('S640-11 the choice never leaves the browser: no request or cookie carries it', async ({ page, context }) => {
    const carried: string[] = [];
    page.on('request', (request) => {
      const text = `${request.url()} ${request.postData() ?? ''} ${request.headers().cookie ?? ''}`;
      if (text.includes(KEY)) carried.push(request.url());
    });
    await page.goto('/privacy');
    await (await footerSwitch(page)).getByRole('radio', { name: 'Dark' }).check();
    await page.goto('/terms');
    await expectDrawn(page, 'dark');
    expect(carried).toEqual([]);
    expect((await context.cookies()).map((c) => c.name)).not.toContain(KEY);
  });

  test('S640-12 another person’s browser doesn’t take this one’s choice', async ({ page, browser }) => {
    await page.goto('/privacy');
    await (await footerSwitch(page)).getByRole('radio', { name: 'Dark' }).check();
    await expectDrawn(page, 'dark');
    const other = await browser.newContext({ colorScheme: 'dark' });
    const theirs = await other.newPage();
    // A context made in the test takes none of the project's options, its base URL included.
    await theirs.goto(new URL('/privacy', page.url()).href);
    await expectDrawn(theirs, 'light');
    await other.close();
  });

  test('S640-13 a first visit writes nothing until the visitor chooses', async ({ page }) => {
    await page.goto('/');
    await footerSwitch(page);
    expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBeNull();
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-theme-preference'))).toBe('light');
  });

  test('S640-14 the first paint is light on a dark system, before any script of the site runs', async ({ page }) => {
    await withoutBundles(page);
    await page.goto('/terms');
    await expectDrawn(page, 'light');
  });

  test('S640-15 going back to Light undoes Dark, and stays after a reload', async ({ page }) => {
    await page.goto('/privacy');
    const group = await footerSwitch(page);
    await group.getByRole('radio', { name: 'Dark' }).check();
    await expectDrawn(page, 'dark');
    await group.getByRole('radio', { name: 'Light' }).check();
    await expectDrawn(page, 'light');
    await page.reload();
    await expectDrawn(page, 'light');
    expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBe('light');
  });

  test('S640-16 leaving System for Light stops following the system', async ({ page }) => {
    await page.goto('/privacy');
    const group = await footerSwitch(page);
    await group.getByRole('radio', { name: 'System' }).check();
    await expectDrawn(page, 'dark');
    await group.getByRole('radio', { name: 'Light' }).check();
    await expectDrawn(page, 'light');
    await page.emulateMedia({ colorScheme: 'light' });
    await page.emulateMedia({ colorScheme: 'dark' });
    await expectDrawn(page, 'light');
  });

  test('S640-17 the switch works by keyboard alone, as one radio group named Theme', async ({ page }) => {
    await page.goto('/privacy');
    const group = await footerSwitch(page);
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

  test('S640-18 the page has no serious accessibility violation in either theme', async ({ page }) => {
    await page.goto('/privacy');
    await footerSwitch(page);
    await expectNoSeriousA11yViolations(page);
    await (await footerSwitch(page)).getByRole('radio', { name: 'Dark' }).check();
    await expectDrawn(page, 'dark');
    await expectNoSeriousA11yViolations(page);
  });

  test.describe('on a phone', () => {
    test.use({ viewport: PHONE });

    test('S640-19 on a phone the footer’s switch is in reach and works', async ({ page }) => {
      await page.goto('/privacy');
      const dark = (await footerSwitch(page)).getByRole('radio', { name: 'Dark' });
      await dark.scrollIntoViewIfNeeded();
      await expect(dark).toBeInViewport();
      await dark.check();
      await expectDrawn(page, 'dark');
    });
  });

  test('S640-20 Dark stays through a reload, another page and a second tab', async ({ page, context }) => {
    await page.goto('/privacy');
    await (await footerSwitch(page)).getByRole('radio', { name: 'Dark' }).check();
    await page.reload();
    await expectDrawn(page, 'dark');
    await page.getByRole('contentinfo').getByRole('link', { name: 'Terms', exact: true }).click();
    await expect(page).toHaveURL(/\/terms$/);
    await expectDrawn(page, 'dark');
    const second = await context.newPage();
    await second.goto('/risks');
    await expectDrawn(second, 'dark');
    await expect((await footerSwitch(second)).getByRole('radio', { name: 'Dark' })).toBeChecked();
  });

  test('S640-21 the account page’s Appearance shows the same choice, and a change there holds site-wide', async ({
    page,
  }) => {
    const email = uniqueEmail('theme');
    await createConfirmedUser(email, PASSWORD);
    await signInToDashboard(page, email, PASSWORD);
    await page.goto('/account');
    const appearance = page.getByRole('region', { name: 'Appearance' });
    const group = appearance.getByRole('radiogroup', { name: 'Theme' });
    await hydrated(group.getByRole('radio', { name: 'Light' }));
    await expect(group.getByRole('radio', { name: 'Light' })).toBeChecked();
    await expectDrawn(page, 'light');
    await group.getByRole('radio', { name: 'Dark' }).check();
    await expectDrawn(page, 'dark');
    await page.goto('/privacy');
    await expectDrawn(page, 'dark');
  });

  test('S640-22 the home page’s painting is the same in either theme', async ({ page }) => {
    const hero = () =>
      page.evaluate(() => {
        const section = document.querySelector('main section');
        const look = section ? getComputedStyle(section) : null;
        return look ? [look.backgroundImage, look.backgroundColor, look.color].join(' | ') : null;
      });
    await page.goto('/');
    await footerSwitch(page);
    const light = await hero();
    expect(light).not.toBeNull();
    await (await footerSwitch(page)).getByRole('radio', { name: 'Dark' }).check();
    await expectDrawn(page, 'dark');
    expect(await hero()).toBe(light);
  });
});
