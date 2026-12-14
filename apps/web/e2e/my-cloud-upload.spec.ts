import { createHash } from 'node:crypto';
import { mkdir, rm, truncate, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { Locator, Page, Request, TestInfo } from '@playwright/test';
import type { FakeFileMessage, FakeMessage } from '../src/modules/my-cloud/infrastructure/fake-control';
import { expectNoSeriousA11yViolations } from './support/a11y';
import {
  type FakeControl,
  type FakeWindow,
  PASSPHRASE,
  connect,
  fakeTelegram,
  folderFiles,
  intro,
  overflow,
  person,
  png,
  rowOf,
  steer,
  tabTo,
  unlock,
  unlockStep,
} from './support/my-cloud';
import { expect, test } from './support/test';

// My Cloud: upload from the computer (#701, docs/scenarios/701-my-cloud-upload.md, ADR-0069 §8), against the local
// stack with the in-memory Telegram (XOMONI_E2E_FAKE_TELEGRAM=1). Files are chosen through the page's own *Upload
// files* and the browser's file chooser (paths on this disk, read by the browser as the person's files, or files made
// in memory), or dropped on the list as an in-page drop (a `DataTransfer` carried by dragenter, dragover and drop). A
// synthetic drop can't carry a real folder, so the test makes the page's `webkitGetAsEntry` report one of the dropped
// items as a folder. Files over Telegram's limit are sparse files on this disk: they take no space, and the browser
// reads only their size. What Telegram received is the fake's `uploaded`, read back byte for byte; its uploads can
// wait, fail or break off, and count themselves (`uploads`). No test reaches Telegram.

// ——— Files made here ———

/** 3 MB, Telegram's six parts of 512 KB. */
const THREE_MB = 3 * 1024 * 1024;

/** A PDF of exactly `size` bytes: a PDF's header, then bytes that change from one to the next, then its end. */
function pdfOf(size: number): Buffer {
  const head = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%');
  const tail = Buffer.from('\n%%EOF\n');
  const body = Buffer.alloc(size - head.length - tail.length);
  for (let at = 0; at < body.length; at++) body[at] = 0x20 + (at % 90);
  return Buffer.concat([head, body, tail]);
}

/** The 3 MB PDF the tests upload. */
const BRAND_BOOK = pdfOf(THREE_MB);

/** A text file's bytes, in UTF-8. */
const text = (words: string) => Buffer.from(words, 'utf8');

/** A file made in memory, as the file chooser takes it. */
const inMemory = (name: string, mimeType: string, buffer: Buffer) => ({ name, mimeType, buffer });

/** Writes `content` as `name` in this test's own folder, and gives its path: a file on the person's computer. */
async function onDisk(testInfo: TestInfo, name: string, content: Buffer): Promise<string> {
  const path = testInfo.outputPath(name);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
  return path;
}

/** A sparse file of `size` bytes in this test's own folder: it takes no space, and only its size is ever read. */
async function sparse(testInfo: TestInfo, name: string, size: number): Promise<string> {
  const path = await onDisk(testInfo, name, Buffer.alloc(0));
  await truncate(path, size);
  return path;
}

/** The SHA-256 of `bytes`, to compare a whole file without printing it. */
const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

/** The bytes the fake Telegram keeps for `message`. */
const bytesOf = (message: FakeFileMessage | undefined) => Buffer.from(message?.contentBase64 ?? '', 'base64');

let made = 0;

/** A file already in the fake's Saved Messages; each one made is older than the one before. */
function saved(name: string, mime: string, content: Buffer): FakeMessage {
  made += 1;
  return {
    kind: 'file',
    media: 'document',
    name,
    size: content.length,
    mime,
    date: new Date(Date.UTC(2026, 11, 14, 9) - made * 60_000).toISOString(),
    contentBase64: content.toString('base64'),
  };
}

const PLAN = saved('Plan.pdf', 'application/pdf', pdfOf(2_000));

// ——— The fake Telegram ———

/** What the fake Telegram received in this page, newest first. */
const received = (page: Page) =>
  page.evaluate((): FakeFileMessage[] => (window as FakeWindow).__xomoniFakeTelegram?.uploaded ?? []);

/** The names of what the fake Telegram received in this page, newest first. */
const receivedNames = async (page: Page) => (await received(page)).map((message) => message.name);

/** How many uploads the fake Telegram has started in this page: none for a file refused before a byte was sent. */
const uploadsStarted = (page: Page) => page.evaluate(() => (window as FakeWindow).__xomoniFakeTelegram?.uploads ?? 0);

/**
 * Milliseconds the fake Telegram waits before each 512 KB part while a test looks at a file on its way: a 3 MB file
 * then takes 12 seconds and a small one 2, time enough for the test's steps on a slow machine. The fake reads it again
 * before each part, so `fullSpeed` ends the wait once the test has seen what it needs.
 */
const SLOW_PARTS = 2_000;

/** Lets the uploads go on at full speed: the part being waited for still waits out its time, the parts after it don't. */
const fullSpeed = (page: Page) => steer(page, { uploadDelayMs: 0 });

// ——— The page ———

/** *Upload files*. */
const uploadFiles = (page: Page) => page.getByRole('button', { name: 'Upload files', exact: true });
/** The files section, which takes files dropped on it. */
const filesRegion = (page: Page) => page.getByRole('region', { name: 'Your files', exact: true });
/** The list of files in Saved Messages. */
const filesList = (page: Page) => page.getByRole('list', { name: 'Your files', exact: true });
/** The files on their way. */
const uploadsList = (page: Page) => page.getByRole('list', { name: 'Uploads', exact: true });
/** The row of the file on its way named `name`. */
const uploadRow = (page: Page, name: string) =>
  uploadsList(page)
    .getByRole('listitem')
    .filter({ has: page.getByText(name, { exact: true }) });
/** The progress of the file named `name` while it is sent. */
const progressOf = (page: Page, name: string) =>
  page.getByRole('progressbar', { name: `Sending ${name}`, exact: true });
/** The live log that says each upload's result. */
const uploadLog = (page: Page) => page.getByRole('log');
/** The page's live region. */
const announced = (page: Page) => page.getByTestId('my-cloud-status');
/** The row of the listed file named `name`. */
const listedRow = (page: Page, name: string) =>
  filesList(page)
    .getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: `Open ${name}`, exact: true }) });

/** What the log says once `name` is in Saved Messages. */
const sentLine = (name: string) => `${name}: Sent to your Saved Messages.`;

/** What the page asks before a link to another page of the site is followed while a file is on its way. */
const LEAVE = 'Leave My Cloud? The files still on their way to your Saved Messages won’t be sent.';

/** The names of the files listed, top first. */
const listedNames = (page: Page) =>
  filesList(page)
    .getByRole('listitem')
    .evaluateAll((rows) => rows.map((row) => row.querySelector('[dir="auto"]')?.textContent ?? ''));

/** Chooses `files` with *Upload files* and the browser's file chooser: paths on this disk, or files made in memory. */
async function choose(page: Page, files: string[] | ReturnType<typeof inMemory>[]): Promise<void> {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), uploadFiles(page).click()]);
  expect(chooser.isMultiple()).toBe(true);
  await chooser.setFiles(files);
}

/** What a test drops: files made in the page, folders (as the page is told they are), and text or a link. */
interface Dropped {
  files?: { name: string; type: string; base64: string }[];
  folders?: string[];
  text?: string;
  link?: string;
}

/** `name` of `type`, holding `content`, to drop. */
const droppedFile = (name: string, type: string, content: Buffer) => ({
  name,
  type,
  base64: content.toString('base64'),
});

/**
 * Drops `what` on `target` as a browser does: dragenter, dragover, then drop, each carrying the same in-page
 * `DataTransfer`. Says whether the page stopped the browser's own handling of the dragover and of the drop, which is
 * what keeps a real drop from opening the file, or following the link, in place of the page.
 */
async function drop(target: Locator, what: Dropped): Promise<{ dragover: boolean; drop: boolean }> {
  return target.evaluate((element, { files = [], folders = [], text: words, link }) => {
    if (folders.length > 0) {
      // A synthetic drop can't carry a real folder: the items named as folders say they are one, as a folder does.
      const own = DataTransferItem.prototype.webkitGetAsEntry;
      DataTransferItem.prototype.webkitGetAsEntry = function webkitGetAsEntry(this: DataTransferItem) {
        const file = this.kind === 'file' ? this.getAsFile() : null;
        if (file && folders.includes(file.name))
          return { isDirectory: true, isFile: false, name: file.name } as unknown as FileSystemEntry;
        return own.call(this);
      };
    }
    const data = new DataTransfer();
    for (const name of folders) data.items.add(new File([], name));
    for (const file of files)
      data.items.add(
        new File([Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0))], file.name, { type: file.type }),
      );
    if (words !== undefined) data.setData('text/plain', words);
    if (link !== undefined) data.setData('text/uri-list', link);
    const fire = (type: string) => {
      const event = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data });
      element.dispatchEvent(event);
      return event.defaultPrevented;
    };
    fire('dragenter');
    return { dragover: fire('dragover'), drop: fire('drop') };
  }, what);
}

/** A signed-in person on My Cloud with `control`, connected, the list read; their id and email. */
async function connectedWith(page: Page, label: string, control: FakeControl) {
  const account = await person(page, label, control);
  await connect(page);
  await expect(page.getByText('Reading your files from Telegram…')).toHaveCount(0);
  return account;
}

/**
 * A name with a hidden right-to-left override (U+202E) and a zero-width space (U+200B) between `photo` and `gpj.exe`,
 * both written as escapes, never as the characters themselves: it reads as `photoexe.jpg`, and is sent as
 * `photogpj.exe`.
 */
const MIRRORED = 'photo\u202E\u200Bgpj.exe';

/** The folder the fake picker hands over: `Documents` in the browser's private file system. */
const DOCUMENTS = { folder: 'Documents' } as const;

test.describe('My Cloud: upload from the computer (#701)', { tag: ['@task-701'] }, () => {
  test('S701-01 Upload files sends a 3 MB PDF with its progress, byte for byte, to the top of the list', async ({
    page,
  }, testInfo) => {
    await connectedWith(page, 'upload-first-pdf', { savedMessages: [PLAN], uploadDelayMs: SLOW_PARTS });
    await choose(page, [await onDisk(testInfo, 'Brand book.pdf', BRAND_BOOK)]);
    const progress = progressOf(page, 'Brand book.pdf');
    // The progress follows the parts sent: 512 KB of 3.0 MB after the first one, and so on.
    await expect(progress).toHaveAttribute('aria-valuetext', /^\d+(\.\d)? (KB|MB) of 3\.0 MB$/);
    await expect(uploadRow(page, 'Brand book.pdf')).toContainText(/\d+(\.\d)? (KB|MB) of 3\.0 MB/);
    await fullSpeed(page);
    await expect(uploadLog(page)).toContainText(sentLine('Brand book.pdf'));
    const [sent] = await received(page);
    expect(sent).toMatchObject({ kind: 'file', media: 'document', name: 'Brand book.pdf', mime: 'application/pdf' });
    expect(digest(bytesOf(sent))).toBe(digest(BRAND_BOOK));
    expect(await listedNames(page)).toEqual(['Brand book.pdf', 'Plan.pdf']);
    await expect(uploadRow(page, 'Brand book.pdf')).toContainText('Sent to your Saved Messages.');
  });

  test('S701-02 a picture and a text dropped on the list go one after the other, as files, the last sent on top', async ({
    page,
  }) => {
    await connectedWith(page, 'upload-drop', { savedMessages: [PLAN], uploadDelayMs: SLOW_PARTS });
    const picture = png(40, 30);
    const notes = text('Plan for Monday\nسلام، دنیا');
    // While files are dragged over the list, it says it takes them.
    await filesRegion(page).evaluate((region) => {
      const data = new DataTransfer();
      data.items.add(new File(['x'], 'x.txt'));
      region.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: data }));
    });
    await expect(filesRegion(page)).toHaveAttribute('data-dropping', 'true');
    await expect(page.getByText('Drop the files here to upload them to your Saved Messages.')).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event('dragend')));
    await expect(filesRegion(page)).not.toHaveAttribute('data-dropping');

    const stopped = await drop(listedRow(page, 'Plan.pdf'), {
      files: [droppedFile('Photo.png', 'image/png', picture), droppedFile('Notes.txt', 'text/plain', notes)],
    });
    expect(stopped).toEqual({ dragover: true, drop: true });
    await expect(progressOf(page, 'Photo.png')).toBeVisible();
    await expect(uploadRow(page, 'Notes.txt')).toContainText('Waiting…');
    await fullSpeed(page);
    await expect(uploadLog(page)).toContainText(sentLine('Notes.txt'));
    const got = await received(page);
    expect(got.map(({ name, media, mime }) => ({ name, media, mime }))).toEqual([
      { name: 'Notes.txt', media: 'document', mime: 'text/plain' },
      { name: 'Photo.png', media: 'document', mime: 'image/png' },
    ]);
    expect(bytesOf(got[0]).equals(notes)).toBe(true);
    expect(bytesOf(got[1]).equals(picture)).toBe(true);
    expect(await listedNames(page)).toEqual(['Notes.txt', 'Photo.png', 'Plan.pdf']);
  });

  test('S701-03 a picture just uploaded opens: it is saved to memori with the bytes uploaded, and shown', async ({
    page,
  }) => {
    await connectedWith(page, 'upload-open', { savedMessages: [PLAN], memoriPick: DOCUMENTS });
    const picture = png(64, 48);
    await choose(page, [inMemory('Moodboard.png', 'image/png', picture)]);
    await expect(uploadLog(page)).toContainText(sentLine('Moodboard.png'));
    await page.getByRole('button', { name: 'Open Moodboard.png', exact: true }).click();
    const shown = page.getByRole('dialog', { name: 'Moodboard.png', exact: true });
    await expect(shown.getByRole('img', { name: 'Moodboard.png', exact: true })).toBeVisible();
    expect(await folderFiles(page, 'Documents', 'memori')).toEqual({ 'Moodboard.png': picture.toString('base64') });
    expect(bytesOf((await received(page))[0]).equals(picture)).toBe(true);
  });

  test('S701-04 an empty file is refused before anything is sent, and the text chosen with it still goes', async ({
    page,
  }) => {
    await connectedWith(page, 'upload-empty-file', { savedMessages: [PLAN] });
    await choose(page, [
      inMemory('Empty.txt', 'text/plain', Buffer.alloc(0)),
      inMemory('Notes.txt', 'text/plain', text('the notes')),
    ]);
    await expect(uploadRow(page, 'Empty.txt')).toContainText(
      'This file is empty. Telegram keeps no empty file, so it wasn’t sent.',
    );
    await expect(uploadLog(page)).toContainText(sentLine('Notes.txt'));
    expect(await receivedNames(page)).toEqual(['Notes.txt']);
    expect(await uploadsStarted(page)).toBe(1);
  });

  test('S701-05 without Premium, a 2.1 GB file is refused at once: Telegram takes up to 2 GB, or 4 GB with Premium', async ({
    page,
  }, testInfo) => {
    await connectedWith(page, 'upload-free-limit', { savedMessages: [PLAN] });
    await choose(page, [await sparse(testInfo, 'Film.mov', 2_100_000_000)]);
    await expect(uploadRow(page, 'Film.mov')).toContainText(
      'This file is too large. Telegram takes files of up to 2 GB, or 4 GB with Telegram Premium, so it wasn’t sent.',
    );
    await expect(progressOf(page, 'Film.mov')).toHaveCount(0);
    expect(await uploadsStarted(page)).toBe(0);
    expect(await listedNames(page)).toEqual(['Plan.pdf']);
  });

  test('S701-06 with Premium, a 4.3 GB file is refused at once: Telegram takes up to 4 GB', async ({
    page,
  }, testInfo) => {
    await connectedWith(page, 'upload-premium-limit', { savedMessages: [PLAN], premium: true });
    await choose(page, [await sparse(testInfo, 'Archive.zip', 4_300_000_000)]);
    await expect(uploadRow(page, 'Archive.zip')).toContainText(
      'This file is too large. Telegram takes files of up to 4 GB, so it wasn’t sent.',
    );
    expect(await uploadsStarted(page)).toBe(0);
    expect(await listedNames(page)).toEqual(['Plan.pdf']);
  });

  test('S701-07 a folder dropped with a file is refused, the page says to choose its files, and the file still goes', async ({
    page,
  }) => {
    await connectedWith(page, 'upload-folder', { savedMessages: [PLAN] });
    const notes = text('the notes beside the folder');
    await drop(filesList(page), { folders: ['Photos'], files: [droppedFile('Notes.txt', 'text/plain', notes)] });
    await expect(uploadRow(page, 'Photos')).toContainText(
      'This is a folder. Choose the files inside it to upload them.',
    );
    await expect(uploadLog(page)).toContainText(sentLine('Notes.txt'));
    expect(await receivedNames(page)).toEqual(['Notes.txt']);
    expect(await uploadsStarted(page)).toBe(1);
    expect(await listedNames(page)).toEqual(['Notes.txt', 'Plan.pdf']);
  });

  test('S701-08 Telegram gone halfway: the upload broke off, nothing is in Saved Messages, and Try again sends it whole', async ({
    page,
  }, testInfo) => {
    await connectedWith(page, 'upload-broke-off', { savedMessages: [PLAN], uploadBreaksAfterBytes: THREE_MB / 2 });
    await choose(page, [await onDisk(testInfo, 'Brand book.pdf', BRAND_BOOK)]);
    const row = uploadRow(page, 'Brand book.pdf');
    await expect(row).toContainText(
      'The upload broke off. Check your internet connection and try again. Nothing was sent.',
    );
    expect(await received(page)).toEqual([]);
    expect(await listedNames(page)).toEqual(['Plan.pdf']);
    // The fake breaks one upload only: trying again, Telegram can be reached.
    await row.getByRole('button', { name: 'Try again Brand book.pdf', exact: true }).click();
    await expect(uploadLog(page)).toContainText(sentLine('Brand book.pdf'));
    const got = await received(page);
    expect(got).toHaveLength(1);
    expect(digest(bytesOf(got[0]))).toBe(digest(BRAND_BOOK));
    expect(await listedNames(page)).toEqual(['Brand book.pdf', 'Plan.pdf']);
  });

  test('S701-09 Telegram asks to wait over a minute: the page says how long, nothing is sent, and it goes after the wait', async ({
    page,
  }) => {
    // Playwright's clock, so the test needn't wait the minutes Telegram asked for.
    await page.clock.install();
    await connectedWith(page, 'upload-flood', { savedMessages: [PLAN], uploadFails: { flood: 90 } });
    await choose(page, [inMemory('Notes.txt', 'text/plain', text('the notes'))]);
    const row = uploadRow(page, 'Notes.txt');
    await expect(row).toContainText(
      'Telegram asks to wait 2 minutes before My Cloud sends this file. Nothing was sent; try again after that.',
    );
    const again = row.getByRole('button', { name: 'Try again Notes.txt', exact: true });
    await expect(again).toHaveAttribute('aria-disabled', 'true');
    expect(await received(page)).toEqual([]);
    await page.clock.fastForward('01:31');
    await expect(again).not.toHaveAttribute('aria-disabled');
    await again.click();
    await expect(uploadLog(page)).toContainText(sentLine('Notes.txt'));
    expect(await receivedNames(page)).toEqual(['Notes.txt']);
  });

  test('S701-10 the session ended from Telegram while a file is sent: the connection ended, as when listing, nothing sent', async ({
    page,
  }, testInfo) => {
    const { id } = await connectedWith(page, 'upload-ended', { savedMessages: [PLAN], uploadDelayMs: SLOW_PARTS });
    await choose(page, [await onDisk(testInfo, 'Brand book.pdf', BRAND_BOOK)]);
    await expect(progressOf(page, 'Brand book.pdf')).toBeVisible();
    await steer(page, { sessionsEnded: true });
    await expect(intro(page)).toBeVisible();
    await expect(page.getByRole('main')).toContainText(
      'Your Telegram connection ended, so Xomoni deleted its locked copy.',
    );
    await expect(page.getByRole('button', { name: 'Connect Telegram', exact: true })).toBeVisible();
    await expect(uploadFiles(page)).toHaveCount(0);
    expect(await received(page)).toEqual([]);
    await expect.poll(() => rowOf(id)).toBeNull();
  });

  test('S701-11 a file deleted from the computer before its turn: the browser couldn’t read it, and the next one goes', async ({
    page,
  }, testInfo) => {
    await connectedWith(page, 'upload-deleted', { savedMessages: [PLAN], uploadDelayMs: SLOW_PARTS });
    const draft = await onDisk(testInfo, 'Draft.txt', text('a draft deleted before it is sent'));
    await choose(page, [
      await onDisk(testInfo, 'Brand book.pdf', BRAND_BOOK),
      draft,
      await onDisk(testInfo, 'Final.txt', text('the final text')),
    ]);
    await expect(progressOf(page, 'Brand book.pdf')).toBeVisible();
    await expect(uploadRow(page, 'Draft.txt')).toContainText('Waiting…');
    await rm(draft);
    await fullSpeed(page);
    await expect(uploadRow(page, 'Draft.txt')).toContainText(
      'The browser couldn’t read this file from your computer, so it wasn’t sent.',
    );
    await expect(uploadLog(page)).toContainText(sentLine('Final.txt'));
    expect(await receivedNames(page)).toEqual(['Final.txt', 'Brand book.pdf']);
    expect(await listedNames(page)).toEqual(['Final.txt', 'Brand book.pdf', 'Plan.pdf']);
  });

  test('S701-12 no request to xomoni.com carries an uploaded file’s name or bytes', async ({ page, baseURL }) => {
    const secret = text('violet heron 42: the launch is on Friday');
    const hidden = text('amber falcon 7: the price goes up in March');
    const sent: string[] = [];
    const site = new URL(baseURL ?? 'http://localhost:3000').origin;
    const record = (request: Request) => {
      if (new URL(request.url()).origin !== site) return;
      const body = request.postDataBuffer();
      sent.push(
        [request.method(), request.url(), JSON.stringify(request.headers()), body ? body.toString('latin1') : ''].join(
          '\n',
        ),
      );
    };
    page.on('request', record);
    await connectedWith(page, 'upload-private', { savedMessages: [PLAN] });
    await choose(page, [inMemory('Secret launch plan.txt', 'text/plain', secret)]);
    await expect(uploadLog(page)).toContainText(sentLine('Secret launch plan.txt'));
    await drop(filesList(page), { files: [droppedFile('Hidden agenda.txt', 'text/plain', hidden)] });
    await expect(uploadLog(page)).toContainText(sentLine('Hidden agenda.txt'));
    page.off('request', record);
    expect(sent.length).toBeGreaterThan(0);
    const everything = sent.join('\n');
    for (const marker of [
      'Secret launch plan',
      'Secret%20launch',
      'Hidden agenda',
      'Hidden%20agenda',
      'violet heron',
      'amber falcon',
      secret.toString('base64'),
      hidden.toString('base64'),
    ])
      expect(everything, marker).not.toContain(marker);
  });

  test('S701-13 a name with a hidden right-to-left override is sent as photogpj.exe, and shown so', async ({
    page,
  }) => {
    await connectedWith(page, 'upload-mirrored', { savedMessages: [PLAN] });
    await choose(page, [inMemory(MIRRORED, 'application/octet-stream', text('MZ not really a program'))]);
    await expect(uploadLog(page)).toContainText(sentLine('photogpj.exe'));
    await expect(uploadRow(page, 'photogpj.exe')).toBeVisible();
    expect(await receivedNames(page)).toEqual(['photogpj.exe']);
    expect(await listedNames(page)).toEqual(['photogpj.exe', 'Plan.pdf']);
  });

  test('S701-14 a file named as My Cloud’s index is sent as xomoni-my-cloud (2).json, and listed', async ({ page }) => {
    await connectedWith(page, 'upload-index-name', { savedMessages: [PLAN] });
    await choose(page, [inMemory('xomoni-my-cloud.json', 'application/json', text('{"folders":[]}'))]);
    await expect(uploadLog(page)).toContainText(sentLine('xomoni-my-cloud (2).json'));
    expect(await receivedNames(page)).toEqual(['xomoni-my-cloud (2).json']);
    expect(await listedNames(page)).toEqual(['xomoni-my-cloud (2).json', 'Plan.pdf']);
  });

  test('S701-15 locked: a file dropped on the page sends nothing, the browser stays, and no upload control shows', async ({
    page,
  }) => {
    await connectedWith(page, 'upload-locked', { savedMessages: [PLAN] });
    await page.getByRole('button', { name: 'Lock', exact: true }).click();
    await expect(unlockStep(page)).toBeVisible();
    const url = page.url();
    for (const target of [unlockStep(page), page.getByRole('heading', { level: 1, name: 'My Cloud' })]) {
      const stopped = await drop(target, { files: [droppedFile('Notes.txt', 'text/plain', text('the notes'))] });
      expect(stopped).toEqual({ dragover: true, drop: true });
    }
    expect(page.url()).toBe(url);
    await expect(unlockStep(page)).toBeVisible();
    await expect(uploadFiles(page)).toHaveCount(0);
    await expect(page.locator('input[type="file"]')).toHaveCount(0);
    expect(await uploadsStarted(page)).toBe(0);
  });

  test('S701-16 with no file in Saved Messages, the page offers Upload files and dropping, and the upload is the one file', async ({
    page,
  }) => {
    await connectedWith(page, 'upload-to-empty', { savedMessages: [] });
    const region = filesRegion(page);
    await expect(region.getByText('No files in your Saved Messages yet', { exact: true })).toBeVisible();
    await expect(
      region.getByText(
        'Choose Upload files, or drop files here, to send them from this computer to your Saved Messages.',
        { exact: true },
      ),
    ).toBeVisible();
    await expect(region.getByRole('button', { name: 'Upload files', exact: true })).toBeVisible();
    await choose(page, [inMemory('First.txt', 'text/plain', text('the first file'))]);
    await expect(uploadLog(page)).toContainText(sentLine('First.txt'));
    expect(await listedNames(page)).toEqual(['First.txt']);
    await expect(region.getByText('No files in your Saved Messages yet', { exact: true })).toHaveCount(0);
  });

  test('S701-17 text or a link dropped on the list sends nothing, changes nothing, and the browser stays', async ({
    page,
  }) => {
    await connectedWith(page, 'upload-text-drop', { savedMessages: [PLAN] });
    const target = listedRow(page, 'Plan.pdf');
    expect(await drop(target, { text: 'a line from another page' })).toEqual({ dragover: true, drop: true });
    expect(await drop(target, { link: 'https://example.com/a-page' })).toEqual({ dragover: true, drop: true });
    await expect(uploadsList(page)).toHaveCount(0);
    await expect(uploadLog(page)).toBeEmpty();
    expect(await uploadsStarted(page)).toBe(0);
    expect(await listedNames(page)).toEqual(['Plan.pdf']);
    expect(new URL(page.url()).pathname).toBe('/brand/cloud');
  });

  test('S701-18 Cancel on the file being sent: nothing of it reaches Saved Messages, and the waiting one goes next', async ({
    page,
  }, testInfo) => {
    await connectedWith(page, 'upload-cancel', { savedMessages: [PLAN], uploadDelayMs: SLOW_PARTS });
    await choose(page, [
      await onDisk(testInfo, 'Brand book.pdf', BRAND_BOOK),
      await onDisk(testInfo, 'Notes.txt', text('the notes')),
    ]);
    await expect(progressOf(page, 'Brand book.pdf')).toBeVisible();
    await expect(uploadRow(page, 'Notes.txt')).toContainText('Waiting…');
    await page.getByRole('button', { name: 'Cancel Brand book.pdf', exact: true }).click();
    await expect(uploadRow(page, 'Brand book.pdf')).toContainText('Cancelled. Nothing was sent.');
    await expect(uploadLog(page)).toContainText(sentLine('Notes.txt'));
    expect(await receivedNames(page)).toEqual(['Notes.txt']);
    expect(await listedNames(page)).toEqual(['Notes.txt', 'Plan.pdf']);
  });

  test('S701-19 the file picker closed without a file: nothing is sent and nothing changes', async ({ page }) => {
    await connectedWith(page, 'upload-picker-closed', { savedMessages: [PLAN] });
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), uploadFiles(page).click()]);
    await chooser.setFiles([]);
    await expect(uploadsList(page)).toHaveCount(0);
    await expect(uploadLog(page)).toBeEmpty();
    expect(await uploadsStarted(page)).toBe(0);
    expect(await listedNames(page)).toEqual(['Plan.pdf']);
  });

  test('S701-20 leaving, reloading or following a link while a file is sent asks first, and staying lets it finish', async ({
    page,
  }, testInfo) => {
    await connectedWith(page, 'upload-leave', { savedMessages: [PLAN], uploadDelayMs: SLOW_PARTS });
    await choose(page, [await onDisk(testInfo, 'Brand book.pdf', BRAND_BOOK)]);
    await expect(progressOf(page, 'Brand book.pdf')).toBeVisible();
    // The browser asks only on a page the person has used: a click on it.
    await page.getByRole('heading', { level: 1, name: 'My Cloud' }).click();
    // Each question, with the page's own words where it has some, each answered Cancel: stay.
    const asked: string[] = [];
    page.on('dialog', (dialog) => {
      asked.push(dialog.type() === 'beforeunload' ? 'beforeunload' : `${dialog.type()}: ${dialog.message()}`);
      void dialog.dismiss();
    });
    await page.close({ runBeforeUnload: true });
    await expect.poll(() => asked).toEqual(['beforeunload']);
    await page.evaluate(() => {
      window.setTimeout(() => location.reload(), 0);
    });
    await expect.poll(() => asked).toEqual(['beforeunload', 'beforeunload']);
    // A link to another page of the site, which Next.js follows without unloading the page, asks too.
    await page
      .getByRole('navigation', { name: 'Dashboard', exact: true })
      .getByRole('link', { name: 'Roadmap', exact: true })
      .click();
    const all = ['beforeunload', 'beforeunload', `confirm: ${LEAVE}`];
    await expect.poll(() => asked).toEqual(all);
    expect(new URL(page.url()).pathname).toBe('/brand/cloud');
    await expect(progressOf(page, 'Brand book.pdf')).toBeVisible();
    expect(page.isClosed()).toBe(false);
    await fullSpeed(page);
    await expect(uploadLog(page)).toContainText(sentLine('Brand book.pdf'));
    expect(digest(bytesOf((await received(page))[0]))).toBe(digest(BRAND_BOOK));
    // Nothing on its way now: the page closes without asking.
    await page.close({ runBeforeUnload: true });
    await expect.poll(() => page.isClosed()).toBe(true);
    expect(asked).toEqual(all);
  });

  test('S701-21 by keyboard: Tab reaches each control, the progress and each result are announced, and axe passes', async ({
    page,
  }) => {
    await connectedWith(page, 'upload-keyboard', { savedMessages: [PLAN], uploadDelayMs: SLOW_PARTS });
    await tabTo(page, uploadFiles(page));
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Enter')]);
    await chooser.setFiles([
      inMemory('Brand book.pdf', 'application/pdf', BRAND_BOOK),
      inMemory('Notes.txt', 'text/plain', text('the notes')),
    ]);
    // The progress is announced as it moves, in steps of ten.
    await expect(announced(page)).toHaveText(/^Sending Brand book\.pdf: [1-9]0%$/);
    await expectNoSeriousA11yViolations(page);
    const cancelNotes = page.getByRole('button', { name: 'Cancel Notes.txt', exact: true });
    await tabTo(page, cancelNotes);
    await page.keyboard.press('Enter');
    await expect(uploadRow(page, 'Notes.txt')).toContainText('Cancelled. Nothing was sent.');
    await expect(uploadLog(page)).toContainText('Notes.txt: Cancelled. Nothing was sent.');
    // The focus stays on the page: on the row whose Cancel went with it.
    await expect(uploadRow(page, 'Notes.txt')).toBeFocused();
    await fullSpeed(page);
    await expect(uploadLog(page)).toContainText(sentLine('Brand book.pdf'));
    const clear = page.getByRole('button', { name: 'Clear finished', exact: true });
    await tabTo(page, clear);
    await page.keyboard.press('Enter');
    await expect(uploadsList(page)).toHaveCount(0);
    await expect(uploadFiles(page)).toBeFocused();
    await expectNoSeriousA11yViolations(page);
    expect(await receivedNames(page)).toEqual(['Brand book.pdf']);
  });

  test('S701-22 on a 360 px phone, Upload files, each progress and Cancel fit the screen', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 760 });
    await connectedWith(page, 'upload-phone', { savedMessages: [PLAN], uploadDelayMs: SLOW_PARTS });
    const first = 'The brand book for the spring launch, final version.pdf';
    const second = 'Notes from the founders’ meeting about the new site.txt';
    await choose(page, [
      inMemory(first, 'application/pdf', BRAND_BOOK),
      inMemory(second, 'text/plain', text('the notes')),
    ]);
    await expect(progressOf(page, first)).toBeVisible();
    for (const part of [
      uploadFiles(page),
      progressOf(page, first),
      page.getByRole('button', { name: `Cancel ${first}`, exact: true }),
      page.getByRole('button', { name: `Cancel ${second}`, exact: true }),
      uploadRow(page, first),
      uploadRow(page, second),
    ]) {
      const box = await part.boundingBox();
      expect(box && box.x >= 0 && box.x + box.width <= 360, 'inside the screen').toBe(true);
    }
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await expectNoSeriousA11yViolations(page);
  });

  test('S701-23 a browser with no folder of its own uploads the same way', async ({ page }) => {
    await connectedWith(page, 'upload-no-folder', { savedMessages: [PLAN], memoriUnsupported: true });
    await expect(
      page.getByText('This browser downloads files instead of keeping a memori folder.', { exact: false }),
    ).toBeVisible();
    const picture = png(30, 20);
    await choose(page, [inMemory('Logo.png', 'image/png', picture)]);
    await expect(uploadLog(page)).toContainText(sentLine('Logo.png'));
    expect(bytesOf((await received(page))[0]).equals(picture)).toBe(true);
    expect(await listedNames(page)).toEqual(['Logo.png', 'Plan.pdf']);
  });

  test('S701-24 after a reload and unlocking again, the uploaded file is still at the top, under its name', async ({
    page,
  }) => {
    const control: FakeControl = { savedMessages: [PLAN] };
    await connectedWith(page, 'upload-reload', control);
    await choose(page, [inMemory('Moodboard.png', 'image/png', png(32, 32))]);
    await expect(uploadLog(page)).toContainText(sentLine('Moodboard.png'));
    // Telegram's servers keep what was sent: the reloaded page's fake starts from it.
    await fakeTelegram(page, { ...control, savedMessages: [...(await received(page)), PLAN] });
    await page.reload();
    await unlock(page, PASSPHRASE);
    await expect.poll(() => listedNames(page)).toEqual(['Moodboard.png', 'Plan.pdf']);
    await expect(uploadsList(page)).toHaveCount(0);
  });
});
