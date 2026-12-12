import type { Locator, Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { expect, test } from './support/test';

// The home page's hero, the threshold scene (#571): its user scenarios, docs/scenarios/571-home-hero.md. The
// end-to-end build has the brand book switched on, and the home page is static, so the hero with the switch off is
// proven by the unit tests (`modules/landing/ui/home-hero.test.tsx`). The questions take turns on a timer, which the
// tests move on with Playwright's clock instead of waiting; the dissolve itself runs on the browser's own time.

const H1 = 'Who am I? What’s my purpose? What are my core values? What’s my legacy?';
const SIGN_UP = '/signup?next=%2Fbrand%2Fstart';
/** One question's turn, `QUESTION_PERIOD` in `modules/landing/domain/hero.ts`. */
const PERIOD = 6665;
const LEAD =
  'Every personal brand begins with these four questions. Xomoni helps you answer them, step by step: short tests, a conversation with our brand AI, and a 20-section brand book that becomes your compass.';
// The end-to-end build has the five tests on (`BRAND_TESTS_V2=on`), so the line counts five (#680).
const NOTE = 'Five tests and an interview, about 35 minutes, saved as you go. Content help is coming next.';

const hero = (page: Page) => page.locator('[data-hero]');
const banner = (page: Page) => page.getByRole('banner');
const h1 = (page: Page) => page.getByRole('heading', { level: 1, name: H1 });
const shown = (page: Page) => hero(page).locator('h1 [data-question][data-shown]');
const pause = (page: Page) => page.getByRole('button', { name: 'Pause motion' });
const heroLink = (page: Page, name: string) => hero(page).getByRole('link', { name, exact: true });
const part = (page: Page, name: string) => page.locator(`[data-part="${name}"]`).first();
const row = (page: Page) => hero(page).locator('ol');
const accounts = () => new URL(process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321');

/** The painting's cream, the colour of the header's words on its smoked glass (#612). */
const CREAM = 'rgb(255, 248, 238)';

/** The header's look as the browser paints it: its bar, the zenith behind the logo, and its words and their grounds. */
const headerLook = (page: Page) =>
  banner(page).evaluate((header) => {
    const css = (element: Element | null) => (element ? getComputedStyle(element) : undefined);
    const link = [...header.querySelectorAll('a')].find((a) => a.textContent === 'How it works');
    const signIn = [...header.querySelectorAll('a')].find((a) => a.textContent === 'Sign in');
    const menu = header.querySelector('button[aria-label="Menu"]');
    const shown = (element: Element | undefined | null) =>
      Boolean(element && css(element)!.display !== 'none' && element.getClientRects().length);
    return {
      look: header.dataset.look,
      bar: css(header)!.backgroundColor,
      zenith: getComputedStyle(header, '::before').opacity,
      zenithImage: getComputedStyle(header, '::before').backgroundImage,
      letters: css(header.querySelector('[data-logo-letters]'))!.backgroundColor,
      link: shown(link) ? { color: css(link!)!.color, ground: css(link!.parentElement)!.backgroundColor } : undefined,
      signIn: signIn && { color: css(signIn)!.color, ground: css(signIn)!.backgroundColor },
      menu: shown(menu) ? { color: css(menu)!.color, ground: css(menu)!.backgroundColor } : undefined,
    };
  });

/**
 * The contrast of `text` over its translucent grounds laid on white, the palest the painting can put behind the header:
 * so a word that reads here reads over every part of the page.
 */
function contrastOnWhite(text: string, ...grounds: string[]): number {
  const rgba = (value: string) => {
    const [r = 0, g = 0, b = 0, a = 1] = (value.match(/[\d.]+/g) ?? []).map(Number);
    return { r, g, b, a: value.startsWith('rgba') ? a : 1 };
  };
  let under = { r: 255, g: 255, b: 255 };
  for (const ground of grounds) {
    const { r, g, b, a } = rgba(ground);
    under = { r: r * a + under.r * (1 - a), g: g * a + under.g * (1 - a), b: b * a + under.b * (1 - a) };
  }
  const channel = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = ({ r, g, b }: { r: number; g: number; b: number }) =>
    0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  const [light, dark] = [luminance(rgba(text)), luminance(under)].sort((a, b) => b - a) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** A computed style of an element. */
const style = (locator: Locator, property: 'animationPlayState' | 'animationName' | 'opacity' | 'filter' | 'display') =>
  locator.evaluate((element, name) => getComputedStyle(element)[name], property);

/** The page's width beyond the window's, if anything on it is wider than the window. */
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Opens the home page with Playwright's clock in charge of the questions' timer, once the motion runs. */
async function openWithClock(page: Page, path = '/') {
  await page.clock.install();
  await page.goto(path);
  await expect(hero(page)).toHaveAttribute('data-motion', 'running');
}

/** Moves the questions' timer on by `turns` turns. */
async function turn(page: Page, turns = 1) {
  for (let i = 0; i < turns; i++) await page.clock.runFor(PERIOD);
}

/** Tells the page its tab is hidden or visible, as switching tabs does. */
const tabVisibility = (page: Page, state: 'hidden' | 'visible') =>
  page.evaluate((value) => {
    Object.defineProperty(document, 'visibilityState', { value, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);

test.describe('the home page’s hero: the threshold scene (#571)', { tag: '@task-571' }, () => {
  test('S571-01 asks Who am I? beside the door in the sky, says what Xomoni does about it, and offers the way in', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(h1(page)).toBeVisible();
    await expect(hero(page)).toContainText('Personal branding · Your brand book first');
    await expect(shown(page)).toHaveAttribute('data-question', 'self');
    await expect(shown(page)).toHaveText('Who am I?');
    await expect(hero(page)).toContainText(LEAD);
    await expect(heroLink(page, 'Get your brand book')).toHaveAttribute('href', SIGN_UP);
    await expect(heroLink(page, 'See how it works')).toHaveAttribute('href', '#how');
    await expect(hero(page)).toContainText(NOTE);
    for (const name of ['door', 'door-light', 'stairs', 'traveller']) await expect(part(page, name)).toBeVisible();
    await expect(row(page).locator('li')).toHaveText([
      /^01Who am I\?Archetypes and personality$/,
      /^02What’s my purpose\?Goals and direction$/,
      /^03What are my core values\?What you stand for$/,
      /^04What’s my legacy\?Your story and the mark you leave$/,
    ]);
    await expect(hero(page)).toHaveAttribute('data-current', '0');
    await expect(hero(page)).toHaveAttribute('data-motion', 'running');
  });

  test('S571-02 the questions take turns, the bottom row marking each, and come back to the first', async ({
    page,
  }) => {
    await openWithClock(page);
    for (const [index, id, text] of [
      ['1', 'purpose', 'What’s my purpose?'],
      ['2', 'values', 'What are my core values?'],
      ['3', 'legacy', 'What’s my legacy?'],
      ['0', 'self', 'Who am I?'],
    ] as const) {
      await turn(page);
      await expect(hero(page)).toHaveAttribute('data-current', index);
      await expect(shown(page)).toHaveAttribute('data-question', id);
      await expect(shown(page)).toHaveText(text);
    }
  });

  test('S571-03 Get your brand book opens sign-up, keeping the start of the brand book for after', async ({ page }) => {
    await page.goto('/');
    await heroLink(page, 'Get your brand book').click();
    await expect(page).toHaveURL(/\/signup\?next=%2Fbrand%2Fstart$/);
    await expect(page.getByRole('heading', { name: 'Create your Xomoni account' })).toBeVisible();
  });

  test('S571-04 See how it works scrolls to the steps, clear of the header, which is smoked glass past the hero', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(banner(page)).toHaveAttribute('data-look', 'clear');
    await heroLink(page, 'See how it works').click();
    await expect(page).toHaveURL(/\/#how$/);
    const heading = page.getByRole('heading', { level: 2, name: 'From who you are to what the world sees.' });
    await expect(heading).toBeInViewport();
    const bar = (await banner(page).boundingBox())!;
    await expect.poll(async () => (await heading.boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height);
    await expect(banner(page)).toHaveAttribute('data-look', 'smoke');
  });

  test('S571-05 the header over the hero: no bar, its links in a glass pill, Sign in and the orange way in', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(banner(page)).toHaveAttribute('data-look', 'clear');
    for (const [name, href] of [
      ['Xomoni', '/'],
      ['How it works', '/#how'],
      ['Privacy', '/#privacy'],
      ['GitHub', 'https://github.com/pirdehi/xomoni'],
      ['Install', '/install'],
      ['Sign in', '/login'],
      ['Get your brand book', SIGN_UP],
    ] as const) {
      const link = banner(page).getByRole('link', { name, exact: true });
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute('href', href);
    }
    // The services sit behind one button in the pill since #638.
    await expect(banner(page).getByRole('button', { name: 'Services' })).toBeVisible();
    await page.mouse.wheel(0, 120);
    await expect(banner(page)).toHaveAttribute('data-look', 'smoke');
    await expect.poll(() => banner(page).evaluate((b) => b.getBoundingClientRect().top)).toBe(0);
  });

  test('S571-06 a referral, a campaign and an unknown fragment change nothing', async ({ page }) => {
    await openWithClock(page, '/?ref=linkedin&utm_source=x&utm_campaign=launch#nowhere');
    await expect(h1(page)).toBeVisible();
    await expect(heroLink(page, 'Get your brand book')).toHaveAttribute('href', SIGN_UP);
    await expect(heroLink(page, 'See how it works')).toHaveAttribute('href', '#how');
    await turn(page);
    await expect(shown(page)).toHaveAttribute('data-question', 'purpose');
  });

  test.describe('in a short window', () => {
    test.use({ viewport: { width: 1280, height: 600 } });

    test('S571-07 the hero grows to fit its words, and the bottom row stays below the calls to action', async ({
      page,
    }) => {
      await page.goto('/');
      const note = (await hero(page).getByText(NOTE).boundingBox())!;
      const rowBox = (await row(page).boundingBox())!;
      const heroBox = (await hero(page).boundingBox())!;
      expect(rowBox.y).toBeGreaterThanOrEqual(note.y + note.height);
      expect(heroBox.y + heroBox.height).toBeGreaterThanOrEqual(rowBox.y + rowBox.height);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  });

  test('S571-08 pressing Pause motion five times quickly ends paused, with the question fully shown', async ({
    page,
  }) => {
    await openWithClock(page);
    // A turn under way: the first question dissolving, the second rising.
    await turn(page);
    for (let i = 0; i < 5; i++) await pause(page).click();
    await expect(pause(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(hero(page)).toHaveAttribute('data-motion', 'paused');
    await expect(shown(page)).toHaveAttribute('data-question', 'purpose');
    await expect.poll(() => style(shown(page), 'opacity')).toBe('1');
    await expect.poll(() => style(shown(page), 'filter')).toMatch(/^(none|blur\(0px\))$/);
  });

  test('S571-09 without its fonts, the hero shows in the fallback fonts and its questions still take turns', async ({
    page,
  }) => {
    await page.route(/\.woff2?(\?|$)/, (route) => route.abort());
    await openWithClock(page);
    await expect(h1(page)).toBeVisible();
    await expect(shown(page)).toHaveText('Who am I?');
    await turn(page);
    await expect(shown(page)).toHaveAttribute('data-question', 'purpose');
  });

  test.describe('with the site’s scripts failing', () => {
    test('S571-10 the hero the server sent is all there, and nothing in it moves', async ({ page }) => {
      await page.route(/\/_next\/static\/chunks\/.*\.js(\?|$)/, (route) => route.abort());
      await page.goto('/');
      await expect(h1(page)).toBeVisible();
      await expect(shown(page)).toHaveText('Who am I?');
      await expect(hero(page)).toContainText(LEAD);
      await expect(heroLink(page, 'Get your brand book')).toHaveAttribute('href', SIGN_UP);
      await expect(part(page, 'door')).toBeVisible();
      await expect(hero(page)).not.toHaveAttribute('data-motion');
      expect(await style(part(page, 'cloud-far'), 'animationPlayState')).toBe('paused');
      expect(await style(part(page, 'door-light'), 'animationPlayState')).toBe('paused');
    });
  });

  test('S571-11 with the accounts service unreachable, the hero shows in full and the header offers Sign in', async ({
    page,
  }) => {
    await page.route(
      (url) => url.host === accounts().host,
      (route) => route.abort(),
    );
    await openWithClock(page);
    await expect(h1(page)).toBeVisible();
    await expect(banner(page).getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
    await turn(page);
    await expect(shown(page)).toHaveAttribute('data-question', 'purpose');
  });

  test('S571-12 asks no other host for anything: the fonts come from xomoni.com, never Google Fonts', async ({
    page,
    baseURL,
  }) => {
    const allowed = new Set([new URL(baseURL!).host, accounts().host]);
    const elsewhere: string[] = [];
    const fonts: string[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (/^https?:$/.test(url.protocol) && !allowed.has(url.host)) elsewhere.push(request.url());
      if (request.resourceType() === 'font') fonts.push(request.url());
    });
    await openWithClock(page);
    await turn(page);
    await page.waitForLoadState('networkidle');
    expect(elsewhere).toEqual([]);
    expect(fonts.length).toBeGreaterThan(0);
    for (const font of fonts) expect(new URL(font).pathname).toMatch(/^\/_next\/static\/media\//);
  });

  test('S571-13 the hero runs within the Content-Security-Policy, with only xomoni.com’s own scripts', async ({
    page,
    baseURL,
  }) => {
    // The test's guard fails it if the policy blocks anything (e2e/support/test.ts).
    await openWithClock(page);
    await turn(page);
    await pause(page).click();
    await pause(page).click();
    await expect(hero(page).locator('script')).toHaveCount(0);
    const sources = await page
      .locator('script[src]')
      .evaluateAll((scripts) => scripts.map((script) => (script as HTMLScriptElement).src));
    for (const source of sources) expect(new URL(source).origin).toBe(new URL(baseURL!).origin);
  });

  test('S571-14 every link in the hero stays on xomoni.com, the scene takes no focus, and nothing is stored', async ({
    page,
    baseURL,
  }) => {
    const own = new URL(baseURL!).origin;
    await page.goto('/');
    const storage = () =>
      page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length, cookie: document.cookie }));
    const before = await storage();
    for (const link of await hero(page).getByRole('link').all())
      expect(new URL((await link.getAttribute('href'))!, own).origin).toBe(own);
    await expect(hero(page).locator('[aria-hidden="true"] :is(a, button, input, [tabindex])')).toHaveCount(0);
    await pause(page).click();
    await pause(page).click();
    expect(await storage()).toEqual(before);
  });

  test('S571-15 the server’s page already shows the first question, the h1 and the way in', async ({ page }) => {
    const html = await (await page.request.get('/')).text();
    expect(html).toMatch(
      /<h1[^>]*id="hero-title"[^>]*><span[^>]*>Who am I\? What’s my purpose\? What are my core values\? What’s my legacy\?<\/span>/,
    );
    expect(html).toMatch(/data-question="self"[^>]*data-shown=""/);
    expect(html).not.toMatch(/data-question="purpose"[^>]*data-shown/);
    expect(html).toContain(`href="${SIGN_UP}"`);
    expect(html).toContain('href="#how"');
    // Nothing moves before the page can stop it.
    expect(html).not.toContain('data-motion=');
  });

  test.describe('with JavaScript turned off', () => {
    test.use({ javaScriptEnabled: false });

    test('S571-16 the hero shows its first question and its way in, and nothing moves', async ({ page }) => {
      await page.goto('/');
      await expect(h1(page)).toBeVisible();
      await expect(shown(page)).toHaveText('Who am I?');
      await expect(heroLink(page, 'Get your brand book')).toBeVisible();
      await expect(hero(page)).not.toHaveAttribute('data-motion');
      expect(await style(part(page, 'cloud-near'), 'animationPlayState')).toBe('paused');
    });
  });

  test('S571-17 Pause motion stops the questions, clouds, light and dust; pressing it again moves on', async ({
    page,
  }) => {
    await openWithClock(page);
    await pause(page).click();
    await expect(pause(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(hero(page)).toHaveAttribute('data-motion', 'paused');
    for (const name of ['cloud-far', 'cloud-near', 'halo', 'door-light', 'spill', 'aura', 'mote'])
      expect(await style(part(page, name), 'animationPlayState'), name).toBe('paused');
    await turn(page, 3);
    await expect(shown(page)).toHaveAttribute('data-question', 'self');

    await pause(page).click();
    await expect(pause(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(hero(page)).toHaveAttribute('data-motion', 'running');
    expect(await style(part(page, 'cloud-far'), 'animationPlayState')).toBe('running');
    await turn(page);
    await expect(shown(page)).toHaveAttribute('data-question', 'purpose');
  });

  test('S571-18 the motion stops off screen and in a hidden tab, and starts again when back', async ({ page }) => {
    await openWithClock(page);
    await page.getByRole('contentinfo').scrollIntoViewIfNeeded();
    await expect(hero(page)).toHaveAttribute('data-motion', 'idle');
    expect(await style(part(page, 'cloud-far'), 'animationPlayState')).toBe('paused');
    await turn(page, 2);
    await expect(shown(page)).toHaveAttribute('data-question', 'self');
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await expect(hero(page)).toHaveAttribute('data-motion', 'running');

    await tabVisibility(page, 'hidden');
    await expect(hero(page)).toHaveAttribute('data-motion', 'idle');
    await turn(page, 2);
    await expect(shown(page)).toHaveAttribute('data-question', 'self');
    await tabVisibility(page, 'visible');
    await expect(hero(page)).toHaveAttribute('data-motion', 'running');
    await turn(page);
    await expect(shown(page)).toHaveAttribute('data-question', 'purpose');
  });

  test('S571-19 keyboard only: Pause motion first, then the way in; one h1, read once', async ({ page }) => {
    await page.goto('/');
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press('Tab');
      if (await hero(page).evaluate((section) => section.contains(document.activeElement))) break;
    }
    await expect(pause(page)).toBeFocused();
    await page.keyboard.press('Space');
    await expect(pause(page)).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Enter');
    await expect(pause(page)).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Tab');
    await expect(heroLink(page, 'Get your brand book')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(heroLink(page, 'See how it works')).toBeFocused();
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(h1(page)).toBeVisible();
    await expect(hero(page).locator('h1 [aria-hidden="true"] [data-question]')).toHaveCount(4);
    await expect(hero(page)).toHaveAccessibleName(H1);
  });

  test('S571-20 no serious accessibility violation, moving and paused, in light mode and in dark', async ({ page }) => {
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto('/');
      await expect(hero(page)).toHaveAttribute('data-motion', 'running');
      await expectNoSeriousA11yViolations(page);
      await pause(page).click();
      await expectNoSeriousA11yViolations(page);
    }
  });

  test('S571-21 under reduced motion nothing drifts, breathes or rises, and the questions only cross-fade', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openWithClock(page);
    for (const name of ['cloud-far', 'cloud-mid', 'cloud-near', 'halo', 'door-light', 'spill', 'aura'])
      expect(await style(part(page, name), 'animationName'), name).toBe('none');
    expect(await style(part(page, 'mote'), 'display')).toBe('none');
    await turn(page);
    await expect(shown(page)).toHaveAttribute('data-question', 'purpose');
    const animated = await hero(page)
      .locator('h1 [aria-hidden="true"] *')
      .evaluateAll((elements) =>
        elements.flatMap((element) =>
          element
            .getAnimations()
            .flatMap((animation) =>
              (animation.effect as KeyframeEffect)
                .getKeyframes()
                .flatMap((frame) =>
                  Object.keys(frame).filter(
                    (key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key),
                  ),
                ),
            ),
        ),
      );
    expect(animated.length).toBeGreaterThan(0);
    expect(new Set(animated)).toEqual(new Set(['opacity']));
  });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('S571-22 the question first, then the scene, the words on a glass card and the questions two by two, with no sideways scroll', async ({
      page,
    }) => {
      await page.goto('/');
      await expect(h1(page)).toBeVisible();
      const title = (await h1(page).boundingBox())!;
      const door = (await part(page, 'door').boundingBox())!;
      const lead = (await hero(page).getByText(LEAD).boundingBox())!;
      const note = (await hero(page).getByText(NOTE).boundingBox())!;
      expect(door.y).toBeGreaterThan(title.y + title.height);
      expect(lead.y).toBeGreaterThan(door.y);
      expect(
        await hero(page)
          .getByText(LEAD)
          .evaluate((element) => getComputedStyle(element.parentElement!).backdropFilter),
      ).toContain('blur');
      // The four questions, two by two, under the card.
      await expect(row(page)).toBeVisible();
      const items = await row(page)
        .locator('li')
        .evaluateAll((all) => all.map((li) => li.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y })));
      expect(items[0]!.y).toBeGreaterThan(note.y + note.height);
      expect(Math.abs(items[0]!.y - items[1]!.y)).toBeLessThan(1);
      expect(Math.abs(items[2]!.y - items[3]!.y)).toBeLessThan(1);
      expect(items[2]!.y).toBeGreaterThan(items[0]!.y);
      expect(Math.abs(items[0]!.x - items[2]!.x)).toBeLessThan(1);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await banner(page).getByRole('button', { name: 'Menu', exact: true }).click();
      await expect(page.getByRole('menu', { name: 'Menu' }).getByRole('menuitem')).toHaveText([
        'How it works',
        'Brand book',
        'Footprint',
        'Planning',
        'Privacy',
        'Install',
        'GitHub',
      ]);
      await page.keyboard.press('Escape');
      await page.setViewportSize({ width: 360, height: 780 });
      await expect(h1(page)).toBeVisible();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  });

  test('S571-23 without Web Animations, the next question is shown in its turn', async ({ page }) => {
    await page.addInitScript(() => Reflect.deleteProperty(Element.prototype, 'animate'));
    await openWithClock(page);
    await turn(page);
    await expect(shown(page)).toHaveAttribute('data-question', 'purpose');
    await expect.poll(() => style(shown(page), 'opacity')).toBe('1');
  });

  test('S571-24 a reload starts the hero moving again from the first question; Back returns to it as it was left', async ({
    page,
  }) => {
    await page.goto('/');
    await pause(page).click();
    await expect(hero(page)).toHaveAttribute('data-motion', 'paused');
    await page.reload();
    await expect(pause(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(hero(page)).toHaveAttribute('data-motion', 'running');
    await expect(hero(page)).toHaveAttribute('data-current', '0');

    // Next.js keeps a page's state for Back: the pause the visitor chose is still theirs.
    await pause(page).click();
    await heroLink(page, 'Get your brand book').click();
    await expect(page).toHaveURL(/\/signup/);
    await page.goBack();
    await expect(h1(page)).toBeVisible();
    await expect(pause(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(hero(page)).toHaveAttribute('data-motion', 'paused');
    await expect(shown(page)).toHaveAttribute('data-question', 'self');
    await pause(page).click();
    await expect(hero(page)).toHaveAttribute('data-motion', 'running');
  });

  test.describe('the header all the way down (#612)', () => {
    test('S571-26 on a computer and a phone, in light and dark alike: the logo on its zenith at the top, then smoked glass to the footer, never the theme’s bar', async ({
      page,
    }) => {
      for (const viewport of [
        { width: 1440, height: 900 },
        { width: 390, height: 844 },
      ]) {
        await page.setViewportSize(viewport);
        for (const colorScheme of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme });
          await page.goto('/');
          await expect(banner(page).getByRole('link', { name: 'Sign in' })).toBeVisible();
          await expect(banner(page)).toHaveAttribute('data-look', 'clear');
          // At the top: no bar, a deeper sky behind the logo, and its letters cream on it.
          await expect.poll(async () => (await headerLook(page)).zenith).toBe('1');
          const top = await headerLook(page);
          expect(top.bar).toBe('rgba(0, 0, 0, 0)');
          expect(top.letters).toBe(CREAM);
          // Deeper on a computer, where the logo is small against a wide sky, than on a phone.
          expect(top.zenithImage).toContain(`rgba(20, 26, 58, ${viewport.width >= 960 ? '0.74' : '0.56'}) 0%`);

          const bottom = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
          for (const y of [300, 1600, Math.round(bottom / 2), bottom]) {
            await page.evaluate((to) => window.scrollTo(0, to), y);
            await expect(banner(page)).toHaveAttribute('data-look', 'smoke');
            await expect.poll(async () => (await headerLook(page)).zenith).toBe('0');
            const look = await headerLook(page);
            expect(look.bar).toBe('rgba(20, 26, 58, 0.66)');
            expect(look.letters).toBe(CREAM);
            // Sign in and the menu button outlined in cream on the glass, never Fluent's blue; the pill's links too.
            const parts = [look.signIn, look.menu, look.link].filter(Boolean);
            expect(parts.length).toBe(2);
            for (const part of parts) {
              expect(part!.color).toBe(CREAM);
              expect(contrastOnWhite(part!.color, look.bar, part!.ground)).toBeGreaterThanOrEqual(4.5);
            }
          }
          await expect(page.locator('footer')).toBeInViewport();
        }
      }
    });

    test('S571-27 opened at a section, the header is smoked glass at once, and back at the top it is clear again', async ({
      page,
    }) => {
      await page.goto('/#privacy');
      await expect(page.locator('#privacy')).toBeInViewport();
      await expect(banner(page)).toHaveAttribute('data-look', 'smoke');
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect(banner(page)).toHaveAttribute('data-look', 'clear');
      await expect.poll(async () => (await headerLook(page)).zenith).toBe('1');
    });
  });
});
