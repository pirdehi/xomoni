import { readFile } from 'node:fs/promises';
import { crc32, deflateSync } from 'node:zlib';
import type { Page, Request } from '@playwright/test';
import type { FakeMessage } from '../src/modules/my-cloud/infrastructure/fake-control';
import { expectNoSeriousA11yViolations } from './support/a11y';
import {
  type FakeControl,
  type FakeWindow,
  PASSPHRASE,
  connect,
  fakeTelegram,
  openCloud,
  person,
  steer,
  tabTo,
  unlock,
} from './support/my-cloud';
import { expect, test } from './support/test';

// My Cloud: save to memori and open (#700, docs/scenarios/700-my-cloud-memori.md, ADR-0069 §7), against the local
// stack with the in-memory Telegram (XOMONI_E2E_FAKE_TELEGRAM=1). The fake also stands in for the folder picker, which
// no test can click (`modules/my-cloud/infrastructure/fake-memori-folder.ts`): `memoriPick` hands over a folder of the
// browser's own private file system (OPFS) as the folder the person chose, or closes the picker, and
// `memoriPermission` plays the browser's answers about access after a restart. The rest is the real adapter: the tests
// read back what it wrote there, byte for byte. A browser without a folder of its own is the same fake with the folder
// API turned off (`memoriUnsupported`), its download read from Playwright's `download` event. Each file's bytes are
// made here and handed to the fake (`contentBase64`), whose downloads can wait, fail or break off, and count
// themselves (`downloads`). No test reaches Telegram.

// ——— Files made here, so the tests need none on disk ———

/** A PNG of `width` × `height` grey pixels. */
function png(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bits per sample
  header[9] = 2; // RGB
  const row = Buffer.alloc(1 + width * 3, 0x9a);
  row[0] = 0; // no filter
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** A WAV of `ms` milliseconds of silence: 8 kHz, mono, 8-bit. */
function wav(ms: number): Buffer {
  const samples = Math.round((8000 * ms) / 1000);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + samples, 4);
  header.write('WAVEfmt ', 8, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(8000, 24);
  header.writeUInt32LE(8000, 28);
  header.writeUInt16LE(1, 32);
  header.writeUInt16LE(8, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(samples, 40);
  return Buffer.concat([header, Buffer.alloc(samples, 0x80)]);
}

/** A one-page PDF. */
const PDF_BYTES = Buffer.from(
  [
    '%PDF-1.4',
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] >> endobj',
    'trailer << /Root 1 0 R >>',
    '%%EOF',
  ].join('\n'),
);

let made = 0;

/** A file in the fake's Saved Messages whose bytes are `content`; each one made is older than the one before. */
function file(
  name: string,
  mime: string,
  content: string | Buffer,
  media: Extract<FakeMessage, { kind: 'file' }>['media'] = 'document',
): FakeMessage {
  const bytes = typeof content === 'string' ? Buffer.from(content, 'utf8') : content;
  made += 1;
  return {
    kind: 'file',
    media,
    name,
    size: bytes.length,
    mime,
    date: new Date(Date.UTC(2026, 11, 14, 9) - made * 60_000).toISOString(),
    contentBase64: bytes.toString('base64'),
  };
}

/** `message`'s bytes, as the fake has them. */
function bytesOf(message: FakeMessage): Buffer {
  return Buffer.from(message.kind === 'file' ? (message.contentBase64 ?? '') : '', 'base64');
}

// ——— The page ———

/** A file's *Open*, by the file's name as listed. */
const openOf = (page: Page, name: string) => page.getByRole('button', { name: `Open ${name}`, exact: true });
/** The row of the file named `name`. */
const rowNamed = (page: Page, name: string) =>
  page
    .getByRole('list', { name: 'Your files' })
    .getByRole('listitem')
    .filter({ has: openOf(page, name) });
/** The viewer of the file named `name`. */
const viewer = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true });
/** The page's live region. */
const announced = (page: Page) => page.getByTestId('my-cloud-status');
/** *Change folder*. */
const changeFolder = (page: Page) => page.getByRole('button', { name: 'Change folder', exact: true });
/** The memori line once the folder is ready. */
const readyLine = (page: Page) => page.getByText('Files open from your memori folder.', { exact: true });
/** The memori line before a folder is chosen. */
const noFolderYet = (page: Page) =>
  page.getByText(
    'Files you open are saved to a folder named memori on this computer. On your first Open, you’ll choose where your memori folder is.',
  );

/** Opens `name` and waits for its viewer; returns the viewer. */
async function openAndView(page: Page, name: string) {
  await openOf(page, name).click();
  const shown = viewer(page, name);
  await expect(shown).toBeVisible();
  return shown;
}

/** Closes the viewer of `name`. */
async function closeViewer(page: Page, name: string): Promise<void> {
  await viewer(page, name).getByRole('button', { name: 'Close', exact: true }).click();
  await expect(viewer(page, name)).toHaveCount(0);
}

// ——— The browser's private file system ———

/**
 * The files in the folder at `path` of the browser's private file system, each name with its bytes in base64, or null
 * when there is no such folder. Folders inside are listed as `name/`.
 */
async function folderFiles(page: Page, ...path: string[]): Promise<Record<string, string> | null> {
  return page.evaluate(async (parts) => {
    let folder = await navigator.storage.getDirectory();
    try {
      for (const part of parts) folder = await folder.getDirectoryHandle(part);
    } catch {
      return null;
    }
    const files: Record<string, string> = {};
    for await (const [name, handle] of folder.entries()) {
      if (handle.kind === 'directory') {
        files[`${name}/`] = '';
        continue;
      }
      const bytes = new Uint8Array(await (await handle.getFile()).arrayBuffer());
      let binary = '';
      for (const byte of bytes) binary += String.fromCharCode(byte);
      files[name] = btoa(binary);
    }
    return files;
  }, path);
}

/** Writes `content` as `name` in the folder at `path` of the browser's private file system, making the folders. */
async function writeFile(page: Page, path: string[], name: string, content: Buffer): Promise<void> {
  await page.evaluate(
    async ([parts, fileName, base64]) => {
      let folder = await navigator.storage.getDirectory();
      for (const part of parts) folder = await folder.getDirectoryHandle(part, { create: true });
      const writable = await (await folder.getFileHandle(fileName, { create: true })).createWritable();
      await writable.write(Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)));
      await writable.close();
    },
    [path, name, content.toString('base64')] as const,
  );
}

/** How many downloads the fake Telegram has served in this page. */
const downloadsServed = (page: Page) =>
  page.evaluate(() => (window as FakeWindow).__xomoniFakeTelegram?.downloads ?? 0);

/** The page's window, with the type of each object URL the page made, in order (`recordObjectUrls`). */
type SpiedWindow = Window & { __objectUrlTypes?: string[] };

/**
 * Records the type of every object URL the page makes from its next load on, read with `objectUrlTypes`: a preview's
 * type is the one the name gives (`previewOf`), never the file's own nor Telegram's.
 */
async function recordObjectUrls(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const spied = window as SpiedWindow;
    const make = URL.createObjectURL.bind(URL);
    spied.__objectUrlTypes = [];
    URL.createObjectURL = (object: Blob | MediaSource) => {
      spied.__objectUrlTypes?.push(object instanceof Blob ? object.type : 'media source');
      return make(object);
    };
  });
}

/** The types of the object URLs the page made since it loaded, in order. */
const objectUrlTypes = (page: Page) => page.evaluate(() => (window as SpiedWindow).__objectUrlTypes ?? []);

/** Everything this site keeps in the browser, with the handles in IndexedDB described as `handle:<kind>:<name>`. */
async function storedInBrowser(page: Page) {
  return page.evaluate(async () => {
    const describe = (value: unknown): unknown => {
      if (value instanceof FileSystemHandle) return `handle:${value.kind}:${value.name}`;
      if (Array.isArray(value)) return value.map(describe);
      if (value && typeof value === 'object')
        return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, describe(inner)]));
      return value;
    };
    const dump = (storage: Storage) =>
      Object.fromEntries(Object.keys(storage).map((key) => [key, storage.getItem(key)]));
    const databases: Record<string, Record<string, unknown[]>> = {};
    for (const info of await indexedDB.databases()) {
      const name = info.name;
      if (!name) continue;
      databases[name] = await new Promise((resolve, reject) => {
        const opening = indexedDB.open(name);
        opening.onerror = () => reject(new Error(`can’t open ${name}`));
        opening.onsuccess = () => {
          const db = opening.result;
          const stores = [...db.objectStoreNames];
          const out: Record<string, unknown[]> = {};
          if (stores.length === 0) {
            db.close();
            resolve(out);
            return;
          }
          const tx = db.transaction(stores, 'readonly');
          for (const store of stores) {
            const all = tx.objectStore(store).getAll();
            all.onsuccess = () => {
              out[store] = all.result.map(describe);
            };
          }
          tx.oncomplete = () => {
            db.close();
            resolve(out);
          };
        };
      });
    }
    return { local: dump(localStorage), session: dump(sessionStorage), databases };
  });
}

// ——— The tests ———

/** A signed-in person on My Cloud with `control`, connected; their id and email. */
async function connectedWith(page: Page, label: string, control: FakeControl) {
  const account = await person(page, label, control);
  await connect(page);
  return account;
}

/**
 * A name with a right-to-left override (U+202E, written as an escape, never as the character itself) between `photo`
 * and `gpj.exe`: it reads as `photoexe.jpg`, and is saved as `photogpj.exe`.
 */
const MIRRORED = 'photo\u202Egpj.exe';

/** The folder the fake picker hands over: `Documents` in the browser's private file system. */
const DOCUMENTS = { folder: 'Documents' } as const;

const PLAN = file('Plan.pdf', 'application/pdf', PDF_BYTES);
const ZIP = file('Backup.zip', 'application/zip', Buffer.from('PK\u0003\u0004 a zip of the brand book'));

/** The base64 of `message`'s bytes. */
const base64Of = (message: FakeMessage) => bytesOf(message).toString('base64');

test.describe('My Cloud: save to memori and open (#700)', { tag: ['@task-700'] }, () => {
  test('S700-01 the first Open asks for a folder, makes memori in it, saves the PDF byte for byte and shows it', async ({
    page,
  }) => {
    await recordObjectUrls(page);
    await connectedWith(page, 'memori-first', { savedMessages: [PLAN], memoriPick: DOCUMENTS });
    await expect(noFolderYet(page)).toBeVisible();
    const shown = await openAndView(page, 'Plan.pdf');
    await expect(shown.getByTitle('Plan.pdf (PDF)')).toHaveAttribute('src', /^blob:/);
    expect(await objectUrlTypes(page)).toEqual(['application/pdf']);
    await expect(shown.getByText('Saved to memori/Plan.pdf', { exact: true })).toBeVisible();
    expect(await folderFiles(page, 'Documents', 'memori')).toEqual({ 'Plan.pdf': base64Of(PLAN) });
    await closeViewer(page, 'Plan.pdf');
    await expect(readyLine(page)).toBeVisible();
  });

  test('S700-02 a file already in memori opens from that copy, with nothing downloaded', async ({ page }) => {
    await connectedWith(page, 'memori-copy', { savedMessages: [PLAN], memoriPick: DOCUMENTS });
    await openAndView(page, 'Plan.pdf');
    await closeViewer(page, 'Plan.pdf');
    expect(await downloadsServed(page)).toBe(1);
    const again = await openAndView(page, 'Plan.pdf');
    await expect(again.getByText('Opened from memori/Plan.pdf', { exact: true })).toBeVisible();
    expect(await downloadsServed(page)).toBe(1);
    expect(await folderFiles(page, 'Documents', 'memori')).toEqual({ 'Plan.pdf': base64Of(PLAN) });
  });

  test('S700-03 a picture, a video, a sound and a text each show as their kind', async ({ page }) => {
    // Telegram's type for each says a page: the preview's type comes from the name alone.
    const picture = file('Holiday.png', 'text/html', png(64, 48));
    // Not a video Chromium can play: the test proves the player and its type, not playback.
    const clip = file('Clip.webm', 'text/html', Buffer.from('not much of a video'), 'video');
    const song = file('Song.wav', 'text/html', wav(300), 'audio');
    const notes = file('Notes.txt', 'text/html', 'Plan for Monday\nسلام، دنیا');
    await recordObjectUrls(page);
    await connectedWith(page, 'memori-kinds', { savedMessages: [picture, clip, song, notes], memoriPick: DOCUMENTS });

    let shown = await openAndView(page, 'Holiday.png');
    const image = shown.getByRole('img', { name: 'Holiday.png', exact: true });
    await expect(image).toHaveAttribute('src', /^blob:/);
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(64);
    await closeViewer(page, 'Holiday.png');

    shown = await openAndView(page, 'Clip.webm');
    await expect(shown.locator('video[controls]')).toHaveAttribute('src', /^blob:/);
    await closeViewer(page, 'Clip.webm');

    shown = await openAndView(page, 'Song.wav');
    await expect(shown.locator('audio[controls]')).toBeVisible();
    await expect(shown.locator('audio')).toHaveAttribute('src', /^blob:/);
    await closeViewer(page, 'Song.wav');

    shown = await openAndView(page, 'Notes.txt');
    await expect(shown.locator('pre')).toHaveText('Plan for Monday\nسلام، دنیا');
    await expect(shown.locator('pre')).toHaveAttribute('dir', 'auto');
    await closeViewer(page, 'Notes.txt');

    // The text was read as text: no object URL for it.
    expect(await objectUrlTypes(page)).toEqual(['image/png', 'video/webm', 'audio/wav']);
    const saved = await folderFiles(page, 'Documents', 'memori');
    expect(saved).toEqual({
      'Holiday.png': base64Of(picture),
      'Clip.webm': base64Of(clip),
      'Song.wav': base64Of(song),
      'Notes.txt': base64Of(notes),
    });
  });

  test('S700-04 a ZIP is saved to memori, and the row says where to open it', async ({ page }) => {
    await connectedWith(page, 'memori-zip', { savedMessages: [ZIP], memoriPick: DOCUMENTS });
    await openOf(page, 'Backup.zip').click();
    await expect(rowNamed(page, 'Backup.zip').getByRole('status')).toHaveText(
      'Saved to memori/Backup.zip. Open it from that folder on your computer.',
    );
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await folderFiles(page, 'Documents', 'memori')).toEqual({ 'Backup.zip': base64Of(ZIP) });
  });

  test('S700-05 a folder itself named memori is used as it is', async ({ page }) => {
    await connectedWith(page, 'memori-itself', { savedMessages: [ZIP], memoriPick: 'opfs-memori' });
    await openOf(page, 'Backup.zip').click();
    await expect(rowNamed(page, 'Backup.zip').getByRole('status')).toContainText('Saved to memori/Backup.zip.');
    expect(await folderFiles(page, 'memori')).toEqual({ 'Backup.zip': base64Of(ZIP) });
  });

  test('S700-06 names no system allows are saved under safe names, and listed as Telegram has them', async ({
    page,
  }) => {
    const odd = file('a/b:c?.txt', 'text/plain', 'odd');
    const device = file('CON.txt', 'text/plain', 'device');
    const mirrored = file(MIRRORED, 'application/octet-stream', 'MZ not really a program');
    await connectedWith(page, 'memori-names', { savedMessages: [odd, device, mirrored], memoriPick: DOCUMENTS });
    for (const name of ['a/b:c?.txt', 'CON.txt', MIRRORED]) await expect(openOf(page, name)).toBeVisible();

    let shown = await openAndView(page, 'a/b:c?.txt');
    await expect(shown.getByText('Saved to memori/a_b_c_.txt', { exact: true })).toBeVisible();
    await closeViewer(page, 'a/b:c?.txt');
    shown = await openAndView(page, 'CON.txt');
    await expect(shown.getByText('Saved to memori/_CON.txt', { exact: true })).toBeVisible();
    await closeViewer(page, 'CON.txt');
    await openOf(page, MIRRORED).click();
    await expect(rowNamed(page, MIRRORED).getByRole('status')).toHaveText(
      'Saved to memori/photogpj.exe. Open it from that folder on your computer.',
    );
    expect(await folderFiles(page, 'Documents', 'memori')).toEqual({
      'a_b_c_.txt': base64Of(odd),
      '_CON.txt': base64Of(device),
      'photogpj.exe': base64Of(mirrored),
    });
  });

  test('S700-07 another report.pdf already in memori stays as it was, and this one is saved as report (2).pdf', async ({
    page,
  }) => {
    const report = file('report.pdf', 'application/pdf', PDF_BYTES);
    const older = Buffer.from('%PDF-1.4 an older report, of another size');
    await connectedWith(page, 'memori-taken', { savedMessages: [report], memoriPick: DOCUMENTS });
    await writeFile(page, ['Documents', 'memori'], 'report.pdf', older);
    const shown = await openAndView(page, 'report.pdf');
    await expect(shown.getByText('Saved to memori/report (2).pdf', { exact: true })).toBeVisible();
    expect(await folderFiles(page, 'Documents', 'memori')).toEqual({
      'report.pdf': older.toString('base64'),
      'report (2).pdf': base64Of(report),
    });
  });

  test('S700-08 in a browser without a folder, a file over 512 MB is refused before anything downloads', async ({
    page,
  }) => {
    const huge: FakeMessage = {
      kind: 'file',
      media: 'video',
      name: 'Launch film.mp4',
      size: 600 * 1024 * 1024,
      mime: 'video/mp4',
      date: '2026-12-14T08:00:00.000Z',
    };
    const downloads: string[] = [];
    page.on('download', (download) => downloads.push(download.suggestedFilename()));
    await connectedWith(page, 'memori-too-large', { savedMessages: [huge], memoriUnsupported: true });
    await expect(
      page.getByText(
        'This browser downloads files instead of keeping a memori folder. For a memori folder, use Chrome or Edge on a computer.',
      ),
    ).toBeVisible();
    await openOf(page, 'Launch film.mp4').click();
    await expect(rowNamed(page, 'Launch film.mp4').getByRole('alert')).toHaveText(
      'This file is larger than 512 MB, too large to save in this browser. To open it, use Chrome or Edge on a computer.',
    );
    expect(await downloadsServed(page)).toBe(0);
    expect(downloads).toEqual([]);
  });

  test('S700-09 the download breaking off leaves nothing in memori, and Try again saves the file whole', async ({
    page,
  }) => {
    const big = file('Brand film.zip', 'application/zip', Buffer.alloc(300_000, 7));
    await connectedWith(page, 'memori-broke-off', {
      savedMessages: [big],
      memoriPick: DOCUMENTS,
      downloadBreaksAfterBytes: 100_000,
    });
    await openOf(page, 'Brand film.zip').click();
    const row = rowNamed(page, 'Brand film.zip');
    await expect(row.getByRole('alert')).toHaveText(
      'The download broke off. Check your internet connection and try again.',
    );
    expect(await folderFiles(page, 'Documents', 'memori')).toEqual({});
    // The fake breaks one download only: trying again, Telegram can be reached.
    await row.getByRole('button', { name: 'Try again', exact: true }).click();
    await expect(row.getByRole('status')).toContainText('Saved to memori/Brand film.zip.');
    expect(await folderFiles(page, 'Documents', 'memori')).toEqual({ 'Brand film.zip': base64Of(big) });
  });

  test('S700-10 Telegram asking to wait: the page says how long, and nothing is left in memori', async ({ page }) => {
    await connectedWith(page, 'memori-flood', {
      savedMessages: [ZIP],
      memoriPick: DOCUMENTS,
      downloadFails: { flood: 120 },
    });
    await openOf(page, 'Backup.zip').click();
    await expect(rowNamed(page, 'Backup.zip').getByRole('alert')).toHaveText(
      'Telegram asks to wait 2 minutes before My Cloud downloads this file.',
    );
    expect(await folderFiles(page, 'Documents', 'memori')).toEqual({});
  });

  test('S700-11 a file deleted from Saved Messages since it was listed: the page says so', async ({ page }) => {
    await connectedWith(page, 'memori-gone', { savedMessages: [ZIP], memoriPick: DOCUMENTS });
    await expect(openOf(page, 'Backup.zip')).toBeVisible();
    // Deleted in Telegram after the list was read: its only message, id 1.
    await steer(page, { deletedIds: [1] });
    await openOf(page, 'Backup.zip').click();
    await expect(rowNamed(page, 'Backup.zip').getByRole('alert')).toHaveText(
      'This file is no longer in your Saved Messages.',
    );
    expect(await folderFiles(page, 'Documents', 'memori')).toEqual({});
  });

  test('S700-12 access to the folder refused: the page says it can’t save, offers to choose again, and saves nothing', async ({
    page,
  }) => {
    const control: FakeControl = { savedMessages: [PLAN, ZIP], memoriPick: DOCUMENTS };
    await connectedWith(page, 'memori-refused', control);
    await openAndView(page, 'Plan.pdf');
    await closeViewer(page, 'Plan.pdf');
    await fakeTelegram(page, { ...control, memoriPermission: 'denied' });
    await page.reload();
    await unlock(page, PASSPHRASE);
    await expect(page.getByText('This browser needs your permission again to use your memori folder.')).toBeVisible();
    await openOf(page, 'Backup.zip').click();
    const row = rowNamed(page, 'Backup.zip');
    await expect(row.getByRole('alert')).toHaveText(
      'My Cloud can’t save files without access to your memori folder. Choose the folder again to open files.',
    );
    await expect(row.getByRole('button', { name: 'Choose folder', exact: true })).toBeVisible();
    expect(await folderFiles(page, 'Documents', 'memori')).toEqual({ 'Plan.pdf': base64Of(PLAN) });
    expect(await downloadsServed(page)).toBe(0);
  });

  test('S700-13 no request to xomoni.com carries a file’s name or bytes', async ({ page, baseURL }) => {
    const secret = file('Secret plan.txt', 'text/plain', 'violet heron 42: the launch is on Friday');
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
    await connectedWith(page, 'memori-private', { savedMessages: [secret, PLAN, ZIP], memoriPick: DOCUMENTS });
    await openAndView(page, 'Secret plan.txt');
    await closeViewer(page, 'Secret plan.txt');
    await openAndView(page, 'Plan.pdf');
    await closeViewer(page, 'Plan.pdf');
    await openOf(page, 'Backup.zip').click();
    await expect(rowNamed(page, 'Backup.zip').getByRole('status')).toContainText('Saved to memori/Backup.zip.');
    await openAndView(page, 'Plan.pdf');
    page.off('request', record);
    expect(sent.length).toBeGreaterThan(0);
    const everything = sent.join('\n');
    for (const name of ['Secret plan', 'Plan.pdf', 'Backup.zip', 'violet heron', 'brand book', '%PDF'])
      expect(everything, name).not.toContain(name);
  });

  test('S700-14 an HTML file shows as its text and an SVG as a picture, and no script in either runs', async ({
    page,
  }) => {
    const html = file(
      'page.html',
      'text/html',
      '<!doctype html><script>window.__pwned = "html script"</script><img src="x" onerror="window.__pwned = \'html img\'"><b>bold</b>',
    );
    const svg = file(
      'drawing.svg',
      'image/svg+xml',
      '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30" onload="window.top.__pwned = \'svg onload\'"><script>window.top.__pwned = "svg script"</script><rect width="40" height="30" fill="teal"/></svg>',
    );
    const dialogs: string[] = [];
    page.on('dialog', (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    await recordObjectUrls(page);
    await connectedWith(page, 'memori-scripts', { savedMessages: [html, svg], memoriPick: DOCUMENTS });
    let shown = await openAndView(page, 'page.html');
    await expect(shown.locator('pre')).toHaveText(bytesOf(html).toString('utf8'));
    await expect(shown.locator('b, img, iframe, object, embed')).toHaveCount(0);
    await closeViewer(page, 'page.html');
    shown = await openAndView(page, 'drawing.svg');
    const image = shown.getByRole('img', { name: 'drawing.svg', exact: true });
    await expect(image).toHaveAttribute('src', /^blob:/);
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(40);
    await expect(shown.locator('iframe, object, embed, svg')).toHaveCount(0);
    await closeViewer(page, 'drawing.svg');
    expect(await page.evaluate(() => (window as Window & { __pwned?: unknown }).__pwned)).toBeUndefined();
    expect(dialogs).toEqual([]);
    // The HTML was read as text, and the SVG only ever made into an image.
    expect(await objectUrlTypes(page)).toEqual(['image/svg+xml']);
  });

  test('S700-15 the browser keeps the folder’s handle and nothing else of My Cloud', async ({ page, context }) => {
    const notes = file('Notes.txt', 'text/plain', 'violet heron 42');
    await connectedWith(page, 'memori-storage', { savedMessages: [notes, ZIP], memoriPick: DOCUMENTS });
    await openAndView(page, 'Notes.txt');
    await closeViewer(page, 'Notes.txt');
    await openOf(page, 'Backup.zip').click();
    await expect(rowNamed(page, 'Backup.zip').getByRole('status')).toContainText('Saved to memori/Backup.zip.');
    const stored = await storedInBrowser(page);
    expect(stored.databases).toEqual({ 'xomoni-my-cloud': { memori: ['handle:directory:memori'] } });
    const cookies = (await context.cookies()).map((cookie) => `${cookie.name}=${cookie.value}`);
    const everything = JSON.stringify({ ...stored, cookies });
    for (const kept of ['Notes', 'Backup', 'violet heron', 'brand book', 'fake-session', PASSPHRASE])
      expect(everything, kept).not.toContain(kept);
  });

  test('S700-16 before a folder is chosen, the page says where files go and that the first Open asks', async ({
    page,
  }) => {
    await connectedWith(page, 'memori-none', { savedMessages: [PLAN], memoriPick: DOCUMENTS });
    await expect(noFolderYet(page)).toBeVisible();
    await expect(changeFolder(page)).toHaveCount(0);
    await expect(page.getByText('Files open from your memori folder')).toHaveCount(0);
    expect(await folderFiles(page, 'Documents')).toBeNull();
  });

  test('S700-17 an empty file is saved empty, and the page says it is empty', async ({ page }) => {
    const empty = file('Empty.txt', 'text/plain', '');
    await connectedWith(page, 'memori-empty', { savedMessages: [empty], memoriPick: DOCUMENTS });
    await openOf(page, 'Empty.txt').click();
    await expect(rowNamed(page, 'Empty.txt').getByRole('status')).toHaveText(
      'This file is empty. It was saved to memori/Empty.txt.',
    );
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await folderFiles(page, 'Documents', 'memori')).toEqual({ 'Empty.txt': '' });
  });

  test('S700-18 Cancel stops the download, leaves nothing in memori, and the row is as it was', async ({ page }) => {
    const big = file('Brand film.zip', 'application/zip', Buffer.alloc(2_000_000, 3));
    await connectedWith(page, 'memori-cancel', {
      savedMessages: [big],
      memoriPick: DOCUMENTS,
      downloadDelayMs: 300,
    });
    await openOf(page, 'Brand film.zip').click();
    const row = rowNamed(page, 'Brand film.zip');
    await expect(row.getByRole('progressbar', { name: 'Saving Brand film.zip' })).toBeVisible();
    await row.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(row.getByRole('progressbar')).toHaveCount(0);
    await expect(openOf(page, 'Brand film.zip')).toBeEnabled();
    await expect(row.getByRole('alert')).toHaveCount(0);
    await expect(row.getByRole('status')).toHaveCount(0);
    await expect.poll(() => folderFiles(page, 'Documents', 'memori')).toEqual({});
  });

  test('S700-19 the picker closed: nothing is saved, and the page says a folder is needed', async ({ page }) => {
    await connectedWith(page, 'memori-closed', { savedMessages: [ZIP], memoriPick: 'cancel' });
    await openOf(page, 'Backup.zip').click();
    await expect(rowNamed(page, 'Backup.zip').getByRole('alert')).toHaveText(
      'A folder is needed to open files. Choose Open again to pick where your memori folder is.',
    );
    expect(await downloadsServed(page)).toBe(0);
    expect(await folderFiles(page)).toEqual({});
    await expect(noFolderYet(page)).toBeVisible();
  });

  test('S700-20 by keyboard: the progress is announced, the preview takes the focus and Escape gives it back', async ({
    page,
  }) => {
    const notes = file('Notes.txt', 'text/plain', 'A line of the plan.\n'.repeat(30_000));
    await connectedWith(page, 'memori-keyboard', {
      savedMessages: [notes],
      memoriPick: DOCUMENTS,
      downloadDelayMs: 150,
    });
    const open = openOf(page, 'Notes.txt');
    await tabTo(page, open);
    await page.keyboard.press('Enter');
    await expect(announced(page)).toHaveText(/^Saving Notes\.txt: \d+%$/);
    const shown = viewer(page, 'Notes.txt');
    await expect(shown).toBeVisible();
    await expect.poll(() => shown.evaluate((dialog) => dialog.contains(document.activeElement))).toBe(true);
    await expect(announced(page)).toHaveText('Opened Notes.txt.');
    await expectNoSeriousA11yViolations(page);
    await page.keyboard.press('Escape');
    await expect(shown).toHaveCount(0);
    await expect(open).toBeFocused();
    await expectNoSeriousA11yViolations(page);
  });

  test('S700-21 on a 360 px phone, a picture and a PDF fit the screen', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 760 });
    const picture = file('Wide view.png', 'image/png', png(1600, 900));
    await connectedWith(page, 'memori-phone', { savedMessages: [picture, PLAN], memoriPick: DOCUMENTS });
    for (const [name, media] of [
      ['Wide view.png', 'img'],
      ['Plan.pdf', 'iframe'],
    ] as const) {
      const shown = await openAndView(page, name);
      const element = shown.locator(media);
      await expect(element).toBeVisible();
      for (const part of [shown, element]) {
        const box = await part.boundingBox();
        expect(box && box.x >= 0 && box.x + box.width <= 360, `${name}: inside the screen`).toBe(true);
        expect(box && box.y >= 0 && box.y + box.height <= 760, `${name}: inside the screen`).toBe(true);
      }
      await expectNoSeriousA11yViolations(page);
      await closeViewer(page, name);
    }
  });

  test('S700-22 a browser without a folder downloads the picture under its safe name, and still shows it', async ({
    page,
  }) => {
    const picture = file('Beach: day 1.png', 'image/png', png(80, 60));
    await recordObjectUrls(page);
    await connectedWith(page, 'memori-download', { savedMessages: [picture], memoriUnsupported: true });
    const [download] = await Promise.all([page.waitForEvent('download'), openOf(page, 'Beach: day 1.png').click()]);
    expect(download.suggestedFilename()).toBe('Beach_ day 1.png');
    expect((await readFile(await download.path())).toString('base64')).toBe(base64Of(picture));
    const shown = viewer(page, 'Beach: day 1.png');
    await expect(shown.getByRole('img', { name: 'Beach: day 1.png', exact: true })).toBeVisible();
    await expect(shown.getByText('Downloaded as Beach_ day 1.png', { exact: true })).toBeVisible();
    // The download has no type, so it never opens as a page; the preview is a PNG.
    expect(await objectUrlTypes(page)).toEqual(['', 'image/png']);
    expect(await folderFiles(page, 'Documents')).toBeNull();
  });

  test('S700-23 back after closing the browser: unlocked and allowed again, the file opens from the saved copy', async ({
    page,
    context,
  }) => {
    const control: FakeControl = { savedMessages: [PLAN], memoriPick: DOCUMENTS };
    await connectedWith(page, 'memori-back', control);
    await openAndView(page, 'Plan.pdf');
    await closeViewer(page, 'Plan.pdf');
    await page.close();
    const again = await context.newPage();
    await fakeTelegram(again, { ...control, memoriPermission: 'prompt' });
    await openCloud(again);
    await unlock(again, PASSPHRASE);
    await expect(again.getByText('This browser needs your permission again to use your memori folder.')).toBeVisible();
    await again.getByRole('button', { name: 'Allow access to your memori folder', exact: true }).click();
    await expect(readyLine(again)).toBeVisible();
    const shown = await openAndView(again, 'Plan.pdf');
    await expect(shown.getByText('Opened from memori/Plan.pdf', { exact: true })).toBeVisible();
    expect(await downloadsServed(again)).toBe(0);
  });

  test('S700-24 Change folder: the next file goes to the new folder’s memori, and the first is left as it was', async ({
    page,
  }) => {
    await connectedWith(page, 'memori-change', { savedMessages: [PLAN, ZIP], memoriPick: DOCUMENTS });
    await openAndView(page, 'Plan.pdf');
    await closeViewer(page, 'Plan.pdf');
    await steer(page, { memoriPick: { folder: 'Pictures' } });
    await changeFolder(page).click();
    await expect.poll(() => folderFiles(page, 'Pictures', 'memori')).toEqual({});
    await openOf(page, 'Backup.zip').click();
    await expect(rowNamed(page, 'Backup.zip').getByRole('status')).toContainText('Saved to memori/Backup.zip.');
    expect(await folderFiles(page, 'Pictures', 'memori')).toEqual({ 'Backup.zip': base64Of(ZIP) });
    expect(await folderFiles(page, 'Documents', 'memori')).toEqual({ 'Plan.pdf': base64Of(PLAN) });
  });
});
