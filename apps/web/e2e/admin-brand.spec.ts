import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { createConfirmedUser, makeSuperadmin } from './support/admin';
import {
  ANALYSIS_WORDS,
  BOOK_WORDS,
  PROFESSIONAL_ANSWER,
  Person,
  StackError,
  auditLinesOf,
  seedBrandJourney,
  type SeededJourney,
} from './support/brand-journey';
import { PASSWORD, passwordInput, signIn, submit } from './support/flows';
import { hydrated } from './support/hydration';
import { expect, test as base } from './support/test';

// The super-admin's view of each person's brand journey (docs/scenarios/545-admin-brand-view.md, #545, ADR-0050): the
// users list's stage, its filter and the last brand activity, kept in the address; one person's brand journey, read-only,
// with each test's answers only on demand; the funnel by stage on the overview; and every look in the audit log. The
// people's journeys are made as a person makes them, through the database's own functions with their own session
// (e2e/support/brand-journey.ts); the super-admins are made with SQL's equivalent, as the maintainer does (ADR-0048).

/** The accounts every test of a worker reads and none changes: a super-admin, Grace with her book, Fay who started. */
interface BrandWorld {
  /** A word in every email of this world, to search for them together. */
  tag: string;
  admin: { email: string; id: string };
  grace: { email: string; id: string; journey: SeededJourney };
  fay: { email: string; id: string };
}

/** An address of this world: `e2e-bb-<tag>-<name>@xomoni.test`. */
const emailOf = (tag: string, name: string) => `e2e-bb-${tag}-${name}@xomoni.test`;

const test = base.extend<object, { worldTag: string; world: BrandWorld }>({
  worldTag: [randomUUID().slice(0, 8), { scope: 'worker', option: true }],
  world: [
    async ({ worldTag }, provide) => {
      const admin = { email: emailOf(worldTag, 'admin'), id: '' };
      admin.id = await createConfirmedUser(admin.email, PASSWORD);
      await makeSuperadmin(admin.id);
      const graceEmail = emailOf(worldTag, 'grace');
      const graceId = await createConfirmedUser(graceEmail, PASSWORD);
      const journey = await seedBrandJourney(graceEmail, PASSWORD, 'book_edited', { longStory: true });
      const fayEmail = emailOf(worldTag, 'fay');
      const fayId = await createConfirmedUser(fayEmail, PASSWORD);
      await seedBrandJourney(fayEmail, PASSWORD, 'started');
      await provide({
        tag: worldTag,
        admin,
        grace: { email: graceEmail, id: graceId, journey },
        fay: { email: fayEmail, id: fayId },
      });
    },
    { scope: 'worker', timeout: 120_000 },
  ],
});

/** Signs in on the console's own sign-in page, then goes to `path` (the overview by default). */
async function consoleSignIn(page: Page, email: string, path = '/product'): Promise<void> {
  await page.goto(`/product/login?next=${encodeURIComponent(path)}`);
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
  await passwordInput(page).fill(PASSWORD);
  await submit(page, 'Open the console');
  await expect(page).toHaveURL((url) => `${url.pathname}${url.search}` === path);
}

/** A super-admin of their own, for a test that counts their lines of the audit log. */
async function freshAdmin(label: string): Promise<{ email: string; id: string }> {
  const email = emailOf(randomUUID().slice(0, 8), label);
  const id = await createConfirmedUser(email, PASSWORD);
  await makeSuperadmin(id);
  return { email, id };
}

/** A person's page in the console. */
const personPath = (id: string) => `/product/users/${id}`;

/** A card of the brand journey, by its title. */
const card = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

/** One of a person's tests, by the title they saw. */
const testArticle = (page: Page, title: string) =>
  card(page, 'Tests').getByRole('article', { name: new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')},`) });

/** The professional questionnaire's title, as Grace saw it. */
const professionalTitle = (world: BrandWorld) => world.grace.journey.titles.professional ?? 'Professional';

const stageBox = (page: Page) => page.getByRole('combobox', { name: 'Stage' });

test.describe('the super-admin’s view of the brand journey', { tag: ['@task-545'] }, () => {
  test.describe.configure({ timeout: 90_000 });

  test('S545-01 search then open a person: their stage, their tests with scores and their book', async ({
    page,
    world,
  }) => {
    await consoleSignIn(page, world.admin.email, '/product/users');
    await page.getByRole('searchbox', { name: 'Search by email' }).fill(world.grace.email);
    await expect(page).toHaveURL((url) => url.searchParams.get('q') === world.grace.email);
    const row = page.getByRole('row', { name: world.grace.email });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('Brand book edited or exported');
    await expect(row.getByRole('cell').nth(2)).toContainText('UTC');
    await row.getByRole('link', { name: world.grace.email }).click();

    await expect(page).toHaveURL((url) => url.pathname === personPath(world.grace.id));
    await expect(page.getByRole('heading', { level: 2, name: 'Brand journey' })).toBeVisible();
    const stage = card(page, 'Stage and profile');
    await expect(stage).toContainText('Brand book edited or exported');
    await expect(stage.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Stage 7 of 7');
    await expect(stage).toContainText('Be known for French pastry');
    await expect(stage).toContainText('version v1');

    await expect(card(page, 'Tests').getByRole('article')).toHaveCount(4);
    const archetypes = testArticle(page, world.grace.journey.titles.archetypes ?? 'Archetypes');
    await expect(archetypes).toContainText('Finished');
    await expect(archetypes.getByRole('region', { name: /: scores$/ }).getByRole('row')).not.toHaveCount(0);
    await expect(archetypes).toContainText(/primary \S+/);

    const book = card(page, 'Brand book');
    await expect(book.getByRole('heading', { name: 'Versions (2)' })).toBeVisible();
    const versions = book.getByRole('region', { name: /: versions$/ }).getByRole('row');
    await expect(versions.nth(1)).toContainText('Edited');
    await expect(versions.nth(1)).toContainText('Current');
    await expect(versions.nth(2)).toContainText('Written by Xomoni');
    await book.getByRole('button', { name: /^Read the current version/ }).click();
    await expect(book.getByText(BOOK_WORDS.cover)).toBeVisible();
    await expect(book.getByText(BOOK_WORDS.edited)).toBeVisible();
    await expect(book.getByRole('region', { name: /^20\. / })).toContainText(BOOK_WORDS.guardrails);
  });

  test('S545-02 the stage filter keeps the list to one stage, with each row’s stage and last activity', async ({
    page,
    world,
  }) => {
    await consoleSignIn(page, world.admin.email, `/product/users?q=${world.tag}`);
    await expect(page.getByRole('row', { name: world.grace.email })).toBeVisible();
    await expect(page.getByRole('row', { name: world.fay.email })).toContainText('Started (goal and consent)');

    await stageBox(page).selectOption({ label: 'Brand book edited or exported' });
    await expect(page).toHaveURL((url) => url.searchParams.get('stage') === 'book_edited');
    await expect(page.getByRole('row', { name: world.grace.email })).toBeVisible();
    await expect(page.getByRole('row', { name: world.fay.email })).toHaveCount(0);
    await expect(page.getByText('1 account at the stage Brand book edited or exported')).toBeVisible();

    await stageBox(page).selectOption({ label: 'Started (goal and consent)' });
    await expect(page).toHaveURL((url) => url.searchParams.get('stage') === 'started');
    await expect(page.getByRole('row', { name: world.fay.email })).toBeVisible();
    await expect(page.getByRole('row', { name: world.grace.email })).toHaveCount(0);
  });

  test('S545-03 a test’s answers come only on demand, each with its question', async ({ page, world }) => {
    await consoleSignIn(page, world.admin.email, personPath(world.grace.id));
    const title = professionalTitle(world);
    const professional = testArticle(page, title);
    await expect(professional).toContainText('This test has no scores: its answers are what it gives.');
    await expect(professional.getByText(PROFESSIONAL_ANSWER)).toHaveCount(0);
    await (await hydrated(professional.getByRole('button', { name: `Show answers to ${title}` }))).click();
    const answers = professional.getByRole('region', { name: `${title}: answers` });
    await expect(answers).toBeVisible();
    await expect(answers.getByRole('row', { name: new RegExp(PROFESSIONAL_ANSWER) })).toBeVisible();
  });

  test('S545-04 the overview shows the funnel by stage, and every number of it as a table', async ({ page, world }) => {
    await consoleSignIn(page, world.admin.email);
    const funnel = page.getByRole('region', { name: 'Brand journey by stage', exact: true });
    const stages = funnel.getByRole('list', { name: 'Brand journey by stage' }).getByRole('listitem');
    await expect(stages).toHaveCount(8);
    await expect(stages.first()).toContainText(/^Signed up[\d,]+ reached \(100%\)/);
    await expect(stages.last()).toContainText('Brand book edited or exported');

    await funnel.getByRole('button', { name: 'Show as table' }).click();
    const rows = funnel.getByRole('region', { name: 'Brand journey by stage, as a table' }).getByRole('row');
    await expect(rows).toHaveCount(9);
    const cells = await rows.evaluateAll((trs) =>
      trs.slice(1).map((tr) => [...tr.children].map((c) => Number(c.textContent.replace(/[,%]/g, '')))),
    );
    // Everyone reached the first stage, and is at exactly one stage now.
    expect(cells.reduce((sum, row) => sum + (row[3] ?? 0), 0)).toBe(cells[0]?.[1]);
    // Each stage reached by no more than the one before it.
    for (let i = 1; i < cells.length; i++) expect(cells[i]?.[1]).toBeLessThanOrEqual(cells[i - 1]?.[1] ?? 0);
  });

  test('S545-05 the interview, the analyses drawn from their blocks, and the coach with its guardrail', async ({
    page,
    world,
  }) => {
    await consoleSignIn(page, world.admin.email, personPath(world.grace.id));
    const interview = card(page, 'Interview').getByRole('listitem');
    await expect(interview).toHaveCount(2);
    await expect(interview.first()).toContainText('Brand AI');
    await expect(interview.first()).toContainText('What do you bake best?');
    await expect(interview.last()).toContainText('Person');

    const analyses = card(page, 'Analyses');
    // The newest is open; the others are a click away.
    await expect(analyses.getByText(ANALYSIS_WORDS.professional)).toBeVisible();
    await expect(analyses.getByRole('heading', { name: 'Your professional' })).toBeVisible();
    await expect(analyses.getByText(ANALYSIS_WORDS.archetype)).toHaveCount(0);
    await analyses.getByRole('button', { name: /^Archetype analysis/ }).click();
    await expect(analyses.getByText(ANALYSIS_WORDS.archetype)).toBeVisible();

    const coach = card(page, 'Brand coach');
    await expect(coach).toContainText('3 messages, newest first; 1 question outside the brand domain.');
    const outside = coach.getByRole('listitem').filter({ hasText: 'What is the capital of France?' });
    await expect(outside).toContainText('Outside the brand domain');
    await expect(coach.getByRole('listitem').filter({ hasText: 'How do I sound warmer?' })).toContainText(
      'In the brand domain',
    );
  });

  test('S545-06 a stage the console doesn’t know in the address lists every stage', async ({ page, world }) => {
    await consoleSignIn(page, world.admin.email, `/product/users?q=${world.tag}&stage=done`);
    await expect(stageBox(page)).toHaveValue('all');
    await expect(page.getByRole('row', { name: world.grace.email })).toBeVisible();
    await expect(page.getByRole('row', { name: world.fay.email })).toBeVisible();
  });

  test('S545-07 an analysis in an odd shape shows what can be read, as plain text, and says what it left out', async ({
    page,
    world,
  }) => {
    const email = emailOf(randomUUID().slice(0, 8), 'odd');
    const id = await createConfirmedUser(email, PASSWORD);
    const { person } = await seedBrandJourney(email, PASSWORD, 'started');
    await person.rpc('brand_save_analysis', {
      kind: 'archetype',
      inputs: {},
      content: {
        title: 'An odd analysis',
        blocks: [
          { type: 'video', url: 'https://example.com/v.mp4' },
          { type: 'paragraph', text: '<img src=x onerror=alert(1)> stays text' },
          { type: 'heading' },
        ],
      },
      model: 'fake-brand-ai',
      prompt_version: 1,
    });

    await consoleSignIn(page, world.admin.email, personPath(id));
    const analyses = card(page, 'Analyses');
    await expect(analyses.getByText('<img src=x onerror=alert(1)> stays text')).toBeVisible();
    await expect(analyses.locator('img')).toHaveCount(0);
    await expect(analyses.getByText('2 parts couldn’t be shown.')).toBeVisible();
  });

  test('S545-08 an address that names no account opens the site’s not-found page', async ({ page, world }) => {
    await consoleSignIn(page, world.admin.email);
    for (const path of ['/product/users/not-a-uuid', `/product/users/${randomUUID()}`]) {
      await page.goto(path);
      await expect(page.getByText('This page could not be found.'), path).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Brand journey' }), path).toHaveCount(0);
    }
  });

  test('S545-09 the network drops when the answers are asked for, and Try again brings them', async ({
    page,
    world,
  }) => {
    await consoleSignIn(page, world.admin.email, personPath(world.grace.id));
    const title = professionalTitle(world);
    const professional = testArticle(page, title);
    await page.route(`**${personPath(world.grace.id)}`, (route) =>
      route.request().method() === 'POST' ? route.abort('internetdisconnected') : route.fallback(),
    );
    await (await hydrated(professional.getByRole('button', { name: `Show answers to ${title}` }))).click();
    await expect(professional.getByRole('alert')).toContainText(
      'Couldn’t load the answers. Check the connection and try again.',
    );
    await expect(professional.getByRole('region', { name: `${title}: answers` })).toHaveCount(0);

    await page.unrouteAll();
    await professional.getByRole('button', { name: 'Try again' }).click();
    await expect(professional.getByRole('region', { name: `${title}: answers` })).toContainText(PROFESSIONAL_ANSWER);
    await expect(professional.getByRole('alert')).toHaveCount(0);
  });

  test('S545-10 the server fails to answer for the answers, and nothing of them is shown', async ({ page, world }) => {
    await consoleSignIn(page, world.admin.email, personPath(world.grace.id));
    const title = professionalTitle(world);
    const professional = testArticle(page, title);
    await page.route(`**${personPath(world.grace.id)}`, (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({ status: 500, contentType: 'text/plain', body: 'Internal Server Error' })
        : route.fallback(),
    );
    await (await hydrated(professional.getByRole('button', { name: `Show answers to ${title}` }))).click();
    await expect(professional.getByRole('alert')).toContainText('Couldn’t load the answers.');
    await expect(page.getByText(PROFESSIONAL_ANSWER)).toHaveCount(0);
    await expect(professional.getByRole('button', { name: `Show answers to ${title}` })).toBeEnabled();
  });

  test('S545-11 the person deleted their brand data after the page opened: the answers are gone', async ({
    page,
    world,
  }) => {
    const email = emailOf(randomUUID().slice(0, 8), 'leaver');
    const id = await createConfirmedUser(email, PASSWORD);
    const { person, titles } = await seedBrandJourney(email, PASSWORD, 'tested');
    const title = titles.values ?? 'Values';

    await consoleSignIn(page, world.admin.email, personPath(id));
    await expect(card(page, 'Tests').getByRole('article')).toHaveCount(4);
    await person.rpc('brand_delete_my_data');
    await (await hydrated(testArticle(page, title).getByRole('button', { name: `Show answers to ${title}` }))).click();
    await expect(testArticle(page, title).getByRole('alert')).toContainText(
      'These answers are gone: the test no longer exists.',
    );

    await page.reload();
    await expect(card(page, 'Tests')).toContainText('No test taken yet.');
    await expect(card(page, 'Stage and profile')).toContainText('Signed up');
  });

  test('S545-12 an ordinary account gets the site’s real 404 at a person’s page and the filtered list', async ({
    page,
    world,
  }) => {
    const email = emailOf(randomUUID().slice(0, 8), 'ordinary');
    await createConfirmedUser(email, PASSWORD);
    await signIn(page, email, PASSWORD);
    await expect(page).toHaveURL(/\/(dashboard|journey|welcome)/);
    for (const path of [personPath(world.grace.id), '/product/users?stage=testing', '/product']) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(page.getByText('This page could not be found.'), path).toBeVisible();
      await expect(page.getByText('Brand journey'), path).toHaveCount(0);
      await expect(page.getByRole('navigation', { name: 'Console' }), path).toHaveCount(0);
    }
  });

  test('S545-13 an ordinary account calling the brand views directly is refused, and nothing is logged', async ({
    world,
  }) => {
    const email = emailOf(randomUUID().slice(0, 8), 'prober');
    const id = await createConfirmedUser(email, PASSWORD);
    const prober = await Person.signIn(email, PASSWORD);
    const calls: [string, Record<string, unknown>][] = [
      ['admin_brand_user', { target: world.grace.id }],
      ['admin_brand_answers', { session_id: world.grace.journey.sessions.professional }],
      ['admin_brand_funnel', {}],
      ['admin_brand_users', { stage: 'book_edited' }],
      ['admin_users', { stage: 'book_edited' }],
    ];
    for (const [fn, body] of calls) {
      const refused = await prober.rpc(fn, body).then(
        () => null,
        (error: unknown) => error,
      );
      expect(refused, fn).toBeInstanceOf(StackError);
      expect((refused as StackError).code, fn).toBe('42501');
    }
    // Nor may they read the person's rows or the log.
    expect(
      await prober.rpc('brand_test_session', { session_id: world.grace.journey.sessions.professional }),
    ).toBeNull();
    expect(await auditLinesOf(id)).toEqual([]);
  });

  test('S545-14 every look at a person’s brand data is in the audit log, in plain words', async ({ page, world }) => {
    const admin = await freshAdmin('auditor');
    await consoleSignIn(page, admin.email, `/product/users?q=${world.tag}&stage=book_edited`);
    await expect(page.getByRole('row', { name: world.grace.email })).toBeVisible();
    await page.goto(personPath(world.grace.id));
    const title = professionalTitle(world);
    await (await hydrated(testArticle(page, title).getByRole('button', { name: `Show answers to ${title}` }))).click();
    await expect(page.getByRole('region', { name: `${title}: answers` })).toBeVisible();
    await page.goto('/product');
    await expect(page.getByRole('region', { name: 'Brand journey by stage', exact: true })).toBeVisible();

    await page.goto('/product/audit');
    const mine = page.getByRole('region', { name: 'Audit log' }).getByRole('row').filter({ hasText: admin.email });
    await expect(mine.filter({ hasText: 'Viewed the brand funnel' })).toHaveCount(1);
    await expect(
      mine.filter({ hasText: 'Viewed a test’s answers' }).filter({ hasText: world.grace.email }),
    ).toHaveCount(1);
    await expect(
      mine.filter({ hasText: 'Viewed the brand journey' }).filter({ hasText: world.grace.email }),
    ).not.toHaveCount(0);
    await expect(
      mine.filter({
        hasText: `Viewed the accounts’ brand stages (search “${world.tag}”, stage Brand book edited or exported)`,
      }),
    ).not.toHaveCount(0);

    const lines = await auditLinesOf(admin.id);
    expect(lines.filter((l) => l.action === 'view_brand_answers')).toEqual([
      {
        action: 'view_brand_answers',
        target: world.grace.id,
        detail: { session_id: world.grace.journey.sessions.professional },
      },
    ]);
  });

  test('S545-15 a person’s answers aren’t in the page, nor asked of the database, until the super-admin asks', async ({
    page,
    world,
  }) => {
    const admin = await freshAdmin('looker');
    await consoleSignIn(page, admin.email, personPath(world.grace.id));
    await expect(card(page, 'Tests').getByRole('article')).toHaveCount(4);
    expect(await page.content()).not.toContain(PROFESSIONAL_ANSWER);
    expect((await auditLinesOf(admin.id)).map((l) => l.action)).not.toContain('view_brand_answers');

    const title = professionalTitle(world);
    await (await hydrated(testArticle(page, title).getByRole('button', { name: `Show answers to ${title}` }))).click();
    await expect(page.getByText(PROFESSIONAL_ANSWER)).toBeVisible();
    expect((await auditLinesOf(admin.id)).map((l) => l.action)).toContain('view_brand_answers');
  });

  test('S545-16 signed out, a person’s page sends to the console’s sign-in and back to their brand journey', async ({
    page,
    world,
  }) => {
    await page.goto(personPath(world.grace.id));
    await expect(page).toHaveURL(
      (url) => url.pathname === '/product/login' && url.searchParams.get('next') === personPath(world.grace.id),
    );
    await expect(page.getByText('Brand journey')).toHaveCount(0);
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill(world.admin.email);
    await passwordInput(page).fill(PASSWORD);
    await submit(page, 'Open the console');
    await expect(page).toHaveURL((url) => url.pathname === personPath(world.grace.id));
    await expect(card(page, 'Stage and profile')).toContainText('Brand book edited or exported');
  });

  test('S545-17 a person who only signed up: Signed up, and nothing else yet', async ({ page, world }) => {
    const email = emailOf(randomUUID().slice(0, 8), 'newcomer');
    const id = await createConfirmedUser(email, PASSWORD);
    await consoleSignIn(page, world.admin.email, personPath(id));
    const stage = card(page, 'Stage and profile');
    await expect(stage).toContainText('Signed up');
    await expect(stage).toContainText('Hasn’t started the brand book yet: no goal, role or consent.');
    await expect(stage.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Stage 0 of 7');
    await expect(card(page, 'Timeline')).toContainText('Nothing on the timeline yet.');
    await expect(card(page, 'Tests')).toContainText('No test taken yet.');
    await expect(card(page, 'Interview')).toContainText('No interview yet.');
    await expect(card(page, 'Analyses')).toContainText('No analysis yet.');
    await expect(card(page, 'Brand coach')).toContainText('No message to the brand coach yet.');
    await expect(card(page, 'Brand book')).toContainText('No brand book yet.');
  });

  test('S545-18 nobody found at a stage says so, with the search and the stage', async ({ page, world }) => {
    await consoleSignIn(page, world.admin.email, `/product/users?q=${world.tag}&stage=interviewed`);
    await expect(page.getByRole('status')).toHaveText(`No account matches “${world.tag}” at the stage Interviewed.`);
    await expect(page.getByRole('table')).toHaveCount(0);
  });

  test('S545-19 hiding the answers and showing them again asks the database nothing more', async ({ page, world }) => {
    const admin = await freshAdmin('rereader');
    await consoleSignIn(page, admin.email, personPath(world.grace.id));
    const title = professionalTitle(world);
    const professional = testArticle(page, title);
    await (await hydrated(professional.getByRole('button', { name: `Show answers to ${title}` }))).click();
    await expect(professional.getByRole('region', { name: `${title}: answers` })).toBeVisible();
    await professional.getByRole('button', { name: `Hide answers to ${title}` }).click();
    await expect(professional.getByRole('region', { name: `${title}: answers` })).toHaveCount(0);
    await (await hydrated(professional.getByRole('button', { name: `Show answers to ${title}` }))).click();
    await expect(professional.getByRole('region', { name: `${title}: answers` })).toContainText(PROFESSIONAL_ANSWER);
    expect((await auditLinesOf(admin.id)).filter((l) => l.action === 'view_brand_answers')).toHaveLength(1);
  });

  test('S545-20 All stages takes the filter off, and the address with it', async ({ page, world }) => {
    await consoleSignIn(page, world.admin.email, `/product/users?q=${world.tag}&stage=book_edited`);
    await expect(page.getByRole('row', { name: world.fay.email })).toHaveCount(0);
    await stageBox(page).selectOption({ label: 'All stages' });
    await expect(page).toHaveURL((url) => !url.searchParams.has('stage') && url.searchParams.get('q') === world.tag);
    await expect(page.getByRole('row', { name: world.fay.email })).toBeVisible();
    await expect(page.getByRole('row', { name: world.grace.email })).toBeVisible();
  });

  test('S545-21 no serious accessibility violation on the brand journey and the filtered list, light and dark', async ({
    page,
    world,
  }) => {
    test.slow();
    const title = professionalTitle(world);
    /** Checks the page from its top: the console's header stays at the top of the screen, over what scrolls under it. */
    const check = async () => {
      await page.evaluate(() => window.scrollTo(0, 0));
      await expectNoSeriousA11yViolations(page);
    };
    await consoleSignIn(page, world.admin.email, personPath(world.grace.id));
    // Each page opens afresh in each scheme, as a person who prefers it would see it.
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto(personPath(world.grace.id));
      await (
        await hydrated(testArticle(page, title).getByRole('button', { name: `Show answers to ${title}` }))
      ).click();
      await expect(page.getByRole('region', { name: `${title}: answers` })).toBeVisible();
      await card(page, 'Brand book')
        .getByRole('button', { name: /^Read the current version/ })
        .click();
      await expect(card(page, 'Brand book').getByText(BOOK_WORDS.cover)).toBeVisible();
      await check();

      await page.goto(`/product/users?q=${world.tag}&stage=book_edited`);
      await expect(page.getByRole('row', { name: world.grace.email })).toBeVisible();
      await check();

      await page.goto('/product');
      await expect(page.getByRole('region', { name: 'Brand journey by stage', exact: true })).toBeVisible();
      await check();
    }
  });

  test('S545-22 by keyboard alone: the answers open and take the focus, and the book opens', async ({
    page,
    world,
  }) => {
    await consoleSignIn(page, world.admin.email, personPath(world.grace.id));
    const title = professionalTitle(world);
    const show = page.getByRole('button', { name: `Show answers to ${title}` });
    await expect(show).toBeVisible();
    await page.getByRole('heading', { level: 2, name: 'Brand journey' }).click();
    for (let presses = 0; presses < 60 && !(await show.evaluate((el) => el === document.activeElement)); presses++) {
      await page.keyboard.press('Tab');
    }
    await expect(show).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('region', { name: `${title}: answers` })).toBeFocused();

    const read = card(page, 'Brand book').getByRole('button', { name: /^Read the current version/ });
    for (let presses = 0; presses < 80 && !(await read.evaluate((el) => el === document.activeElement)); presses++) {
      await page.keyboard.press('Tab');
    }
    await expect(read).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(card(page, 'Brand book').getByText(BOOK_WORDS.cover)).toBeVisible();
  });

  test('S545-23 on a phone, the brand journey fits the screen, its long text wrapped', async ({ page, world }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await consoleSignIn(page, world.admin.email, personPath(world.grace.id));
    await card(page, 'Brand book')
      .getByRole('button', { name: /^Read the current version/ })
      .click();
    await expect(card(page, 'Brand book').getByText(/^Croissantsandmorecroissants/)).toBeVisible();
    // How far the page scrolls sideways, once its styles are in (a dev build adds them as it hydrates).
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await expect.poll(overflow).toBeLessThanOrEqual(0);

    await page.goto(`/product/users?q=${world.tag}`);
    await expect(stageBox(page)).toBeVisible();
    await expect(page.getByRole('row', { name: world.grace.email })).toBeVisible();
    await expect.poll(overflow).toBeLessThanOrEqual(0);
  });

  test('S545-24 the stage stays in the address: after a reload, and back from a person’s page', async ({
    page,
    world,
  }) => {
    const filtered = `/product/users?q=${world.tag}&stage=book_edited`;
    await consoleSignIn(page, world.admin.email, filtered);
    await expect(stageBox(page)).toHaveValue('book_edited');
    await page.reload();
    await expect(stageBox(page)).toHaveValue('book_edited');
    await expect(page.getByRole('row', { name: world.fay.email })).toHaveCount(0);

    await page.getByRole('row', { name: world.grace.email }).getByRole('link').click();
    await expect(page).toHaveURL((url) => url.pathname === personPath(world.grace.id));
    await page.goBack();
    await expect(page).toHaveURL((url) => url.searchParams.get('stage') === 'book_edited');
    await expect(stageBox(page)).toHaveValue('book_edited');
    await expect(page.getByRole('row', { name: world.grace.email })).toBeVisible();
    await expect(page.getByRole('row', { name: world.fay.email })).toHaveCount(0);
  });
});
