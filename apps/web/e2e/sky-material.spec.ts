import type { Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { hydrated } from './support/hydration';
import { expect, test } from './support/test';

// Sky material, Xomoni's own design system (#645, ADR-0064): its tokens on every page, Fluent restyled with them (night
// primary actions, mist and paper, ink, 4 px controls, Onest), Gloock only for display words of 32 px and up, and the
// home page's painting unchanged. Its user scenarios: docs/scenarios/645-sky-material.md. The site's every test fails
// on a Content-Security-Policy violation (`support/test.ts`).

const NIGHT = 'rgb(22, 27, 61)';
const MIST = 'rgb(243, 245, 248)';
const INK = 'rgb(18, 21, 20)';
const PHONE = { width: 390, height: 844 };
const BANNED = /\b(inter|geist|roboto|fraunces|instrument (serif|sans)|space grotesk)\b/i;

/** The first family of an element's computed `font-family`, without quotes. */
const firstFamily = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => getComputedStyle(el).fontFamily.split(',')[0]?.replace(/["']/g, '').trim() ?? '');

/** Every element drawn in Gloock on the page, with its font size in pixels and its text. */
const gloockSizes = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('body *')]
      .filter((el) => el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim()))
      .filter((el) => /gloock/i.test(getComputedStyle(el).fontFamily.split(',')[0] ?? ''))
      .filter((el) => el.getClientRects().length > 0)
      .map((el) => ({ size: parseFloat(getComputedStyle(el).fontSize), text: el.textContent.trim().slice(0, 40) })),
  );

/** Every family named in any element's computed `font-family`, and every font face the page declared. */
const familiesInUse = (page: Page) =>
  page.evaluate(() => {
    const families = new Set<string>();
    for (const el of document.querySelectorAll('*'))
      for (const family of getComputedStyle(el).fontFamily.split(',')) families.add(family.replace(/["']/g, '').trim());
    for (const face of document.fonts) families.add(face.family.replace(/["']/g, ''));
    return [...families];
  });

/** The value of one of Sky material's custom properties on the page's root. */
const skyToken = (page: Page, name: string) =>
  page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);

const heroTitle = (page: Page) => page.getByRole('heading', { level: 1 });

test.describe('Sky material (#645)', { tag: ['@task-645'] }, () => {
  test('S645-01 the home page’s question is in Gloock and its words in Onest, the painting as it was', async ({
    page,
  }) => {
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    await expect(heroTitle(page)).toBeVisible();
    expect(await firstFamily(page, 'h1')).toMatch(/Gloock/);
    expect(await firstFamily(page, 'main p')).toMatch(/Onest/);
    // The painting: the scene, the door's light and the traveller are still drawn on the server.
    await expect(page.locator('[data-hero-scene], section svg').first()).toBeVisible();
  });

  test('S645-02 a page on Fluent stands on mist with ink words in Onest', async ({ page }) => {
    await page.goto('/privacy');
    const body = page.locator('body');
    await expect(body).toHaveCSS('background-color', MIST);
    await expect(body).toHaveCSS('color', INK);
    expect(await firstFamily(page, 'body')).toMatch(/Onest/);
  });

  test('S645-03 the primary action is night with mist words and a 4 px corner', async ({ page }) => {
    await page.goto('/install');
    const next = page.getByRole('button', { name: 'Next', exact: true });
    await expect(next).toBeVisible();
    await expect(next).toHaveCSS('background-color', NIGHT);
    await expect(next).toHaveCSS('color', MIST);
    await expect(next).toHaveCSS('border-radius', '4px');
  });

  test('S645-04 every page carries Sky material’s tokens and its two helpers', async ({ page }) => {
    for (const path of ['/', '/privacy', '/login']) {
      await page.goto(path);
      expect((await skyToken(page, '--sky-night')).toUpperCase(), path).toBe('#161B3D');
      expect(await skyToken(page, '--sky-radius-panel'), path).toBe('28px');
      expect(await skyToken(page, '--sky-lift'), path).toContain('0 8px 0 -2px');
    }
    const helpers = await page.evaluate(() => {
      const rules = [...document.styleSheets].flatMap((sheet) => {
        try {
          return [...sheet.cssRules].map((rule) => rule.cssText);
        } catch {
          return [];
        }
      });
      return rules.some((r) => r.includes('.sky-grain')) && rules.some((r) => r.includes('.sky-squircle'));
    });
    expect(helpers).toBe(true);
  });

  test('S645-05 Gloock is never drawn under 32 px, on the painted pages or the others', async ({ page }) => {
    for (const path of ['/', '/services/brand-book', '/login', '/privacy']) {
      await page.goto(path);
      await page.evaluate(() => document.fonts.ready);
      for (const { size, text } of await gloockSizes(page)) expect(size, `${path}: ${text}`).toBeGreaterThanOrEqual(32);
    }
  });

  test('S645-06 no banned default font is named or loaded anywhere on the site', async ({ page }) => {
    for (const path of ['/', '/services/brand-book', '/login', '/privacy', '/install']) {
      await page.goto(path);
      await page.evaluate(() => document.fonts.ready);
      expect(
        (await familiesInUse(page)).filter((family) => BANNED.test(family)),
        path,
      ).toEqual([]);
    }
  });

  test('S645-07 Persian words are drawn in Vazirmatn, loaded only when they appear', async ({ page }) => {
    await page.goto('/privacy');
    await page.evaluate(() => document.fonts.ready);
    const loaded = () =>
      page.evaluate(() => [...document.fonts].some((f) => /vazirmatn/i.test(f.family) && f.status === 'loaded'));
    expect(await loaded()).toBe(false);
    await page.evaluate(() => {
      const p = document.createElement('p');
      p.lang = 'fa';
      p.dir = 'rtl';
      p.textContent = 'من کیستم؟ برندت، در نور خودش.';
      document.querySelector('main')?.append(p);
    });
    await expect.poll(loaded).toBe(true);
  });

  test('S645-08 the painted title’s accent word stands upright: Gloock has no italic to fake', async ({ page }) => {
    await page.goto('/services/brand-book');
    const accent = page.getByRole('heading', { level: 1 }).locator('em').first();
    await expect(accent).toBeVisible();
    expect(await accent.evaluate((el) => getComputedStyle(el).fontSynthesisStyle)).toBe('none');
  });

  test('S645-09 with the font files refused, every page still reads in its fallbacks', async ({ page }) => {
    await page.route(/\/_next\/static\/media\/.+\.woff2$/, (route) => route.abort());
    await page.goto('/');
    await expect(heroTitle(page)).toBeVisible();
    const families = await page.locator('h1').evaluate((el) => getComputedStyle(el).fontFamily);
    expect(families).toMatch(/Georgia/);
    await page.goto('/privacy');
    await expect(page.locator('body')).toHaveCSS('background-color', MIST);
  });

  test('S645-10 on a slow network the hero’s question keeps its place before and after the fonts arrive', async ({
    page,
  }) => {
    await page.route(/\/_next\/static\/media\/.+\.woff2$/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const box = () => page.locator('h1').boundingBox();
    const before = await box();
    await page.evaluate(() => document.fonts.ready);
    const after = await box();
    expect(before?.height).toBeCloseTo(after?.height ?? 0, 0);
    expect(before?.y).toBeCloseTo(after?.y ?? 0, 0);
  });

  test('S645-11 with Supabase out of reach, the sign-in page is still Sky material', async ({ page }) => {
    await page.route(/127\.0\.0\.1:54321|supabase\.co/, (route) => route.abort());
    await page.goto('/login');
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in to Xomoni' })).toBeVisible();
    expect(await firstFamily(page, 'h1')).toMatch(/Gloock/);
    expect(await firstFamily(page, 'input')).toMatch(/Onest/);
  });

  test('S645-12 every font comes from xomoni.com itself, and none from a font service', async ({ page }) => {
    const fonts: string[] = [];
    page.on('request', (request) => {
      if (request.resourceType() === 'font') fonts.push(request.url());
    });
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    expect(fonts.length).toBeGreaterThan(0);
    for (const url of fonts) expect(new URL(url).origin).toBe(new URL(page.url()).origin);
  });

  test('S645-13 the font files can’t be used by another site', async ({ page }) => {
    const responses: string[] = [];
    page.on('response', (response) => {
      if (response.request().resourceType() === 'font')
        responses.push(response.headers()['cross-origin-resource-policy'] ?? '');
    });
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    expect(responses.length).toBeGreaterThan(0);
    for (const policy of responses) expect(policy).toBe('same-origin');
  });

  test('S645-14 the paper grain draws from inside the page, so the strict policy blocks nothing', async ({ page }) => {
    await page.goto('/privacy');
    const grain = await page.evaluate(() => {
      const el = document.createElement('div');
      el.className = 'sky-grain';
      el.style.cssText = 'width:200px;height:200px;background:var(--sky-noon)';
      document.body.append(el);
      return getComputedStyle(el, '::after').backgroundImage;
    });
    expect(grain).toMatch(/^url\("data:image\/svg\+xml/);
    // `support/test.ts` fails the test on any Content-Security-Policy violation.
    await page.waitForTimeout(300);
  });

  test('S645-15 with JavaScript off, a page arrives already in Sky material', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto('/privacy');
    await expect(page.locator('body')).toHaveCSS('background-color', MIST);
    expect(await firstFamily(page, 'body')).toMatch(/Onest/);
    await context.close();
  });

  test('S645-16 a first visit preloads only Gloock and Onest, never the Persian font', async ({ page }) => {
    await page.goto('/');
    const preloads = await page.locator('link[rel="preload"][as="font"]').count();
    expect(preloads).toBeGreaterThanOrEqual(2);
    expect(
      await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family)),
    ).not.toContainEqual(expect.stringMatching(/vazirmatn/i));
  });

  test('S645-17 closing the sign-in window leaves the home page’s words and painting as they were', async ({
    page,
  }) => {
    await page.goto('/');
    await (await hydrated(page.getByRole('banner').getByRole('link', { name: 'Sign in' }))).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    expect(
      await dialog
        .locator('h2')
        .first()
        .evaluate((el) => getComputedStyle(el).fontFamily),
    ).toMatch(/Gloock/);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    expect(await firstFamily(page, 'h1')).toMatch(/Gloock/);
  });

  test('S645-18 going back from Create an account keeps the window’s title in Gloock', async ({ page }) => {
    await page.goto('/login');
    await (await hydrated(page.getByRole('link', { name: 'Create an account' }))).click();
    await expect(page.getByRole('heading', { name: /Create your Xomoni account/ })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in to Xomoni' })).toBeVisible();
    expect(await firstFamily(page, 'h1')).toMatch(/Gloock/);
  });

  test('S645-19 no serious accessibility violation, colour contrast included, on Sky’s pages', async ({ page }) => {
    for (const path of ['/privacy', '/install', '/services/brand-book']) {
      await page.goto(path);
      await expectNoSeriousA11yViolations(page, { soft: true });
    }
  });

  test('S645-20 the keyboard’s focus ring is night, on links and on buttons', async ({ page }) => {
    await page.goto('/install');
    const button = await hydrated(page.getByRole('button', { name: 'Show all steps' }));
    const link = page.getByRole('main').getByRole('link').first();
    // Reached by the keyboard, as Fluent shows its ring only then.
    await link.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(link).toBeFocused();
    expect(await link.evaluate((el) => getComputedStyle(el).outlineColor)).toBe(NIGHT);
    await button.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(button).toBeFocused();
    expect(await button.evaluate((el) => getComputedStyle(el).boxShadow)).toContain(NIGHT);
  });

  test('S645-21 on a phone, the question is still Gloock at 32 px or more and the words Onest', async ({ browser }) => {
    const context = await browser.newContext({ viewport: PHONE, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    expect(await firstFamily(page, 'h1')).toMatch(/Gloock/);
    for (const { size, text } of await gloockSizes(page)) expect(size, text).toBeGreaterThanOrEqual(32);
    expect(await firstFamily(page, 'main p')).toMatch(/Onest/);
    await context.close();
  });

  test('S645-22 after a reload and on a second page, the same fonts and tokens', async ({ page }) => {
    await page.goto('/privacy');
    await page.reload();
    expect(await firstFamily(page, 'body')).toMatch(/Onest/);
    await page.goto('/risks');
    expect(await firstFamily(page, 'body')).toMatch(/Onest/);
    expect((await skyToken(page, '--sky-mist')).toUpperCase()).toBe('#F3F5F8');
  });
});
