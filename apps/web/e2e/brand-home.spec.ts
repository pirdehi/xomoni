import type { Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { PASSWORD, followEmailLink, passwordInput, submit, uniqueEmail } from './support/flows';
import { expect, test } from './support/test';

// The home page's way into the brand book (#548): its user scenarios, docs/scenarios/548-brand-home.md. The end-to-end
// build has the brand book switched on (`BRAND_BOOK=on`), and the home page is static, read from the server's
// environment and never from a request, so the e2e cookie can't turn it off here: the page with the switch off is
// proven by the unit tests (`modules/landing/ui/home-page.test.tsx`).

const SIGN_UP = '/signup?next=%2Fbrand%2Fstart';
// The hero's heading since #571: the four questions every personal brand begins with.
const H1 = 'Who am I? What’s my purpose? What are my core values? What’s my legacy?';
// The brand book's chapter since the redesign of #577.
const BOOK = 'Who you are, written down.';
const NOT_A_DIAGNOSIS = 'Brand insight, not a diagnosis. For people 18 and over.';
const PRIVACY_LINE =
  'Your answers are kept on Xomoni’s server. Only Xomoni’s technical and support team can view them, to support you and develop the product, and every view is logged. We never sell them or share them with any other company or organisation, unless a court order requires it. They are sent to our AI processor, Z.ai, to write your results. Download or delete them at any time.';
const BRAND_QUESTIONS = [
  ['What is the brand book?', 'A professional brand book about you, in 20 sections'],
  // The end-to-end build has the five tests on (`BRAND_TESTS_V2=on`), so the page counts five (#680).
  ['How long does it take?', 'About 35 minutes for the five tests at their basic level'],
  ['Is it a psychological test?', 'such as the IPIP Big Five'],
  ['Who can see my answers?', 'Every view of theirs is logged.'],
  ['Which AI writes it, and where does my data go?', 'sent to Z.ai, our AI processor, to write your results'],
  ['Can I edit, download or delete it?', 'Delete my brand data deletes all of it and keeps your account.'],
  ['Do I need the extension, or my X or LinkedIn account?', 'No. The brand book uses only what you tell Xomoni'],
] as const;

const main = (page: Page) => page.getByRole('main');
const hero = (page: Page) => main(page).locator('section').first();
const getBrandBook = (page: Page) => hero(page).getByRole('link', { name: 'Get your brand book' });
const book = (page: Page) => page.getByRole('region', { name: BOOK });
const how = (page: Page) => page.getByRole('region', { name: 'From who you are to what the world sees.' });
const faq = (page: Page) => page.getByRole('region', { name: 'Questions people ask first.' });
// Each question is a <details> since #577, opened and closed by its summary.
const answer = (page: Page, name: string) =>
  faq(page)
    .locator('details')
    .filter({ has: page.getByRole('heading', { level: 3, name, exact: true }) });
const question = (page: Page, name: string) => answer(page, name).locator('summary');
const layers = (page: Page) => book(page).getByRole('region', { name: 'What your brand book holds' });
const accounts = () => new URL(process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321');

/** The page's width beyond the window's, if anything on it is wider than the window. */
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Fills the sign-up form on the page that is open, and waits for the "check your inbox" screen. */
async function signUpHere(page: Page, email: string) {
  await page.getByRole('textbox', { name: 'Name (optional)', exact: true }).fill('Brand Person');
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
  await passwordInput(page).fill(PASSWORD);
  await submit(page, 'Create account');
  await expect(page.getByText('Check your inbox')).toBeVisible();
}

test.describe('the home page’s way into the brand book (#548)', { tag: '@task-548' }, () => {
  test('S548-01 the hero offers Get your brand book through sign-up, See how it works beside it, and no extension', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('Xomoni — Your Brand Management System');
    await expect(page.getByRole('heading', { level: 1, name: H1 })).toBeVisible();
    await expect(hero(page)).toContainText(
      'Every personal brand begins with these four questions. Xomoni helps you answer them, step by step',
    );
    await expect(getBrandBook(page)).toHaveAttribute('href', SIGN_UP);
    await expect(getBrandBook(page)).toHaveAttribute('data-appearance', 'primary');
    await expect(hero(page).getByRole('link', { name: 'See how it works', exact: true })).toHaveAttribute(
      'href',
      '#how',
    );
    // Sign in is the header's, as on every page.
    await expect(page.getByRole('banner').getByRole('link', { name: 'Sign in', exact: true })).toHaveAttribute(
      'href',
      '/login',
    );
    await expect(hero(page)).toContainText('Five tests and an interview, about 35 minutes, saved as you go.');
    // The four questions along the bottom take the place of #560's four facts (#571), which the brand book's section
    // and the questions below still say.
    await expect(hero(page).locator('ol > li')).toHaveText([
      /^01Who am I\?/,
      /^02What’s my purpose\?/,
      /^03What are my core values\?/,
      /^04What’s my legacy\?/,
    ]);
    await expect(hero(page).getByRole('link', { name: 'Get the extension' })).toHaveCount(0);
    await expect(hero(page)).not.toContainText('starting with X');
  });

  test('S548-02 Get your brand book opens sign-up, which keeps the start page for after, and for Sign in', async ({
    page,
  }) => {
    await page.goto('/');
    await getBrandBook(page).click();
    await expect(page).toHaveURL(/\/signup\?next=%2Fbrand%2Fstart$/);
    await expect(page.getByRole('heading', { name: 'Create your Xomoni account' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sign in', exact: true }).last()).toHaveAttribute(
      'href',
      '/login?next=%2Fbrand%2Fstart',
    );
  });

  test('S548-03 how it works: the brand book and the strategy available now, the rhythm coming next with its coach', async ({
    page,
  }) => {
    await page.goto('/');
    const steps = how(page).getByRole('list', { name: 'How Xomoni works, step by step' }).getByRole('listitem');
    await expect(steps.getByRole('heading', { level: 3 })).toHaveText([
      'Your brand book',
      'Your plan',
      'Your publishing rhythm',
      'Your digital footprint',
      'Your values, in the world',
    ]);
    for (const index of [0, 1]) {
      await expect(steps.nth(index)).toHaveAttribute('data-status', 'open');
      await expect(steps.nth(index)).toContainText('Available now');
    }
    await expect(steps.nth(2)).toHaveAttribute('data-status', 'next');
    await expect(steps.nth(2)).toContainText('Coming next');
    await expect(steps.nth(2)).toContainText('The brand coach is available now');
    await expect(steps.nth(3)).toContainText('Available on X today');
    await expect(steps.nth(0)).toContainText('in 20 sections you can edit');
  });

  test('S548-04 the brand book section: its four layers, its two lines, and the privacy policy’s section', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(book(page)).toContainText('Available now');
    await expect(layers(page).getByRole('heading', { level: 3 })).toHaveText([
      'Self',
      'Substance',
      'Position',
      'Expression',
    ]);
    for (const title of ['Primary archetype', 'Audience: who you serve', 'Promise and proof', '90-day starter plan'])
      await expect(layers(page).getByText(title, { exact: true })).toBeVisible();
    await expect(book(page)).toContainText(NOT_A_DIAGNOSIS);
    await expect(book(page)).toContainText(PRIVACY_LINE);
    await book(page).getByRole('link', { name: 'How your brand data is kept' }).click();
    await expect(page).toHaveURL(/\/privacy#brand-book$/);
    await expect(page.getByRole('heading', { level: 2, name: 'If you use the brand book' })).toBeInViewport();
  });

  test('S548-05 each of the brand book’s questions opens with its answer', async ({ page }) => {
    await page.goto('/');
    for (const [name, text] of BRAND_QUESTIONS) {
      await question(page, name).click();
      await expect(answer(page, name)).toHaveAttribute('open', '');
      await expect(answer(page, name).getByText(text)).toBeVisible();
    }
    await expect(faq(page).getByRole('link', { name: 'How your brand data is kept' })).toHaveAttribute(
      'href',
      '/privacy#brand-book',
    );
    await expect(faq(page)).not.toContainText('When does the brand book open?');
  });

  test('S548-06 a sign-up link whose next leads off the site is ignored: Sign in drops it, and so does the email', async ({
    page,
    baseURL,
  }) => {
    await page.goto('/signup?next=https%3A%2F%2Fevil.example%2Fsteal');
    await expect(page.getByRole('link', { name: 'Sign in', exact: true }).last()).toHaveAttribute('href', '/login');
    const email = uniqueEmail('brand-next');
    await signUpHere(page, email);
    await followEmailLink(page, email, 'Confirm your Xomoni account');
    await expect(page).not.toHaveURL(/\/auth\/confirm/);
    expect(new URL(page.url()).origin).toBe(new URL(baseURL!).origin);
    expect(page.url()).not.toContain('evil.example');
  });

  test('S548-07 the home page’s own query changes nothing: every way in still leads to sign-up and the start page', async ({
    page,
  }) => {
    await page.goto('/?next=https%3A%2F%2Fevil.example&utm_source=x&ref=linkedin');
    await expect(page.getByRole('heading', { level: 1, name: H1 })).toBeVisible();
    const ways = main(page).getByRole('link', { name: 'Get your brand book' });
    await expect(ways).toHaveCount(3);
    for (const way of await ways.all()) await expect(way).toHaveAttribute('href', SIGN_UP);
  });

  test('S548-08 a link straight to #brand-book opens at the brand book, its heading clear of the header', async ({
    page,
  }) => {
    await page.goto('/#brand-book');
    const heading = book(page).getByRole('heading', { level: 2 });
    await expect(heading).toBeInViewport();
    const header = (await page.getByRole('banner').boundingBox())!;
    await expect.poll(async () => (await heading.boundingBox())!.y).toBeGreaterThanOrEqual(header.y + header.height);
  });

  test.describe('with the site’s scripts failing', () => {
    test('S548-09 the page the server sent still leads to the brand book, with both of its lines', async ({ page }) => {
      await page.route('**/_next/static/chunks/**', (route) => route.abort());
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1, name: H1 })).toBeVisible();
      await expect(getBrandBook(page)).toHaveAttribute('href', SIGN_UP);
      await expect(book(page)).toContainText(NOT_A_DIAGNOSIS);
      await expect(book(page).getByRole('link', { name: 'How your brand data is kept' })).toHaveAttribute(
        'href',
        '/privacy#brand-book',
      );
      await getBrandBook(page).click();
      await expect(page).toHaveURL(/\/signup\?next=%2Fbrand%2Fstart$/);
    });
  });

  test('S548-10 with the accounts service unreachable, the way in still opens sign-up, next kept', async ({ page }) => {
    await page.route(
      (url) => url.host === accounts().host,
      (route) => route.abort(),
    );
    await page.goto('/');
    await expect(book(page)).toBeVisible();
    await getBrandBook(page).click();
    await expect(page).toHaveURL(/\/signup\?next=%2Fbrand%2Fstart$/);
    await expect(page.getByRole('heading', { name: 'Create your Xomoni account' })).toBeVisible();
  });

  test('S548-11 without the dashboard’s screenshot, the hero, the brand book and the tools are all there', async ({
    page,
  }) => {
    await page.route(/\/screens\/|\/_next\/image/, (route) => route.abort());
    await page.goto('/');
    await expect(getBrandBook(page)).toBeVisible();
    await expect(book(page)).toContainText(PRIVACY_LINE);
    await expect(page.getByRole('region', { name: 'Your past, in line with who you are now.' })).toBeVisible();
    await expect(main(page).locator('img')).toHaveAttribute('alt', /^Xomoni’s Home for an X account/);
  });

  test('S548-12 every way in stays on xomoni.com, and reading the brand book’s parts asks no other site, Z.ai least of all', async ({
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
    for (const link of [
      ...(await hero(page).getByRole('link').all()),
      ...(await how(page).getByRole('link').all()),
      ...(await book(page).getByRole('link').all()),
    ])
      expect(new URL((await link.getAttribute('href'))!, own).origin).toBe(own);
    for (const [name] of BRAND_QUESTIONS) await question(page, name).click();
    await page.getByRole('contentinfo').scrollIntoViewIfNeeded();
    await page.waitForLoadState('networkidle');
    expect(elsewhere).toEqual([]);
  });

  test('S548-13 the page runs only xomoni.com’s own scripts', async ({ page, baseURL }) => {
    await page.goto('/');
    await expect(getBrandBook(page)).toBeVisible();
    const sources = await page
      .locator('script[src]')
      .evaluateAll((scripts) => scripts.map((script) => (script as HTMLScriptElement).src));
    expect(sources.length).toBeGreaterThan(0);
    for (const source of sources) expect(new URL(source).origin).toBe(new URL(baseURL!).origin);
  });

  test('S548-14 a visitor who goes straight to the start page is sent to sign in first, and back after', async ({
    page,
  }) => {
    await page.goto('/brand/start');
    await expect(page).toHaveURL(/\/login\?next=%2Fbrand%2Fstart$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Start your brand book' })).toHaveCount(0);
  });

  test('S548-15 a first visit: nothing kept yet, the hero’s two ways, and how long it takes', async ({
    page,
    context,
  }) => {
    await page.goto('/');
    expect(await context.cookies()).toEqual([]);
    await expect(page.getByRole('banner').getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    await expect(getBrandBook(page)).toBeVisible();
    await question(page, 'How long does it take?').click();
    await expect(faq(page)).toContainText('Every answer is saved as you give it');
  });

  test('S548-16 with neither the extension nor an X or LinkedIn account, the brand book still opens to them', async ({
    page,
  }) => {
    await page.goto('/');
    await question(page, 'Do I need the extension, or my X or LinkedIn account?').click();
    await expect(faq(page)).toContainText('nothing from X or LinkedIn, and no extension');
    for (const way of await main(page).getByRole('link', { name: 'Get your brand book' }).all())
      await expect(way).not.toHaveAttribute('href', /install/);
  });

  test('S548-17 an opened answer about the brand book closes again, and the one opened before stays open', async ({
    page,
  }) => {
    await page.goto('/');
    const what = question(page, 'What is the brand book?');
    const who = question(page, 'Who can see my answers?');
    await what.click();
    await who.click();
    await expect(faq(page).getByText(/Every view of theirs is logged\./)).toBeVisible();
    await who.click();
    await expect(answer(page, 'Who can see my answers?')).not.toHaveAttribute('open');
    await expect(faq(page).getByText(/Every view of theirs is logged\./)).toBeHidden();
    await expect(answer(page, 'What is the brand book?')).toHaveAttribute('open', '');
  });

  test('S548-18 back from the sign-up page returns to the home page, with nothing sent', async ({ page }) => {
    const sent: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && new URL(request.url()).host === accounts().host) sent.push(request.url());
    });
    await page.goto('/');
    await getBrandBook(page).click();
    await expect(page.getByRole('heading', { name: 'Create your Xomoni account' })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { level: 1, name: H1 })).toBeVisible();
    expect(sent).toEqual([]);
  });

  test('S548-19 no serious accessibility violation, in light mode and in dark, with an answer open', async ({
    page,
  }) => {
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto('/');
      await question(page, 'Is it a psychological test?').click();
      await expect(faq(page)).toContainText('such as the IPIP Big Five');
      await expectNoSeriousA11yViolations(page);
    }
  });

  test('S548-20 keyboard only: Get your brand book comes first, then See how it works, and the headings keep their order', async ({
    page,
  }) => {
    await page.goto('/');
    const reached: string[] = [];
    for (let i = 0; i < 30 && !reached.includes('Get your brand book'); i++) {
      await page.keyboard.press('Tab');
      reached.push(
        await page.evaluate(() => {
          const active = document.activeElement as HTMLElement | null;
          return active?.closest('main') ? active.innerText.trim() : '';
        }),
      );
    }
    expect(reached.filter(Boolean)[0]).toBe('Get your brand book');
    await page.keyboard.press('Tab');
    await expect(hero(page).getByRole('link', { name: 'See how it works', exact: true })).toBeFocused();
    const levels = await main(page)
      .locator('h1, h2, h3, h4, h5, h6')
      .evaluateAll((headings) => headings.map((h) => Number(h.tagName.slice(1))));
    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    levels.slice(1).forEach((level, i) => expect(level).toBeLessThanOrEqual(levels[i]! + 1));
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/signup\?next=%2Fbrand%2Fstart$/);
  });

  test.describe('on a phone, in dark mode', () => {
    test.use({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });

    test('S548-21 the way in fits the screen, the four layers are a row to swipe, and nothing is wider', async ({
      page,
    }) => {
      await page.goto('/');
      await expect(getBrandBook(page)).toBeInViewport();
      // Since #577 the layers stand side by side on a phone, in a row that scrolls sideways and snaps.
      const cards = layers(page).locator(':scope > *');
      await expect(cards).toHaveCount(4);
      const tops = await cards.evaluateAll((items) => items.map((item) => item.getBoundingClientRect().top));
      expect(new Set(tops).size).toBe(1);
      expect(await layers(page).evaluate((row) => row.scrollWidth > row.clientWidth)).toBe(true);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  });

  test('S548-22 Get your brand book leads through sign-up and the email to the start page, signed in', async ({
    page,
  }) => {
    const email = uniqueEmail('brand-home');
    await page.goto('/');
    await getBrandBook(page).click();
    await expect(page).toHaveURL(/\/signup\?next=%2Fbrand%2Fstart$/);
    await signUpHere(page, email);
    await followEmailLink(page, email, 'Confirm your Xomoni account');
    await expect(page).toHaveURL(/\/brand\/start$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Start your brand book' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Start your brand book' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Account menu for / })).toBeVisible();
  });
});
