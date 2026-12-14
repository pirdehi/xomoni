import { crc32, deflateSync } from 'node:zlib';
import type { BrowserContext, Locator, Page, Route } from '@playwright/test';
import { existingAccount, rest } from './brand';
import { passwordInput } from './flows';
import { hydrated } from './hydration';
import { expect } from './test';
import type { FakeTelegramControl } from '../../src/modules/my-cloud/infrastructure/fake-telegram';

// My Cloud's end-to-end helpers (#698, #699, #700, #701, ADR-0069): the in-memory Telegram that
// XOMONI_E2E_FAKE_TELEGRAM=1 selects (e2e/support/site-env.ts), steered through `window.__xomoniFakeTelegram`
// (`modules/my-cloud/infrastructure/fake-telegram.ts`), the page's steps, the tests' service-role reads of the sealed
// rows, which only prove what was saved, changed or deleted, a picture made here, and the browser's private file
// system read back. No test reaches Telegram.

/** The person's My Cloud passphrase in these tests. */
export const PASSPHRASE = 'blue kettle at dawn';

/** The fake Telegram's own storage, where it keeps how many sessions it issued and which ended. */
export const FAKE_STORAGE = 'xomoni-e2e-fake-telegram';

/** What a test can tell the fake Telegram: its `FakeTelegramControl`, less what the fake sets itself. */
export type FakeControl = Omit<FakeTelegramControl, 'scanNow'>;

/** The page's window, with the fake's controls. */
export type FakeWindow = Window & { __xomoniFakeTelegram?: FakeTelegramControl };

/** Sets the fake Telegram's controls for every page `page` loads from now on. */
export async function fakeTelegram(page: Page, control: FakeControl): Promise<void> {
  await page.addInitScript((value) => {
    (window as FakeWindow).__xomoniFakeTelegram = { ...value };
  }, control);
}

/** Changes the fake Telegram's controls in the page as it is. */
export async function steer(page: Page, control: FakeControl): Promise<void> {
  await page.evaluate((value) => {
    const fake = window as FakeWindow;
    fake.__xomoniFakeTelegram = Object.assign(fake.__xomoniFakeTelegram ?? {}, value);
  }, control);
}

/** "Scans" the QR code the fake shows while `scan` is `manual`. */
export async function scanNow(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => typeof (window as FakeWindow).__xomoniFakeTelegram?.scanNow === 'function'))
    .toBe(true);
  await page.evaluate(() => (window as FakeWindow).__xomoniFakeTelegram?.scanNow?.());
}

/** A step's heading, by its exact name. */
export const heading = (page: Page, name: string) => page.getByRole('heading', { level: 2, name, exact: true });
/** The introduction's heading. */
export const intro = (page: Page) => heading(page, 'Your Telegram Saved Messages, here');
/** The QR step's heading. */
export const qrStep = (page: Page) => heading(page, 'Scan the code with Telegram');
/** The cloud password step's heading. */
export const passwordStep = (page: Page) => heading(page, 'Your Telegram cloud password');
/** The passphrase step's heading. */
export const passphraseStep = (page: Page) => heading(page, 'Choose a My Cloud passphrase');
/** The unlock form's heading. */
export const unlockStep = (page: Page) => heading(page, 'Unlock My Cloud');
/** The connected step's heading. */
export const connected = (page: Page) => heading(page, 'Connected');
/** The QR code. */
export const qrCode = (page: Page) => page.getByRole('img', { name: 'QR code to sign in to Telegram' });
/** An error said in the page's main region. */
export const alert = (page: Page) => page.getByRole('main').getByRole('alert');

/** Opens My Cloud, its title shown. */
export async function openCloud(page: Page): Promise<void> {
  await page.goto('/brand/cloud');
  await expect(page.getByRole('heading', { level: 1, name: 'My Cloud' })).toBeVisible();
}

/** Chooses *Connect Telegram* once React drives it. */
export async function startConnect(page: Page): Promise<void> {
  await (await hydrated(page.getByRole('button', { name: 'Connect Telegram', exact: true }))).click();
}

/** Types a passphrase and its confirmation, and submits them. */
export async function choosePassphrase(page: Page, passphrase: string, confirm = passphrase): Promise<void> {
  await expect(passphraseStep(page)).toBeVisible();
  await passwordInput(page, 'Passphrase').fill(passphrase);
  await passwordInput(page, 'Confirm passphrase').fill(confirm);
  await page.getByRole('button', { name: 'Lock and save', exact: true }).click();
}

/** Connects from the introduction: the QR code (scanned by the fake), the passphrase, connected. */
export async function connect(page: Page, passphrase = PASSPHRASE): Promise<void> {
  await startConnect(page);
  await choosePassphrase(page, passphrase);
  await expect(connected(page)).toBeVisible();
}

/** Types a passphrase into the unlock form and submits it. */
export async function unlock(page: Page, passphrase: string): Promise<void> {
  await expect(unlockStep(page)).toBeVisible();
  const field = await hydrated(passwordInput(page, 'Passphrase'));
  await field.fill(passphrase);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
}

/** A signed-in person on My Cloud, with the fake Telegram set to `control`; their id and email. */
export async function person(page: Page, label: string, control: FakeControl = {}) {
  await fakeTelegram(page, control);
  const account = await existingAccount(page, `cloud-${label}`);
  await openCloud(page);
  return account;
}

/** The person's sealed row, read with the tests' service role, or null. */
export async function rowOf(
  userId: string,
): Promise<{ sealed: string; key_version: number; updated_at: string } | null> {
  const rows = await rest<{ sealed: string; key_version: number; updated_at: string }[]>(
    `my_cloud_sessions?user_id=eq.${userId}&select=sealed,key_version,updated_at`,
    { method: 'GET' },
  );
  return rows[0] ?? null;
}

/** The fake Telegram's memory in this page: the sessions it issued and those ended. */
export async function fakeMemory(page: Page): Promise<{ issued: number; ended: string[] }> {
  return page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? '{"issued":0,"ended":[]}') as { issued: number; ended: string[] },
    FAKE_STORAGE,
  );
}

/** Fails every Server Action the page posts while `on()` is true, as a network gone would. */
export async function failServerActions(page: Page, on: () => boolean): Promise<void> {
  await page.route('**/brand/cloud', (route: Route) => {
    const request = route.request();
    if (on() && request.method() === 'POST' && request.headers()['next-action'])
      return route.abort('internetdisconnected');
    return route.continue();
  });
}

/** Presses Tab until `target` has the focus, at most `max` times. */
export async function tabTo(page: Page, target: Locator, max = 80): Promise<void> {
  for (let presses = 1; presses <= max; presses++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error('Tab never reached the target');
}

/** The page's width beyond the screen's: more than 0 scrolls sideways. */
export const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

/** Everything the page's origin keeps in the browser: localStorage, sessionStorage, IndexedDB and cookies, as text. */
export async function keptInBrowser(page: Page, context: BrowserContext): Promise<string> {
  const stored = await page.evaluate(async () => {
    const dump = (storage: Storage) =>
      Object.fromEntries(Object.keys(storage).map((key) => [key, storage.getItem(key)]));
    const databases: Record<string, unknown> = {};
    for (const info of await indexedDB.databases()) {
      if (!info.name) continue;
      const name = info.name;
      databases[name] = await new Promise((resolve) => {
        const opening = indexedDB.open(name);
        opening.onerror = () => resolve('unreadable');
        opening.onsuccess = () => {
          const db = opening.result;
          const stores = [...db.objectStoreNames];
          if (stores.length === 0) {
            db.close();
            resolve({});
            return;
          }
          const tx = db.transaction(stores, 'readonly');
          const out: Record<string, unknown> = {};
          for (const store of stores) {
            const all = tx.objectStore(store).getAll();
            all.onsuccess = () => {
              out[store] = all.result;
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
  const cookies = (await context.cookies()).map((cookie) => `${cookie.name}=${cookie.value}`);
  return JSON.stringify({ ...stored, cookies });
}

/** A PNG of `width` × `height` grey pixels, made here so the tests need no picture on disk. */
export function png(width: number, height: number): Buffer {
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

/**
 * The files in the folder at `path` of the browser's private file system, each name with its bytes in base64, or null
 * when there is no such folder. Folders inside are listed as `name/`.
 */
export async function folderFiles(page: Page, ...path: string[]): Promise<Record<string, string> | null> {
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
