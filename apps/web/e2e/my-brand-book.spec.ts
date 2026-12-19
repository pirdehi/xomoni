import type { Locator, Page } from '@playwright/test';
import { BUILT_PAGES } from '../src/modules/brand/domain/journey';
import { brandMenu } from '../src/modules/brand/domain/menu';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { createConfirmedUser } from './support/admin';
import {
  brandBookOff,
  brandEventsOf,
  brandStageOf,
  existingAccount,
  seedBrandStage,
  signUpAndConfirm,
  userIdOf,
} from './support/brand';
import { openFold } from './support/channels';
import {
  PASSWORD,
  expectBrandStart,
  expectDashboard,
  expectRoadmap,
  passwordInput,
  signIn,
  signOut,
  signUp,
  submit,
  uniqueEmail,
} from './support/flows';
import { hydrated } from './support/hydration';
import { confirmLink, waitForEmail } from './support/mailpit';
import { expect, test } from './support/test';

// Brand Book in the dashboard and the sign-up journey (#544), against the local stack, as the brand-first website
// (#565) changed it: a new account lands home on its brand roadmap (no longer the start), recorded once, a page it asked
// for still wins, the dashboard's brand-first menus and its card lead to the roadmap, which shows the journey from the
// stored stage, and nothing of it shows while the BRAND_BOOK switch is off. playwright.config.ts turns the brand book
// on; a test turns it off for its own browser with the tests' cookie. Stages past the tests are written as the
// database's functions leave them (support/brand.ts). The roadmap's own scenarios are brand-roadmap.spec.ts's (#565).

const SITE = 'http://localhost:3000';

/** The dashboard's sidebar (exact: the phone's bar is "Dashboard, on a phone"). */
const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Dashboard', exact: true });

/** The steps of the roadmap (#565), without their sub-steps. */
const steps = (page: Page) => page.getByRole('region', { name: 'Your journey, step by step' }).locator('ol > li');

/** The site's own not-found page. */
const notFoundText = (page: Page) => page.getByText('This page could not be found.');

/** Presses Tab until `target` has the focus, at most `max` times; how many presses it took. */
async function tabTo(page: Page, target: Locator, max = 60): Promise<number> {
  for (let presses = 1; presses <= max; presses++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((element) => element === document.activeElement)) return presses;
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

test.describe('Brand Book and the sign-up journey (#544)', { tag: ['@task-544'] }, () => {
  test('S544-01 a new account confirms its email and lands on its brand roadmap, recorded once', async ({
    page,
    context,
  }) => {
    await signUpAndConfirm(page, 'new');
    await expectRoadmap(page);
    const id = await userIdOf(context);
    expect(await brandEventsOf(id)).toEqual(['signed_up']);
    expect(await brandStageOf(id)).toBe('signed_up');
  });

  test('S544-02 an existing account opens the dashboard, with the brand first in the menu and its card', async ({
    page,
  }) => {
    await existingAccount(page, 'existing');
    await expectDashboard(page);
    await expect(sidebar(page).getByRole('link').first()).toHaveText('Journey');
    const card = page.getByRole('region', { name: 'Get your brand book' });
    await expect(card).toBeVisible();
    await card.getByRole('link', { name: 'Get your brand book' }).click();
    await expectRoadmap(page);
    await expect(page.getByRole('region', { name: 'Start here' })).toBeVisible();
  });

  test('S544-03 a person on their way opens Brand Book from the sidebar and goes on to their tests', async ({
    page,
  }) => {
    const { id } = await existingAccount(page, 'on-the-way');
    await seedBrandStage(id, 'testing');
    await page.goto('/dashboard');
    await sidebar(page).getByRole('link', { name: 'Journey' }).click();
    await expect(page).toHaveURL(/\/brand$/);
    await expect(steps(page).nth(0)).toContainText('Done');
    await expect(steps(page).nth(1)).toHaveAttribute('aria-current', 'step');
    const next = page.getByRole('region', { name: 'Your next step' });
    await next.getByRole('link', { name: 'Continue your tests' }).click();
    // The tests' build has the five tests on, so the tests step is the five (#635), and Discovery is their page (#630).
    await expect(page).toHaveURL(/\/brand\/tests\/v2$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Before your five tests' })).toBeVisible();
    // Inside the dashboard: its sidebar, brand first, with Discovery current (on a computer the sidebar lists the places
    // the phone shows as tabs, #565).
    await expect(sidebar(page).getByRole('link', { name: 'Discovery' })).toHaveAttribute('aria-current', 'page');
    await expect(sidebar(page).getByRole('link', { name: 'Journey' })).not.toHaveAttribute('aria-current');
  });

  test('S544-04 a new account that asked for a page, such as /connect, lands there and is still recorded', async ({
    page,
    context,
  }) => {
    await signUpAndConfirm(page, 'asked', '/signup?next=%2Fconnect');
    await expect(page).toHaveURL(/\/connect$/);
    expect(await brandEventsOf(await userIdOf(context))).toEqual(['signed_up']);
  });

  test('S544-05 once the four tests are done, the next step is the interview, never a dead link', async ({ page }) => {
    const { id } = await existingAccount(page, 'tested');
    await seedBrandStage(id, 'tested');
    await page.goto('/brand');
    await expect(steps(page).nth(1)).toContainText('Done');
    await expect(steps(page).nth(2)).toHaveAttribute('aria-current', 'step');
    const next = page.getByRole('region', { name: 'Your next step' });
    if (BUILT_PAGES.interview) {
      await expect(next.getByRole('link', { name: 'Start your interview' })).toHaveAttribute(
        'href',
        '/brand/interview',
      );
    } else {
      await expect(next).toContainText('Start your interview. This step opens soon.');
      await expect(next.getByRole('link')).toHaveCount(0);
      await expect(steps(page).nth(2).getByRole('link')).toHaveCount(0);
    }
  });

  test('S544-06 a confirmation link whose next was changed to another site still lands home on this site', async ({
    page,
  }) => {
    const email = uniqueEmail('brand-tampered');
    await signUp(page, email);
    const link = new URL(confirmLink((await waitForEmail(email, 'Confirm your Xomoni account')).html), SITE);
    link.searchParams.set('next', 'https://evil.example/phish');
    await page.goto(link.toString());
    await page.getByRole('button', { name: 'Confirm and continue' }).click();
    await expectRoadmap(page);
    expect(new URL(page.url()).origin).toBe(SITE);
  });

  test('S544-07 the landing treats a malformed or oversized next as no page asked for', async ({ page }) => {
    // No page asked for: home, the brand roadmap, for every account (#565).
    const { id } = await existingAccount(page, 'malformed');
    await seedBrandStage(id, 'started');
    for (const next of ['javascript:alert(1)', 'evil.example', '', `/connect?x=${'a'.repeat(3000)}`]) {
      await page.goto(`/auth/landing?next=${encodeURIComponent(next)}`);
      await expect(page, next.slice(0, 30)).toHaveURL(`${SITE}/brand`);
    }
  });

  test('S544-08 an address under Brand Book that names no page is not found, and no tab leads to one', async ({
    page,
  }) => {
    await existingAccount(page, 'no-page');
    const response = await page.goto('/brand/nothing-here');
    expect(response?.status()).toBe(404);
    await expect(notFoundText(page)).toBeVisible();
    // My brand's places are tabs on a phone, and the sidebar's My brand group on a computer (#565, #630). The journey
    // shows no tabs on a phone (its map comes first, #736), so a page of My brand's own shows them.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/brand/calendar');
    const tabs = page.getByRole('navigation', { name: 'My brand' });
    await expect(tabs.getByRole('listitem')).toHaveCount(brandMenu().places.length);
    if (!BUILT_PAGES.book) await expect(tabs.getByRole('link', { name: /Brand Book/ })).toHaveCount(0);
    if (!BUILT_PAGES.analyses) await expect(tabs.getByRole('link', { name: /Analyses/ })).toHaveCount(0);
    for (const href of await tabs.getByRole('link').evaluateAll((links) => links.map((l) => l.getAttribute('href'))))
      expect((await page.request.get(href ?? '/')).status(), href ?? '').toBe(200);
  });

  test('S544-09 a used confirmation link says so, signs no one in and records nothing more', async ({
    page,
    context,
    browser,
  }) => {
    const email = uniqueEmail('brand-used');
    await signUp(page, email);
    const link = confirmLink((await waitForEmail(email, 'Confirm your Xomoni account')).html);
    await page.goto(link);
    await page.getByRole('button', { name: 'Confirm and continue' }).click();
    await expectRoadmap(page);
    const id = await userIdOf(context);

    const other = await browser.newContext();
    const again = await other.newPage();
    await again.goto(link);
    await (await hydrated(again.getByRole('button', { name: 'Confirm and continue' }))).click();
    await expect(again.getByText('That link is invalid, already used or expired. Request a new one.')).toBeVisible();
    await again.goto('/brand');
    await expect(again).toHaveURL(/\/login\?next=%2Fbrand$/);
    await other.close();
    expect(await brandEventsOf(id)).toEqual(['signed_up']);
  });

  test('S544-10 offline at the confirmation, the page says so; online again, it lands on the roadmap', async ({
    page,
    context,
  }) => {
    const email = uniqueEmail('brand-offline');
    await signUp(page, email);
    const link = confirmLink((await waitForEmail(email, 'Confirm your Xomoni account')).html);
    await page.goto(link);
    const confirm = await hydrated(page.getByRole('button', { name: 'Confirm and continue' }));
    await context.setOffline(true);
    await confirm.click();
    await expect(page.getByText('Something went wrong on our side. Try again in a moment.')).toBeVisible();
    await expect(page).toHaveURL(/\/auth\/confirm\?/);
    await context.setOffline(false);
    await page.reload();
    await (await hydrated(page.getByRole('button', { name: 'Confirm and continue' }))).click();
    await expectRoadmap(page);
  });

  test('S544-11 when Google refuses or its code is bad, the person is back on sign-in with nothing started', async ({
    page,
  }) => {
    await page.goto('/auth/callback?error=access_denied&error_description=User+denied+access');
    await expect(page).toHaveURL(/\/login\?error=/);
    await expect(page.getByText('Sign-in with the provider didn’t complete. Try again.')).toBeVisible();
    await page.goto('/auth/callback?code=not-a-real-code');
    await expect(page).toHaveURL(/\/login\?error=/);
    await page.goto('/brand');
    await expect(page).toHaveURL(/\/login\?next=%2Fbrand$/);
  });

  test('S544-12 the landing never sends anyone to another site', async ({ page, browser }) => {
    const { id } = await existingAccount(page, 'redirects');
    await seedBrandStage(id, 'started');
    for (const next of ['https://evil.example/', '//evil.example', '/\\evil.example', '/.//evil.example']) {
      await page.goto(`/auth/landing?next=${encodeURIComponent(next)}`);
      await expect(page, next).toHaveURL(`${SITE}/brand`);
    }
    // A new account given another site's address lands home, on its brand roadmap, on this site.
    const other = await browser.newContext();
    const fresh = await other.newPage();
    await existingAccount(fresh, 'redirects-new');
    await fresh.goto(`/auth/landing?next=${encodeURIComponent('//evil.example')}`);
    await expectRoadmap(fresh);
    await other.close();
  });

  test('S544-13 a visitor is sent to sign in and back to Brand Book, and the landing records nothing', async ({
    page,
  }) => {
    const email = uniqueEmail('brand-visitor');
    const id = await createConfirmedUser(email, PASSWORD);
    await page.goto('/auth/landing');
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
    await page.goto('/brand');
    await expect(page).toHaveURL(/\/login\?next=%2Fbrand$/);
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Sign in');
    await expectRoadmap(page);
    expect(await brandEventsOf(id)).toEqual([]);
  });

  test('S544-14 with the brand book switched off, a new account lands on the dashboard and nothing of it shows', async ({
    page,
    context,
  }) => {
    await brandBookOff(context);
    await signUpAndConfirm(page, 'off');
    await expectDashboard(page);
    // Nothing outside the footer, whose Services column links the public page about the service (#687).
    await expect(page.getByText(/brand book/i).and(page.locator(':not(footer *)'))).toHaveCount(0);
    await expect(sidebar(page).getByRole('link', { name: 'Journey' })).toHaveCount(0);
    await expect(sidebar(page).getByText('My Channels')).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    const bar = page.getByRole('navigation', { name: 'Dashboard, on a phone' });
    await expect(bar.getByRole('link', { name: 'Journey' })).toHaveCount(0);
    await bar.getByRole('button', { name: 'More' }).click();
    await expect(page.getByRole('menuitem', { name: 'Tests' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1280, height: 720 });
    const response = await page.goto('/brand');
    expect(response?.status()).toBe(404);
    expect(await brandEventsOf(await userIdOf(context))).toEqual([]);
  });

  test('S544-15 each person sees only their own journey', async ({ page, browser }) => {
    const ada = await existingAccount(page, 'ada');
    await seedBrandStage(ada.id, 'started');
    const other = await browser.newContext();
    const bobPage = await other.newPage();
    await existingAccount(bobPage, 'bob');

    await page.goto('/brand');
    await expect(page.getByRole('region', { name: 'Your next step' }).getByRole('link')).toHaveText('Take your tests');
    await bobPage.goto('/brand');
    await expect(bobPage.getByRole('region', { name: 'Start here' })).toBeVisible();
    await expect(bobPage.getByText('Take your tests')).toHaveCount(0);
    await other.close();
  });

  test('S544-16 a person who never started sees a calm start, with every later step waiting', async ({ page }) => {
    await existingAccount(page, 'empty');
    await page.goto('/brand');
    const start = page.getByRole('region', { name: 'Start here' });
    await expect(start).toContainText('You haven’t started yet.');
    await expect(steps(page)).toHaveCount(8);
    await expect(steps(page).nth(0)).toHaveAttribute('aria-current', 'step');
    for (const index of [1, 2, 3, 4, 5, 6, 7]) {
      await expect(steps(page).nth(index)).toContainText(/Next|Not open yet/);
      await expect(steps(page).nth(index).getByRole('heading').getByRole('link')).toHaveCount(0);
    }
    await expect(page.getByText('Brand insight, not a psychological assessment.')).toBeVisible();
    const extension = page.getByRole('region', { name: 'Install the extension' });
    await expect(extension).toContainText('Optional.');
    await expect(extension.getByRole('link', { name: 'Install the extension' })).toHaveAttribute('href', '/welcome');
    await start.getByRole('link', { name: 'Start your brand book' }).click();
    await expectBrandStart(page);
  });

  test('S544-17 the dashboard’s card follows the journey: the offer first, then the next step', async ({ page }) => {
    const { id } = await existingAccount(page, 'card');
    await expect(page.getByRole('region', { name: 'Get your brand book' })).toBeVisible();
    await seedBrandStage(id, 'started');
    await page.reload();
    const card = page.getByRole('region', { name: 'Your brand book' });
    await expect(card).toContainText('Your next step: Take your tests.');
    await expect(card.getByRole('link', { name: 'Open your journey' })).toHaveAttribute('href', '/brand');
    await seedBrandStage(id, 'book_ready');
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
    await expect(page.getByRole('region', { name: /brand book/i })).toHaveCount(0);
  });

  test('S544-18 a new account can leave the brand book for the dashboard, which offers it later', async ({
    page,
    context,
  }) => {
    await signUpAndConfirm(page, 'leaves');
    await expectRoadmap(page);
    await page.getByRole('link', { name: 'Start your brand book' }).click();
    await expectBrandStart(page);
    // The header's Dashboard goes home, through the landing: Your journey while the brand book is on (#736).
    await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
    await expectRoadmap(page);
    await page.goto('/dashboard');
    await expectDashboard(page);
    await expect(page.getByRole('region', { name: 'Get your brand book' })).toBeVisible();
    expect(await brandStageOf(await userIdOf(context))).toBe('signed_up');
  });

  test('S544-19 signing out and in again lands home on the roadmap again, recorded only once', async ({
    page,
    context,
  }) => {
    const email = await signUpAndConfirm(page, 'again');
    await expectRoadmap(page);
    const id = await userIdOf(context);
    await signOut(page);
    await signIn(page, email, PASSWORD);
    await expectRoadmap(page);
    await expect(page.getByRole('region', { name: 'Start here' })).toBeVisible();
    expect(await brandEventsOf(id)).toEqual(['signed_up']);
  });

  test('S544-20 no serious accessibility violation on Brand Book, its tests and the dashboard, light and dark', async ({
    page,
  }) => {
    // Many axe scans in a row (light and dark, several pages): each takes about 5 s in Edge on CI's runners, so this
    // ran at the 60 s limit and timed out now and then (#706).
    test.slow();
    const { id } = await existingAccount(page, 'axe');
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const path of ['/dashboard', '/brand']) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expectNoSeriousA11yViolations(page);
      }
    }
    await seedBrandStage(id, 'testing');
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const path of ['/dashboard', '/brand', '/brand/tests']) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expectNoSeriousA11yViolations(page);
      }
    }
  });

  test('S544-21 the keyboard reaches the brand first in the menu, and its next step', async ({ page }) => {
    await existingAccount(page, 'keyboard');
    await page.goto('/dashboard');
    await hydrated(sidebar(page).getByRole('button', { name: 'My Channels', exact: true }));
    const brand = sidebar(page).getByRole('link', { name: 'Journey' });
    const toBrand = await tabTo(page, brand);
    // Overview is one of X's places, under X in My Channels, both closed until the person opens them, for the tab
    // (#676, founder 2026-12-13).
    await openFold(sidebar(page), 'My Channels');
    await openFold(sidebar(page), 'X');
    await page.goto('/dashboard');
    await hydrated(sidebar(page).getByRole('link', { name: 'Overview' }));
    expect(await tabTo(page, sidebar(page).getByRole('link', { name: 'Overview' }))).toBeGreaterThan(toBrand);
    await page.goto('/dashboard');
    await hydrated(sidebar(page).getByRole('link', { name: 'Overview' }));
    await tabTo(page, brand);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/brand$/);
    const start = page.getByRole('region', { name: 'Start here' }).getByRole('link', { name: 'Start your brand book' });
    await hydrated(start);
    await tabTo(page, start);
    await page.keyboard.press('Enter');
    await expectBrandStart(page);
  });

  test.describe('on a 390 px phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('S544-22 on a phone, the brand comes first in the bar and More, and the roadmap fits the screen', async ({
      page,
    }) => {
      await existingAccount(page, 'phone');
      const bar = page.getByRole('navigation', { name: 'Dashboard, on a phone' });
      await expect(bar.getByRole('link').first()).toHaveText('Journey');
      await expect(bar.getByRole('link', { name: 'Journey' })).toHaveAttribute('href', '/brand');
      await bar.getByRole('button', { name: 'More' }).tap();
      // The bar holds Journey, Brand Book, Discovery and Analysis, so More starts with Calendar (#630; the brand coach
      // left the menu for Xomoni, #748).
      const first = page.getByRole('menuitem').first();
      await expect(first).toHaveText(/^Calendar/);
      await page.keyboard.press('Escape');
      // Tapped towards its right edge (a fifth of the bar, 78 px wide): in a local dev build, Next.js's own indicator
      // covers the bar's left corner.
      await bar.getByRole('link', { name: 'Journey' }).tap({ position: { x: 66, y: 28 } });
      await expectRoadmap(page);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      await expect(bar.getByRole('link', { name: 'Journey' })).toHaveAttribute('aria-current', 'page');
    });
  });

  test('S544-23 the journey stays across a reload, a second tab, and signing out and in', async ({ page, context }) => {
    const { email, id } = await existingAccount(page, 'persist');
    await seedBrandStage(id, 'testing');
    await page.goto('/brand');
    const next = (on: Page) => on.getByRole('region', { name: 'Your next step' }).getByRole('link');
    await expect(next(page)).toHaveText('Continue your tests');
    await page.reload();
    await expect(next(page)).toHaveText('Continue your tests');
    const second = await context.newPage();
    await second.goto('/brand');
    await expect(next(second)).toHaveText('Continue your tests');
    await second.close();
    await signOut(page);
    await signIn(page, email, PASSWORD);
    await expectRoadmap(page);
    await expect(next(page)).toHaveText('Continue your tests');
    await page.goto('/dashboard');
    await expect(page.getByRole('region', { name: 'Your brand book' })).toContainText('Continue your tests');
  });
});
