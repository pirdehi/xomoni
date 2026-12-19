import type { BrowserContext, Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { createConfirmedUser } from './support/admin';
import { AGENTS } from './support/browsers';
import { PASSWORD, uniqueEmail, signInToDashboard } from './support/flows';
import { hydrated } from './support/hydration';
import { refreshTokenOf } from './support/session';
import { expect, test } from './support/test';

// xomoni.com on a phone (docs/scenarios/242-phone-menu.md, #242, #345, #687): below 960 px the header's main menu folds
// into one Menu, a paper drawer (#687): the services under their own caption (Discovery, Brand book, Footprint and
// Planning), then How it works, Pricing and Resources, then the account's way in. GitHub, Install and Privacy left the
// header for the full footer under every page that has the site's header. The tests run against the local stack;
// github.com is played by the test where a scenario follows a link there, so nothing leaves the computer.

const REPOSITORY = 'https://github.com/pirdehi/xomoni';

/** The drawer's services, in order, with where each leads (#687). */
const SERVICES = [
  ['Discovery', '/services/discovery'],
  ['Brand book', '/services/brand-book'],
  ['Footprint', '/services/footprint'],
  ['Planning', '/services/planning'],
] as const;

/** The main menu's links beside the services: the drawer's after them, the header's own from 960 px. */
const LINKS = [
  ['How it works', '/#how'],
  ['Pricing', '/pricing'],
  ['Resources', '/resources'],
] as const;

/** The drawer's site links, the same for a visitor and a signed-in person: the services, then the main menu's. */
const MENU = [...SERVICES, ...LINKS] as const;

/**
 * Where a signed-in person's Dashboard leads (#736): home through the landing, which decides on the server (Your
 * journey while the brand book is on, the dashboard otherwise).
 */
const HOME_LANDING = '/auth/landing?from=sign-in';

/** What left the header for the footer with #687. */
const MOVED = ['GitHub', 'Install', 'Privacy'] as const;

/**
 * The footer's links, in order, with where each leads: its four columns, Services, Xomoni, Trust and More (#687). The
 * terms of sale and the refund policy are listed only while the site shows the pages for paid plans
 * (`BILLING_PAGES=1`, #420), as playwright.config.ts has it for the browser tests; production keeps them off until the
 * maintainer approves the texts.
 */
const FOOTER = [
  ...MENU,
  ['Privacy', '/privacy'],
  ['Terms', '/terms'],
  ...(process.env.BILLING_PAGES === '1'
    ? ([
        ['Terms of sale', '/terms-of-sale'],
        ['Refund policy', '/refunds'],
      ] as const)
    : []),
  ['Risks', '/risks'],
  ['Security', `${REPOSITORY}/security/policy`],
  ['Install the extension', '/install'],
  ['What’s new', `${REPOSITORY}/releases`],
  ['Algorithm digest', '/algorithm'],
  ['Support', `${REPOSITORY}/issues`],
  ['GitHub', REPOSITORY],
] as const;

/** The pages with the site's header and its phone menu, each with its main heading. */
const PUBLIC_PAGES = [
  ['/', 'Who am I? What’s my purpose? What are my core values? What’s my legacy?'],
  ['/install', 'Install Xomoni'],
  ['/risks', 'Before you start: the risks'],
  ['/privacy', 'Privacy Policy'],
  ['/terms', 'Terms of Use'],
] as const;

/** The h1 of Footprint's page (#638), where the drawer's *Footprint* leads. */
const FOOTPRINT = 'See what your past says, and bring it in line.';

/** The h1 of Discovery's page (#688), where the drawer's *Discovery* leads. */
const DISCOVERY = 'Know yourself first, then your brand.';

/** The h1 of the pricing page (#688). */
const PRICING = 'Plans';

/** The heading of the home page's How it works section, where *How it works* leads. */
const HOW = 'From who you are to what the world sees.';

/** A phone held upright, an iPhone's 390 × 844. */
const PHONE = { width: 390, height: 844 };

const header = (page: Page) => page.getByRole('banner');
// Exact: the drawer is named Menu too, and its own button is Close menu.
const menuButton = (page: Page) => header(page).getByRole('button', { name: 'Menu', exact: true });
const drawer = (page: Page) => page.getByRole('dialog', { name: 'Menu', exact: true });
const closeButton = (page: Page) => drawer(page).getByRole('button', { name: 'Close menu' });
const drawerLink = (page: Page, name: string) => drawer(page).getByRole('link', { name, exact: true });
/** The phone's way to make an account, beside the Menu button (#687). */
const createAccount = (page: Page) => header(page).getByRole('link', { name: 'Create account', exact: true });
/** A signed-in person's avatar on a phone, leading to their account's settings (#687). */
const avatarLink = (page: Page) => header(page).getByRole('link', { name: /^Account settings for / });
const footer = (page: Page) => page.getByRole('contentinfo');
const footerNav = (page: Page) => footer(page).getByRole('navigation', { name: 'Site' });

/** Opens the phone's drawer with the pointer, once React drives its button, and returns it. */
async function openMenu(page: Page) {
  await (await hydrated(menuButton(page))).click();
  await expect(drawer(page)).toBeVisible();
  return drawer(page);
}

/** Each link of the open drawer, as its name and where it leads. */
const drawerLinks = (page: Page) =>
  drawer(page)
    .getByRole('link')
    .evaluateAll((links) => links.map((link) => [link.textContent, link.getAttribute('href')]));

/** The drawer's site links, the services and the main menu's, without the account's way in. */
const drawerSiteLinks = async (page: Page) => (await drawerLinks(page)).slice(0, MENU.length);

/** Each link of the footer's columns, as its name and where it leads. */
const footerLinks = (page: Page) =>
  footerNav(page)
    .getByRole('link')
    .evaluateAll((links) => links.map((link) => [link.textContent, link.getAttribute('href')]));

/**
 * Waits until the home page's section `id` sits at the top of the screen, at its scroll margin below the sticky
 * header, with its heading in view under the header: after the page's smooth scroll, if any.
 */
async function expectSectionAtTop(page: Page, id: string) {
  const section = page.locator(`#${id}`);
  // Within a pixel of its margin: sections can start at a fraction of a pixel (How it works' sizes follow the
  // window's width, #577), and the browser scrolls by whole pixels, so the section lands up to a pixel either side.
  await expect
    .poll(
      () =>
        section.evaluate((element) =>
          Math.abs(element.getBoundingClientRect().top - parseFloat(getComputedStyle(element).scrollMarginTop)),
        ),
      { message: `#${id} lands below the header` },
    )
    .toBeLessThan(1);
  const bar = (await header(page).boundingBox())!;
  const heading = (await section.getByRole('heading').first().boundingBox())!;
  expect(heading.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  expect(heading.y + heading.height).toBeLessThanOrEqual(PHONE.height);
}

/** The page's width beyond the window's, if anything on it is wider than the window. */
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** How many entries the tab's history has. */
const historyLength = (page: Page) => page.evaluate(() => history.length);

/** Plays github.com: any page there answers with a page of its own, and the referrer of each request is kept. */
async function playGithub(context: BrowserContext) {
  const referrers: (string | undefined)[] = [];
  await context.route('https://github.com/**', (route) => {
    referrers.push(route.request().headers()['referer']);
    return route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<!doctype html><title>pirdehi/xomoni</title><h1>pirdehi/xomoni</h1>',
    });
  });
  return referrers;
}

/** A new account with nothing yet, signed in on this browser; returns its email and id. */
async function newAccount(page: Page) {
  const email = uniqueEmail('phone-menu');
  const userId = await createConfirmedUser(email, PASSWORD);
  await signInToDashboard(page, email, PASSWORD);
  return { email, userId };
}

test.describe('xomoni.com on a phone', { tag: ['@task-242'] }, () => {
  test.use({ viewport: PHONE });

  test('S242-01 Footprint from the drawer opens the Footprint service’s page, and the drawer closes', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(createAccount(page)).toBeVisible();
    await expect(header(page).getByRole('button', { name: 'Services' })).toBeHidden();
    for (const [name] of LINKS) await expect(header(page).getByRole('link', { name, exact: true })).toBeHidden();
    await (await openMenu(page)).getByRole('link', { name: 'Footprint' }).click();
    await expect(page).toHaveURL(/\/services\/footprint$/);
    await expect(drawer(page)).toBeHidden();
    await expect(page.getByRole('heading', { level: 1, name: FOOTPRINT })).toBeInViewport();
  });

  test('S242-02 Discovery, first of the drawer’s services, opens the Discovery service’s page', async ({ page }) => {
    await page.goto('/');
    await openMenu(page);
    await expect(drawer(page).getByRole('list').first().getByRole('link')).toHaveText(SERVICES.map(([name]) => name));
    await drawerLink(page, 'Discovery').click();
    await expect(page).toHaveURL(/\/services\/discovery$/);
    await expect(drawer(page)).toBeHidden();
    await expect(page.getByRole('heading', { level: 1, name: DISCOVERY })).toBeVisible();
  });

  test('S242-03 every page with the site’s header ends with the full footer, within the phone’s width', async ({
    page,
  }) => {
    for (const [path, title] of PUBLIC_PAGES) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      await expect(footer(page)).toContainText('© 2026 Xomoni');
      await expect(footer(page)).toContainText('Not affiliated with X Corp. or LinkedIn Corporation.');
      await expect(footerNav(page).getByRole('list')).toHaveCount(4);
      for (const name of ['Services', 'Xomoni', 'Trust', 'More']) {
        await expect(footerNav(page).getByRole('list', { name, exact: true })).toBeAttached();
      }
      expect(await footerLinks(page)).toEqual(FOOTER.map(([name, href]) => [name, href]));
      await footer(page).scrollIntoViewIfNeeded();
      for (const link of await footerNav(page).getByRole('link').all()) {
        await link.scrollIntoViewIfNeeded();
        await expect(link).toBeInViewport();
        const box = (await link.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
      }
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    }
  });

  test('S242-04 the footer’s Install the extension, Risks, Privacy and Terms lead to their pages', async ({ page }) => {
    await page.goto('/');
    for (const [name, path, title] of [
      ['Install the extension', '/install', 'Install Xomoni'],
      ['Risks', '/risks', 'Before you start: the risks'],
      ['Privacy', '/privacy', 'Privacy Policy'],
      ['Terms', '/terms', 'Terms of Use'],
    ] as const) {
      await footerNav(page).getByRole('link', { name, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    }
  });

  test('S242-05 scrolled down to the footer, the menu is still at the top, and How it works brings the section back', async ({
    page,
  }) => {
    await page.goto('/');
    await footer(page).scrollIntoViewIfNeeded();
    await expect(footer(page)).toBeInViewport();
    await expect.poll(async () => (await header(page).boundingBox())?.y).toBe(0);
    await expect(menuButton(page)).toBeInViewport();
    await (await openMenu(page)).getByRole('link', { name: 'How it works' }).click();
    await expect(page).toHaveURL(/\/#how$/);
    await expectSectionAtTop(page, 'how');
  });

  test('S242-06 How it works from another page opens the home page at that section', async ({ page }) => {
    await page.goto('/risks');
    await (await openMenu(page)).getByRole('link', { name: 'How it works' }).click();
    await expect(page).toHaveURL(/\/#how$/);
    await expectSectionAtTop(page, 'how');
    await expect(page.getByRole('heading', { level: 2, name: HOW })).toBeInViewport();
  });

  test('S242-07 on the pricing page, the drawer marks Pricing, and choosing it keeps the page with the drawer closed', async ({
    page,
  }) => {
    await page.goto('/pricing');
    await expect(page.getByRole('heading', { level: 1, name: PRICING })).toBeVisible();
    await openMenu(page);
    await expect(drawerLink(page, 'Pricing')).toHaveAttribute('aria-current', 'page');
    for (const name of ['How it works', 'Resources', ...SERVICES.map(([service]) => service)]) {
      await expect(drawerLink(page, name)).not.toHaveAttribute('aria-current', 'page');
    }
    await drawerLink(page, 'Pricing').click();
    await expect(drawer(page)).toBeHidden();
    await expect(page).toHaveURL(/\/pricing$/);
    await expect(page.getByRole('heading', { level: 1, name: PRICING })).toBeVisible();
  });

  test('S242-08 GitHub, Install and Privacy, gone from the menu, are in the footer, and its Privacy opens the policy', async ({
    page,
  }) => {
    await page.goto('/install');
    await openMenu(page);
    for (const name of MOVED) await expect(drawer(page).getByRole('link', { name })).toHaveCount(0);
    await page.keyboard.press('Escape');
    for (const name of MOVED) await expect(header(page).getByRole('link', { name })).toHaveCount(0);
    for (const name of ['GitHub', 'Install the extension', 'Privacy']) {
      await expect(footerNav(page).getByRole('link', { name, exact: true })).toBeAttached();
    }
    await footerNav(page).getByRole('link', { name: 'Privacy', exact: true }).click();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeVisible();
  });

  test('S242-09 How it works again, scrolled away from it, brings the section back without a new history entry', async ({
    page,
  }) => {
    await page.goto('/');
    await (await openMenu(page)).getByRole('link', { name: 'How it works' }).click();
    await expectSectionAtTop(page, 'how');
    const entries = await historyLength(page);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
    await (await openMenu(page)).getByRole('link', { name: 'How it works' }).click();
    await expect(page).toHaveURL(/\/#how$/);
    await expectSectionAtTop(page, 'how');
    expect(await historyLength(page)).toBe(entries);
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
  });

  test('S242-10 a screen turned wide with the drawer open closes it and shows the header’s links', async ({ page }) => {
    await page.goto('/');
    await openMenu(page);
    // Still a phone's width: the drawer stays.
    await page.setViewportSize({ width: 390, height: 700 });
    await expect(drawer(page)).toBeVisible();
    // On its side, 844 px wide: still under 960 px, where the main menu doesn't fit, so the drawer stays.
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(drawer(page)).toBeVisible();
    // A tablet's width on its side, 1024 px: the header has room for its links, and the drawer closes.
    await page.setViewportSize({ width: 1024, height: 600 });
    await expect(drawer(page)).toBeHidden();
    await expect(menuButton(page)).toBeHidden();
    for (const [name] of LINKS) await expect(header(page).getByRole('link', { name, exact: true })).toBeVisible();
    await expect(header(page).getByRole('button', { name: 'Services' })).toBeVisible();
    // The page scrolls again: the drawer let go of it as it closed.
    expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe('');
    // Upright again: the drawer stays closed until it is opened.
    await page.setViewportSize(PHONE);
    await expect(menuButton(page)).toBeVisible();
    await expect(drawer(page)).toBeHidden();
    await openMenu(page);
    expect(await drawerSiteLinks(page)).toEqual(MENU.map(([name, href]) => [name, href]));
  });

  test('S242-11 a session cookie that can’t be read shows the header as to a visitor, and the drawer works', async ({
    page,
    context,
  }) => {
    const ref = new URL(process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321').hostname.split('.')[0];
    await context.addCookies([
      {
        name: `sb-${ref}-auth-token`,
        value: `base64-${Buffer.from('not a session').toString('base64url')}`,
        domain: 'localhost',
        path: '/',
      },
    ]);
    await page.goto('/');
    await expect(createAccount(page)).toBeVisible();
    await expect(avatarLink(page)).toHaveCount(0);
    await openMenu(page);
    expect(await drawerSiteLinks(page)).toEqual(MENU.map(([name, href]) => [name, href]));
    await expect(drawerLink(page, 'Sign in')).toHaveAttribute('href', '/login');
    await expect(drawerLink(page, 'Create your account')).toHaveAttribute('href', /^\/signup/);
    await drawerLink(page, 'Pricing').click();
    await expect(page).toHaveURL(/\/pricing$/);
    await expect(page.getByRole('heading', { level: 1, name: PRICING })).toBeVisible();
  });

  test('S242-12 with Supabase out of reach, a signed-in person’s header and drawer still work', async ({
    page,
    context,
  }) => {
    await newAccount(page);
    await context.route(`${process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321'}/**`, (route) => route.abort());
    await page.goto('/');
    await expect(avatarLink(page)).toBeVisible();
    await openMenu(page);
    expect(await drawerSiteLinks(page)).toEqual(MENU.map(([name, href]) => [name, href]));
    await expect(drawerLink(page, 'Dashboard')).toHaveAttribute('href', HOME_LANDING);
    await drawerLink(page, 'Resources').click();
    await expect(page).toHaveURL(/\/resources$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false });

    test('S242-13 the footer still lists every page, and its links lead there', async ({ page }) => {
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await footerLinks(page)).toEqual(FOOTER.map(([name, href]) => [name, href]));
      for (const [name, path, title] of [
        ['Install the extension', '/install', 'Install Xomoni'],
        ['Risks', '/risks', 'Before you start: the risks'],
        ['Terms', '/terms', 'Terms of Use'],
      ] as const) {
        await footerNav(page).getByRole('link', { name, exact: true }).click();
        await expect(page).toHaveURL(new RegExp(`${path}$`));
        await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      }
    });
  });

  test('S242-14 GitHub out of reach from the footer: Back returns to the page, whose menu opens again', async ({
    page,
    context,
  }) => {
    await context.route('https://github.com/**', (route) => route.abort('internetdisconnected'));
    await page.goto('/install');
    const failed = page.waitForEvent('requestfailed', (request) => request.url() === REPOSITORY);
    await footerNav(page).getByRole('link', { name: 'GitHub', exact: true }).click();
    await failed;
    await page.goBack();
    await expect(page).toHaveURL(/\/install$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Install Xomoni' })).toBeVisible();
    await expect(drawer(page)).toBeHidden();
    await openMenu(page);
    expect(await drawerSiteLinks(page)).toEqual(MENU.map(([name, href]) => [name, href]));
  });

  test('S242-15 a logo that fails to load still names Xomoni and leads home', async ({ page }) => {
    await page.route(
      (url) =>
        url.pathname === '/logo.png' ||
        (url.pathname === '/_next/image' && url.searchParams.get('url') === '/logo.png'),
      (route) => route.abort(),
    );
    await page.goto('/install');
    const logo = header(page).getByRole('link', { name: 'Xomoni', exact: true });
    await expect(logo).toBeVisible();
    await expect
      .poll(() => logo.locator('img').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth === 0))
      .toBe(true);
    await logo.click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { level: 1, name: PUBLIC_PAGES[0][1] })).toBeVisible();
  });

  test('S242-16 the footer’s GitHub opens in the same tab, with no hold on the page and only the site’s origin as referrer', async ({
    page,
    context,
    baseURL,
  }) => {
    const referrers = await playGithub(context);
    await page.goto('/install?from=newsletter');
    await footerNav(page).getByRole('link', { name: 'GitHub', exact: true }).click();
    await expect(page).toHaveURL(REPOSITORY);
    await expect(page.getByRole('heading', { level: 1, name: 'pirdehi/xomoni' })).toBeVisible();
    expect(context.pages()).toHaveLength(1);
    expect(await page.evaluate(() => window.opener === null)).toBe(true);
    expect(referrers).toEqual([`${new URL(baseURL ?? 'http://localhost:3000').origin}/`]);
  });

  test('S242-17 signed out, the drawer and the footer lead only to public pages, the way in and the project on GitHub', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(createAccount(page)).toHaveAttribute('href', /^\/signup/);
    await expect(avatarLink(page)).toHaveCount(0);
    await openMenu(page);
    const links = [...(await drawerLinks(page)), ...(await footerLinks(page))].map(([, href]) => href ?? '');
    expect(links).toHaveLength(MENU.length + 2 + FOOTER.length);
    for (const href of links) {
      // /terms also covers /terms-of-sale, which the footer lists with /refunds while those are shown (#420).
      expect(href).toMatch(
        /^(\/(#how|services\/(discovery|brand-book|footprint|planning)$|pricing$|resources$|install$|algorithm$|risks$|privacy$|terms|refunds$|login$|signup)|https:\/\/github\.com\/pirdehi\/)/,
      );
    }
    for (const name of ['Dashboard', 'Settings']) await expect(drawer(page).getByRole('link', { name })).toHaveCount(0);
    await expect(drawer(page).getByRole('button', { name: 'Sign out' })).toHaveCount(0);
  });

  test('S242-18 signed in, the drawer offers Dashboard and Sign out, never a way in, and no link carries the person or the session', async ({
    page,
    context,
  }) => {
    const { email, userId } = await newAccount(page);
    await page.goto('/');
    await expect(avatarLink(page)).toBeVisible();
    await expect(createAccount(page)).toHaveCount(0);
    await openMenu(page);
    const menuLinks = await drawerLinks(page);
    expect(menuLinks).toEqual([...MENU.map(([name, href]) => [name, href]), ['Dashboard', HOME_LANDING]]);
    await expect(drawer(page).getByRole('button', { name: 'Sign out' })).toBeVisible();
    for (const name of ['Create your account', 'Sign in']) await expect(drawerLink(page, name)).toHaveCount(0);
    const links = await footerLinks(page);
    expect(links).toEqual(FOOTER.map(([name, href]) => [name, href]));
    const session = await refreshTokenOf(context);
    for (const [, href] of [...menuLinks, ...links]) {
      for (const secret of [email, encodeURIComponent(email), userId, session]) expect(href).not.toContain(secret);
    }
  });

  test('S242-19 a first visit: Create account beside the Menu, and opening and closing it stores nothing', async ({
    page,
    context,
  }) => {
    await page.goto('/');
    await expect(createAccount(page)).toBeVisible();
    const stored = () =>
      page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]));
    const cookies = async () => (await context.cookies()).map(({ name, value }) => `${name}=${value}`);
    const [before, cookiesBefore] = [await stored(), await cookies()];
    await openMenu(page);
    expect(await drawerSiteLinks(page)).toEqual(MENU.map(([name, href]) => [name, href]));
    await page.keyboard.press('Escape');
    await expect(drawer(page)).toBeHidden();
    expect(await stored()).toBe(before);
    expect(await cookies()).toEqual(cookiesBefore);
  });

  test('S242-20 a new account’s page on a phone has no menu, only the account’s avatar, and the full footer', async ({
    page,
  }) => {
    await newAccount(page);
    await page.goto('/account');
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await expect(avatarLink(page)).toBeVisible();
    await expect(menuButton(page)).toHaveCount(0);
    for (const [name] of MENU) await expect(header(page).getByRole('link', { name, exact: true })).toHaveCount(0);
    expect(await footerLinks(page)).toEqual(FOOTER.map(([name, href]) => [name, href]));
  });

  test('S242-21 a tap on the page beside the drawer closes it, nothing is followed, and the page stays put', async ({
    page,
  }) => {
    await page.goto('/');
    await page.evaluate(() => window.scrollTo({ top: 400, behavior: 'instant' }));
    const url = page.url();
    await openMenu(page);
    const scrolled = await page.evaluate(() => window.scrollY);
    // The drawer is 300 px wide, from the right: the page shows, dimmed, to its left.
    await page.getByTestId('menu-scrim').click({ position: { x: 20, y: 400 } });
    await expect(drawer(page)).toBeHidden();
    await expect(menuButton(page)).toBeFocused();
    expect(page.url()).toBe(url);
    expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
  });

  test('S242-22 Close closes the drawer, the Menu button no longer expanded and focused again', async ({ page }) => {
    await page.goto('/');
    await openMenu(page);
    await expect(menuButton(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(closeButton(page)).toBeFocused();
    await closeButton(page).click();
    await expect(drawer(page)).toBeHidden();
    await expect(menuButton(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(menuButton(page)).toBeFocused();
    await expect(page).toHaveURL(/\/$/);
  });

  test('S242-23 Escape with the focus on Footprint closes the drawer without following it, back on the Menu button', async ({
    page,
  }) => {
    await page.goto('/');
    await (await hydrated(menuButton(page))).focus();
    await page.keyboard.press('Enter');
    await expect(closeButton(page)).toBeFocused();
    for (const name of ['Discovery', 'Brand book', 'Footprint']) {
      await page.keyboard.press('Tab');
      await expect(drawerLink(page, name)).toBeFocused();
    }
    await page.keyboard.press('Escape');
    await expect(drawer(page)).toBeHidden();
    await expect(menuButton(page)).toBeFocused();
    await expect(page).toHaveURL(/\/$/);
  });

  test('S242-24 while the drawer is open the page behind it holds still, and closed it scrolls again where it was', async ({
    page,
  }) => {
    await page.goto('/');
    await page.evaluate(() => window.scrollTo({ top: 600, behavior: 'instant' }));
    await openMenu(page);
    const held = await page.evaluate(() => window.scrollY);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe('hidden');
    await page.keyboard.press('Escape');
    await expect(drawer(page)).toBeHidden();
    expect(await page.evaluate(() => window.scrollY)).toBe(held);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).not.toBe('hidden');
    await page.mouse.wheel(0, 300);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(held);
  });

  test('S242-25 with the keyboard alone: Tab to Menu, Space, Tab round the drawer and back to Close, Enter on Pricing', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(createAccount(page)).toBeVisible();
    await hydrated(menuButton(page));
    const reached: string[] = [];
    for (let i = 0; i < 8 && !reached.includes('Menu'); i++) {
      await page.keyboard.press('Tab');
      reached.push(
        await page.evaluate(() => {
          const focused = document.activeElement;
          return focused ? (focused.getAttribute('aria-label') ?? focused.textContent.trim()) : '';
        }),
      );
    }
    // The skip link shows only to a Tab from the page's own start; Playwright's first Tab lands on the logo (as before).
    expect(reached).toEqual(['Xomoni', 'Create account', 'Menu']);
    await page.keyboard.press('Space');
    await expect(closeButton(page)).toBeFocused();
    const order = [...MENU.map(([name]) => name), 'Create your account', 'Sign in'];
    for (const name of order) {
      await page.keyboard.press('Tab');
      await expect(drawerLink(page, name)).toBeFocused();
    }
    // The focus stays in the drawer: past the last, back to Close, and Shift+Tab from Close to the last.
    await page.keyboard.press('Tab');
    await expect(closeButton(page)).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(drawerLink(page, 'Sign in')).toBeFocused();
    await drawerLink(page, 'Pricing').focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/pricing$/);
    await expect(page.getByRole('heading', { level: 1, name: PRICING })).toBeVisible();
  });

  test('S242-26 the button, the drawer, its services and the two navigations have names, and the button says it is open', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(header(page).getByRole('navigation', { name: 'Main' })).toBeAttached();
    await expect(footer(page).getByRole('navigation', { name: 'Site' })).toBeAttached();
    await expect(menuButton(page)).toHaveAttribute('aria-haspopup', 'dialog');
    await expect(menuButton(page)).toHaveAttribute('aria-expanded', 'false');
    await openMenu(page);
    await expect(menuButton(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(menuButton(page)).toHaveAttribute('aria-controls', (await drawer(page).getAttribute('id'))!);
    await expect(drawer(page)).toHaveAccessibleName('Menu');
    await expect(drawer(page)).toHaveAttribute('aria-modal', 'true');
    await expect(closeButton(page)).toHaveAccessibleName('Close menu');
    await expect(drawer(page).getByRole('list', { name: 'Services' }).getByRole('link')).toHaveText(
      SERVICES.map(([name]) => name),
    );
    for (const [name] of MENU) await expect(drawerLink(page, name)).toHaveAccessibleName(name);
  });

  test('S242-27 no serious accessibility violation with the drawer open on each page, in light and dark', async ({
    page,
  }) => {
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      for (const [path, title] of PUBLIC_PAGES.slice(1)) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
        await openMenu(page);
        await expectNoSeriousA11yViolations(page, { soft: true });
        await page.keyboard.press('Escape');
        await footer(page).scrollIntoViewIfNeeded();
        await expectNoSeriousA11yViolations(page, { soft: true });
      }
    }
  });

  test.describe('on an iPhone, by touch', () => {
    test.use({ userAgent: AGENTS.phone, hasTouch: true, isMobile: true });

    test('S242-28 a tap on Menu and one on Footprint reach its page, with nothing wider than the screen', async ({
      page,
    }) => {
      await page.goto('/');
      await (await hydrated(menuButton(page))).tap();
      await expect(drawer(page)).toBeVisible();
      await drawerLink(page, 'Footprint').tap();
      await expect(page).toHaveURL(/\/services\/footprint$/);
      await expect(drawer(page)).toBeHidden();
      await expect(page.getByRole('heading', { level: 1, name: FOOTPRINT })).toBeVisible();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  });

  test('S242-29 the Menu is there up to 959 px wide; from 960 px the header shows the main menu instead', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 959, height: 900 });
    await page.goto('/');
    await expect(menuButton(page)).toBeVisible();
    for (const [name] of LINKS) await expect(header(page).getByRole('link', { name, exact: true })).toBeHidden();
    await expect(header(page).getByRole('button', { name: 'Services' })).toBeHidden();
    await page.setViewportSize({ width: 960, height: 900 });
    await expect(menuButton(page)).toBeHidden();
    for (const [name, href] of LINKS) {
      await expect(header(page).getByRole('link', { name, exact: true })).toBeVisible();
      await expect(header(page).getByRole('link', { name, exact: true })).toHaveAttribute('href', href);
    }
    await expect(header(page).getByRole('button', { name: 'Services' })).toBeVisible();
    for (const name of MOVED) await expect(header(page).getByRole('link', { name })).toHaveCount(0);
  });

  test('S242-30 a reload with the drawer open keeps the section and closes the drawer', async ({ page }) => {
    await page.goto('/');
    await (await openMenu(page)).getByRole('link', { name: 'How it works' }).click();
    await expectSectionAtTop(page, 'how');
    await openMenu(page);
    await page.reload();
    await expect(page).toHaveURL(/\/#how$/);
    await expect(drawer(page)).toBeHidden();
    await expect(page.getByRole('heading', { level: 2, name: HOW })).toBeInViewport();
    await openMenu(page);
    expect(await drawerSiteLinks(page)).toEqual(MENU.map(([name, href]) => [name, href]));
  });

  test('S242-31 Back after Pricing from the drawer returns to the page with the drawer closed, and Forward to Pricing', async ({
    page,
  }) => {
    await page.goto('/risks');
    await (await openMenu(page)).getByRole('link', { name: 'Pricing' }).click();
    await expect(page).toHaveURL(/\/pricing$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/risks$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Before you start: the risks' })).toBeVisible();
    await expect(drawer(page)).toBeHidden();
    await expect(menuButton(page)).toHaveAttribute('aria-expanded', 'false');
    await page.goForward();
    await expect(page).toHaveURL(/\/pricing$/);
    await expect(page.getByRole('heading', { level: 1, name: PRICING })).toBeVisible();
  });

  test('S242-32 the header shows the logotype: the mark, then the letters, named Xomoni once and linking home', async ({
    page,
  }) => {
    await page.goto('/risks');
    const logo = header(page).getByRole('link', { name: 'Xomoni', exact: true });
    await expect(logo).toBeVisible();
    // The mark is a picture with no name of its own, and it has loaded.
    const mark = logo.locator('img');
    await expect(mark).toHaveAttribute('alt', '');
    expect(await mark.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    // The letters are a picture too (#579): hidden from screen readers, drawn from xomoni.com's own file, to the right
    // of the mark and on the same line.
    const letters = logo.locator('[data-logo-letters]');
    await expect(letters).toHaveAttribute('aria-hidden', 'true');
    expect(await letters.evaluate((el) => getComputedStyle(el).maskImage)).toMatch(/\/omoni\.svg/);
    expect((await page.request.get('/omoni.svg')).status()).toBe(200);
    const markBox = (await mark.boundingBox())!;
    const lettersBox = (await letters.boundingBox())!;
    expect(lettersBox.width).toBeGreaterThan(2 * markBox.width);
    expect(lettersBox.x).toBeGreaterThan(markBox.x);
    expect(lettersBox.y + lettersBox.height).toBeLessThanOrEqual(markBox.y + markBox.height + 1);
    await logo.click();
    await expect(page).toHaveURL(/\/$/);
  });
});
