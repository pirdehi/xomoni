// An in-memory Telegram for unit and end-to-end tests (ADR-0067 §12). The page takes it only when the server's
// settings say `fake` (`XOMONI_E2E_FAKE_TELEGRAM=1`, never on Vercel's production), through `load-telegram.ts`, which
// imports it only then. It makes no network request and holds no real session.

import type { DownloadOptions, TelegramCloud, TelegramConnector } from '../application/ports';
import {
  FOLDER_INDEX_NAME,
  ListFilesError,
  fallbackName,
  fileKind,
  type CloudFile,
  type FilesPage,
  type ListFilesFailure,
} from '../domain/files';
import { SaveError, type SaveFailure } from '../domain/saving';
import {
  FAKE_TELEGRAM_CONTROL,
  fakeTelegramControl,
  type FakeDownloadFailure,
  type FakeListFailure,
  type FakeMessage,
  type FakeTelegramControl,
} from './fake-control';
import { contentBytes, sampleBytes, type FakeBytes } from './fake-samples';
import { HISTORY_PAGE, collectFiles } from './files-paging';

export {
  FAKE_TELEGRAM_CONTROL,
  fakeTelegramControl,
  type FakeDownloadFailure,
  type FakeListFailure,
  type FakeMessage,
  type FakeTelegramControl,
};

/** The fake account's cloud password, when `FakeTelegramControl.cloudPassword` is on. */
export const FAKE_CLOUD_PASSWORD = 'cloud-pass';

/** The hint the fake gives with its cloud password. */
export const FAKE_PASSWORD_HINT = 'the fake hint';

/** How long after showing its QR code the fake "scans" it, unless `scan` is `manual`. */
export const FAKE_SCAN_DELAY_MS = 300;

/**
 * Where the fake keeps the sessions it issued and the ones logged out, so they survive a reload in the end-to-end tests
 * (a real Telegram remembers them too). Only the fake writes it, and only in fake mode; it holds no secret, just
 * `fake-session-<n>` names. The real adapter never touches the browser's storage (ADR-0067 §4).
 */
export const FAKE_TELEGRAM_STORAGE_KEY = 'xomoni-e2e-fake-telegram';

/** The size of each chunk of the fake's downloads: 64 KB. */
export const FAKE_DOWNLOAD_CHUNK = 64 * 1024;

/** A file message of the fake Saved Messages. */
export type FakeFileMessage = Extract<FakeMessage, { kind: 'file' }>;

/** A plain `date` for the fake's messages: 2026-12-14 09:05 UTC, less `hoursBefore` hours. */
function fakeDate(hoursBefore: number): string {
  return new Date(Date.UTC(2026, 11, 14, 9, 5) - hoursBefore * 3_600_000).toISOString();
}

/** What a few files look like, by turn: each kind My Cloud draws, and nameless media too. */
const FAKE_FILE_TURNS: readonly ((n: number) => Omit<FakeFileMessage, 'kind' | 'size' | 'date'>)[] = [
  (n) => ({ media: 'document', name: `Report ${n}.pdf`, mime: 'application/pdf' }),
  () => ({ media: 'photo', mime: 'image/jpeg' }),
  (n) => ({ media: 'video', name: `Clip ${n}.mp4`, mime: 'video/mp4' }),
  (n) => ({ media: 'audio', name: `Song ${n}.mp3`, mime: 'audio/mpeg' }),
  (n) => ({
    media: 'document',
    name: `Budget ${n}.xlsx`,
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  }),
  () => ({ media: 'voice', mime: 'audio/ogg' }),
  (n) => ({ media: 'document', name: `Notes ${n}.txt`, mime: 'text/plain' }),
  (n) => ({ media: 'document', name: `Backup ${n}.zip`, mime: 'application/zip' }),
  (n) => ({
    media: 'document',
    name: `Pitch ${n}.pptx`,
    mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  }),
  (n) => ({ media: 'document', name: `Script ${n}.ts`, mime: 'text/plain' }),
  (n) => ({ media: 'document', name: `Letter ${n}.docx`, mime: 'application/msword' }),
  (n) => ({ media: 'document', name: `Data ${n}.bin`, mime: 'application/octet-stream' }),
];

/**
 * `count` files, newest first, the same every time: file `n` (id `n`, `count` the newest) takes kind number
 * `n mod 12` in turn (PDF, nameless photo, video, audio, spreadsheet, nameless voice message, text, archive,
 * presentation, code, document, other), a size from 1 KB to about 1 MB, and a time an hour before the next one's.
 */
export function fakeFiles(count: number): FakeMessage[] {
  const total = Math.max(0, Math.floor(count));
  const files: FakeMessage[] = [];
  for (let n = total; n >= 1; n -= 1) {
    const turn = FAKE_FILE_TURNS[n % FAKE_FILE_TURNS.length];
    if (!turn) continue;
    files.push({ kind: 'file', ...turn(n), size: 1024 + ((n * 7919) % 1_000_000), date: fakeDate(total - n) });
  }
  return files;
}

/**
 * What the fake's Saved Messages hold when the test sets nothing: a few files of each kind the page shows (a PDF, a
 * nameless photo, a PNG, a text, a video), a spreadsheet and a voice message it can't, a text message, a sticker and
 * the folder index. Each file is at most 2 MB; its bytes come from `sampleBytes`.
 */
export const FAKE_DEFAULT_SAVED_MESSAGES: readonly FakeMessage[] = [
  {
    kind: 'file',
    media: 'document',
    name: 'Brand book.pdf',
    size: 1_245_184,
    mime: 'application/pdf',
    date: fakeDate(0),
  },
  { kind: 'file', media: 'photo', size: 348_160, mime: 'image/jpeg', date: fakeDate(2) },
  { kind: 'file', media: 'document', name: 'Logo.png', size: 18_432, mime: 'image/png', date: fakeDate(5) },
  { kind: 'text' },
  { kind: 'file', media: 'document', name: 'Notes.txt', size: 2_048, mime: 'text/plain', date: fakeDate(8) },
  {
    kind: 'file',
    media: 'video',
    name: 'Launch teaser.mp4',
    size: 1_887_436,
    mime: 'video/mp4',
    date: fakeDate(26),
  },
  { kind: 'sticker' },
  { kind: 'file', media: 'document', name: FOLDER_INDEX_NAME, size: 120, mime: 'application/json', date: fakeDate(30) },
  {
    kind: 'file',
    media: 'document',
    name: 'Content plan.xlsx',
    size: 51_200,
    mime: 'application/vnd.ms-excel',
    date: fakeDate(50),
  },
  { kind: 'file', media: 'voice', size: 41_000, mime: 'audio/ogg', date: fakeDate(73) },
];

/** The bytes the fake sends for `message`: its `content` or `contentBase64`, else `sampleBytes` of its `size`. */
export function fakeFileBytes(message: FakeFileMessage): FakeBytes {
  return contentBytes(message) ?? sampleBytes({ ...message, size: message.size ?? 0 });
}

function listFailure(failure: FakeListFailure): ListFilesFailure {
  if (failure === 'network' || failure === 'session-ended') return { kind: failure };
  return { kind: 'flood', waitSeconds: failure.flood };
}

function downloadFailure(failure: FakeDownloadFailure): SaveFailure {
  return failure === 'not-found' ? { kind: 'not-found' } : listFailure(failure);
}

/** Saved Messages as the controls set them, with their ids, less the deleted ones. */
function messagesOf(controls: FakeTelegramControl | undefined): (FakeMessage & { id: number })[] {
  const source =
    controls?.savedMessages ??
    (controls?.fileCount === undefined ? FAKE_DEFAULT_SAVED_MESSAGES : fakeFiles(controls.fileCount));
  const deleted = new Set(controls?.deletedIds ?? []);
  return source
    .map((message, index) => ({ ...message, id: source.length - index }))
    .filter((message) => !deleted.has(message.id));
}

/** The file a fake message holds, as the real adapter maps it; null for any other message and for the index. */
function fakeFileOf(message: FakeMessage & { id: number }): CloudFile | null {
  if (message.kind !== 'file') return null;
  if (message.media === 'document' && message.name === FOLDER_INDEX_NAME) return null;
  const date = new Date(message.date);
  return {
    id: message.id,
    name: message.name || fallbackName(message.media, date),
    size: fakeFileBytes(message).size,
    mime: message.mime,
    kind: fileKind(message.media, message.name ?? '', message.mime),
    date: date.toISOString(),
  };
}

/** The part of the browser's `Storage` the fake uses. */
export type FakeTelegramStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** How a test builds the fake. Every field is optional; the defaults suit the end-to-end tests. */
export interface FakeTelegramOptions {
  /** Where the controls come from. Default: `globalThis.__xomoniFakeTelegram`. */
  control?: () => FakeTelegramControl | undefined;
  /** Where the issued and logged-out sessions are kept. Default: `localStorage` in a browser, else memory. */
  storage?: FakeTelegramStorage;
  /** Overrides `FAKE_SCAN_DELAY_MS`. */
  scanDelayMs?: number;
}

interface FakeState {
  issued: number;
  ended: string[];
}

function abortError(what = 'The Telegram sign-in'): DOMException {
  return new DOMException(`${what} was cancelled.`, 'AbortError');
}

/** Waits `ms`, or rejects with `AbortError` when `signal` aborts first. */
function delay(ms: number, signal: AbortSignal, what?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError(what));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(abortError(what));
    }
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/** Never resolves; rejects with `AbortError` when `signal` aborts. */
function untilAborted(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    if (signal.aborted) {
      reject(abortError());
      return;
    }
    signal.addEventListener('abort', () => reject(abortError()), { once: true });
  });
}

function memoryStorage(): FakeTelegramStorage {
  const items = new Map<string, string>();
  return { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => void items.set(key, value) };
}

function readState(storage: FakeTelegramStorage): FakeState {
  try {
    const value: unknown = JSON.parse(storage.getItem(FAKE_TELEGRAM_STORAGE_KEY) ?? 'null');
    if (typeof value === 'object' && value !== null && 'issued' in value && 'ended' in value) {
      const { issued, ended } = value;
      if (typeof issued === 'number' && Array.isArray(ended)) {
        return { issued, ended: ended.filter((item): item is string => typeof item === 'string') };
      }
    }
  } catch {
    // A damaged entry starts the fake afresh.
  }
  return { issued: 0, ended: [] };
}

function sessionNumber(session: string): number | null {
  const match = /^fake-session-([1-9][0-9]*)$/.exec(session);
  return match ? Number(match[1]) : null;
}

/**
 * An in-memory `TelegramConnector` that behaves like Telegram as the page sees it. A sign-in shows the QR link
 * `tg://login?token=fake-qr-<n>`, then is scanned (after `FAKE_SCAN_DELAY_MS`, or on `scanNow()`), asks for the cloud
 * password when the control says so (until `FAKE_CLOUD_PASSWORD`), and gives the session `fake-session-<n>`. `resume`
 * opens a session it issued and that wasn't logged out; any other is `session-ended`. Cancelling rejects with
 * `AbortError`, as the real adapter does. A cloud's `listFiles` pages the control's Saved Messages with the real
 * adapter's `collectFiles`, so paging behaves alike; its `downloadFile` sends a file's bytes (`fakeFileBytes`) in
 * chunks of `FAKE_DOWNLOAD_CHUNK`, counting each download in the control's `downloads`, and fails as the real one
 * does (`SaveError`, or `AbortError` once cancelled). See `FakeTelegramControl` for what a test can change.
 */
export function fakeTelegramConnector(options: FakeTelegramOptions = {}): TelegramConnector {
  const control = options.control ?? fakeTelegramControl;
  // `window.localStorage`, not the bare global: Node has a `localStorage` of its own that warns when read.
  const storage = options.storage ?? (typeof window === 'undefined' ? memoryStorage() : window.localStorage);
  const scanDelayMs = options.scanDelayMs ?? FAKE_SCAN_DELAY_MS;
  let qrCount = 0;

  const save = (state: FakeState) => storage.setItem(FAKE_TELEGRAM_STORAGE_KEY, JSON.stringify(state));
  const reachable = () => {
    if (control()?.unreachable) throw new Error('Telegram cannot be reached (fake).');
  };

  function cloudOf(session: string): TelegramCloud {
    let closed = false;
    const open = () => {
      if (closed) throw new Error('This Telegram connection is closed (fake).');
      reachable();
    };
    // `Promise.try`-like: a throw in `work` becomes a rejection, as in the real adapter's async calls.
    const later = <T>(work: () => T) => new Promise<T>((resolve) => resolve(work()));
    return {
      account: () =>
        later(() => {
          open();
          return { premium: control()?.premium ?? false };
        }),
      exportSession: () =>
        later(() => {
          open();
          return session;
        }),
      logOut: () =>
        later(() => {
          open();
          const state = readState(storage);
          if (!state.ended.includes(session)) save({ ...state, ended: [...state.ended, session] });
          closed = true;
        }),
      close: () =>
        later(() => {
          closed = true;
        }),
      listFiles: (cursor) => listFiles(cursor, () => closed),
      downloadFile: (id, downloadOptions) => downloadFile(id, downloadOptions, () => closed),
    };
  }

  async function listFiles(cursor: number | null, isClosed: () => boolean): Promise<FilesPage> {
    const delayMs = control()?.listDelayMs ?? 0;
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    const controls = control();
    if (isClosed() || controls?.unreachable) throw new ListFilesError({ kind: 'network' });
    const failure = controls?.listFailsAlways ?? controls?.listFails;
    if (failure !== undefined) {
      if (controls && controls.listFailsAlways === undefined) delete controls.listFails;
      throw new ListFilesError(listFailure(failure));
    }
    const messages = messagesOf(controls);
    const history = (offsetId: number) =>
      Promise.resolve(messages.filter((m) => offsetId === 0 || m.id < offsetId).slice(0, HISTORY_PAGE));
    return collectFiles(cursor, history, fakeFileOf);
  }

  async function* downloadFile(
    id: number,
    { signal, onProgress }: DownloadOptions,
    isClosed: () => boolean,
  ): AsyncGenerator<Uint8Array, void, undefined> {
    // A function, so TypeScript doesn't take `aborted` as still false after the awaits below.
    const aborted = () => signal.aborted;
    if (aborted()) throw abortError('The download');
    const controls = control();
    if (controls) controls.downloads = (controls.downloads ?? 0) + 1;
    if (isClosed() || controls?.unreachable) throw new SaveError({ kind: 'network' });
    const failure = controls?.downloadFailsAlways ?? controls?.downloadFails;
    if (failure !== undefined) {
      if (controls && controls.downloadFailsAlways === undefined) delete controls.downloadFails;
      throw new SaveError(downloadFailure(failure));
    }
    const message = messagesOf(controls).find((candidate) => candidate.id === id);
    if (!message || message.kind !== 'file' || !fakeFileOf(message)) throw new SaveError({ kind: 'not-found' });
    const bytes = fakeFileBytes(message);
    const breakAt = controls?.downloadBreaksAfterBytes;
    if (controls) delete controls.downloadBreaksAfterBytes;
    let received = 0;
    while (received < bytes.size) {
      const delayMs = control()?.downloadDelayMs ?? 0;
      if (delayMs > 0) await delay(delayMs, signal, 'The download');
      if (aborted()) throw abortError('The download');
      if (isClosed() || control()?.unreachable) throw new SaveError({ kind: 'network' });
      let length = Math.min(FAKE_DOWNLOAD_CHUNK, bytes.size - received);
      if (breakAt !== undefined) length = Math.min(length, breakAt - received);
      if (length <= 0) throw new SaveError({ kind: 'network' });
      const chunk = bytes.read(received, length);
      received += length;
      onProgress?.(received);
      yield chunk;
    }
  }

  async function waitForScan(signal: AbortSignal): Promise<void> {
    const controls = control();
    if (controls?.scan !== 'manual') return delay(scanDelayMs, signal);
    try {
      await new Promise<void>((resolve, reject) => {
        controls.scanNow = resolve;
        untilAborted(signal).catch(reject);
      });
    } finally {
      delete controls.scanNow;
    }
  }

  return {
    async signInWithQr(handlers) {
      const { signal } = handlers;
      // A function, so TypeScript doesn't take `aborted` as still false after the awaits below.
      const cancelled = () => signal.aborted;
      if (cancelled()) throw abortError();
      if (control()?.unreachable) await untilAborted(signal);
      qrCount += 1;
      handlers.onQr(`tg://login?token=fake-qr-${qrCount}`, new Date(Date.now() + 30_000));
      await waitForScan(signal);
      if (control()?.cloudPassword) {
        let retry = false;
        for (;;) {
          let password: string;
          try {
            password = await handlers.askPassword(FAKE_PASSWORD_HINT, retry);
          } catch (error) {
            if (cancelled()) throw abortError();
            throw error;
          }
          if (cancelled()) throw abortError();
          if (password === FAKE_CLOUD_PASSWORD) break;
          retry = true;
        }
      }
      const state = readState(storage);
      const issued = state.issued + 1;
      save({ ...state, issued });
      return cloudOf(`fake-session-${issued}`);
    },

    async resume(session) {
      await Promise.resolve();
      if (control()?.unreachable) return { ok: false, failure: 'network' };
      const state = readState(storage);
      const number = sessionNumber(session);
      const known = number !== null && number <= state.issued && !state.ended.includes(session);
      if (!known || control()?.sessionsEnded) return { ok: false, failure: 'session-ended' };
      return { ok: true, cloud: cloudOf(session) };
    },
  };
}
