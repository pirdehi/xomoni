import type { BrowserContext, Page, Request } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { createConfirmedUser, makeSuperadmin } from './support/admin';
import { PASSWORD, passwordInput, signInToDashboard, submit, uniqueEmail } from './support/flows';
import { expect, test as base } from './support/test';

// Sky material, Xomoni's design system and design material, in the super-admin console (docs/scenarios/643-console-materials.md, #643): where the
// design system stands with the design canvas, the rules decided, the material in use today, the approved components
// and what is still open. View-only. Only a super-admin sees it; they are made with SQL's equivalent, as the maintainer
// does (ADR-0048).

const MATERIALS = '/product/sky-material';
const CANVAS = 'https://claude.ai/artifact/QXmwBmygSrkoSouS5ZrzPh';
const SECTIONS = [
  'Status',
  'Rules decided',
  'Sky material (the design system)',
  'The material today',
  'Approved components',
  'To decide',
];

const test = base.extend<object, { adminLabel: string; admin: string }>({
  adminLabel: ['materials-admin', { scope: 'worker', option: true }],
  admin: [
    async ({ adminLabel }, provide) => {
      const email = uniqueEmail(adminLabel);
      await makeSuperadmin(await createConfirmedUser(email, PASSWORD));
      await provide(email);
    },
    { scope: 'worker' },
  ],
});

/** The path, query and anchor of the page's address. */
const addressOf = (page: Page) => {
  const url = new URL(page.url());
  return `${url.pathname}${url.search}${url.hash}`;
};

const heading = (page: Page) => page.getByRole('heading', { level: 1, name: 'Sky material', exact: true });

/** Signs in on the console's own sign-in page, then lands on `path`, at its anchor if it has one. */
async function open(page: Page, email: string, path = MATERIALS): Promise<void> {
  const [target = path, anchor] = path.split('#');
  await page.goto(`/product/login?next=${encodeURIComponent(target)}`);
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
  await passwordInput(page).fill(PASSWORD);
  await submit(page, 'Open the console');
  await expect.poll(() => addressOf(page)).toBe(target);
  if (anchor !== undefined) await page.goto(path);
  if (path.startsWith(MATERIALS)) await expect(heading(page)).toBeVisible();
}

/** The page's own items of a list, by the list's name, leaving out those of the lists inside them. */
const items = (page: Page, name: string) => page.getByRole('list', { name, exact: true }).locator(':scope > li');

/** Answers every request to the design canvas's site with a page of its own, so no test reaches claude.ai. */
async function stubCanvas(context: BrowserContext): Promise<void> {
  await context.route('https://claude.ai/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Design canvas</title><p>Canvas</p>' }),
  );
}

/** Whether the heading of a section has come to just below the console's header, or as far up as the page lets it. */
const broughtUp = (page: Page, name: string) =>
  page.getByRole('heading', { level: 2, name, exact: true }).evaluate((h) => {
    const top = h.getBoundingClientRect().top;
    const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
    return top >= 56 && (top < 160 || atEnd);
  });

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('Xomoni’s design material in the console', { tag: ['@task-643'] }, () => {
  test('S643-01 the sidebar opens Sky material, right after Brand book, and its contents reach each section', async ({
    page,
    admin,
  }) => {
    await open(page, admin, '/product');
    const sidebar = page.getByRole('navigation', { name: 'Console' });
    await expect(sidebar.getByRole('link', { name: 'Sky material', exact: true })).toBeVisible();
    const names = await sidebar.getByRole('link').allTextContents();
    expect(names.indexOf('Sky material')).toBe(names.indexOf('Brand book') + 1);
    await sidebar.getByRole('link', { name: 'Sky material', exact: true }).click();
    await expect.poll(() => addressOf(page)).toBe(MATERIALS);
    await expect(heading(page)).toBeVisible();
    await expect(sidebar.getByRole('link', { name: 'Sky material', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(sidebar.getByRole('link', { name: 'Brand book' })).toHaveAttribute('aria-current', 'false');

    const contents = page.getByRole('navigation', { name: 'On this page' }).getByRole('link');
    await expect(contents).toHaveText(SECTIONS);
    for (const name of ['The material today', 'To decide', 'Rules decided']) {
      await contents.filter({ hasText: name }).click();
      await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeInViewport();
      await expect.poll(() => broughtUp(page, name)).toBe(true);
    }
  });

  test('S643-02 Status says where the design system stands and links the canvas and its pages', async ({
    page,
    admin,
  }) => {
    await open(page, admin);
    const status = page.getByRole('region', { name: 'Status' });
    await expect(status).toContainText(
      'The design system is being designed. Each element is drawn on the design canvas, approved, then built.',
    );
    const canvas = status.getByRole('link', { name: /^Open the design canvas ?\(opens in a new tab\)$/ });
    await expect(canvas).toHaveAttribute('href', CANVAS);
    await expect(canvas).toHaveAttribute('target', '_blank');
    const pages = items(page, 'Its pages').getByRole('link');
    await expect(pages).toHaveText([
      'How it works sketches',
      'Services dropdown',
      'Design system directions',
      'Sky material library',
    ]);
    expect(await pages.evaluateAll((links) => links.map((link) => link.getAttribute('href')))).toEqual([
      `${CANVAS}#page-how`,
      `${CANVAS}#page-services`,
      `${CANVAS}#page-foundations`,
      `${CANVAS}#page-library`,
    ]);
  });

  test('S643-03 the rules decided, each dated, with the banned defaults and the logo’s colours', async ({
    page,
    admin,
  }) => {
    await open(page, admin, `${MATERIALS}#rules`);
    const rules = items(page, 'Rules');
    await expect(rules).toHaveCount(7);
    await expect(rules.getByRole('heading', { level: 3 })).toHaveText([
      'Direction chosen: Time of day',
      'The painting stays, the material changes',
      'Not the AI default look',
      'Free, public fonts',
      'Light by default',
      'Each element designed for Xomoni',
      'Colours from the logo',
    ]);
    for (const rule of await rules.all()) await expect(rule).toContainText('Decided 2026-12-11');
    const banned = items(page, 'Banned defaults');
    await expect(banned).toHaveCount(14);
    await expect(banned.first()).toHaveText('Purple or indigo gradients');
    await expect(banned.filter({ hasText: 'Lucide icons' })).toHaveCount(1);
    await expect(items(page, 'The logo’s colours')).toHaveText([
      'Red#F04438',
      'Yellow#FDB022',
      'Green#12B76A',
      'Blue#2E90FA',
      'Ink#121514',
    ]);
    await expect(rules.nth(4).getByRole('link', { name: /^ADR-0065/ })).toHaveAttribute(
      'href',
      'https://github.com/pirdehi/xomoni/blob/main/docs/adr/0065-the-website-opens-light-the-person-chooses.md',
    );
  });

  test('S643-04 the material today: five colours to be replaced, and Sky material’s three fonts drawn in themselves', async ({
    page,
    admin,
    baseURL,
  }) => {
    const fonts: string[] = [];
    page.on('request', (request) => {
      if (request.resourceType() === 'font') fonts.push(new URL(request.url()).origin);
    });
    await open(page, admin, `${MATERIALS}#today`);
    const today = page.getByRole('region', { name: 'The material today' });
    await expect(today.getByText('Today, to be replaced by the design system')).toBeVisible();
    const colours = items(page, 'Colours');
    // Five since #687, whose header left the smoked glass and the gold medallion.
    await expect(colours).toHaveCount(5);
    const cta = colours.filter({ has: page.getByText('Call to action', { exact: true }) });
    await expect(cta.getByText('#c24a1c', { exact: true })).toBeVisible();
    await expect(cta.getByText('hover #a83e15', { exact: true })).toBeVisible();
    await expect(cta.locator('[data-swatch]')).toHaveCSS('background-color', 'rgb(194, 74, 28)');
    await expect(colours.filter({ has: page.getByText('Sky', { exact: true }) }).locator('[data-swatch]')).toHaveCSS(
      'background-image',
      /linear-gradient/,
    );

    const faces = items(page, 'Fonts');
    await expect(faces).toHaveCount(3);
    await expect(today).toContainText(
      'Sky material’s own since #645. Gloock and Onest replaced Fraunces, Inter and Geist, each on the banned list.',
    );
    await faces.first().scrollIntoViewIfNeeded();
    await page.evaluate(() => document.fonts.ready);
    const families = [
      ['gloock', 'Gloock'],
      ['onest', 'Onest'],
      ['vazirmatn', 'Vazirmatn'],
    ] as const;
    for (const [i, [id, family]] of families.entries()) {
      const specimen = page.locator(`[data-typeface="${id}"]`);
      await expect(specimen).toHaveText(family);
      expect(await specimen.evaluate((p) => getComputedStyle(p).fontFamily), id).toContain(family);
      // Gloock is drawn only at display size (ADR-0064).
      await expect(specimen).toHaveCSS('font-size', '32px');
      await expect(faces.nth(i)).toContainText('Sky material');
      await expect(faces.nth(i)).not.toContainText('banned');
    }
    expect(fonts.length).toBeGreaterThan(0);
    expect(new Set(fonts)).toEqual(new Set([new URL(baseURL ?? '').origin]));
  });

  test('S643-05 the approved components: the Services menu built, How it works a chosen sketch', async ({
    page,
    admin,
  }) => {
    await open(page, admin, `${MATERIALS}#components`);
    const cards = items(page, 'Approved components');
    await expect(cards).toHaveCount(2);
    const services = cards.nth(0);
    await expect(services.getByRole('heading', { level: 3 })).toHaveText('Services menu');
    await expect(services).toContainText('Approved and built');
    await expect(services).toContainText('A panel 260 px wide.');
    await expect(services).toContainText('No descriptions, no status chips, no “All services”.');
    await expect(services.getByRole('link', { name: /^PR #639/ })).toHaveAttribute(
      'href',
      'https://github.com/pirdehi/xomoni/pull/639',
    );
    const how = cards.nth(1);
    await expect(how.getByRole('heading', { level: 3 })).toHaveText('How it works');
    await expect(how).toContainText('Sketch chosen');
    await expect(how).toContainText('Sketch D, “Trail”, is chosen');
    await expect(how).toContainText('The phone version awaits approval.');
    await expect(how.getByRole('link', { name: /^How it works sketches/ })).toHaveAttribute(
      'href',
      `${CANVAS}#page-how`,
    );
  });

  test('S643-06 an address under Sky material that doesn’t exist is the site’s 404', async ({ page, admin }) => {
    await open(page, admin);
    for (const path of [`${MATERIALS}/rules`, `${MATERIALS}/today/colours`]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(page.getByText('This page could not be found.'), path).toBeVisible();
      await expect(heading(page), path).toHaveCount(0);
    }
  });

  test('S643-07 an anchor the page doesn’t have and an odd query open the page as it is', async ({ page, admin }) => {
    await open(page, admin, `${MATERIALS}#nowhere`);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.goto(`${MATERIALS}?section=%3Cscript%3Ealert(1)%3C%2Fscript%3E#%3Cimg%3E`);
    await expect(heading(page)).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'On this page' }).getByRole('link')).toHaveText(SECTIONS);
    await expect(page.getByText('alert(1)')).toHaveCount(0);
    await expect(page.getByRole('main').locator('img')).toHaveCount(0);
  });

  test('S643-08 the address in other letters, or the page’s first address, is the site’s 404', async ({
    page,
    admin,
  }) => {
    await open(page, admin);
    for (const path of [
      '/product/Sky-Material',
      '/product/SKY-MATERIAL',
      '/product/skymaterial',
      '/product/materials',
    ]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(heading(page), path).toHaveCount(0);
    }
  });

  test('S643-09 with the design canvas’s site unreachable, the page is whole and its link opens apart', async ({
    page,
    admin,
    context,
  }) => {
    const asked: string[] = [];
    await context.route('https://claude.ai/**', (route) => {
      asked.push(route.request().url());
      return route.abort('internetdisconnected');
    });
    await open(page, admin);
    for (const name of SECTIONS) {
      await expect(page.getByRole('heading', { level: 2, name, exact: true })).toHaveCount(1);
    }
    await expect(items(page, 'Colours')).toHaveCount(5);
    expect(asked).toEqual([]);

    const [popup] = await Promise.all([
      page.waitForEvent('popup'),
      page.getByRole('link', { name: /^Open the design canvas ?\(opens in a new tab\)$/ }).click(),
    ]);
    await expect.poll(() => asked.length).toBeGreaterThan(0);
    expect(asked[0]).toBe(CANVAS);
    await popup.close();
    await expect.poll(() => addressOf(page)).toBe(MATERIALS);
    await expect(heading(page)).toBeVisible();
  });

  test('S643-10 fonts failing to load leave every font’s name, use and mark, and every value', async ({
    page,
    admin,
  }) => {
    await page.route(
      (url) => /\.(woff2?|ttf|otf)$/.test(url.pathname),
      (route) => route.abort(),
    );
    await open(page, admin);
    const faces = items(page, 'Fonts');
    await faces.first().scrollIntoViewIfNeeded();
    for (const [i, name] of ['Gloock', 'Onest', 'Vazirmatn'].entries()) {
      await expect(faces.nth(i).locator('[data-typeface]')).toHaveText(name);
      await expect(faces.nth(i)).toContainText('Sky material');
    }
    await expect(items(page, 'Colours').filter({ has: page.getByText('Ink, soft', { exact: true }) })).toContainText(
      '#1f3f39',
    );
    await expect(items(page, 'Open questions')).toHaveCount(2);
  });

  test('S643-11 once the network drops, the page stays whole and its contents still move to each section', async ({
    page,
    admin,
    context,
  }) => {
    await open(page, admin);
    await context.setOffline(true);
    try {
      const contents = page.getByRole('navigation', { name: 'On this page' }).getByRole('link');
      for (const name of ['To decide', 'Status']) {
        await contents.filter({ hasText: name }).click();
        await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeInViewport();
      }
      await expect(items(page, 'Rules')).toHaveCount(7);
      await expect(heading(page)).toBeVisible();
    } finally {
      await context.setOffline(false);
    }
  });

  test('S643-12 an ordinary account gets the site’s 404, and no word of the page', async ({ page }) => {
    const email = uniqueEmail('materials-ordinary');
    await createConfirmedUser(email, PASSWORD);
    await signInToDashboard(page, email, PASSWORD);
    for (const path of [MATERIALS, `${MATERIALS}?section=rules`]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(page.getByText('This page could not be found.'), path).toBeVisible();
      await expect(page.getByText('Sky material'), path).toHaveCount(0);
      await expect(page.getByText('design canvas'), path).toHaveCount(0);
      await expect(page.getByRole('navigation', { name: 'Console' }), path).toHaveCount(0);
    }
  });

  test('S643-13 a signed-out visitor is sent to the console’s sign-in, and back to Sky material', async ({
    page,
    admin,
  }) => {
    const response = await page.goto(MATERIALS);
    await expect.poll(() => addressOf(page)).toBe(`/product/login?next=${encodeURIComponent(MATERIALS)}`);
    expect(await response?.text()).not.toContain('design canvas');
    await expect(heading(page)).toHaveCount(0);
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill(admin);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Open the console');
    await expect.poll(() => addressOf(page)).toBe(MATERIALS);
    await expect(heading(page)).toBeVisible();
  });

  test('S643-14 nothing is asked of any other site, and a link that leaves opens with no way back', async ({
    page,
    admin,
    baseURL,
    context,
  }) => {
    await stubCanvas(context);
    await open(page, admin);
    const ours = new Set([new URL(baseURL ?? '').origin, new URL(process.env.SUPABASE_URL ?? '').origin]);
    const elsewhere: string[] = [];
    const watch = (request: Request) => {
      const url = new URL(request.url());
      if (/^https?:$/.test(url.protocol) && !ours.has(url.origin)) elsewhere.push(request.url());
    };
    page.on('request', watch);
    await page.reload();
    await expect(heading(page)).toBeVisible();
    await page.getByRole('heading', { level: 2, name: 'To decide' }).scrollIntoViewIfNeeded();
    await page.evaluate(() => document.fonts.ready);
    expect(elsewhere).toEqual([]);

    const external = page.getByRole('main').locator('a[href^="http"]');
    expect(await external.count()).toBeGreaterThanOrEqual(10);
    for (const link of await external.all()) {
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
    const [popup] = await Promise.all([
      page.waitForEvent('popup'),
      page
        .getByRole('link', { name: /^Services dropdown/ })
        .first()
        .click(),
    ]);
    await popup.waitForLoadState();
    expect(popup.url()).toBe(`${CANVAS}#page-services`);
    expect(await popup.evaluate(() => [window.opener === null, document.referrer])).toEqual([true, '']);
  });

  test('S643-15 a first look opens at the top, with no section chosen and nothing said', async ({ page, admin }) => {
    await open(page, admin);
    expect(addressOf(page)).toBe(MATERIALS);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expect(heading(page)).toBeInViewport();
    await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
    await expect(page.getByRole('main').getByRole('status')).toHaveCount(0);
    await expect(page.getByRole('main').getByRole('textbox')).toHaveCount(0);
    await expect(page.getByRole('main').getByRole('button')).toHaveCount(0);
  });

  test('S643-16 what is not decided yet is named, each marked Open, never left out', async ({ page, admin }) => {
    await open(page, admin, `${MATERIALS}#to-decide`);
    const open_ = items(page, 'Open questions');
    await expect(open_).toHaveCount(2);
    for (const [i, title] of ['The framework path', 'The design system’s name'].entries()) {
      await expect(open_.nth(i).getByText(title, { exact: true })).toBeVisible();
      await expect(open_.nth(i).getByText('Open', { exact: true })).toBeVisible();
    }
    await expect(open_.nth(0)).toContainText('React Aria Components');
    // Decided on 2026-12-11, so no longer open.
    for (const decided of ['The direction', 'The radius strategy', 'The icon set']) {
      await expect(open_.getByText(decided, { exact: true })).toHaveCount(0);
    }
  });

  test('S643-17 Back from the brand book returns to Sky material, and Forward goes there again', async ({
    page,
    admin,
  }) => {
    await open(page, admin);
    await page.getByRole('link', { name: 'The logo in the brand book' }).click();
    await expect.poll(() => addressOf(page)).toBe('/product/brand-book');
    await expect(page.getByRole('heading', { level: 1, name: 'Brand book' })).toBeVisible();
    await page.goBack();
    await expect.poll(() => addressOf(page)).toBe(MATERIALS);
    await expect(heading(page)).toBeVisible();
    await expect(
      page.getByRole('navigation', { name: 'Console' }).getByRole('link', { name: 'Sky material', exact: true }),
    ).toHaveAttribute('aria-current', 'page');
    await page.goForward();
    await expect.poll(() => addressOf(page)).toBe('/product/brand-book');
    await expect(page.getByRole('heading', { level: 1, name: 'Brand book' })).toBeVisible();
  });

  test('S643-18 on a phone, closing the menu with Escape stays on Sky material', async ({ page, admin }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, admin);
    await page.getByRole('button', { name: 'Open the console menu' }).click();
    const menu = page.getByRole('navigation', { name: 'Console menu' });
    await expect(menu.getByRole('link', { name: 'Sky material', exact: true })).toHaveAttribute('aria-current', 'page');
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    expect(addressOf(page)).toBe(MATERIALS);
    await expect(heading(page)).toBeVisible();
  });

  test('S643-19 the keyboard alone reaches a section and opens the canvas', async ({ page, admin, context }) => {
    await stubCanvas(context);
    await open(page, admin);
    const contents = page.getByRole('navigation', { name: 'On this page' }).getByRole('link');
    await contents.first().focus();
    await page.keyboard.press('Tab');
    await expect(contents.nth(1)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect.poll(() => addressOf(page)).toBe(`${MATERIALS}#rules`);
    await expect(page.getByRole('heading', { level: 2, name: 'Rules decided' })).toBeInViewport();

    const canvas = page.getByRole('link', { name: /^Open the design canvas ?\(opens in a new tab\)$/ });
    await canvas.focus();
    await expect(canvas).toBeFocused();
    const [popup] = await Promise.all([page.waitForEvent('popup'), page.keyboard.press('Enter')]);
    await popup.waitForLoadState();
    expect(popup.url()).toBe(CANVAS);
    await popup.close();
  });

  test('S643-20 no serious accessibility violation, in either theme, and every link says where it goes', async ({
    page,
    admin,
  }) => {
    await open(page, admin);
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto(MATERIALS);
      await expect(heading(page)).toBeVisible();
      await expectNoSeriousA11yViolations(page);
    }
    for (const link of await page.getByRole('main').locator('a[target="_blank"]').all()) {
      await expect(link).toHaveAccessibleName(/\(opens in a new tab\)$/);
    }
    // Colour is never the only way a value is told: each swatch is hidden from assistive technology beside its words.
    for (const swatch of await page.locator('[data-swatch]').all()) await expect(swatch).toHaveAttribute('aria-hidden');
  });

  test('S643-21 on a phone, the menu opens Sky material and nothing scrolls sideways', async ({ page, admin }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, admin, '/product');
    await page.getByRole('button', { name: 'Open the console menu' }).click();
    await page
      .getByRole('navigation', { name: 'Console menu' })
      .getByRole('link', { name: 'Sky material', exact: true })
      .click();
    await expect.poll(() => addressOf(page)).toBe(MATERIALS);
    await expect(page.getByRole('navigation', { name: 'Console menu' })).toHaveCount(0);
    expect(await sideways(page)).toBeLessThanOrEqual(0);

    const cards = items(page, 'Colours');
    const [first, second] = [await cards.nth(0).boundingBox(), await cards.nth(1).boundingBox()];
    expect(second!.y).toBeGreaterThanOrEqual(first!.y + first!.height);
    expect(first!.x).toBe(second!.x);
    await page.getByRole('heading', { level: 2, name: 'To decide' }).scrollIntoViewIfNeeded();
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  });

  test('S643-22 a reload and a second tab keep the section asked for', async ({ page, admin }) => {
    await open(page, admin, `${MATERIALS}#components`);
    await expect.poll(() => broughtUp(page, 'Approved components')).toBe(true);
    await page.reload();
    await expect(heading(page)).toBeVisible();
    await expect.poll(() => broughtUp(page, 'Approved components')).toBe(true);

    const second = await page.context().newPage();
    await second.goto(page.url());
    await expect(heading(second)).toBeVisible();
    await expect(items(second, 'Approved components')).toHaveCount(2);
    await expect.poll(() => broughtUp(second, 'Approved components')).toBe(true);
  });

  test('S643-23 the sky material, its foundations in code: its colours with their values, its type, corners and icons', async ({
    page,
    admin,
  }) => {
    await open(page, admin, `${MATERIALS}#sky`);
    const sky = page.getByRole('region', { name: 'Sky material (the design system)' });
    await expect(sky.getByText('Foundations in code', { exact: true })).toBeVisible();
    await expect(sky.getByRole('link', { name: /^Sky material library/ })).toHaveAttribute(
      'href',
      `${CANVAS}#page-library`,
    );
    await expect(items(page, 'Grounds')).toHaveCount(2);
    await expect(items(page, 'Hours')).toHaveCount(4);
    const morning = items(page, 'Hours').filter({ has: page.getByText('Morning', { exact: true }) });
    await expect(morning).toContainText('#CFE2FB');
    await expect(morning).toContainText('deep #1D3F78');
    await expect(morning).toContainText('Brand book, and information.');
    await expect(morning.locator('[data-sky]')).toHaveCSS('background-color', 'rgb(207, 226, 251)');
    await expect(morning.locator('[data-sky] span')).toHaveCSS('color', 'rgb(29, 63, 120)');
    const accents = items(page, 'Night, sun and danger');
    await expect(accents.filter({ has: page.getByText('Night', { exact: true }) })).toContainText('#161B3D');
    await expect(accents.filter({ has: page.getByText('Sun', { exact: true }) })).toContainText('#FDB022');
    await expect(items(page, 'Type').locator('p:first-child')).toHaveText(['Gloock', 'Onest', 'Vazirmatn']);
    const properties = items(page, 'Corners, depth, focus and icons');
    await expect(properties).toHaveCount(4);
    await expect(properties.first()).toContainText('No pills, and never 8, 12, 16 or 24.');
    await expect(properties.last()).toContainText('the coach is a compass');
  });
});
