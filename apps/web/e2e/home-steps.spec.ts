import type { Browser, Locator, Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { AGENTS } from './support/browsers';
import { expect, test } from './support/test';

// The home page redesign (#577, approved by the founder on 2026-12-05): How it works in the hero's sky, then the story
// through a day's sky, on a computer and on a phone. Its user scenarios: docs/scenarios/577-home-steps.md. The
// end-to-end build has the brand book switched on, and the home page is static, so the page with the switch off (the
// brand book and the strategy *Opening soon*, nothing saying the brand book is open) is proven by the unit tests
// (`modules/landing/ui/home-steps.test.tsx`, `home-story.test.tsx`, `home-page.test.tsx`).

const TITLE = 'From who you are to what the world sees.';
const STEPS = ['Your brand book', 'Your content strategy', 'Your publishing rhythm', 'Your digital footprint'];
const GOAL = 'Your values, in the world';
const COACH = 'The brand coach is available now: it answers questions about your brand, and nothing else.';
const SIGN_UP = '/signup?next=%2Fbrand%2Fstart';
const NOT_A_DIAGNOSIS = 'Brand insight, not a diagnosis. For people 18 and over.';
const PRIVACY_LINE =
  'Your answers are kept on Xomoni’s server. Only Xomoni’s technical and support team can view them, to support you and develop the product, and every view is logged. We never sell them or share them with any other company or organisation, unless a court order requires it. They are sent to our AI processor, Z.ai, to write your results. Download or delete them at any time.';
const RISK = 'Acting on X carries a risk: X’s rules forbid automating its website.';

/** The page's sections below the hero, in order, each with the heading that names it. */
const SECTIONS = [
  ['how', TITLE],
  ['brand-book', 'Who you are, written down.'],
  ['strategy', 'What you stand for, turned into what you say.'],
  ['rhythm', 'What to share, and when.'],
  ['footprint', 'Your past, in line with who you are now.'],
  ['values', 'Show the world what you give.'],
  ['privacy', 'Yours, and kept that way.'],
  ['faq', 'Questions people ask first.'],
  ['start', 'Start your brand book.'],
] as const;
type SectionId = (typeof SECTIONS)[number][0];

/** An iPhone held upright, 390 × 844, with touch. */
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } as const;

const hero = (page: Page) => page.locator('[data-hero]');
const banner = (page: Page) => page.getByRole('banner');
const region = (page: Page, id: SectionId) =>
  page.getByRole('region', { name: SECTIONS.find(([key]) => key === id)![1], exact: true });
const heading = (page: Page, id: SectionId) => region(page, id).getByRole('heading', { level: 2 });
const cards = (page: Page) =>
  region(page, 'how').getByRole('list', { name: 'How Xomoni works, step by step' }).getByRole('listitem');
const fold = (page: Page, name: 'How it works on X' | 'Safety on X') =>
  region(page, 'footprint')
    .locator('details')
    .filter({ has: page.getByRole('heading', { level: 3, name }) });
const question = (page: Page, name: string) =>
  region(page, 'faq')
    .locator('details')
    .filter({ has: page.getByRole('heading', { level: 3, name, exact: true }) });
/** The phone's dock: the one hidden-or-shown block whose only child is the call to action. */
const dock = (page: Page) => page.getByRole('main').locator('div[aria-hidden]:has(> a)');
const accounts = () => new URL(process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321');

/** The page's width beyond the window's, if anything on it is wider than the window. */
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Waits until the window has stopped scrolling: the page's links scroll smoothly, so a box read mid-way passes by. */
async function scrollSettled(page: Page) {
  let last = Number.NaN;
  await expect
    .poll(
      async () => {
        const y = await page.evaluate(() => scrollY);
        const still = y === last;
        last = y;
        return still;
      },
      { intervals: [300] },
    )
    .toBe(true);
}

/** Once the page has stopped scrolling, `target` is on screen and its top is clear of the sticky header. */
async function expectClearOfHeader(page: Page, target: Locator) {
  await expect(target).toBeAttached();
  await scrollSettled(page);
  await expect(target).toBeInViewport();
  const bar = (await banner(page).boundingBox())!;
  expect((await target.boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1);
}

/** Every animation under `selector`, as the browser runs them. */
const animationsUnder = (page: Page, selector: string) =>
  page.evaluate(
    (s) => [...document.querySelectorAll(s)].flatMap((element) => element.getAnimations({ subtree: true })).length,
    selector,
  );

/** Scrolls the window at once, not smoothly as the page's links do, so that the top of `locator` is at the screen's. */
const scrollToTopOf = (locator: Locator) =>
  locator.evaluate((element) => scrollTo({ top: element.getBoundingClientRect().top + scrollY, behavior: 'instant' }));

/** Whether `locator` is on screen at all. */
const onScreen = (locator: Locator) =>
  locator.evaluate((element) => {
    const r = element.getBoundingClientRect();
    return r.bottom > 0 && r.top < innerHeight;
  });

/** Opens a phone-sized page of its own, for a test that checks the computer and the phone in turn. */
async function phonePage(browser: Browser, baseURL: string, colorScheme: 'light' | 'dark') {
  const context = await browser.newContext({ ...PHONE, colorScheme, baseURL });
  return { context, page: await context.newPage() };
}

test.describe('the home page redesign: the story in one sky, on desktop and phone (#577)', { tag: '@task-577' }, () => {
  test('S577-01 How it works, then the four chapters, the values, privacy, the questions and the first step, each saying where it stands', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('main').locator('section[id]')).toHaveCount(SECTIONS.length);
    expect(
      await page
        .getByRole('main')
        .locator('section[id]')
        .evaluateAll((all) => all.map((s) => s.id)),
    ).toEqual(SECTIONS.map(([id]) => id));
    for (const id of SECTIONS.map(([key]) => key)) await expect(heading(page, id)).toHaveCount(1);

    await expect(cards(page).getByRole('heading', { level: 3 })).toHaveText([...STEPS, GOAL]);
    const statuses = await cards(page).evaluateAll((items) => items.map((item) => item.getAttribute('data-status')));
    expect(statuses).toEqual(['open', 'open', 'next', 'x-today', null]);
    for (const [index, chip] of ['Available now', 'Available now', 'Coming next', 'Available on X today'].entries())
      await expect(cards(page).nth(index)).toContainText(chip);
    await expect(cards(page).nth(2)).toContainText(COACH);

    await expect(region(page, 'brand-book')).toContainText('Available now');
    await expect(region(page, 'strategy')).toContainText('Available now');
    await expect(region(page, 'rhythm')).toContainText('Coming next');
    await expect(region(page, 'rhythm')).toContainText(COACH);
    await expect(region(page, 'footprint')).toContainText('Available on X today');
    const risk = region(page, 'footprint').getByRole('note', { name: 'The risk' });
    await expect(risk).toContainText(RISK);
    await expect(risk.getByRole('link', { name: 'Read the risks' })).toHaveAttribute('href', '/risks');
    await expect(region(page, 'footprint').getByRole('link', { name: 'Get the extension' })).toHaveAttribute(
      'href',
      '/install',
    );
  });

  test('S577-02 each card’s title leads to its chapter, below the header, and Your values to why Xomoni exists', async ({
    page,
  }) => {
    for (const [name, id] of [
      ['Your brand book', 'brand-book'],
      ['Your content strategy', 'strategy'],
      ['Your publishing rhythm', 'rhythm'],
      ['Your digital footprint', 'footprint'],
      [GOAL, 'values'],
    ] as const) {
      await page.goto('/');
      await cards(page).getByRole('link', { name, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/#${id}$`));
      await expectClearOfHeader(page, heading(page, id));
    }
  });

  test.describe('on a phone', () => {
    test.use(PHONE);

    test('S577-03 the first screen shows the question, the door scene and the way in, without scrolling', async ({
      page,
    }) => {
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
      for (const part of ['door', 'stairs', 'traveller'])
        await expect(hero(page).locator(`[data-part="${part}"]`).first()).toBeInViewport();
      const way = hero(page).getByRole('link', { name: 'Get your brand book', exact: true });
      await expect(way).toBeInViewport({ ratio: 1 });
      await expect(way).toHaveAttribute('href', SIGN_UP);
      expect(await page.evaluate(() => scrollY)).toBe(0);
    });
  });

  test('S577-04 nothing scrolls sideways, at 360, 390, 768 and 1440 pixels wide', async ({ page }) => {
    for (const viewport of [
      { width: 360, height: 740 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto('/');
      await expect(heading(page, 'start')).toBeAttached();
      expect(await overflow(page), `at ${String(viewport.width)} pixels`).toBeLessThanOrEqual(0);
    }
  });

  test('S577-05 older addresses still land where they belong, clear of the header: #brand, #tools, #what, #places, #safety', async ({
    page,
  }) => {
    await page.goto('/#brand');
    await expectClearOfHeader(page, heading(page, 'how'));
    for (const old of ['tools', 'what', 'places']) {
      await page.goto('/');
      await page.goto(`/#${old}`);
      await expectClearOfHeader(page, heading(page, 'footprint'));
    }
    // The header linked to Safety before the redesign: the address lands on its fold, still closed.
    await page.goto('/');
    await page.goto('/#safety');
    await expectClearOfHeader(page, fold(page, 'Safety on X').getByRole('heading', { level: 3 }));
    await expect(fold(page, 'Safety on X')).not.toHaveAttribute('open');
  });

  test.describe('on a phone, a row wider than the screen', () => {
    test.use(PHONE);

    test('S577-06 scrolls sideways and snaps to a card, while the page itself never moves sideways', async ({
      page,
    }) => {
      await page.goto('/');
      for (const row of [
        region(page, 'brand-book').getByRole('region', { name: 'What your brand book holds' }),
        region(page, 'rhythm').getByRole('region', { name: 'An example week of posts' }),
        region(page, 'footprint').getByRole('list', { name: 'Tools' }),
      ]) {
        await row.scrollIntoViewIfNeeded();
        expect(await row.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
        const box = (await row.boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.wheel(150, 0);
        await expect.poll(() => row.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
        // Snapped: once it rests, a card's left edge is where the first one's was.
        await expect
          .poll(() =>
            row.evaluate((element) => {
              const left =
                element.getBoundingClientRect().left + parseFloat(getComputedStyle(element).scrollPaddingLeft);
              return Math.min(
                ...[...element.children].map((card) => Math.abs(card.getBoundingClientRect().left - left)),
              );
            }),
          )
          .toBeLessThan(2);
        expect(await page.evaluate(() => scrollX)).toBe(0);
      }
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  });

  test.describe('with the site’s scripts failing', () => {
    test('S577-07 the page the server sent tells the whole story, its folds still open, and no dock appears', async ({
      page,
    }) => {
      await page.route(/\/_next\/static\/chunks\/.*\.js(\?|$)/, (route) => route.abort());
      await page.goto('/');
      for (const id of SECTIONS.map(([key]) => key)) await expect(heading(page, id)).toBeAttached();
      await expect(cards(page)).toHaveCount(5);
      const safety = fold(page, 'Safety on X');
      await safety.locator('summary').click();
      await expect(safety).toHaveAttribute('open', '');
      await expect(safety.getByRole('list', { name: 'On X, Xomoni never' })).toBeVisible();
      await expect(dock(page)).toHaveAttribute('aria-hidden', 'true');
      await expect(dock(page)).not.toHaveAttribute('data-shown');
    });
  });

  test('S577-08 with the accounts service unreachable, the story shows in full and both ways in still lead to sign-up', async ({
    page,
  }) => {
    await page.route(
      (url) => url.host === accounts().host,
      (route) => route.abort(),
    );
    await page.goto('/');
    for (const id of SECTIONS.map(([key]) => key)) await expect(heading(page, id)).toBeAttached();
    await expect(banner(page).getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
    for (const id of ['brand-book', 'start'] as const)
      await expect(region(page, id).getByRole('link', { name: 'Get your brand book' })).toHaveAttribute(
        'href',
        SIGN_UP,
      );
  });

  test('S577-09 without its fonts, every section shows in the fallback fonts, with its cards', async ({ page }) => {
    await page.route(/\.woff2?(\?|$)/, (route) => route.abort());
    await page.goto('/');
    await expect(cards(page).getByRole('heading', { level: 3 })).toHaveText([...STEPS, GOAL]);
    for (const id of SECTIONS.map(([key]) => key)) {
      await heading(page, id).scrollIntoViewIfNeeded();
      await expect(heading(page, id)).toBeVisible();
    }
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test('S577-10 the server sends How it works and the story as static markup, with no script, handler or javascript: link', async ({
    page,
  }) => {
    const html = await (await page.request.get('/')).text();
    const start = html.indexOf('<section id="how"');
    const end = html.indexOf('</main>', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const story = html.slice(start, end);
    for (const [id] of SECTIONS) expect(story).toContain(`<section id="${id}"`);
    expect(story).not.toMatch(/<script|\son[a-z]+=|javascript:/i);
    const how = story.slice(0, story.indexOf('</section>'));
    expect(how.match(/<li [^>]*data-status=/g)).toHaveLength(4);
    // The dock is in the markup, hidden, until the browser has measured what is on screen.
    expect(story).toMatch(/<div [^>]*aria-hidden="true"[^>]*inert/);
  });

  test('S577-11 reading the whole page and opening every fold asks no other host, and every link stays on the site', async ({
    page,
    baseURL,
  }) => {
    const own = new URL(baseURL!).origin;
    const allowed = new Set([new URL(baseURL!).host, accounts().host]);
    const elsewhere: string[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (/^https?:$/.test(url.protocol) && !allowed.has(url.host)) elsewhere.push(request.url());
    });
    await page.goto('/');
    for (const summary of await page.getByRole('main').locator('summary').all()) {
      await summary.scrollIntoViewIfNeeded();
      await summary.click();
    }
    await expect(page.getByRole('main').locator('details:not([open])')).toHaveCount(0);
    await page.getByRole('contentinfo').scrollIntoViewIfNeeded();
    await page.waitForLoadState('networkidle');
    expect(elsewhere).toEqual([]);
    for (const [id] of SECTIONS)
      for (const link of await region(page, id).getByRole('link').all())
        expect(new URL((await link.getAttribute('href'))!, own).origin, `a link in #${id}`).toBe(own);
  });

  test('S577-12 the brand book’s chapter says it is not a diagnosis and where the answers go, before anyone signs up', async ({
    page,
  }) => {
    await page.goto('/');
    const book = region(page, 'brand-book');
    await expect(
      book.getByRole('region', { name: 'What your brand book holds' }).getByRole('heading', { level: 3 }),
    ).toHaveText(['Self', 'Substance', 'Position', 'Expression']);
    await expect(book).toContainText(NOT_A_DIAGNOSIS);
    await expect(book).toContainText(PRIVACY_LINE);
    await expect(book.getByRole('link', { name: 'Get your brand book' })).toHaveAttribute('href', SIGN_UP);
    await book.getByRole('link', { name: 'How your brand data is kept' }).click();
    await expect(page).toHaveURL(/\/privacy#brand-book$/);
    await expect(page.getByRole('heading', { level: 2, name: 'If you use the brand book' })).toBeInViewport();
  });

  test.describe('with JavaScript turned off', () => {
    test.use({ javaScriptEnabled: false });

    test('S577-13 the whole story is there, a question opens, the install link works, and there is no dock', async ({
      page,
    }) => {
      await page.goto('/');
      for (const id of SECTIONS.map(([key]) => key)) await expect(heading(page, id)).toBeAttached();
      await expect(cards(page).getByRole('heading', { level: 3 })).toHaveText([...STEPS, GOAL]);
      const who = question(page, 'Who is Xomoni for?');
      await who.locator('summary').click();
      await expect(who).toContainText('The tools for X work for anyone with an X account.');
      await expect(region(page, 'footprint').getByRole('link', { name: 'Get the extension' })).toHaveAttribute(
        'href',
        '/install',
      );
      await expect(dock(page)).not.toHaveAttribute('data-shown');
    });
  });

  test('S577-14 a first visit, signed out: privacy lists what stays, what syncs and what the brand book keeps, and nothing is stored', async ({
    page,
    context,
  }) => {
    await page.goto('/');
    const privacy = region(page, 'privacy');
    await expect(privacy).toContainText('An account is optional for the tools for X');
    await expect(privacy.getByRole('list', { name: 'Stays on your computer' }).getByRole('listitem')).toHaveText([
      'Your X password and session cookies',
      'Your posts, replies and likes',
      'Your X archive',
      'The activity log',
    ]);
    await expect(privacy.getByRole('list', { name: 'Synced when you sign in' }).getByRole('listitem')).toHaveCount(5);
    const brandData = privacy.getByRole('list', { name: 'Your brand book' }).getByRole('listitem');
    await expect(brandData).toHaveCount(5);
    await expect(brandData.nth(3)).toHaveText('Sent to our AI processor, Z.ai, to write your results');
    await expect(privacy).not.toContainText('Opening soon');
    await expect(region(page, 'start').getByRole('link', { name: 'Sign in', exact: true })).toHaveAttribute(
      'href',
      '/login',
    );
    await page.getByRole('contentinfo').scrollIntoViewIfNeeded();
    expect(await context.cookies()).toEqual([]);
    expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
  });

  test('S577-15 Safety on X opens with what Xomoni always and never does and its pace, and closes again', async ({
    page,
  }) => {
    await page.goto('/');
    const safety = fold(page, 'Safety on X');
    const never = safety.getByRole('list', { name: 'On X, Xomoni never' });
    await expect(never).toBeHidden();
    await safety.locator('summary').click();
    await expect(safety).toHaveAttribute('open', '');
    await expect(safety.getByRole('list', { name: 'On X, Xomoni always' }).getByRole('listitem')).toHaveCount(5);
    await expect(never).toContainText('Ask for, read or store your X password');
    await expect(safety.getByRole('list', { name: 'Default pace on X' }).getByRole('listitem')).toHaveCount(3);
    await expect(safety).toContainText('80–120 s');
    await safety.locator('summary').click();
    await expect(safety).not.toHaveAttribute('open');
    await expect(never).toBeHidden();
    await expect(fold(page, 'How it works on X')).not.toHaveAttribute('open');
  });

  test.describe('on a phone, the dock', () => {
    test.use(PHONE);

    test('S577-16 appears past the hero, steps aside for the first step’s buttons and the footer, and leaves at the hero', async ({
      page,
    }) => {
      await page.goto('/');
      const button = dock(page).getByRole('link', { name: 'Get your brand book' });
      await expect(dock(page)).toHaveAttribute('aria-hidden', 'true');

      await scrollToTopOf(region(page, 'how'));
      await expect(dock(page)).toHaveAttribute('aria-hidden', 'false');
      await expect(button).toHaveAttribute('href', SIGN_UP);
      await expect(button).toBeInViewport({ ratio: 1 });

      await scrollToTopOf(region(page, 'footprint'));
      await expect(dock(page)).toHaveAttribute('aria-hidden', 'false');

      // The first step's own buttons, just on screen at the bottom, with the footer still below.
      const actions = region(page, 'start').locator('[data-dock-hide]');
      await actions.evaluate((element) => {
        const r = element.getBoundingClientRect();
        scrollTo({ top: r.bottom + scrollY - innerHeight + 8, behavior: 'instant' });
      });
      expect(await onScreen(page.getByRole('contentinfo'))).toBe(false);
      await expect(dock(page)).toHaveAttribute('aria-hidden', 'true');

      await page.getByRole('contentinfo').scrollIntoViewIfNeeded();
      await expect(dock(page)).toHaveAttribute('aria-hidden', 'true');

      await scrollToTopOf(region(page, 'faq'));
      await expect(dock(page)).toHaveAttribute('aria-hidden', 'false');

      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      await expect(dock(page)).toHaveAttribute('aria-hidden', 'true');
      await expect(dock(page)).toHaveAttribute('inert', '');
    });
  });

  test.describe('on an upright tablet with a keyboard', () => {
    test.use({ viewport: { width: 820, height: 1180 } });

    test('S577-17 a question opens with Enter and closes with Space, and Tab reaches a row that the arrows scroll', async ({
      page,
    }) => {
      await page.goto('/');
      const ai = question(page, 'Does an AI read my X posts?');
      await ai.locator('summary').focus();
      await page.keyboard.press('Enter');
      await expect(ai).toHaveAttribute('open', '');
      await expect(ai).toContainText('no AI reads them');
      await page.keyboard.press('Space');
      await expect(ai).not.toHaveAttribute('open');

      const layers = region(page, 'brand-book').getByRole('region', { name: 'What your brand book holds' });
      await region(page, 'brand-book').getByRole('link', { name: 'Get your brand book' }).focus();
      let reached = false;
      for (let i = 0; i < 10 && !reached; i++) {
        await page.keyboard.press('Tab');
        reached = await layers.evaluate((element) => document.activeElement === element);
      }
      expect(reached).toBe(true);
      await page.keyboard.press('ArrowRight');
      await expect.poll(() => layers.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
    });
  });

  test('S577-18 no serious accessibility violation, on a computer and on a phone, in light mode and in dark', async ({
    page,
    browser,
    baseURL,
  }) => {
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto('/');
      await expect(heading(page, 'start')).toBeAttached();
      await expectNoSeriousA11yViolations(page);

      // On a phone, with the dock shown over the footprint's chapter.
      const phone = await phonePage(browser, baseURL!, colorScheme);
      await phone.page.goto('/');
      await scrollToTopOf(region(phone.page, 'footprint'));
      await expect(dock(phone.page)).toHaveAttribute('aria-hidden', 'false');
      await expectNoSeriousA11yViolations(phone.page);
      await phone.context.close();
    }
  });

  test.describe('on a phone that asks for reduced motion', () => {
    test.use({ ...PHONE, userAgent: AGENTS.phone, reducedMotion: 'reduce' });

    test('S577-19 How it works is a dotted path, each chapter shows its picture first, nothing moves, and the install button sends the guide', async ({
      page,
    }) => {
      await page.goto('/');
      const boxes = await cards(page).evaluateAll((items) =>
        items.map((item) => {
          const r = item.getBoundingClientRect();
          return { left: r.left, top: r.top, bottom: r.bottom };
        }),
      );
      expect(new Set(boxes.map((b) => Math.round(b.left))).size).toBe(1);
      for (let i = 1; i < boxes.length; i++) expect(boxes[i]!.top).toBeGreaterThanOrEqual(boxes[i - 1]!.bottom);
      const trail = await region(page, 'how')
        .getByRole('list', { name: 'How Xomoni works, step by step' })
        .evaluate((list) => getComputedStyle(list, '::before').borderLeftStyle);
      expect(trail).toBe('dotted');

      for (const id of ['brand-book', 'strategy', 'footprint'] as const) {
        const picture = region(page, id).locator('svg[viewBox="0 0 600 600"]').first();
        expect((await picture.boundingBox())!.y, `#${id}’s picture first`).toBeLessThan(
          (await heading(page, id).boundingBox())!.y,
        );
      }

      expect(await animationsUnder(page, '#how, main section[id]')).toBe(0);
      for (const cloud of await hero(page).locator('[data-part="cloud-near"]').all())
        expect(await cloud.evaluate((element) => getComputedStyle(element).animationName)).toBe('none');

      await expect(region(page, 'footprint').getByRole('button', { name: 'Send to my computer' })).toBeVisible();
      await expect(region(page, 'footprint').getByRole('link', { name: 'Get the extension' })).toHaveCount(0);
    });
  });

  test('S577-20 a reload at /#footprint brings the visitor back where they were, the fold opened before closed, nothing kept', async ({
    page,
  }) => {
    await page.goto('/#footprint');
    await expectClearOfHeader(page, heading(page, 'footprint'));
    const safety = fold(page, 'Safety on X');
    await safety.locator('summary').click();
    await expect(safety).toHaveAttribute('open', '');
    await page.reload();
    await expect(page).toHaveURL(/\/#footprint$/);
    // The browser keeps the place the visitor had scrolled to: the fold they opened, folded again.
    await expect(safety.getByRole('heading', { level: 3 })).toBeInViewport();
    await expect(safety).not.toHaveAttribute('open');
    expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
  });
});
