import type { Locator, Page, Request } from '@playwright/test';
import { fallbackName, formatSize } from '../src/modules/my-cloud/domain/files';
import type { FakeMessage } from '../src/modules/my-cloud/infrastructure/fake-telegram';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { existingAccount } from './support/brand';
import { PASSWORD, signInToDashboard } from './support/flows';
import {
  type FakeControl,
  PASSPHRASE,
  alert,
  connect,
  connected,
  fakeTelegram,
  intro,
  keptInBrowser,
  openCloud,
  overflow,
  person,
  rowOf,
  steer,
  tabTo,
  unlock,
  unlockStep,
} from './support/my-cloud';
import { expect, test } from './support/test';

// My Cloud: the files in Saved Messages, with icons by kind (#699, docs/scenarios/699-my-cloud-files.md, ADR-0069 §2),
// against the local stack with the in-memory Telegram (XOMONI_E2E_FAKE_TELEGRAM=1). Each test fills the fake's Saved
// Messages through `window.__xomoniFakeTelegram` (`savedMessages`, or `fileCount` for many files) and makes its
// reads fail or wait (`listFails`, `listDelayMs`). The browser reads the list from the fake; no test reaches Telegram.

/** A file message in the fake's Saved Messages. */
function fileMessage(
  name: string | undefined,
  mime: string,
  date: string,
  size = 4096,
  media: Extract<FakeMessage, { kind: 'file' }>['media'] = 'document',
): FakeMessage {
  return { kind: 'file', media, ...(name === undefined ? {} : { name }), size, mime, date };
}

/** The list of files. */
const fileList = (page: Page) => page.getByRole('list', { name: 'Your files' });
/** The rows of the list. */
const rows = (page: Page) => fileList(page).getByRole('listitem');
/** The place for the files, below *Connected*. */
const filesRegion = (page: Page) => page.getByRole('region', { name: 'Your files' });
/** *Show more*. */
const showMore = (page: Page) => page.getByRole('button', { name: 'Show more', exact: true });
/** The line at the end of the list. */
const theEnd = (page: Page) => filesRegion(page).getByText('That’s all your files.');
/** The empty state. */
const noFiles = (page: Page) => filesRegion(page).getByText('No files in your Saved Messages yet');

/** Each row's file name, top to bottom. */
async function namesListed(page: Page): Promise<string[]> {
  return rows(page).evaluateAll((items) => items.map((item) => item.querySelector('[dir="auto"]')?.textContent ?? ''));
}

/** A date as the page writes it, in the browser's own locale. */
function shownDate(page: Page, iso: string): Promise<string> {
  return page.evaluate(
    (value) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value)),
    iso,
  );
}

/** The page's window, with the switch for reading on scroll. */
type ScrollWindow = Window & { __xomoniScrollReads?: boolean };

/**
 * Lets a test turn off reading more as the end of the list scrolls into view: the browser's IntersectionObserver
 * reports nothing while `__xomoniScrollReads` is false. Clicking or focusing *Show more* scrolls the end of the list
 * into view too, so a test of the button turns scrolling off, or the two would race for the same page.
 */
async function switchableScrolling(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const scrollWindow = window as ScrollWindow;
    const Native = window.IntersectionObserver;
    scrollWindow.__xomoniScrollReads = true;
    window.IntersectionObserver = class extends Native {
      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        super((entries, observer) => {
          if (scrollWindow.__xomoniScrollReads) callback(entries, observer);
        }, options);
      }
    };
  });
}

/** Turns reading more on scroll on or off in the page as it is. */
async function scrollReads(page: Page, on: boolean): Promise<void> {
  await page.evaluate((value) => {
    (window as ScrollWindow).__xomoniScrollReads = value;
  }, on);
}

/**
 * A signed-in person on My Cloud with `control`, connected; their id and email. Reading more on scroll is on, and
 * can be turned off with `scrollReads`.
 */
async function connectedWith(page: Page, label: string, control: FakeControl) {
  await switchableScrolling(page);
  const account = await person(page, label, control);
  await connect(page);
  return account;
}

/** Expects `row` to read `name`, the icon named `kind`, `size` bytes as people read them, and `iso` as a date. */
async function expectRow(page: Page, row: Locator, name: string, kind: string, size: number, iso: string) {
  await expect(row.getByText(name, { exact: true })).toBeVisible();
  await expect(row.getByRole('img', { name: kind, exact: true })).toBeVisible();
  await expect(row.getByText(formatSize(size), { exact: true })).toBeVisible();
  const time = row.locator('time');
  await expect(time).toHaveAttribute('datetime', iso);
  await expect(time).toHaveText(await shownDate(page, iso));
}

const BRAND_BOOK = fileMessage('Brand book.pdf', 'application/pdf', '2026-12-14T09:05:00.000Z', 2_457_600);
const TEASER = fileMessage('Launch teaser.mp4', 'video/mp4', '2026-12-13T18:30:00.000Z', 18_874_368, 'video');
const PLAN = fileMessage('Content plan.xlsx', 'application/vnd.ms-excel', '2026-12-12T08:00:00.000Z', 51_200);

/** One file of each kind, newest first, as `[message, its name, its kind's name]`. */
const EACH_KIND: [FakeMessage, string, string][] = (
  [
    ['Holiday.jpg', 'image/jpeg', 'Picture'],
    ['Clip.mp4', 'video/mp4', 'Video'],
    ['Song.mp3', 'audio/mpeg', 'Audio'],
    ['Contract.pdf', 'application/pdf', 'PDF'],
    ['Letter.docx', 'application/msword', 'Document'],
    ['Budget.xlsx', 'application/vnd.ms-excel', 'Spreadsheet'],
    ['Pitch.pptx', 'application/vnd.ms-powerpoint', 'Presentation'],
    ['Backup.zip', 'application/zip', 'Archive'],
    ['script.ts', 'text/plain', 'Code'],
    ['Notes.txt', 'text/plain', 'Text'],
    ['Firmware', 'application/octet-stream', 'Other file'],
  ] as const
).map(([name, mime, kind], index) => [
  fileMessage(name, mime, new Date(Date.UTC(2026, 11, 14, 9, 5) - index * 3_600_000).toISOString()),
  name,
  kind,
]);

test.describe('My Cloud: the files in Saved Messages (#699)', { tag: ['@task-699'] }, () => {
  test('S699-01 lists the files newest first, each with its name, kind, size and date', async ({ page }) => {
    await connectedWith(page, 'files-list', { savedMessages: [BRAND_BOOK, TEASER, PLAN] });
    await expect(rows(page)).toHaveCount(3);
    expect(await namesListed(page)).toEqual(['Brand book.pdf', 'Launch teaser.mp4', 'Content plan.xlsx']);
    await expectRow(page, rows(page).nth(0), 'Brand book.pdf', 'PDF', 2_457_600, '2026-12-14T09:05:00.000Z');
    await expectRow(page, rows(page).nth(1), 'Launch teaser.mp4', 'Video', 18_874_368, '2026-12-13T18:30:00.000Z');
    await expectRow(page, rows(page).nth(2), 'Content plan.xlsx', 'Spreadsheet', 51_200, '2026-12-12T08:00:00.000Z');
    await expect(theEnd(page)).toBeVisible();
  });

  test('S699-02 a photo and a voice message without a name read as their kind and time', async ({ page }) => {
    const photo = '2026-12-14T09:05:00.000Z';
    const voice = '2026-12-13T18:30:00.000Z';
    await connectedWith(page, 'files-nameless', {
      savedMessages: [
        fileMessage(undefined, 'image/jpeg', photo, 348_160, 'photo'),
        fileMessage(undefined, 'audio/ogg', voice, 41_000, 'voice'),
      ],
    });
    await expect(rows(page)).toHaveCount(2);
    expect(await namesListed(page)).toEqual(['Photo 2026-12-14 09.05', 'Voice message 2026-12-13 18.30']);
    expect(fallbackName('photo', new Date(photo))).toBe('Photo 2026-12-14 09.05');
    await expect(rows(page).nth(0).getByRole('img', { name: 'Picture', exact: true })).toBeVisible();
    await expect(rows(page).nth(1).getByRole('img', { name: 'Audio', exact: true })).toBeVisible();
  });

  test('S699-03 120 files come 50 at a time, by scrolling or Show more, none twice, and the list says that’s all', async ({
    page,
  }) => {
    await connectedWith(page, 'files-pages', { fileCount: 120 });
    await expect(rows(page)).toHaveCount(50);
    await expect(theEnd(page)).toHaveCount(0);
    // Scrolling to the end of the list reads the next 50.
    await rows(page).last().scrollIntoViewIfNeeded();
    await expect(rows(page)).toHaveCount(100);
    await expect(theEnd(page)).toHaveCount(0);
    // Show more reads the last 20.
    await scrollReads(page, false);
    await showMore(page).click();
    await expect(rows(page)).toHaveCount(120);
    await expect(theEnd(page)).toBeVisible();
    await expect(showMore(page)).toHaveCount(0);
    const names = await namesListed(page);
    expect(new Set(names).size).toBe(120);
    const dates = await rows(page)
      .locator('time')
      .evaluateAll((times) => times.map((t) => t.getAttribute('datetime')));
    expect(dates).toEqual([...dates].sort().reverse());
  });

  test('S699-04 each kind has its own icon, named for screen readers', async ({ page }) => {
    await connectedWith(page, 'files-kinds', { savedMessages: EACH_KIND.map(([message]) => message) });
    await expect(rows(page)).toHaveCount(EACH_KIND.length);
    const drawn: string[] = [];
    for (const [index, [, name, kind]] of EACH_KIND.entries()) {
      const row = rows(page).nth(index);
      await expect(row.getByText(name, { exact: true })).toBeVisible();
      const icon = row.getByRole('img', { name: kind, exact: true });
      await expect(icon).toBeVisible();
      drawn.push(await icon.innerHTML());
    }
    expect(new Set(drawn).size).toBe(EACH_KIND.length);
  });

  test('S699-05 text messages, a sticker, a contact, a location and a poll aren’t listed', async ({ page }) => {
    await connectedWith(page, 'files-only', {
      savedMessages: [
        { kind: 'text' },
        BRAND_BOOK,
        { kind: 'sticker' },
        { kind: 'contact' },
        { kind: 'location' },
        TEASER,
        { kind: 'poll' },
        { kind: 'text' },
      ],
    });
    await expect(rows(page)).toHaveCount(2);
    expect(await namesListed(page)).toEqual(['Brand book.pdf', 'Launch teaser.mp4']);
  });

  test('S699-06 My Cloud’s folder index isn’t among the files', async ({ page }) => {
    await connectedWith(page, 'files-index', {
      savedMessages: [
        BRAND_BOOK,
        fileMessage('xomoni-my-cloud.json', 'application/json', '2026-12-13T08:00:00.000Z', 120),
        PLAN,
      ],
    });
    await expect(rows(page)).toHaveCount(2);
    expect(await namesListed(page)).toEqual(['Brand book.pdf', 'Content plan.xlsx']);
    await expect(page.getByText('xomoni-my-cloud.json')).toHaveCount(0);
  });

  test('S699-07 another person opening My Cloud sees its introduction, never the first person’s files', async ({
    page,
    browser,
  }) => {
    await connectedWith(page, 'files-owner', { savedMessages: [BRAND_BOOK, TEASER] });
    await expect(rows(page)).toHaveCount(2);
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await fakeTelegram(otherPage, { savedMessages: [BRAND_BOOK, TEASER] });
    await existingAccount(otherPage, 'cloud-files-other');
    await openCloud(otherPage);
    await expect(intro(otherPage)).toBeVisible();
    await expect(unlockStep(otherPage)).toHaveCount(0);
    await expect(filesRegion(otherPage)).toHaveCount(0);
    await expect(otherPage.getByText('Brand book.pdf')).toHaveCount(0);
    await other.close();
  });

  test('S699-08 Telegram out of reach: My Cloud says it couldn’t read the files, and Try again lists them', async ({
    page,
  }) => {
    await connectedWith(page, 'files-offline', { savedMessages: [BRAND_BOOK], listFails: 'network' });
    await expect(alert(page)).toHaveText(
      'My Cloud couldn’t read your files from Telegram. Check your internet connection and try again.',
    );
    await expect(rows(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Try again', exact: true }).click();
    await expect(rows(page)).toHaveCount(1);
    await expect(alert(page)).toHaveCount(0);
    expect(await namesListed(page)).toEqual(['Brand book.pdf']);
  });

  test('S699-09 Telegram asks to wait: My Cloud says how long, and offers Try again once that time has passed', async ({
    page,
  }) => {
    await page.clock.install();
    await connectedWith(page, 'files-flood', { savedMessages: [BRAND_BOOK], listFails: { flood: 90 } });
    await expect(alert(page)).toHaveText('Telegram asks to wait 2 minutes before My Cloud reads your files again.');
    const retry = page.getByRole('button', { name: 'Try again', exact: true });
    await expect(retry).toHaveAttribute('aria-disabled', 'true');
    await page.clock.fastForward(60_000);
    await expect(retry).toHaveAttribute('aria-disabled', 'true');
    await page.clock.fastForward(31_000);
    await expect(retry).not.toHaveAttribute('aria-disabled');
    await expect(page.getByText('You can try again now.')).toBeVisible();
    await retry.click();
    await expect(rows(page)).toHaveCount(1);
  });

  test('S699-10 a session ended in Telegram: My Cloud says so, deletes the saved session and offers to connect again', async ({
    page,
  }) => {
    const { id } = await connectedWith(page, 'files-ended', { fileCount: 60 });
    await expect(rows(page)).toHaveCount(50);
    expect(await rowOf(id)).not.toBeNull();
    // The person ends Xomoni's session from Telegram's Devices; My Cloud learns it as it next reads the files.
    await steer(page, { listFails: 'session-ended' });
    await scrollReads(page, false);
    await showMore(page).click();
    await expect(intro(page)).toBeVisible();
    await expect(page.getByRole('main')).toContainText(
      'Your Telegram connection ended, so Xomoni deleted its locked copy.',
    );
    await expect(filesRegion(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Connect Telegram', exact: true })).toBeVisible();
    await expect.poll(() => rowOf(id)).toBeNull();
  });

  test('S699-11 no request to xomoni.com carries a file’s name or size', async ({ page, baseURL }) => {
    const sent: string[] = [];
    const record = (request: Request) => {
      if (new URL(request.url()).origin !== new URL(baseURL ?? 'http://localhost:3000').origin) return;
      sent.push(`${request.method()} ${request.url()}\n${request.postData() ?? ''}`);
    };
    page.on('request', record);
    await connectedWith(page, 'files-private', { fileCount: 60 });
    await expect(rows(page)).toHaveCount(50);
    await scrollReads(page, false);
    await showMore(page).click();
    await expect(rows(page)).toHaveCount(60);
    page.off('request', record);
    const names = await namesListed(page);
    const sizes = await rows(page).evaluateAll((items) =>
      items.map((item) => item.querySelector('time')?.previousElementSibling?.textContent ?? ''),
    );
    expect(sent.length).toBeGreaterThan(0);
    const everything = sent.join('\n');
    for (const name of names) expect(everything, name).not.toContain(name);
    for (const size of sizes) expect(everything, size).not.toContain(size);
  });

  test('S699-12 a name made like markup is plain text, and nothing runs', async ({ page }) => {
    const name = '<img src=x onerror=alert(1)>.pdf';
    const dialogs: string[] = [];
    page.on('dialog', (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    await connectedWith(page, 'files-markup', {
      savedMessages: [fileMessage(name, 'application/pdf', '2026-12-14T09:05:00.000Z')],
    });
    await expect(rows(page).getByText(name, { exact: true })).toBeVisible();
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
    expect(dialogs).toEqual([]);
  });

  test('S699-13 a 250-character name, a Persian name and a name with no extension', async ({ page }) => {
    const long = `${'Quarterly brand strategy review '.repeat(8).slice(0, 246)}.pdf`;
    const persian = 'گزارش سالانه برند.pdf';
    await connectedWith(page, 'files-names', {
      savedMessages: [
        fileMessage(long, 'application/pdf', '2026-12-14T09:05:00.000Z'),
        fileMessage(persian, 'application/pdf', '2026-12-14T08:05:00.000Z'),
        fileMessage('README', 'application/octet-stream', '2026-12-14T07:05:00.000Z'),
      ],
    });
    expect(long).toHaveLength(250);
    const longName = rows(page).nth(0).getByText(long, { exact: true });
    await expect(longName).toHaveAttribute('title', long);
    const cut = await longName.evaluate((element) => element.scrollWidth > element.clientWidth);
    expect(cut, 'the long name is cut on screen').toBe(true);
    const persianName = rows(page).nth(1).getByText(persian, { exact: true });
    await expect(persianName).toBeVisible();
    expect(await persianName.evaluate((element) => getComputedStyle(element).direction)).toBe('rtl');
    await expect(rows(page).nth(2).getByText('README', { exact: true })).toBeVisible();
    await expect(rows(page).nth(2).getByRole('img', { name: 'Other file', exact: true })).toBeVisible();
  });

  test('S699-14 Saved Messages with only text messages: no files yet, no Show more, no sample file', async ({
    page,
  }) => {
    await connectedWith(page, 'files-text-only', { savedMessages: [{ kind: 'text' }, { kind: 'text' }] });
    await expect(noFiles(page)).toBeVisible();
    await expect(showMore(page)).toHaveCount(0);
    await expect(filesRegion(page).getByRole('listitem')).toHaveCount(0);
    await expect(filesRegion(page).locator('time')).toHaveCount(0);
  });

  test('S699-15 empty Saved Messages: the same empty state', async ({ page }) => {
    await connectedWith(page, 'files-empty', { savedMessages: [] });
    await expect(noFiles(page)).toBeVisible();
    await expect(showMore(page)).toHaveCount(0);
    await expect(filesRegion(page).getByRole('listitem')).toHaveCount(0);
  });

  test('S699-16 Lock while the files load stops the reading, and the list is gone', async ({ page }) => {
    await connectedWith(page, 'files-lock', { savedMessages: [BRAND_BOOK], listDelayMs: 2_000 });
    await expect(filesRegion(page).getByText('Reading your files from Telegram…')).toBeVisible();
    await page.getByRole('button', { name: 'Lock', exact: true }).click();
    await expect(unlockStep(page)).toBeVisible();
    // Past the moment the page would have arrived: nothing is listed.
    await page.waitForTimeout(2_500);
    await expect(unlockStep(page)).toBeVisible();
    await expect(filesRegion(page)).toHaveCount(0);
    await expect(page.getByText('Brand book.pdf')).toHaveCount(0);
  });

  test('S699-17 disconnecting takes the list away and shows the introduction', async ({ page }) => {
    await connectedWith(page, 'files-disconnect', { savedMessages: [BRAND_BOOK, TEASER] });
    await expect(rows(page)).toHaveCount(2);
    await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Disconnect My Cloud?' });
    await dialog.getByRole('button', { name: 'Disconnect', exact: true }).click();
    await expect(intro(page)).toBeVisible();
    await expect(filesRegion(page)).toHaveCount(0);
    await expect(page.getByText('Brand book.pdf')).toHaveCount(0);
  });

  test('S699-18 the list is labelled, each file reads in full, Show more is reached by keyboard, and axe is clean', async ({
    page,
  }) => {
    await connectedWith(page, 'files-a11y', { fileCount: 60 });
    await expect(rows(page)).toHaveCount(50);
    await expect(fileList(page)).toBeVisible();
    const first = rows(page).first();
    const snapshot = await first.ariaSnapshot();
    expect(snapshot).toContain('img "PDF"');
    expect(snapshot).toContain('Report 60.pdf');
    expect(snapshot).toMatch(/\d(\.\d)? (B|KB|MB)/);
    expect(snapshot).toContain(await shownDate(page, (await first.locator('time').getAttribute('datetime')) ?? ''));
    await expectNoSeriousA11yViolations(page);
    await scrollReads(page, false);
    await tabTo(page, showMore(page), 120);
    await page.keyboard.press('Enter');
    await expect(rows(page)).toHaveCount(60);
    await expect(theEnd(page)).toBeVisible();
  });

  test('S699-19 on a 360 px phone with long names: nothing scrolls sideways, each row keeps its icon, size and date', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 760 });
    const long = (n: number) => `${'A very long file name that never ends '.repeat(5)}${String(n)}.pdf`;
    await connectedWith(page, 'files-phone', {
      savedMessages: [1, 2, 3].map((n) =>
        fileMessage(long(n), 'application/pdf', `2026-12-1${String(n)}T09:05:00.000Z`, 3_000_000),
      ),
    });
    await expect(rows(page)).toHaveCount(3);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    for (let index = 0; index < 3; index++) {
      const row = rows(page).nth(index);
      for (const part of [
        row.getByRole('img', { name: 'PDF', exact: true }),
        row.getByText('2.8 MB'),
        row.locator('time'),
      ]) {
        await expect(part).toBeVisible();
        const box = await part.boundingBox();
        expect(box && box.x >= 0 && box.x + box.width <= 360, 'inside the screen').toBe(true);
      }
    }
    await expectNoSeriousA11yViolations(page);
  });

  test('S699-20 unlocked in another browser, the same files are listed there', async ({ page, browser }) => {
    const control: FakeControl = { savedMessages: [BRAND_BOOK, TEASER, PLAN] };
    const { email } = await connectedWith(page, 'files-two-browsers', control);
    await expect(rows(page)).toHaveCount(3);
    const here = await namesListed(page);
    // Telegram's servers know the session in any browser; the fake keeps that memory in the page's storage.
    const memory = await page.evaluate(() => localStorage.getItem('xomoni-e2e-fake-telegram'));
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await fakeTelegram(otherPage, control);
    await otherPage.addInitScript((value) => {
      if (value) localStorage.setItem('xomoni-e2e-fake-telegram', value);
    }, memory);
    await signInToDashboard(otherPage, email, PASSWORD);
    await openCloud(otherPage);
    await unlock(otherPage, PASSPHRASE);
    await expect(connected(otherPage)).toBeVisible();
    await expect(rows(otherPage)).toHaveCount(3);
    expect(await namesListed(otherPage)).toEqual(here);
    await other.close();
  });

  test('S699-21 after a reload and unlock, the same files, and no name kept in the browser', async ({
    page,
    context,
  }) => {
    await connectedWith(page, 'files-reload', { fileCount: 12 });
    await expect(rows(page)).toHaveCount(12);
    const before = await namesListed(page);
    await page.reload();
    await unlock(page, PASSPHRASE);
    await expect(rows(page)).toHaveCount(12);
    expect(await namesListed(page)).toEqual(before);
    const kept = await keptInBrowser(page, context);
    for (const name of before) expect(kept, name).not.toContain(name);
  });
});
