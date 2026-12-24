import type { Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { MARKERS, freeAiCalls, stageOf, testedPerson, useAiCalls } from './support/brand-ai';
import {
  SECTIONS,
  analysedPerson,
  bookCallsOf,
  bookOf,
  bookPerson,
  editedVersion,
  eventsOf,
  jobsOf,
  madeBook,
  madeUpSection,
  versionsOf,
} from './support/brand-book';
import { hydrated } from './support/hydration';
import { expect, test } from './support/test';
import { BRAND_CONSENT_VERSION } from '../src/modules/brand/domain/start';

// The brand book (#543), against the local stack with the synthetic seed's made-up tests and prompts, and the fake AI
// that playwright.config.ts runs the site with: it writes each of the twenty sections in its shape, and plays the brand
// AI's failures when the person's data holds a marker such as `[[fake-ai:429]]`. A person reaches their analyses, and
// for the editor, the versions and the print view their made book, through the database's own functions, as
// themselves; the book is then made, read, edited, restored and printed as a person does.

/** The page's own message (Next.js's route announcer is an alert too, outside the page's main). */
const alertOf = (page: Page) => page.getByRole('main').getByRole('alert').filter({ visible: true });

/** The site's own not-found page. */
const notFoundText = (page: Page) => page.getByText('This page could not be found.');

/** The book's progress, as the page says it. */
const progressOf = (page: Page) => page.getByRole('main').getByRole('status').filter({ hasText: 'sections made' });

/** One section's line in the list of sections being made. */
const sectionLine = (page: Page, title: string) =>
  page.getByRole('region', { name: 'Sections' }).getByRole('listitem').filter({ hasText: title });

/** Waits until the book is made and the page shows it to read. */
async function bookReady(page: Page): Promise<void> {
  await expect(page.getByRole('navigation', { name: 'Contents' })).toBeVisible({ timeout: 90_000 });
  await expect(page.getByRole('heading', { level: 1, name: 'My brand book' })).toBeVisible();
}

/** Presses *Create my brand book* once React drives it. */
async function create(page: Page): Promise<void> {
  await (await hydrated(page.getByRole('button', { name: 'Create my brand book' }))).click();
}

/** Opens the editor, ready to type in. */
async function openEditor(page: Page): Promise<void> {
  await page.goto('/book/edit');
  await hydrated(page.getByRole('textbox', { name: 'Book title' }));
}

/** Picks the section to edit by its key. */
async function editSection(page: Page, key: string): Promise<void> {
  await page.getByRole('combobox', { name: 'Section to edit' }).selectOption(key);
}

/** One block of the section being edited, by its place and kind. */
const block = (page: Page, n: number, kind: string) => page.getByRole('group', { name: `Block ${String(n)}: ${kind}` });

/**
 * My brand's Brand Book, which the book's pages sit under (#544, #630): on a computer, the sidebar's place, which the
 * phone shows as a tab (#565).
 */
const brandBookTab = (page: Page) =>
  page.getByRole('navigation', { name: 'Dashboard', exact: true }).getByRole('link', { name: 'Brand Book' });

/** Today as the pages show a day. */
const today = () =>
  new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

test.describe('the brand book (#543)', { tag: ['@task-543'] }, () => {
  test('S543-01 a person creates their brand book and the brand AI writes its twenty sections, one by one', async ({
    page,
  }) => {
    const { id } = await analysedPerson(page, 'whole');
    await page.goto('/analyses');
    await page.getByRole('link', { name: 'Go on to your brand book' }).click();
    await expect(page).toHaveURL(/\/book$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Your brand book' })).toBeVisible();
    await expect(brandBookTab(page)).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('main').getByText('Brand insight, not a diagnosis.')).toBeVisible();
    await expect(
      page.getByRole('main').getByText('Your book needs 20 requests to Xomoni’s brand AI. You have 60 left today.'),
    ).toBeVisible();
    await create(page);
    await bookReady(page);
    const contents = page.getByRole('navigation', { name: 'Contents' }).getByRole('link');
    // Each section's own title, as the brand AI wrote it; the links in the book's order.
    await expect(contents).toHaveCount(20);
    expect(await contents.evaluateAll((links) => links.map((link) => link.getAttribute('href')))).toEqual(
      SECTIONS.map(([key]) => `#section-${key}`),
    );
    await expect(page.getByRole('main').getByText(`Version of ${today()} · Made by the brand AI`)).toBeVisible();
    expect(await bookCallsOf(id)).toEqual(SECTIONS.map(([key]) => `book.${key}`));
    const book = await bookOf(id);
    const jobs = await jobsOf(book?.id ?? '');
    expect(jobs.every((job) => job.status === 'done' && job.attempts === 1)).toBe(true);
    expect((await versionsOf(book?.id ?? '')).map((version) => version.source)).toEqual(['generated']);
    expect(await stageOf(id)).toBe('book_ready');
  });

  test('S543-02 a person edits their book block by block and saves it as a new version', async ({ page }) => {
    const { id, bookId } = await bookPerson(page, 'edit');
    await page.goto('/book');
    await page.getByRole('link', { name: 'Edit your book' }).click();
    await expect(page).toHaveURL(/\/book\/edit$/);
    await expect(brandBookTab(page)).toHaveAttribute('aria-current', 'true');
    await (await hydrated(page.getByRole('textbox', { name: 'Book title' }))).fill('Ada’s brand');
    await page.getByRole('textbox', { name: /Name on the cover/ }).fill('Ada Lovelace');
    await expect(
      page.getByRole('main').getByText('Your book’s title and the name on its cover are never sent'),
    ).toBeVisible();
    await editSection(page, 'voice');
    await block(page, 2, 'Paragraph').getByRole('textbox', { name: 'Paragraph' }).fill('Warm, direct and plain.');
    await page.getByRole('button', { name: 'Add a block' }).click();
    await page.getByRole('menuitem', { name: 'List' }).click();
    await block(page, 4, 'List').getByRole('textbox', { name: 'Item 1' }).fill('Short sentences');
    await block(page, 4, 'List').getByRole('button', { name: 'Add an item' }).click();
    await block(page, 4, 'List').getByRole('textbox', { name: 'Item 2' }).fill('No jargon');
    await block(page, 4, 'List').getByRole('button', { name: 'Move block 4 up' }).click();
    await expect(block(page, 3, 'List').getByRole('textbox', { name: 'Item 2' })).toHaveValue('No jargon');
    await expect(page.getByRole('main').getByRole('status').filter({ hasText: 'changed' })).toHaveText(
      '2 sections changed, and the title. Not saved yet.',
    );
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page).toHaveURL(/\/book$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Ada’s brand' })).toBeVisible();
    await expect(page.getByRole('main').getByText('Warm, direct and plain.')).toBeVisible();
    await expect(page.getByRole('main').getByText(/· Edited by you$/)).toBeVisible();
    const versions = await versionsOf(bookId);
    expect(versions.map((version) => version.source)).toEqual(['generated', 'edited']);
    const voice = versions[1]?.sections.find((section) => section.key === 'voice');
    expect(voice?.blocks[2]).toEqual({ type: 'list', items: ['Short sentences', 'No jargon'] });
    expect(versions[1]?.sections[0]?.blocks[0]).toEqual({ type: 'heading', text: 'Ada Lovelace' });
    expect((await bookOf(id))?.title).toBe('Ada’s brand');
    expect(await stageOf(id)).toBe('book_edited');
  });

  test('S543-03 a person reads an earlier version and restores it as a new one, losing nothing', async ({ page }) => {
    const { client, bookId } = await bookPerson(page, 'restore');
    const sections = SECTIONS.map(([key, title]) => {
      const section = madeUpSection(key, title);
      return key === 'voice'
        ? { ...section, blocks: [{ type: 'paragraph', text: 'Edited words for my voice.' }] }
        : section;
    });
    await editedVersion(client, bookId, sections);
    await page.goto('/book/versions');
    const items = page.getByRole('region', { name: 'Versions' }).getByRole('listitem');
    await expect(items).toHaveCount(2);
    await expect(items.nth(0)).toContainText('Edited by you');
    await expect(items.nth(0)).toContainText('Shown now');
    await items.nth(1).getByRole('link').click();
    await expect(page.getByRole('main').getByText(`Version of ${today()} · Made by the brand AI`)).toBeVisible();
    await expect(page.getByRole('main').getByText('A made-up paragraph for Voice and tone.')).toBeVisible();
    await expect(page.getByRole('textbox')).toHaveCount(0);
    await (await hydrated(page.getByRole('button', { name: 'Restore this version' }))).click();
    const dialog = page.getByRole('dialog', { name: 'Restore this version?' });
    await expect(dialog).toContainText('The version you have now is kept');
    await dialog.getByRole('button', { name: 'Restore' }).click();
    await expect(page).toHaveURL(/\/book$/);
    await expect(page.getByRole('main').getByText(/· Restored from an earlier version$/)).toBeVisible();
    await expect(page.getByRole('main').getByText('A made-up paragraph for Voice and tone.')).toBeVisible();
    await expect(page.getByRole('main').getByText('Edited words for my voice.')).toHaveCount(0);
    const versions = await versionsOf(bookId);
    expect(versions.map((version) => version.source)).toEqual(['generated', 'edited', 'restored']);
    await page.goto('/book/versions');
    await expect(items).toHaveCount(3);
  });

  test('S543-04 Download PDF opens the print view: A4 pages with a cover, no site chrome, each section on a new page', async ({
    page,
  }) => {
    const { id, bookId } = await bookPerson(page, 'print');
    await page.goto('/book');
    await page.getByRole('link', { name: 'Download PDF' }).click();
    await expect(page).toHaveURL(/\/book\/print$/);
    await expect(page.getByRole('banner')).toHaveCount(0);
    await expect(page.getByRole('contentinfo')).toHaveCount(0);
    const cover = page.getByRole('region', { name: 'My brand book' });
    await expect(cover.getByText('Personal brand book')).toBeVisible();
    await expect(cover.getByRole('heading', { level: 2, name: 'Your brand book' })).toBeVisible();
    await expect(cover.getByText(`Version of ${today()}`)).toBeVisible();
    await expect(cover.getByText('Brand insight, not a diagnosis.')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Contents' }).getByRole('listitem')).toHaveCount(19);
    const button = await hydrated(page.getByRole('button', { name: 'Download PDF' }));
    await page.evaluate(() => {
      const counted = window as unknown as { printed: number };
      counted.printed = 0;
      window.print = () => {
        counted.printed += 1;
      };
    });
    await button.click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);
    await expect.poll(async () => (await eventsOf(id, 'book_exported')).length).toBe(1);
    expect((await eventsOf(id, 'book_exported'))[0]?.detail.book_id).toBe(bookId);
    expect(await stageOf(id)).toBe('book_edited');

    await page.emulateMedia({ media: 'print' });
    await expect(page.getByRole('region', { name: 'Print your brand book' })).toBeHidden();
    const voice = page.getByRole('region', { name: '14. Voice and tone' }).locator('..');
    expect(await voice.evaluate((node) => getComputedStyle(node).breakBefore)).toBe('page');
    const chip = page.getByRole('list', { name: 'Colours' }).locator('span[aria-hidden="true"]').first();
    expect(await chip.evaluate((node) => getComputedStyle(node).backgroundColor)).toBe('rgb(31, 41, 55)');
    // The paper's own white: no background is printed behind the book.
    expect(await page.locator('[data-print="book"]').evaluate((node) => getComputedStyle(node).backgroundColor)).toBe(
      'rgba(0, 0, 0, 0)',
    );
  });

  test('S543-05 an emptied field can’t be saved, and says why', async ({ page }) => {
    const { bookId } = await bookPerson(page, 'empty-field');
    await openEditor(page);
    await editSection(page, 'story');
    await block(page, 2, 'Paragraph').getByRole('textbox', { name: 'Paragraph' }).fill('');
    await expect(block(page, 2, 'Paragraph').getByText('Write something here.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    await expect(page.getByRole('main').getByRole('status').filter({ hasText: 'Fix the fields' })).toHaveText(
      'Fix the fields marked in red before you save.',
    );
    await expect(page.getByRole('option', { name: '3. Your story (to fix)' })).toBeAttached();
    expect(await versionsOf(bookId)).toHaveLength(1);
  });

  test('S543-06 text with HTML in it, or over 2,000 characters, is refused; 2,000 is kept whole', async ({ page }) => {
    const { bookId } = await bookPerson(page, 'html-and-long');
    await openEditor(page);
    await editSection(page, 'story');
    const paragraph = block(page, 2, 'Paragraph').getByRole('textbox', { name: 'Paragraph' });
    await paragraph.fill('<script>alert("x")</script>');
    await expect(block(page, 2, 'Paragraph').getByText('Plain text only, with no HTML tags.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    await paragraph.fill('x'.repeat(2001));
    await expect(block(page, 2, 'Paragraph').getByText('At most 2000 characters.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    await paragraph.fill(`Clients with < 5 years ${'y'.repeat(1977)}`);
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page).toHaveURL(/\/book$/);
    const story = (await versionsOf(bookId))[1]?.sections.find((section) => section.key === 'story');
    expect(story?.blocks[1]).toEqual({ type: 'paragraph', text: `Clients with < 5 years ${'y'.repeat(1977)}` });
  });

  test('S543-07 a colour that isn’t #RRGGBB is refused; a right one is kept', async ({ page }) => {
    const { bookId } = await bookPerson(page, 'colour');
    await openEditor(page);
    await editSection(page, 'visual');
    const swatches = block(page, 4, 'Colour swatches');
    await swatches.getByRole('textbox', { name: 'Colour 1 (#RRGGBB)' }).fill('blue; background: url(x)');
    await expect(swatches.getByText('A colour is #RRGGBB.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    await swatches.getByRole('textbox', { name: 'Colour 1 (#RRGGBB)' }).fill('#0F766E');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page).toHaveURL(/\/book$/);
    const visual = (await versionsOf(bookId))[1]?.sections.find((section) => section.key === 'visual');
    expect(visual?.blocks[3]).toEqual({
      type: 'swatches',
      items: [
        { name: 'Ink', hex: '#0F766E' },
        { name: 'Accent', hex: '#2563EB' },
      ],
    });
  });

  test('S543-08 a section holds 40 blocks and a list 30 items, and the editor says so', async ({ page }) => {
    const { client } = await analysedPerson(page, 'limits');
    await madeBook(client, (key, title) =>
      key === 'story'
        ? {
            key,
            title,
            blocks: [
              { type: 'list', items: Array.from({ length: 30 }, (_, i) => `Point ${String(i + 1)}`) },
              ...Array.from({ length: 39 }, (_, i) => ({ type: 'paragraph', text: `Paragraph ${String(i + 1)}.` })),
            ],
          }
        : madeUpSection(key, title),
    );
    await openEditor(page);
    await editSection(page, 'story');
    await expect(
      page.getByRole('main').getByText('A section holds at most 40 blocks. Delete one to add another.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add a block' })).toHaveCount(0);
    await expect(block(page, 1, 'List').getByRole('button', { name: 'Add an item' })).toBeDisabled();
    await expect(
      block(page, 1, 'List').getByText('A block holds at most 30 entries. Delete one to add another.'),
    ).toBeVisible();
    await block(page, 2, 'Paragraph').getByRole('button', { name: 'Delete block 2' }).click();
    await expect(page.getByRole('button', { name: 'Add a block' })).toBeVisible();
  });

  test('S543-09 when the brand AI is busy the making stops calmly, and Try again goes on from that section', async ({
    page,
  }) => {
    const { id, client } = await analysedPerson(page, 'busy', `${MARKERS.busy} Be known for clear product writing`);
    await page.goto('/book');
    await create(page);
    await expect(alertOf(page)).toContainText('busy just now. Try again in a minute');
    await expect(progressOf(page)).toHaveText('0 of 20 sections made.');
    await expect(sectionLine(page, 'Cover')).toContainText('Didn’t come out');
    const book = await bookOf(id);
    expect((await jobsOf(book?.id ?? '')).find((job) => job.section_key === 'cover')).toMatchObject({
      status: 'failed',
      error: 'rate_limited',
    });
    const { error } = await client.rpc('brand_start', {
      goal: 'Be known for clear product writing',
      role: 'Technical writer',
      career_stage: 'Mid-career',
      consent_version: BRAND_CONSENT_VERSION,
    });
    expect(error).toBeNull();
    await alertOf(page).getByRole('button', { name: 'Try again' }).click();
    await bookReady(page);
    expect((await jobsOf(book?.id ?? '')).find((job) => job.section_key === 'cover')?.attempts).toBe(2);
  });

  test('S543-10 when the day’s requests run out mid-book, it says come back tomorrow and goes on the next day', async ({
    page,
  }) => {
    const { id } = await analysedPerson(page, 'budget');
    await useAiCalls(id, 5);
    await page.goto('/book');
    await expect(page.getByRole('main').getByText(/you have 5 left today\. The rest is made tomorrow/)).toBeVisible();
    await create(page);
    await expect(alertOf(page)).toContainText('Come back tomorrow');
    await expect(progressOf(page)).toHaveText('5 of 20 sections made.');
    const book = await bookOf(id);
    const jobs = await jobsOf(book?.id ?? '');
    expect(jobs.filter((job) => job.status === 'done')).toHaveLength(5);
    expect(jobs.find((job) => job.section_key === 'personality')).toMatchObject({
      status: 'failed',
      error: 'budget_exhausted',
    });
    await freeAiCalls(id);
    await page.reload();
    await bookReady(page);
    expect(await bookCallsOf(id)).toHaveLength(20);
  });

  test('S543-11 an answer from the brand AI that isn’t right keeps nothing for that section, and says try again', async ({
    page,
  }) => {
    const { id } = await analysedPerson(page, 'invalid-json', `${MARKERS.invalidJson} Be known for clear writing`);
    await page.goto('/book');
    await create(page);
    await expect(alertOf(page)).toContainText('didn’t come out right this time. Try again.');
    await expect(alertOf(page)).not.toContainText(/json|model/i);
    const book = await bookOf(id);
    expect((await jobsOf(book?.id ?? '')).find((job) => job.section_key === 'cover')).toMatchObject({
      status: 'failed',
      error: 'invalid_output',
    });
    expect(await versionsOf(book?.id ?? '')).toHaveLength(0);
    expect(await bookCallsOf(id)).toEqual(['book.cover', 'book.cover']);
  });

  test('S543-12 a signed-out visitor is sent to sign in, and comes back to the brand book', async ({ browser }) => {
    const context = await browser.newContext();
    const visitor = await context.newPage();
    for (const [path, next] of [
      ['/book', '%2Fbook'],
      ['/book/edit', '%2Fbook%2Fedit'],
      ['/book/versions', '%2Fbook%2Fversions'],
      ['/book/print', '%2Fbook%2Fprint'],
    ] as const) {
      await visitor.goto(path);
      await expect(visitor, path).toHaveURL(new RegExp(`/login\\?next=${next}$`));
    }
    await context.close();
  });

  test('S543-13 with the brand book switched off, every book page answers 404', async ({ page, context }) => {
    const { versionId } = await bookPerson(page, 'switched-off');
    await page.goto('/book');
    await context.addCookies([{ name: 'xomoni-e2e-brand-book', value: 'off', url: new URL(page.url()).origin }]);
    for (const path of ['/book', '/book/edit', '/book/versions', `/book/versions/${versionId}`, '/book/print']) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(notFoundText(page), path).toBeVisible();
    }
  });

  test('S543-14 another person’s version shows the not-found page, never their book', async ({ page, browser }) => {
    const { client, bookId } = await bookPerson(page, 'owner');
    const sections = SECTIONS.map(([key, title]) =>
      key === 'story'
        ? { ...madeUpSection(key, title), blocks: [{ type: 'paragraph', text: 'The owner’s private story.' }] }
        : madeUpSection(key, title),
    );
    const theirs = await editedVersion(client, bookId, sections);
    const other = await browser.newContext();
    const stranger = await other.newPage();
    await bookPerson(stranger, 'stranger');
    await stranger.goto(`/book/versions/${theirs}`);
    await expect(notFoundText(stranger)).toBeVisible();
    await stranger.goto('/book');
    await expect(stranger.getByRole('heading', { level: 1, name: 'My brand book' })).toBeVisible();
    await expect(stranger.getByText('The owner’s private story.')).toHaveCount(0);
    await other.close();
  });

  test('S543-15 before the analyses, the brand book shows its outline, and its other pages send a person to their step', async ({
    page,
  }) => {
    await testedPerson(page, 'book-not-yet');
    await page.goto('/book');
    await expect(page).toHaveURL(/\/book$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Your brand book' })).toBeVisible();
    const steps = page.getByRole('region', { name: 'The steps that fill your book' });
    await expect(steps.getByRole('link')).toHaveCount(1);
    await expect(steps.getByRole('link')).toHaveAttribute('href', '/interview');
    await expect(page.getByRole('navigation', { name: 'Contents' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Create my brand book' })).toHaveCount(0);
    for (const path of ['/book/edit', '/book/versions', '/book/print']) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/interview$/);
    }
  });

  test('S543-16 with the analyses done and no book yet, the page offers to create it, and the book’s other pages lead there', async ({
    page,
  }) => {
    await analysedPerson(page, 'no-book');
    await page.goto('/book');
    await expect(page.getByRole('button', { name: 'Create my brand book' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Contents' })).toHaveCount(0);
    for (const path of ['/book/edit', '/book/versions', '/book/print']) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/book$/);
    }
  });

  test('S543-17 leaving the editor with changes not saved asks first; staying keeps them, leaving saves nothing', async ({
    page,
  }) => {
    const { id, bookId } = await bookPerson(page, 'unsaved');
    await openEditor(page);
    await page.getByRole('textbox', { name: 'Book title' }).fill('Not saved yet');
    await page.getByRole('button', { name: 'Cancel' }).click();
    const dialog = page.getByRole('dialog', { name: 'Leave without saving?' });
    await expect(dialog).toContainText('If you leave now, they are lost');
    await dialog.getByRole('button', { name: 'Stay and keep editing' }).click();
    await expect(page.getByRole('textbox', { name: 'Book title' })).toHaveValue('Not saved yet');
    const asked = new Promise<string>((resolve) => {
      page.once('dialog', (beforeUnload) => {
        resolve(beforeUnload.type());
        void beforeUnload.dismiss();
      });
    });
    await page.close({ runBeforeUnload: true });
    expect(await asked).toBe('beforeunload');
    expect(page.isClosed()).toBe(false);
    await page.getByRole('banner').getByRole('link', { name: 'Xomoni' }).click();
    await dialog.getByRole('button', { name: 'Leave without saving' }).click();
    await expect(page).not.toHaveURL(/\/book\/edit$/);
    expect(await versionsOf(bookId)).toHaveLength(1);
    expect((await bookOf(id))?.title).toBe('My brand book');
  });

  test('S543-18 Cancel on Restore this version changes nothing', async ({ page }) => {
    const { client, bookId, versionId } = await bookPerson(page, 'cancel-restore');
    const edited = await editedVersion(
      client,
      bookId,
      SECTIONS.map(([key, title]) => madeUpSection(key, `${title} again`)),
    );
    await page.goto(`/book/versions/${edited}`);
    await expect(page.getByRole('main').getByText('This is the version shown now')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Restore this version' })).toHaveCount(0);
    await page.goto(`/book/versions/${versionId}`);
    await (await hydrated(page.getByRole('button', { name: 'Restore this version' }))).click();
    await page.getByRole('dialog', { name: 'Restore this version?' }).getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/book/versions/${versionId}$`));
    expect((await versionsOf(bookId)).map((version) => version.source)).toEqual(['generated', 'edited']);
    await page.goto('/book');
    await expect(page.getByRole('heading', { level: 2, name: '14. Voice and tone again' })).toBeVisible();
  });

  test('S543-19 the book reads with a keyboard, with no serious accessibility violation', async ({ page }) => {
    await bookPerson(page, 'a11y-read');
    await page.goto('/book');
    await expect(page.getByRole('navigation', { name: 'Contents' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('navigation', { name: 'Contents' }).getByRole('link', { name: 'Voice and tone' }).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#section-voice$/);
    await expect(page.getByRole('heading', { level: 2, name: '14. Voice and tone' })).toBeInViewport();
    await page.goto('/book/versions');
    await expectNoSeriousA11yViolations(page);
  });

  test('S543-20 the editor works from the keyboard, every field named, with no serious accessibility violation', async ({
    page,
  }) => {
    const { bookId } = await bookPerson(page, 'a11y-edit');
    await openEditor(page);
    await expectNoSeriousA11yViolations(page);
    await editSection(page, 'story');
    await block(page, 1, 'Heading').getByRole('button', { name: 'Move block 1 down' }).focus();
    await page.keyboard.press('Enter');
    await expect(block(page, 1, 'Paragraph')).toBeVisible();
    await block(page, 2, 'Heading').getByRole('textbox', { name: 'Heading' }).focus();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('Where it started');
    await page.getByRole('button', { name: 'Save changes' }).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/book$/);
    const story = (await versionsOf(bookId))[1]?.sections.find((section) => section.key === 'story');
    expect(story?.blocks[1]).toEqual({ type: 'heading', text: 'Where it started' });
  });

  test.describe('on a 390 px phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('S543-21 on a phone, the book, its editor and its print view fit the screen', async ({ page }) => {
      await bookPerson(page, 'phone');
      const fits = async () => {
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, page.url()).toBeLessThanOrEqual(0);
      };
      await page.goto('/book');
      await expect(page.getByRole('navigation', { name: 'Contents' })).toBeVisible();
      await fits();
      await page.getByRole('navigation', { name: 'Contents' }).getByRole('link', { name: 'Bios and headline' }).tap();
      await expect(page).toHaveURL(/#section-bios$/);
      await openEditor(page);
      await fits();
      await page.goto('/book/print');
      await expect(page.getByRole('button', { name: 'Download PDF' })).toBeVisible();
      await fits();
    });
  });

  test('S543-22 reloading while the book is being made goes on where it stopped, making no section twice', async ({
    page,
  }) => {
    const { id } = await analysedPerson(page, 'resume');
    await page.goto('/book');
    await create(page);
    await expect(progressOf(page)).toHaveText(/^([3-9]|1\d) of 20 sections made\.$/);
    await page.reload();
    await bookReady(page);
    expect(await bookCallsOf(id)).toEqual(SECTIONS.map(([key]) => `book.${key}`));
    const book = await bookOf(id);
    expect((await jobsOf(book?.id ?? '')).map((job) => job.attempts)).toEqual(SECTIONS.map(() => 1));
  });
});
