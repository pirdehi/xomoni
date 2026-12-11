import type { BrowserContext, Page, Request } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { createConfirmedUser, makeSuperadmin } from './support/admin';
import { PASSWORD, passwordInput, signInToDashboard, submit, uniqueEmail } from './support/flows';
import { expect, test as base } from './support/test';

// The project's technical documentation in the super-admin console (docs/scenarios/646-console-technical-doc.md,
// #646): docs/TECHNICAL.md drawn as the console's own blocks, with its contents, GitHub's anchors and its relative
// links opening the repository's files on GitHub. View-only. Only a super-admin sees it; they are made with SQL's
// equivalent, as the maintainer does (ADR-0048).

const DOC = '/product/technical-doc';
const BLOB = 'https://github.com/pirdehi/xomoni/blob/main/';
const SECTIONS = [
  '1. Xomoni in one page',
  '2. Technology stack at a glance',
  '3. The repository',
  '4. Frontend: the website (apps/web)',
  '5. Frontend: the extension (apps/extension)',
  '6. Backend: Supabase',
  '7. Shared packages',
  '8. External services',
  '9. Security and privacy, across the layers',
  '10. Testing',
  '11. CI/CD',
  '12. Deployment and environments',
  '13. Local development',
  '14. How a change is made: conventions',
  '15. Things that surprise newcomers',
  '16. Where to read more',
];

const test = base.extend<object, { adminLabel: string; admin: string }>({
  adminLabel: ['technical-doc-admin', { scope: 'worker', option: true }],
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

const heading = (page: Page) => page.getByRole('heading', { level: 1, name: 'Technical doc', exact: true });
const contents = (page: Page) => page.getByRole('navigation', { name: 'Contents' });
const article = (page: Page) => page.getByRole('article', { name: 'Technical doc' });
const section = (page: Page, name: string) => article(page).getByRole('heading', { level: 2, name, exact: true });

/** Signs in on the console's own sign-in page, then lands on `path`, at its anchor if it has one. */
async function open(page: Page, email: string, path = DOC): Promise<void> {
  const [target = path, anchor] = path.split('#');
  await page.goto(`/product/login?next=${encodeURIComponent(target)}`);
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
  await passwordInput(page).fill(PASSWORD);
  await submit(page, 'Open the console');
  await expect.poll(() => addressOf(page)).toBe(target);
  if (anchor !== undefined) await page.goto(path);
  if (path.startsWith(DOC)) await expect(heading(page)).toBeVisible();
}

/** Answers every request to GitHub with a page of its own, so no test reaches github.com. */
async function stubGitHub(context: BrowserContext): Promise<void> {
  await context.route('https://github.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>GitHub</title><p>File</p>' }),
  );
}

/** Whether a section's heading has come to just below the console's header, or as far up as the page lets it. */
const broughtUp = (page: Page, name: string) =>
  section(page, name).evaluate((h) => {
    const top = h.getBoundingClientRect().top;
    const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
    return top >= 56 && (top < 160 || atEnd);
  });

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('The technical documentation in the console', { tag: ['@task-646'] }, () => {
  test('S646-01 the sidebar opens Technical doc, right after Sky material, and its contents reach each section', async ({
    page,
    admin,
  }) => {
    await open(page, admin, '/product');
    const sidebar = page.getByRole('navigation', { name: 'Console' });
    // allTextContents doesn't wait: read the links once the sidebar is drawn.
    await expect(sidebar.getByRole('link', { name: 'Technical doc', exact: true })).toBeVisible();
    const names = await sidebar.getByRole('link').allTextContents();
    expect(names.indexOf('Technical doc')).toBe(names.indexOf('Sky material') + 1);
    await sidebar.getByRole('link', { name: 'Technical doc', exact: true }).click();
    await expect.poll(() => addressOf(page)).toBe(DOC);
    await expect(heading(page)).toBeVisible();
    await expect(sidebar.getByRole('link', { name: 'Technical doc', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await expect(contents(page).locator(':scope > ol > li > a')).toHaveText(SECTIONS);
    for (const name of ['11. CI/CD', '6. Backend: Supabase', '2. Technology stack at a glance']) {
      await contents(page).getByRole('link', { name, exact: true }).click();
      await expect(section(page, name)).toBeInViewport();
      await expect.poll(() => broughtUp(page, name)).toBe(true);
    }
    await expect.poll(() => addressOf(page)).toBe(`${DOC}#2-technology-stack-at-a-glance`);
  });

  test('S646-02 every layer is there: the stack, the website, the extension, the backend and CI/CD', async ({
    page,
    admin,
  }) => {
    await open(page, admin, `${DOC}#2-technology-stack-at-a-glance`);
    const stack = page.getByRole('region', { name: /^Table: Area, Technology, Version, Notes$/ });
    for (const [area, technology] of [
      ['Web framework', 'Next.js'],
      ['Component library', 'Fluent UI React v9'],
      ['Database', 'PostgreSQL (Supabase)'],
      ['CI/CD', 'GitHub Actions, Vercel Git integration, Supabase CLI'],
    ] as const) {
      // The row whose first cell is the area itself: "Database" also appears inside "IndexedDB database".
      const row = stack.getByRole('row').filter({ has: page.getByRole('cell', { name: area, exact: true }) });
      await expect(row).toContainText(technology);
    }
    for (const name of ['4.1 Framework and runtime', '5.4 The engine', '6.4 The API: functions by caller']) {
      await expect(article(page).getByRole('heading', { level: 3, name, exact: true })).toHaveCount(1);
    }
    const ci = article(page).getByRole('heading', {
      level: 3,
      name: '11.3 ci.yml: the checks on every pull request and on main',
    });
    await ci.scrollIntoViewIfNeeded();
    const jobs = page.getByRole('region', { name: 'Table: Job, What it does' });
    // The jobs branch protection requires are each a row of their own; the table grows as CI does, so no count.
    for (const job of ['verify', 'database', 'changes', 'e2e']) {
      await expect(
        jobs.getByRole('row').filter({ has: page.getByRole('cell', { name: job, exact: true }) }),
      ).toHaveCount(1);
    }
    await expect(article(page).locator('pre[aria-label="Code: text"]').first()).toContainText('xomoni.com');
  });

  test('S646-03 a link to a file of the repository opens it on GitHub in a new tab', async ({
    page,
    admin,
    context,
  }) => {
    await stubGitHub(context);
    await open(page, admin);
    const source = page.getByRole('link', { name: /^docs\/TECHNICAL\.md ?\(opens in a new tab\)$/ });
    await expect(source).toHaveAttribute('href', `${BLOB}docs/TECHNICAL.md`);
    const architecture = article(page)
      .getByRole('link', { name: /^ARCHITECTURE\.md ?\(opens in a new tab\)$/ })
      .first();
    await expect(architecture).toHaveAttribute('href', `${BLOB}docs/ARCHITECTURE.md`);
    const [popup] = await Promise.all([page.waitForEvent('popup'), architecture.click()]);
    await popup.waitForLoadState();
    expect(popup.url()).toBe(`${BLOB}docs/ARCHITECTURE.md`);
    await popup.close();
    await expect.poll(() => addressOf(page)).toBe(DOC);
  });

  test('S646-04 a link inside the text to another section moves there on the same page', async ({ page, admin }) => {
    await open(page, admin, `${DOC}#32-workspaces-and-their-scripts`);
    const link = article(page).getByRole('link', { name: '§11.2', exact: true });
    await expect(link).toHaveAttribute('href', '#112-the-local-gate');
    await expect(link).not.toHaveAttribute('target', '_blank');
    await link.click();
    await expect.poll(() => addressOf(page)).toBe(`${DOC}#112-the-local-gate`);
    await expect(article(page).getByRole('heading', { level: 3, name: '11.2 The local gate' })).toBeInViewport();
  });

  test('S646-05 an address under Technical doc that doesn’t exist is the site’s 404', async ({ page, admin }) => {
    await open(page, admin);
    for (const path of [`${DOC}/ci-cd`, `${DOC}/backend/supabase`]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(page.getByText('This page could not be found.'), path).toBeVisible();
      await expect(heading(page), path).toHaveCount(0);
    }
  });

  test('S646-06 an anchor the page doesn’t have and an odd query open the page as it is', async ({ page, admin }) => {
    await open(page, admin, `${DOC}#nowhere`);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.goto(`${DOC}?section=%3Cscript%3Ealert(1)%3C%2Fscript%3E#%3Cimg%3E`);
    await expect(heading(page)).toBeVisible();
    await expect(contents(page).locator(':scope > ol > li > a')).toHaveText(SECTIONS);
    await expect(page.getByText('alert(1)')).toHaveCount(0);
    await expect(page.getByRole('main').locator('img, script')).toHaveCount(0);
  });

  test('S646-07 the address in other letters or a near miss is the site’s 404', async ({ page, admin }) => {
    await open(page, admin);
    for (const path of [
      '/product/Technical-Doc',
      '/product/TECHNICAL-DOC',
      '/product/technical-docs',
      '/product/technicaldoc',
    ]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(heading(page), path).toHaveCount(0);
    }
  });

  test('S646-08 with GitHub unreachable, the page is whole and a link to a file still opens apart', async ({
    page,
    admin,
    context,
  }) => {
    const asked: string[] = [];
    await context.route('https://github.com/**', (route) => {
      asked.push(route.request().url());
      return route.abort('internetdisconnected');
    });
    await open(page, admin);
    for (const name of SECTIONS) await expect(section(page, name)).toHaveCount(1);
    expect(asked).toEqual([]);

    const [popup] = await Promise.all([
      page.waitForEvent('popup'),
      page.getByRole('link', { name: /^docs\/TECHNICAL\.md ?\(opens in a new tab\)$/ }).click(),
    ]);
    await expect.poll(() => asked.length).toBeGreaterThan(0);
    expect(asked[0]).toBe(`${BLOB}docs/TECHNICAL.md`);
    await popup.close();
    await expect.poll(() => addressOf(page)).toBe(DOC);
    await expect(heading(page)).toBeVisible();
  });

  test('S646-09 once the network drops, the page stays whole and its contents still move to each section', async ({
    page,
    admin,
    context,
  }) => {
    await open(page, admin);
    await context.setOffline(true);
    try {
      for (const name of ['16. Where to read more', '10. Testing']) {
        await contents(page).getByRole('link', { name, exact: true }).click();
        await expect(section(page, name)).toBeInViewport();
      }
      await expect(heading(page)).toBeVisible();
    } finally {
      await context.setOffline(false);
    }
  });

  test('S646-10 a session that ended elsewhere sends a reload to the console’s sign-in, and back', async ({
    page,
    admin,
    context,
  }) => {
    await open(page, admin);
    await context.clearCookies();
    await page.reload();
    await expect.poll(() => addressOf(page)).toBe(`/product/login?next=${encodeURIComponent(DOC)}`);
    await expect(heading(page)).toHaveCount(0);
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill(admin);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Open the console');
    await expect.poll(() => addressOf(page)).toBe(DOC);
    await expect(heading(page)).toBeVisible();
  });

  test('S646-11 an ordinary account gets the site’s 404, and no word of the document', async ({ page }) => {
    const email = uniqueEmail('technical-doc-ordinary');
    await createConfirmedUser(email, PASSWORD);
    await signInToDashboard(page, email, PASSWORD);
    for (const path of [DOC, `${DOC}#11-cicd`]) {
      // From another page, so the address with an anchor is a load of its own rather than a move on the same page.
      await page.goto('/dashboard');
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(page.getByText('This page could not be found.'), path).toBeVisible();
      await expect(page.getByText('Technical doc'), path).toHaveCount(0);
      await expect(page.getByText('Technology stack at a glance'), path).toHaveCount(0);
      await expect(page.getByRole('navigation', { name: 'Console' }), path).toHaveCount(0);
    }
  });

  test('S646-12 a signed-out visitor is sent to the console’s sign-in, with no word of the document', async ({
    page,
  }) => {
    const response = await page.goto(DOC);
    await expect.poll(() => addressOf(page)).toBe(`/product/login?next=${encodeURIComponent(DOC)}`);
    const body = (await response?.text()) ?? '';
    expect(body).not.toContain('Technology stack at a glance');
    expect(body).not.toContain('Things that surprise newcomers');
    await expect(heading(page)).toHaveCount(0);
  });

  test('S646-13 nothing is asked of any other site, and a link that leaves opens with no way back', async ({
    page,
    admin,
    baseURL,
    context,
  }) => {
    await stubGitHub(context);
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
    await section(page, '16. Where to read more').scrollIntoViewIfNeeded();
    expect(elsewhere).toEqual([]);

    const external = page.getByRole('main').locator('a[href^="http"]');
    expect(await external.count()).toBeGreaterThanOrEqual(50);
    for (const link of await external.all()) {
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      await expect(link).toHaveAttribute('href', /^https:\/\//);
    }
    const [popup] = await Promise.all([
      page.waitForEvent('popup'),
      article(page)
        .getByRole('link', { name: /^QUALITY-GATES\.md/ })
        .first()
        .click(),
    ]);
    await popup.waitForLoadState();
    expect(popup.url()).toBe(`${BLOB}docs/QUALITY-GATES.md`);
    expect(await popup.evaluate(() => [window.opener === null, document.referrer])).toEqual([true, '']);
  });

  test('S646-14 a first look opens at the top, with nothing to fill in or change', async ({ page, admin }) => {
    await open(page, admin);
    expect(addressOf(page)).toBe(DOC);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expect(heading(page)).toBeInViewport();
    await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
    await expect(page.getByRole('main').getByRole('textbox')).toHaveCount(0);
    await expect(page.getByRole('main').getByRole('button')).toHaveCount(0);
    await expect(page.getByRole('main').locator('form')).toHaveCount(0);
  });

  test('S646-15 a super-admin just made, with nothing in the console yet, reads the whole document', async ({
    page,
  }) => {
    const email = uniqueEmail('technical-doc-new-admin');
    await makeSuperadmin(await createConfirmedUser(email, PASSWORD));
    await open(page, email);
    await expect(contents(page).locator(':scope > ol > li > a')).toHaveCount(SECTIONS.length);
    await expect(article(page).locator('blockquote').first()).toContainText('Snapshot:');
    await section(page, '16. Where to read more').scrollIntoViewIfNeeded();
    await expect(section(page, '16. Where to read more')).toBeInViewport();
  });

  test('S646-16 Back after a contents link returns to the top of the page, and Forward to the section', async ({
    page,
    admin,
  }) => {
    await open(page, admin);
    await contents(page).getByRole('link', { name: '13. Local development', exact: true }).click();
    await expect.poll(() => addressOf(page)).toBe(`${DOC}#13-local-development`);
    await page.goBack();
    await expect.poll(() => addressOf(page)).toBe(DOC);
    await expect(heading(page)).toBeInViewport();
    await page.goForward();
    await expect.poll(() => addressOf(page)).toBe(`${DOC}#13-local-development`);
    await expect(section(page, '13. Local development')).toBeInViewport();
  });

  test('S646-17 on a phone, closing the menu with Escape stays on Technical doc', async ({ page, admin }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, admin);
    await page.getByRole('button', { name: 'Open the console menu' }).click();
    const menu = page.getByRole('navigation', { name: 'Console menu' });
    await expect(menu.getByRole('link', { name: 'Technical doc', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    expect(addressOf(page)).toBe(DOC);
    await expect(heading(page)).toBeVisible();
  });

  test('S646-18 the keyboard alone reaches a section, and tables and code take the focus to scroll', async ({
    page,
    admin,
  }) => {
    await open(page, admin);
    const links = contents(page).locator(':scope > ol > li > a');
    await links.first().focus();
    await page.keyboard.press('Tab');
    const next = contents(page).locator('a').nth(1);
    await expect(next).toBeFocused();
    const target = await next.getAttribute('href');
    await page.keyboard.press('Enter');
    await expect.poll(() => addressOf(page)).toBe(`${DOC}${target}`);

    const table = page.getByRole('region', { name: /^Table: Area, Technology, Version, Notes$/ });
    await table.focus();
    await expect(table).toBeFocused();
    const code = article(page).locator('pre[aria-label="Code: bash"]').first();
    await code.focus();
    await expect(code).toBeFocused();
  });

  test('S646-19 no serious accessibility violation, in either theme, and every link says where it goes', async ({
    page,
    admin,
  }) => {
    await open(page, admin);
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto(DOC);
      await expect(heading(page)).toBeVisible();
      await expectNoSeriousA11yViolations(page);
    }
    for (const link of await page.getByRole('main').locator('a[target="_blank"]').all()) {
      await expect(link).toHaveAccessibleName(/\(opens in a new tab\)$/);
    }
    for (const region of await article(page).locator('[role="region"]').all()) {
      await expect(region).toHaveAccessibleName(/^Table: /);
    }
  });

  test('S646-20 on a phone, the menu opens Technical doc, the contents come first and nothing scrolls sideways', async ({
    page,
    admin,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, admin, '/product');
    await page.getByRole('button', { name: 'Open the console menu' }).click();
    await page
      .getByRole('navigation', { name: 'Console menu' })
      .getByRole('link', { name: 'Technical doc', exact: true })
      .click();
    await expect.poll(() => addressOf(page)).toBe(DOC);
    await expect(page.getByRole('navigation', { name: 'Console menu' })).toHaveCount(0);
    const [toc, text] = [await contents(page).boundingBox(), await article(page).boundingBox()];
    expect(text!.y).toBeGreaterThanOrEqual(toc!.y + toc!.height);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await section(page, '11. CI/CD').scrollIntoViewIfNeeded();
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  });

  test('S646-21 a reload and a second tab keep the section asked for', async ({ page, admin }) => {
    await open(page, admin, `${DOC}#11-cicd`);
    await expect.poll(() => broughtUp(page, '11. CI/CD')).toBe(true);
    await page.reload();
    await expect(heading(page)).toBeVisible();
    await expect.poll(() => broughtUp(page, '11. CI/CD')).toBe(true);

    const second = await page.context().newPage();
    await second.goto(page.url());
    await expect(heading(second)).toBeVisible();
    await expect.poll(() => broughtUp(second, '11. CI/CD')).toBe(true);
  });
});
