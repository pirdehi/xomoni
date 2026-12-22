import type { Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { createConfirmedUser } from './support/admin';
import { PASSWORD, signInToDashboard, uniqueEmail } from './support/flows';
import { hydrated } from './support/hydration';
import { expect, test } from './support/test';

// The header and its menus in Sky material (#687, ADR-0064): How it works, Services (Discovery, Brand book, Footprint,
// Planning), Pricing and Resources, then Sign in and Create your account, or Dashboard and the account menu; below
// 960 px, the main menu folds into a drawer. GitHub, Install and Privacy left the header for the footer. Its user
// scenarios: docs/scenarios/687-sky-navbar.md. The look of the header over the home page's painting, clear at the top
// and a paper bar past it, is proven by the hero's tests (e2e/home-hero.spec.ts, S571-04, -05, -26 and -27).

const SUPABASE = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';
const PHONE = { width: 390, height: 844 };
const SERVICES = [
  ['Discovery', '/services/discovery'],
  ['Brand book', '/services/brand-book'],
  ['Footprint', '/services/footprint'],
  ['Planning', '/services/planning'],
] as const;
const MAIN = [
  ['How it works', '/#how'],
  ['Pricing', '/pricing'],
  ['Resources', '/resources'],
] as const;

const banner = (page: Page) => page.getByRole('banner');
const mainNav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const servicesButton = (page: Page) => banner(page).getByRole('button', { name: 'Services', exact: true });
const servicesMenu = (page: Page) => page.getByRole('menu', { name: 'Services' });
const menuButton = (page: Page) => banner(page).getByRole('button', { name: 'Menu', exact: true });
const drawer = (page: Page) => page.getByRole('dialog', { name: 'Menu' });
const accountButton = (page: Page) => banner(page).getByRole('button', { name: /^Account menu for / });

/** Every link in the header, shown or not, its menus' items included (they are `menuitem`s), as [name, href]. */
const headerLinks = (page: Page) =>
  banner(page)
    .locator('a[href]')
    .evaluateAll((links) => links.map((a) => [a.textContent.trim(), a.getAttribute('href') ?? '']));

/** How far the page is wider than its window, in pixels: 0 or less when nothing sticks out. */
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Opens `path` and waits for React to drive the header. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await hydrated(banner(page).getByRole('link', { name: 'Xomoni', exact: true }));
}

/** A new account, signed in on `page`; returns its email. */
async function signedIn(page: Page, label: string): Promise<string> {
  const email = uniqueEmail(label);
  await createConfirmedUser(email, PASSWORD);
  await signInToDashboard(page, email, PASSWORD);
  return email;
}

test.describe('the header on a computer (#687)', { tag: ['@task-687'] }, () => {
  test('S687-01 on an inner page: the paper bar, the main menu, Sign in and Create your account, and no GitHub, Install or Privacy', async ({
    page,
  }) => {
    await open(page, '/pricing');
    await expect(banner(page)).toHaveAttribute('data-look', 'paper');
    for (const [name, href] of MAIN) {
      await expect(mainNav(page).getByRole('link', { name, exact: true })).toHaveAttribute('href', href);
    }
    await expect(servicesButton(page)).toBeVisible();
    await expect(mainNav(page).getByRole('link', { name: 'Pricing' })).toHaveAttribute('aria-current', 'page');
    await expect(mainNav(page).getByRole('link', { name: 'Resources' })).not.toHaveAttribute('aria-current', 'page');
    await expect(banner(page).getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
    await expect(banner(page).getByRole('link', { name: 'Create your account' })).toHaveAttribute('href', '/signup');
    for (const name of ['GitHub', 'Install', 'Privacy']) {
      await expect(banner(page).getByRole('link', { name })).toHaveCount(0);
    }
    await expect(menuButton(page)).toBeHidden();
  });

  test('S687-02 Services opens the four services in the journey’s order, and Discovery leads to its page, marked', async ({
    page,
  }) => {
    await open(page, '/pricing');
    await servicesButton(page).click();
    await expect(servicesButton(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(servicesMenu(page).getByRole('menuitem')).toHaveText(SERVICES.map(([name]) => name));
    for (const [name, href] of SERVICES) {
      await expect(servicesMenu(page).getByRole('menuitem', { name })).toHaveAttribute('href', href);
    }
    await expect(servicesMenu(page).getByRole('menuitem', { name: 'Discovery' })).toBeFocused();
    await servicesMenu(page).getByRole('menuitem', { name: 'Discovery' }).click();
    await expect(page).toHaveURL(/\/services\/discovery$/);
    await expect(servicesMenu(page)).toBeHidden();
    await expect(servicesButton(page)).toHaveAttribute('aria-current', 'page');
    await expect(mainNav(page).getByRole('link', { name: 'Pricing' })).not.toHaveAttribute('aria-current', 'page');
    await servicesButton(page).click();
    await expect(servicesMenu(page).getByRole('menuitem', { name: 'Discovery' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  test('S687-03 signed in: Dashboard and the account menu in place of Sign in and Create your account, the main menu kept', async ({
    page,
  }) => {
    const email = await signedIn(page, 'header687-in');
    await open(page, '/resources');
    await expect(banner(page).getByRole('link', { name: 'Dashboard', exact: true })).toBeVisible();
    await expect(accountButton(page)).toHaveAccessibleName(new RegExp(`^Account menu for ${email}`));
    await expect(banner(page).getByRole('link', { name: 'Sign in', exact: true })).toHaveCount(0);
    await expect(banner(page).getByRole('link', { name: /Create (your )?account/ })).toHaveCount(0);
    for (const [name] of MAIN) await expect(mainNav(page).getByRole('link', { name, exact: true })).toBeVisible();
    await expect(mainNav(page).getByRole('link', { name: 'Resources' })).toHaveAttribute('aria-current', 'page');
  });

  test('S687-04 How it works from another page opens the home page at that section', async ({ page }) => {
    await open(page, '/resources');
    await mainNav(page).getByRole('link', { name: 'How it works', exact: true }).click();
    await expect(page).toHaveURL(/\/#how$/);
    await expect(
      page.getByRole('heading', { level: 2, name: 'From who you are to what the world sees.' }),
    ).toBeInViewport();
  });

  test('S687-05 Pricing on the pricing page keeps the page and its mark, and adds no step to Back', async ({
    page,
  }) => {
    await open(page, '/resources');
    await mainNav(page).getByRole('link', { name: 'Pricing', exact: true }).click();
    await expect(page).toHaveURL(/\/pricing$/);
    await mainNav(page).getByRole('link', { name: 'Pricing', exact: true }).click();
    await expect(page).toHaveURL(/\/pricing$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Plans' })).toBeVisible();
    await expect(mainNav(page).getByRole('link', { name: 'Pricing' })).toHaveAttribute('aria-current', 'page');
    await page.goBack();
    await expect(page).toHaveURL(/\/resources$/);
  });

  test('S687-06 the arrows go round the services: Up from the button opens at Planning, Down past it comes back to Discovery', async ({
    page,
  }) => {
    await open(page, '/resources');
    await servicesButton(page).focus();
    await page.keyboard.press('ArrowUp');
    await expect(servicesMenu(page).getByRole('menuitem', { name: 'Planning' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(servicesMenu(page).getByRole('menuitem', { name: 'Discovery' })).toBeFocused();
    await page.keyboard.press('End');
    await expect(servicesMenu(page).getByRole('menuitem', { name: 'Planning' })).toBeFocused();
    await page.keyboard.press('Home');
    await expect(servicesMenu(page).getByRole('menuitem', { name: 'Discovery' })).toBeFocused();
  });

  test('S687-07 with Supabase out of reach, a signed-in person’s header and Services still work', async ({
    page,
    context,
  }) => {
    await signedIn(page, 'header687-down');
    await context.route(`${SUPABASE}/**`, (route) => route.abort());
    await open(page, '/');
    await expect(accountButton(page)).toBeVisible();
    await servicesButton(page).click();
    await servicesMenu(page).getByRole('menuitem', { name: 'Footprint' }).click();
    await expect(page).toHaveURL(/\/services\/footprint$/);
  });

  test('S687-08 a session cookie that can’t be read shows the header as to a visitor', async ({ page, context }) => {
    const ref = new URL(SUPABASE).hostname.split('.')[0];
    await context.addCookies([
      {
        name: `sb-${ref}-auth-token`,
        value: `base64-${Buffer.from('not a session').toString('base64url')}`,
        domain: 'localhost',
        path: '/',
      },
    ]);
    await open(page, '/pricing');
    await expect(banner(page).getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
    await expect(banner(page).getByRole('link', { name: 'Create your account' })).toBeVisible();
    await expect(accountButton(page)).toHaveCount(0);
  });

  test('S687-09 with its fonts out of reach, the header still fits on one line and its links lead on', async ({
    page,
  }) => {
    await page.route(/\.(woff2?|ttf|otf)(\?.*)?$/, (route) => route.abort());
    await open(page, '/resources');
    const bar = (await banner(page).boundingBox())!;
    for (const [name] of MAIN) {
      const link = (await mainNav(page).getByRole('link', { name, exact: true }).boundingBox())!;
      expect(link.y).toBeGreaterThanOrEqual(bar.y);
      expect(link.y + link.height).toBeLessThanOrEqual(bar.y + bar.height);
    }
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await mainNav(page).getByRole('link', { name: 'Pricing', exact: true }).click();
    await expect(page).toHaveURL(/\/pricing$/);
  });

  test('S687-10 signed in, the header never offers Sign in or an account to make, on a computer or a phone', async ({
    page,
  }) => {
    await signedIn(page, 'header687-never');
    for (const path of ['/', '/pricing', '/services/discovery']) {
      await open(page, path);
      await expect(accountButton(page)).toBeVisible();
      await expect(banner(page).getByRole('link', { name: /^(Sign in|Create (your )?account)$/ })).toHaveCount(0);
    }
    await page.setViewportSize(PHONE);
    await open(page, '/');
    await menuButton(page).click();
    await expect(drawer(page).getByRole('link', { name: 'Dashboard' })).toBeVisible();
    await expect(drawer(page).getByRole('button', { name: 'Sign out' })).toBeVisible();
    await expect(drawer(page).getByRole('link', { name: /^(Sign in|Create (your )?account)$/ })).toHaveCount(0);
  });

  test('S687-11 every link in the header stays on xomoni.com, in the same tab', async ({ page }) => {
    await open(page, '/');
    await servicesButton(page).click();
    const links = await headerLinks(page);
    expect(links.length).toBeGreaterThanOrEqual(10);
    for (const [name, href] of links) {
      expect(href, name).toMatch(/^\/(?!\/)/);
    }
    await expect(banner(page).locator('a[target]')).toHaveCount(0);
  });

  test('S687-12 signed in, no link in the header or its menus carries the person’s address or a token', async ({
    page,
  }) => {
    const email = await signedIn(page, 'header687-leak');
    await open(page, '/');
    await servicesButton(page).click();
    const services = await headerLinks(page);
    await page.keyboard.press('Escape');
    await accountButton(page).click();
    const account = await headerLinks(page);
    for (const [name, href] of [...services, ...account]) {
      expect(href, name).not.toContain(email);
      expect(href, name).not.toContain(encodeURIComponent(email));
      expect(href, name).not.toMatch(/token|code=|session/i);
    }
  });

  test('S687-13 a first visit: opening and closing the menus stores nothing in the browser', async ({
    page,
    context,
  }) => {
    await open(page, '/pricing');
    const before = {
      cookies: (await context.cookies()).map((c) => c.name).sort(),
      local: await page.evaluate(() => Object.keys(localStorage).sort()),
      session: await page.evaluate(() => Object.keys(sessionStorage).sort()),
    };
    await servicesButton(page).click();
    await page.keyboard.press('Escape');
    await page.setViewportSize(PHONE);
    await menuButton(page).click();
    await drawer(page).getByRole('button', { name: 'Close menu' }).click();
    expect({
      cookies: (await context.cookies()).map((c) => c.name).sort(),
      local: await page.evaluate(() => Object.keys(localStorage).sort()),
      session: await page.evaluate(() => Object.keys(sessionStorage).sort()),
    }).toEqual(before);
  });

  test('S687-14 a new account’s dashboard has only the account corner in its header, no main menu', async ({
    page,
  }) => {
    await signedIn(page, 'header687-app');
    await expect(page).toHaveURL(/\/(dashboard|journey)/);
    await expect(accountButton(page)).toBeVisible();
    for (const name of ['How it works', 'Pricing', 'Resources']) {
      await expect(banner(page).getByRole('link', { name, exact: true })).toHaveCount(0);
    }
    await expect(servicesButton(page)).toHaveCount(0);
  });

  test('S687-15 Escape closes Services without following anything, back on its button', async ({ page }) => {
    await open(page, '/pricing');
    await servicesButton(page).click();
    await expect(servicesMenu(page)).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    await expect(servicesMenu(page)).toBeHidden();
    await expect(servicesButton(page)).toBeFocused();
    await expect(servicesButton(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(page).toHaveURL(/\/pricing$/);
  });

  test('S687-16 a click outside Services or on its button again closes it, and nothing is followed', async ({
    page,
  }) => {
    await open(page, '/pricing');
    await servicesButton(page).click();
    await expect(servicesMenu(page)).toBeVisible();
    await page.getByRole('heading', { level: 1 }).click();
    await expect(servicesMenu(page)).toBeHidden();
    await servicesButton(page).click();
    await expect(servicesMenu(page)).toBeVisible();
    await servicesButton(page).click();
    await expect(servicesMenu(page)).toBeHidden();
    await expect(page).toHaveURL(/\/pricing$/);
  });

  test('S687-17 by keyboard alone: Tab to Services, Down opens it at Discovery, Enter follows it; no serious violation', async ({
    page,
  }) => {
    await open(page, '/resources');
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press('Tab');
      if (await servicesButton(page).evaluate((button) => button === document.activeElement)) break;
    }
    await expect(servicesButton(page)).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(servicesMenu(page).getByRole('menuitem', { name: 'Discovery' })).toBeFocused();
    await expectNoSeriousA11yViolations(page);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/services\/discovery$/);
  });
});

test.describe('the header on a phone (#687)', { tag: ['@task-687'] }, () => {
  test.use({ viewport: PHONE });

  test('S687-18 the drawer holds the focus: Close first, Tab goes round, Escape returns to Menu; no serious violation', async ({
    page,
  }) => {
    await open(page, '/');
    await menuButton(page).click();
    await expect(drawer(page)).toBeVisible();
    await expect(menuButton(page)).toHaveAttribute('aria-expanded', 'true');
    const close = drawer(page).getByRole('button', { name: 'Close menu' });
    await expect(close).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(drawer(page).getByRole('link', { name: 'Sign in', exact: true })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(close).toBeFocused();
    await expectNoSeriousA11yViolations(page);
    await page.keyboard.press('Escape');
    await expect(drawer(page)).toBeHidden();
    await expect(menuButton(page)).toBeFocused();
  });

  test('S687-19 the drawer lists the services, then the main menu; a link closes it; a wider screen closes it too', async ({
    page,
  }) => {
    await open(page, '/');
    await expect(mainNav(page).getByRole('link', { name: 'Pricing', exact: true })).toBeHidden();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await menuButton(page).click();
    const lists = drawer(page).getByRole('list');
    await expect(lists.first().getByRole('link')).toHaveText(SERVICES.map(([name]) => name));
    await expect(lists.nth(1).getByRole('link')).toHaveText(MAIN.map(([name]) => name));
    for (const name of ['GitHub', 'Install', 'Privacy']) {
      await expect(drawer(page).getByRole('link', { name })).toHaveCount(0);
    }
    await lists.first().getByRole('link', { name: 'Discovery' }).click();
    await expect(page).toHaveURL(/\/services\/discovery$/);
    await expect(drawer(page)).toBeHidden();
    await menuButton(page).click();
    await expect(drawer(page).getByRole('link', { name: 'Discovery' })).toHaveAttribute('aria-current', 'page');
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(drawer(page)).toBeHidden();
    await expect(mainNav(page).getByRole('link', { name: 'Pricing', exact: true })).toBeVisible();
  });

  test('S687-20 a reload with the drawer open opens the page again with it closed, the section still marked', async ({
    page,
  }) => {
    await open(page, '/resources');
    await menuButton(page).click();
    await expect(drawer(page)).toBeVisible();
    await page.reload();
    await hydrated(banner(page).getByRole('link', { name: 'Xomoni', exact: true }));
    await expect(drawer(page)).toHaveCount(0);
    await expect(page.evaluate(() => document.documentElement.style.overflow)).resolves.toBe('');
    await menuButton(page).click();
    await expect(drawer(page).getByRole('link', { name: 'Resources' })).toHaveAttribute('aria-current', 'page');
  });
});
