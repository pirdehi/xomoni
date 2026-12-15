import { readFile } from 'node:fs/promises';
import type { Page, Request } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { createConfirmedUser, makeSuperadmin } from './support/admin';
import { PASSWORD, passwordInput, signInToDashboard, submit, uniqueEmail } from './support/flows';
import { expect, test as base } from './support/test';

// Xomoni's own brand book in the super-admin console (docs/scenarios/599-console-brand-book.md, #599): the logo on a
// light or a dark ground with its files to download, the colours with Copy, the typefaces drawn in themselves, the
// rules, and what is still open or not written yet. Only a super-admin sees it; they are made with SQL's equivalent,
// as the maintainer does (ADR-0048).

const BOOK = '/product/brand-book';
const DARK = `${BOOK}?ground=dark`;

const test = base.extend<object, { adminLabel: string; admin: string }>({
  adminLabel: ['brand-book-admin', { scope: 'worker', option: true }],
  admin: [
    async ({ adminLabel }, provide) => {
      const email = uniqueEmail(adminLabel);
      await makeSuperadmin(await createConfirmedUser(email, PASSWORD));
      await provide(email);
    },
    { scope: 'worker' },
  ],
});

/** The path and query of the page's address. */
const addressOf = (page: Page) => {
  const url = new URL(page.url());
  return `${url.pathname}${url.search}`;
};

/** Signs in on the console's own sign-in page, then lands on `path`. */
async function open(page: Page, email: string, path = BOOK): Promise<void> {
  await page.goto(`/product/login?next=${encodeURIComponent(path)}`);
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
  await passwordInput(page).fill(PASSWORD);
  await submit(page, 'Open the console');
  await expect.poll(() => addressOf(page)).toBe(path);
  if (path.startsWith(BOOK)) await expect(page.getByRole('heading', { level: 1, name: 'Brand book' })).toBeVisible();
}

const light = (page: Page) => page.getByRole('radio', { name: 'Light ground' });
const dark = (page: Page) => page.getByRole('radio', { name: 'Dark ground' });

/** The logo's versions on a ground: the list's cards. */
const versions = (page: Page, ground: 'light' | 'dark') =>
  page.getByRole('list', { name: `The logo on a ${ground} ground` }).getByRole('listitem');

/** A colour's card, by the colour's value. */
const colour = (page: Page, hex: string) =>
  page.getByRole('listitem').filter({ has: page.getByRole('button', { name: new RegExp(`^Copy ${hex},`) }) });

/**
 * A colour's Copy button, by the colour's value: the first, the logo's, since Sky material's interface colours repeat
 * its ink and yellow (ADR-0064).
 */
const copy = (page: Page, hex: string) => page.getByRole('button', { name: new RegExp(`^Copy ${hex},`) }).first();

/** What the page said about the last copy. */
const said = (page: Page) => page.getByRole('region', { name: 'Colours' }).getByRole('status');

/** The files of the pictures a ground shows, in order. */
const filesOf = (page: Page, ground: 'light' | 'dark') =>
  versions(page, ground)
    .getByRole('img')
    .evaluateAll((images) => images.map((image) => image.getAttribute('src')));

/** Lets the page read and write the clipboard, as a person's own click does. */
async function allowClipboard(page: Page): Promise<void> {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
}

/** Replaces the browser's clipboard with one that refuses, or one that records what was copied in `window.copied`. */
async function fakeClipboard(page: Page, refuses: boolean): Promise<void> {
  await page.addInitScript((refuse) => {
    Object.defineProperty(Navigator.prototype, 'clipboard', {
      configurable: true,
      get: () => ({
        writeText: (text: string) => {
          if (refuse) return Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError'));
          const copies = ((window as unknown as { copied?: string[] }).copied ??= []);
          copies.push(text);
          return Promise.resolve();
        },
      }),
    });
  }, refuses);
}

test.describe('Xomoni’s own brand book in the console', { tag: ['@task-599'] }, () => {
  test('S599-01 the sidebar opens the brand book, which links its six sections', async ({ page, admin }) => {
    await open(page, admin, '/product');
    const sidebar = page.getByRole('navigation', { name: 'Console' });
    await sidebar.getByRole('link', { name: 'Brand book' }).click();
    await expect.poll(() => addressOf(page)).toBe(BOOK);
    await expect(page.getByRole('heading', { level: 1, name: 'Brand book' })).toBeVisible();
    await expect(sidebar.getByRole('link', { name: 'Brand book' })).toHaveAttribute('aria-current', 'page');

    const contents = page.getByRole('navigation', { name: 'On this page' }).getByRole('link');
    await expect(contents).toHaveText(['Logo', 'Colours', 'Typography', 'Rules', 'To decide', 'Not written yet']);
    for (const name of ['Typography', 'Not written yet', 'Colours']) {
      await contents.filter({ hasText: name }).click();
      const heading = page.getByRole('heading', { level: 2, name, exact: true });
      await expect(heading).toBeInViewport();
      // Just below the console's header, or as far up as the end of the page lets it come.
      await expect
        .poll(() =>
          heading.evaluate((h) => {
            const top = h.getBoundingClientRect().top;
            const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
            return top >= 56 && (top < 160 || atEnd);
          }),
        )
        .toBe(true);
    }
  });

  test('S599-02 the logo on a light ground, four versions, and a version’s SVG downloads', async ({ page, admin }) => {
    await open(page, admin);
    await expect(light(page)).toBeChecked();
    expect(await filesOf(page, 'light')).toEqual([
      '/brand-kit/xomoni-mark-colour.svg',
      '/brand-kit/xomoni-logotype-colour.svg',
      '/brand-kit/xomoni-mark-black.svg',
      '/brand-kit/xomoni-logotype-black.svg',
    ]);
    for (const card of await versions(page, 'light').all()) {
      await card.scrollIntoViewIfNeeded();
      await expect
        .poll(() => card.getByRole('img').evaluate((image: HTMLImageElement) => image.naturalWidth))
        .toBeGreaterThan(0);
      await expect(card.locator('[data-ground]')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    }

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name: 'Download SVG: Logotype, colour' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('xomoni-logotype-colour.svg');
    const file = await readFile(await download.path(), 'utf8');
    expect(file.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(file).not.toMatch(/<script|<foreignObject|href=/i);
    expect(addressOf(page)).toBe(BOOK);
  });

  test('S599-03 Dark ground shows the versions for a dark ground, in the address, without a jump', async ({
    page,
    admin,
  }) => {
    await open(page, admin);
    await dark(page).scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 40));
    const before = await page.evaluate(() => window.scrollY);
    await dark(page).click();
    await expect.poll(() => addressOf(page)).toBe(DARK);
    await expect(dark(page)).toBeChecked();
    expect(await filesOf(page, 'dark')).toEqual([
      '/brand-kit/xomoni-mark-colour.svg',
      '/brand-kit/xomoni-logotype-colour-on-dark.svg',
      '/brand-kit/xomoni-mark-white.svg',
      '/brand-kit/xomoni-logotype-white.svg',
    ]);
    for (const card of await versions(page, 'dark').all()) {
      await expect(card.locator('[data-ground]')).toHaveCSS('background-color', 'rgb(18, 21, 20)');
    }
    await expect(page.getByRole('list', { name: 'The logo on a light ground' })).toHaveCount(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(before);
  });

  test('S599-04 Copy puts a colour’s value on the clipboard and says so', async ({ page, admin }) => {
    await allowClipboard(page);
    await open(page, admin);
    const red = colour(page, '#F04438');
    await expect(red).toContainText('Red');
    await expect(red).toContainText('#F04438');
    await expect(red).toContainText('rgb(240, 68, 56)');
    await expect(red).toContainText('The upper left arm, and the head.');
    await expect(red).toContainText('On white 3.7:1, large text and shapes only.');
    await expect(red).toContainText('On ink 4.8:1, carries text.');
    await copy(page, '#F04438').click();
    await expect(said(page)).toHaveText('Copied #F04438.');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('#F04438');
  });

  test('S599-05 four typefaces, each drawn in itself, from fonts xomoni.com serves', async ({
    page,
    admin,
    baseURL,
  }) => {
    const fonts: string[] = [];
    page.on('request', (request) => {
      if (request.resourceType() === 'font') fonts.push(new URL(request.url()).origin);
    });
    await open(page, admin);
    const faces = page.getByRole('list', { name: 'Typefaces' }).getByRole('listitem');
    await expect(faces).toHaveCount(4);
    await faces.first().scrollIntoViewIfNeeded();
    await expect(faces.first()).toContainText('Outfit Medium');
    await page.evaluate(() => document.fonts.ready);
    for (const [id, family] of [
      ['outfit', 'Outfit'],
      ['gloock', 'Gloock'],
      ['onest', 'Onest'],
      ['vazirmatn', 'Vazirmatn'],
    ] as const) {
      const specimen = page.locator(`[data-typeface="${id}"]`);
      await expect(specimen).not.toBeEmpty();
      const drawnIn = await specimen.evaluate((p) => getComputedStyle(p).fontFamily);
      expect(drawnIn, id).toContain(family);
      // The browser has that face, not only its name: the first family of the stack, at the specimen's weight, for
      // the specimen's own letters (Vazirmatn's Persian ones are in a file of their own).
      await expect
        .poll(
          () =>
            specimen.evaluate((p) => {
              const style = getComputedStyle(p);
              return document.fonts.check(`${style.fontWeight} 16px ${style.fontFamily.split(',')[0]}`, p.textContent);
            }),
          id,
        )
        .toBe(true);
    }
    for (const face of await faces.all()) await expect(face).toContainText('SIL Open Font License 1.1');
    expect(fonts.length).toBeGreaterThan(0);
    expect(new Set(fonts)).toEqual(new Set([new URL(baseURL ?? '').origin]));
  });

  test('S599-06 a ground the page doesn’t know is the light ground', async ({ page, admin }) => {
    await open(page, admin, `${BOOK}?ground=purple`);
    await expect(light(page)).toBeChecked();
    await expect(versions(page, 'light')).toHaveCount(4);
    await expect(page.getByRole('list', { name: 'The logo on a dark ground' })).toHaveCount(0);
  });

  test('S599-07 only exactly dark, given first, is the dark ground', async ({ page, admin }) => {
    await open(page, admin, `${BOOK}?ground=DARK`);
    await expect(light(page)).toBeChecked();
    await page.goto(`${BOOK}?ground=light&ground=dark`);
    await expect(light(page)).toBeChecked();
    await expect(versions(page, 'light')).toHaveCount(4);
    await page.goto(`${BOOK}?ground=dark&ground=light`);
    await expect(dark(page)).toBeChecked();
  });

  test('S599-08 an address under the brand book that doesn’t exist is the site’s 404', async ({ page, admin }) => {
    await open(page, admin);
    const response = await page.goto(`${BOOK}/logo`);
    expect(response?.status()).toBe(404);
    await expect(page.getByText('This page could not be found.')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Brand book' })).toHaveCount(0);
  });

  test('S599-09 many quick copies end with the last one said once', async ({ page, admin }) => {
    await fakeClipboard(page, false);
    await open(page, admin);
    const blue = copy(page, '#2E90FA');
    await blue.scrollIntoViewIfNeeded();
    for (let press = 0; press < 5; press++) await blue.click({ delay: 0 });
    await copy(page, '#121514').click();
    await expect(said(page)).toHaveText('Copied #121514.');
    await expect(page.getByText(/^Copied /)).toHaveCount(1);
    const copies = await page.evaluate(() => (window as unknown as { copied: string[] }).copied);
    expect(copies).toEqual([...Array<string>(5).fill('#2E90FA'), '#121514']);
  });

  test('S599-10 a refused clipboard says to copy by hand, and the value stays on the page', async ({ page, admin }) => {
    await fakeClipboard(page, true);
    await open(page, admin);
    await copy(page, '#12B76A').click();
    const colours = page.getByRole('region', { name: 'Colours' });
    await expect(colours.getByRole('alert')).toHaveText(
      'The browser didn’t allow copying. Select #12B76A and copy it yourself.',
    );
    await expect(said(page)).toBeEmpty();
    await expect(colour(page, '#12B76A').getByText('#12B76A', { exact: true })).toBeVisible();
  });

  test('S599-11 the logo’s files failing to load leave every name, use and download link', async ({ page, admin }) => {
    await page.route('**/brand-kit/**', (route) => route.abort());
    await open(page, admin);
    const cards = versions(page, 'light');
    await expect(cards).toHaveCount(4);
    for (const [i, label] of ['Mark, colour', 'Logotype, colour', 'Mark, black', 'Logotype, black'].entries()) {
      const card = cards.nth(i);
      await card.scrollIntoViewIfNeeded();
      await expect(card.getByText(label, { exact: true })).toBeVisible();
      await expect(card.getByRole('img', { name: `Xomoni ${label.toLowerCase()}` })).toHaveCount(1);
      expect(await card.getByRole('img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(0);
      await expect(card.getByRole('link', { name: `Download SVG: ${label}` })).toBeVisible();
    }
    await expect(page.getByRole('list', { name: 'The logo’s colours' }).getByRole('listitem')).toHaveCount(5);
    await expect(page.getByRole('list', { name: 'Typefaces' }).getByRole('listitem')).toHaveCount(4);
    // Eight since #613 added the logotype in titles.
    const rules = page.getByRole('region', { name: 'Rules' }).getByRole('listitem');
    await expect(rules).toHaveCount(8);
    await expect(
      rules.filter({ hasText: /^In a title or a page’s main heading, write the name as the logotype/ }),
    ).toHaveCount(1);
  });

  test('S599-12 fonts failing to load leave every typeface’s line and words', async ({ page, admin }) => {
    await page.route(
      (url) => /\.(woff2?|ttf|otf)$/.test(url.pathname),
      (route) => route.abort(),
    );
    await open(page, admin);
    const faces = page.getByRole('list', { name: 'Typefaces' }).getByRole('listitem');
    await faces.first().scrollIntoViewIfNeeded();
    for (const [i, name] of ['Outfit Medium', 'Gloock', 'Onest', 'Vazirmatn'].entries()) {
      const face = faces.nth(i);
      await expect(face.getByText(name, { exact: true })).toBeVisible();
      await expect(face.locator('[data-typeface]')).toBeVisible();
      await expect(face.locator('[data-typeface]')).not.toBeEmpty();
      await expect(face).toContainText('SIL Open Font License 1.1');
    }
  });

  test('S599-13 a signed-out visitor is sent to the console’s sign-in, and back to the ground asked for', async ({
    page,
    admin,
  }) => {
    await page.goto(DARK);
    await expect.poll(() => addressOf(page)).toBe(`/product/login?next=${encodeURIComponent(DARK)}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Brand book' })).toHaveCount(0);
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill(admin);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Open the console');
    await expect.poll(() => addressOf(page)).toBe(DARK);
    await expect(dark(page)).toBeChecked();
  });

  test('S599-14 an ordinary account gets the site’s 404; the logo’s files are public', async ({ page, request }) => {
    const email = uniqueEmail('brand-book-ordinary');
    await createConfirmedUser(email, PASSWORD);
    await signInToDashboard(page, email, PASSWORD);
    for (const path of [BOOK, DARK]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(page.getByText('This page could not be found.'), path).toBeVisible();
      await expect(page.getByText('Brand book'), path).toHaveCount(0);
      await expect(page.getByRole('navigation', { name: 'Console' }), path).toHaveCount(0);
    }
    // Signed out, with no cookie at all.
    const file = await request.get('/brand-kit/xomoni-mark-colour.svg');
    expect(file.status()).toBe(200);
    expect(file.headers()['content-type']).toContain('image/svg+xml');
  });

  test('S599-15 nothing is asked of any other site, and the GitHub link opens apart', async ({
    page,
    admin,
    baseURL,
  }) => {
    await fakeClipboard(page, false);
    await open(page, admin);
    const ours = new Set([new URL(baseURL ?? '').origin, new URL(process.env.SUPABASE_URL ?? '').origin]);
    const elsewhere: string[] = [];
    const watch = (request: Request) => {
      const url = new URL(request.url());
      if (/^https?:$/.test(url.protocol) && !ours.has(url.origin)) elsewhere.push(request.url());
    };
    page.on('request', watch);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Brand book' })).toBeVisible();
    await dark(page).click();
    await expect.poll(() => addressOf(page)).toBe(DARK);
    await copy(page, '#FDB022').click();
    await expect(said(page)).toHaveText('Copied #FDB022.');
    await page.getByRole('heading', { level: 2, name: 'Not written yet' }).scrollIntoViewIfNeeded();
    await page.evaluate(() => document.fonts.ready);
    expect(elsewhere).toEqual([]);

    const pack = page.getByRole('link', { name: /The whole pack on GitHub/ });
    await expect(pack).toHaveAttribute('href', 'https://github.com/pirdehi/xomoni/tree/main/docs/brand/logo');
    await expect(pack).toHaveAttribute('target', '_blank');
    await expect(pack).toHaveAttribute('rel', 'noopener noreferrer');
  });

  test('S599-16 a first look: the light ground, and nothing said about copying', async ({ page, admin }) => {
    await open(page, admin);
    expect(addressOf(page)).toBe(BOOK);
    await expect(light(page)).toBeChecked();
    await expect(dark(page)).not.toBeChecked();
    await expect(said(page)).toBeEmpty();
    await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
    await expect(page.getByText(/^Copied /)).toHaveCount(0);
  });

  test('S599-17 the parts to come are named, and so is what is open', async ({ page, admin }) => {
    await open(page, admin);
    const upcoming = page.getByRole('region', { name: 'Not written yet' }).getByRole('listitem');
    await expect(upcoming).toHaveCount(5);
    for (const [i, title] of [
      'Voice and tone',
      'Imagery and illustration',
      'Layout and spacing',
      'Templates',
      'Motion',
    ].entries()) {
      await expect(upcoming.nth(i).getByText(title, { exact: true })).toBeVisible();
      await expect(upcoming.nth(i).getByText('Not written yet', { exact: true })).toBeVisible();
    }
    await expect(upcoming.first()).toContainText('How Xomoni speaks, in English and in Persian');
    const open_ = page.getByRole('region', { name: 'To decide' }).getByRole('listitem');
    await expect(open_.first()).toHaveText(
      'Whether and when the extension takes Sky material: it keeps its earlier look for now.',
    );
  });

  test('S599-18 Light ground again takes the ground out of the address', async ({ page, admin }) => {
    await open(page, admin, DARK);
    await expect(dark(page)).toBeChecked();
    await light(page).click();
    await expect.poll(() => addressOf(page)).toBe(BOOK);
    await expect(versions(page, 'light')).toHaveCount(4);
    await expect(page.getByRole('list', { name: 'The logo on a dark ground' })).toHaveCount(0);
  });

  test('S599-19 Back and Forward undo and redo the ground', async ({ page, admin }) => {
    await open(page, admin);
    await dark(page).click();
    await expect.poll(() => addressOf(page)).toBe(DARK);
    await page.goBack();
    await expect.poll(() => addressOf(page)).toBe(BOOK);
    await expect(light(page)).toBeChecked();
    await expect(versions(page, 'light')).toHaveCount(4);
    await page.goForward();
    await expect.poll(() => addressOf(page)).toBe(DARK);
    await expect(dark(page)).toBeChecked();
    await expect(versions(page, 'dark')).toHaveCount(4);
  });

  test('S599-20 the keyboard alone changes the ground, reaches a download and copies a colour', async ({
    page,
    admin,
  }) => {
    await fakeClipboard(page, false);
    await open(page, admin);
    await light(page).focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => addressOf(page)).toBe(DARK);
    await expect(dark(page)).toBeChecked();
    await expect(dark(page)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Download SVG: Mark, colour' })).toBeFocused();

    await copy(page, '#F04438').focus();
    await page.keyboard.press('Enter');
    await expect(said(page)).toHaveText('Copied #F04438.');
    expect(await page.evaluate(() => (window as unknown as { copied: string[] }).copied)).toEqual(['#F04438']);
  });

  test('S599-21 no serious accessibility violation on either ground, in either theme', async ({ page, admin }) => {
    test.slow();
    await open(page, admin);
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      for (const path of [BOOK, DARK]) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1, name: 'Brand book' })).toBeVisible();
        await expectNoSeriousA11yViolations(page);
      }
    }
    for (const image of await page.getByRole('main').locator('img').all()) {
      expect(await image.getAttribute('alt')).toMatch(/^(Xomoni |The mark at )/);
    }
    for (const name of ['Red', 'Yellow', 'Green', 'Blue', 'Ink']) {
      await expect(
        page.getByRole('list', { name: 'The logo’s colours' }).getByText(name, { exact: true }),
      ).toBeVisible();
    }
  });

  test('S599-22 on a phone, the menu opens the brand book and nothing scrolls sideways', async ({ page, admin }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, admin, '/product');
    await page.getByRole('button', { name: 'Open the console menu' }).click();
    await page.getByRole('navigation', { name: 'Console menu' }).getByRole('link', { name: 'Brand book' }).click();
    await expect.poll(() => addressOf(page)).toBe(BOOK);
    await expect(page.getByRole('navigation', { name: 'Console menu' })).toHaveCount(0);
    const sideways = () =>
      page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await sideways()).toBeLessThanOrEqual(0);

    const cards = versions(page, 'light');
    const [first, second] = [await cards.nth(0).boundingBox(), await cards.nth(1).boundingBox()];
    expect(second!.y).toBeGreaterThanOrEqual(first!.y + first!.height);
    expect(first!.x).toBe(second!.x);

    await dark(page).click();
    await expect.poll(() => addressOf(page)).toBe(DARK);
    await page.getByRole('heading', { level: 2, name: 'Not written yet' }).scrollIntoViewIfNeeded();
    expect(await sideways()).toBeLessThanOrEqual(0);
  });

  test('S599-23 a reload and a second tab keep the ground, and not what was copied', async ({ page, admin }) => {
    await fakeClipboard(page, false);
    await open(page, admin);
    await dark(page).click();
    await expect.poll(() => addressOf(page)).toBe(DARK);
    await copy(page, '#2E90FA').click();
    await expect(said(page)).toHaveText('Copied #2E90FA.');

    await page.reload();
    await expect(dark(page)).toBeChecked();
    await expect(versions(page, 'dark')).toHaveCount(4);
    await expect(said(page)).toBeEmpty();

    const second = await page.context().newPage();
    await second.goto(page.url());
    await expect(dark(second)).toBeChecked();
    await expect(versions(second, 'dark')).toHaveCount(4);
    await expect(said(second)).toBeEmpty();
    await second.close();
  });
});
