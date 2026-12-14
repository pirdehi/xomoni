// An in-memory Telegram for unit and end-to-end tests (ADR-0069 §12). The page takes it only when the server's
// settings say `fake` (`XOMONI_E2E_FAKE_TELEGRAM=1`, never on Vercel's production), through `load-telegram.ts`, which
// imports it only then. It makes no network request and holds no real session.

import type {
  DownloadOptions,
  StoredFolderIndex,
  TelegramCloud,
  TelegramConnector,
  UploadOptions,
} from '../application/ports';
import {
  FOLDER_INDEX_NAME,
  ListFilesError,
  fallbackName,
  fileKind,
  type CloudFile,
  type FilesPage,
  type ListFilesFailure,
} from '../domain/files';
import { FOLDER_INDEX_MAX_BYTES, FolderError, isMessageId, type FolderFailure } from '../domain/folders';
import { SaveError, type SaveFailure } from '../domain/saving';
import { UPLOAD_PART_BYTES, UploadError, uploadMaxBytes, uploadName, type UploadFailure } from '../domain/upload';
import {
  FAKE_TELEGRAM_CONTROL,
  fakeTelegramControl,
  type FakeDownloadFailure,
  type FakeFileMessage,
  type FakeFolderSaveFailure,
  type FakeListFailure,
  type FakeMessage,
  type FakeTelegramControl,
  type FakeUploadFailure,
} from './fake-control';
import { contentBytes, sampleBytes, toBase64, type FakeBytes } from './fake-samples';
import { HISTORY_PAGE, collectFiles } from './files-paging';

export {
  FAKE_TELEGRAM_CONTROL,
  fakeTelegramControl,
  type FakeDownloadFailure,
  type FakeFileMessage,
  type FakeFolderSaveFailure,
  type FakeListFailure,
  type FakeMessage,
  type FakeTelegramControl,
  type FakeUploadFailure,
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
 * `fake-session-<n>` names. The real adapter never touches the browser's storage (ADR-0069 §4).
 */
export const FAKE_TELEGRAM_STORAGE_KEY = 'xomoni-e2e-fake-telegram';

/** The size of each chunk of the fake's downloads: 64 KB. */
export const FAKE_DOWNLOAD_CHUNK = 64 * 1024;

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

function uploadFailure(failure: FakeUploadFailure): UploadFailure {
  return failure === 'refused' ? { kind: 'refused' } : listFailure(failure);
}

function folderFailure(failure: FakeFolderSaveFailure): FolderFailure {
  return failure === 'refused' ? { kind: 'refused' } : listFailure(failure);
}

/** A message of the fake Saved Messages with its id. */
type NumberedMessage = FakeMessage & { id: number };

/** `messages` (newest first), each with its id: its own `id`, else one more than the largest id after it. */
function numbered(messages: readonly FakeMessage[]): NumberedMessage[] {
  let largest = 0;
  const oldestFirst = [...messages].reverse().map((message) => {
    const id = message.id ?? largest + 1;
    largest = Math.max(largest, id);
    return { ...message, id };
  });
  return oldestFirst.reverse();
}

/**
 * Every message Saved Messages ever held, as the controls set them, newest first by id: the folder indexes sent and
 * the files uploaded, then `savedMessages` (or the defaults, or `fileCount`'s files), numbered in that order.
 */
function everyMessageOf(controls: FakeTelegramControl): NumberedMessage[] {
  const saved =
    controls.savedMessages ??
    (controls.fileCount === undefined ? FAKE_DEFAULT_SAVED_MESSAGES : fakeFiles(controls.fileCount));
  return numbered([...(controls.foldersSent ?? []), ...(controls.uploaded ?? []), ...saved]).sort(
    (a, b) => b.id - a.id,
  );
}

/** Saved Messages as the controls set them, newest first, with their ids, less the deleted ones. */
function messagesOf(controls: FakeTelegramControl): NumberedMessage[] {
  const deleted = new Set(controls.deletedIds ?? []);
  return everyMessageOf(controls).filter((message) => !deleted.has(message.id));
}

/** The id of the next message: one more than the largest Saved Messages ever had, deleted ones counted. */
function nextIdOf(controls: FakeTelegramControl): number {
  const ids = [...everyMessageOf(controls).map((message) => message.id), ...(controls.deletedIds ?? [])];
  return ids.reduce((largest, id) => Math.max(largest, id), 0) + 1;
}

/** Sets `savedNow` to Saved Messages as they are now, each with its id, for a test to give back as `savedMessages`. */
function remember(controls: FakeTelegramControl): void {
  controls.savedNow = messagesOf(controls);
}

/** True for My Cloud's folder index: a document named exactly `FOLDER_INDEX_NAME`. */
function isFolderIndex<Message extends FakeMessage>(message: Message): message is Message & FakeFileMessage {
  return message.kind === 'file' && message.media === 'document' && message.name === FOLDER_INDEX_NAME;
}

/** A fake file message as the real adapter maps a file. */
function describeFile(message: FakeFileMessage & { id: number }): CloudFile {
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

/** The file a fake message holds, as the real adapter maps it; null for any other message and for the index. */
function fakeFileOf(message: NumberedMessage): CloudFile | null {
  if (message.kind !== 'file' || isFolderIndex(message)) return null;
  return describeFile(message);
}

/** `parts` one after another, `size` bytes in all. */
function concatenated(parts: readonly Uint8Array[], size: number): Uint8Array {
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.length;
  }
  return bytes;
}

/** The part of the browser's `Storage` the fake uses. */
export type FakeTelegramStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** How a test builds the fake. Every field is optional; the defaults suit the end-to-end tests. */
export interface FakeTelegramOptions {
  /**
   * Where the controls come from. Default: `globalThis.__xomoniFakeTelegram`. While it gives none, the fake keeps what
   * it sets (`downloads`, `uploads`, `uploaded`, `foldersSent`, `deletedIds`, `savedNow`) in controls of its own, so a
   * file uploaded is still listed and a folder index sent is read back.
   */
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
 * `AbortError`, as the real adapter does. A cloud:
 * - `listFiles` pages the control's Saved Messages with the real adapter's `collectFiles`, so paging behaves alike;
 * - `downloadFile` sends a file's bytes (`fakeFileBytes`) in chunks of `FAKE_DOWNLOAD_CHUNK`, counting each download
 *   in the control's `downloads`, and fails as the real one does (`SaveError`, or `AbortError` once cancelled);
 * - `uploadFile` reads the file in parts of `UPLOAD_PART_BYTES` (`Blob.slice`, `arrayBuffer`), counting each upload
 *   in `uploads`, and on success makes it Saved Messages' newest message, a `document` under `uploadName`'s name with
 *   the file's type and bytes, kept in the control's `uploaded`; it fails as the real one does (`UploadError`, or
 *   `AbortError` once cancelled), refusing an empty file or one over the account's limit before reading any;
 * - `loadFolderIndex` reads the newest `document` named `FOLDER_INDEX_NAME` left in Saved Messages, below message
 *   `before` when given (none for a `before` that is no message id, as with the real one, which then asks nothing), an
 *   ordinary message whose bytes are the index's text (no text when over `FOLDER_INDEX_MAX_BYTES` or not UTF-8);
 *   `saveFolderIndex` makes a new one Saved Messages' newest message, kept in `foldersSent`, and deletes the one it
 *   replaces while that is still an index; both fail as the real ones do (`FolderError`). `listFiles` never shows an
 *   index; `downloadFile` gives its bytes, as Telegram would;
 * - `filesById` gives the files among given messages, newest first, as `listFiles` shows them, failing as it does.
 *
 * Every change (an upload, an index sent) sets `savedNow`, as does connecting. See `FakeTelegramControl` for what a
 * test can change.
 */
export function fakeTelegramConnector(options: FakeTelegramOptions = {}): TelegramConnector {
  const given = options.control ?? fakeTelegramControl;
  const own: FakeTelegramControl = {};
  const control = () => given() ?? own;
  // `window.localStorage`, not the bare global: Node has a `localStorage` of its own that warns when read.
  const storage = options.storage ?? (typeof window === 'undefined' ? memoryStorage() : window.localStorage);
  const scanDelayMs = options.scanDelayMs ?? FAKE_SCAN_DELAY_MS;
  let qrCount = 0;

  const save = (state: FakeState) => storage.setItem(FAKE_TELEGRAM_STORAGE_KEY, JSON.stringify(state));
  const reachable = () => {
    if (control().unreachable) throw new Error('Telegram cannot be reached (fake).');
  };

  function cloudOf(session: string): TelegramCloud {
    remember(control());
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
          return { premium: control().premium ?? false };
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
      uploadFile: (file, name, uploadOptions) => uploadFile(file, name, uploadOptions, () => closed),
      loadFolderIndex: (before) => loadFolderIndex(before, () => closed),
      saveFolderIndex: (text, replaces) => saveFolderIndex(text, replaces, () => closed),
      filesById: (ids) => filesById(ids, () => closed),
    };
  }

  /** What Telegram answers before a listing (`listFiles`, `filesById`): waits `listDelayMs`, then fails if so set. */
  async function listing(isClosed: () => boolean): Promise<FakeTelegramControl> {
    const delayMs = control().listDelayMs ?? 0;
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    const controls = control();
    if (isClosed() || controls.unreachable) throw new ListFilesError({ kind: 'network' });
    if (controls.sessionsEnded) throw new ListFilesError({ kind: 'session-ended' });
    const failure = controls.listFailsAlways ?? controls.listFails;
    if (failure !== undefined) {
      if (controls.listFailsAlways === undefined) delete controls.listFails;
      throw new ListFilesError(listFailure(failure));
    }
    return controls;
  }

  async function listFiles(cursor: number | null, isClosed: () => boolean): Promise<FilesPage> {
    const messages = messagesOf(await listing(isClosed));
    const history = (offsetId: number) =>
      Promise.resolve(messages.filter((m) => offsetId === 0 || m.id < offsetId).slice(0, HISTORY_PAGE));
    return collectFiles(cursor, history, fakeFileOf);
  }

  async function filesById(ids: readonly number[], isClosed: () => boolean): Promise<CloudFile[]> {
    const wanted = new Set(ids);
    return messagesOf(await listing(isClosed))
      .filter((message) => wanted.has(message.id))
      .map(fakeFileOf)
      .filter((file) => file !== null);
  }

  /** What Telegram answers before a folder index call: waits `folderDelayMs`, then fails while it can't be reached. */
  async function folderCall(isClosed: () => boolean): Promise<FakeTelegramControl> {
    const delayMs = control().folderDelayMs ?? 0;
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    const controls = control();
    if (isClosed() || controls.unreachable) throw new FolderError({ kind: 'network' });
    if (controls.sessionsEnded) throw new FolderError({ kind: 'session-ended' });
    return controls;
  }

  async function loadFolderIndex(
    before: number | undefined,
    isClosed: () => boolean,
  ): Promise<StoredFolderIndex | null> {
    if (before !== undefined && !isMessageId(before)) return null;
    const controls = await folderCall(isClosed);
    const failure = controls.folderLoadFailsAlways ?? controls.folderLoadFails;
    if (failure !== undefined) {
      if (controls.folderLoadFailsAlways === undefined) delete controls.folderLoadFails;
      throw new FolderError(listFailure(failure));
    }
    const index = messagesOf(controls).find(
      (message): message is NumberedMessage & FakeFileMessage =>
        isFolderIndex(message) && (before === undefined || message.id < before),
    );
    if (!index) return null;
    const bytes = fakeFileBytes(index);
    if (bytes.size > FOLDER_INDEX_MAX_BYTES) return { id: index.id, text: null };
    try {
      return { id: index.id, text: new TextDecoder('utf-8', { fatal: true }).decode(bytes.read(0, bytes.size)) };
    } catch {
      return { id: index.id, text: null };
    }
  }

  async function saveFolderIndex(text: string, replaces: number | null, isClosed: () => boolean): Promise<number> {
    const size = new TextEncoder().encode(text).length;
    if (size === 0 || size > FOLDER_INDEX_MAX_BYTES) throw new FolderError({ kind: 'refused' });
    const controls = await folderCall(isClosed);
    const failure = controls.folderSaveFailsAlways ?? controls.folderSaveFails;
    if (failure !== undefined) {
      if (controls.folderSaveFailsAlways === undefined) delete controls.folderSaveFails;
      throw new FolderError(folderFailure(failure));
    }
    const id = nextIdOf(controls);
    const index: FakeFileMessage = {
      kind: 'file',
      media: 'document',
      name: FOLDER_INDEX_NAME,
      mime: 'application/json',
      date: new Date().toISOString(),
      content: text,
      id,
    };
    controls.foldersSent = [index, ...(controls.foldersSent ?? [])];
    // The index the change was made from, deleted only while it is still an index (as the real adapter checks).
    const replaced = messagesOf(controls).find((message) => message.id === replaces && message.id !== id);
    if (replaced && isFolderIndex(replaced)) controls.deletedIds = [...(controls.deletedIds ?? []), replaced.id];
    remember(controls);
    return id;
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
    controls.downloads = (controls.downloads ?? 0) + 1;
    if (isClosed() || controls.unreachable) throw new SaveError({ kind: 'network' });
    if (controls.sessionsEnded) throw new SaveError({ kind: 'session-ended' });
    const failure = controls.downloadFailsAlways ?? controls.downloadFails;
    if (failure !== undefined) {
      if (controls.downloadFailsAlways === undefined) delete controls.downloadFails;
      throw new SaveError(downloadFailure(failure));
    }
    // Any file, the folder index too: Telegram gives the bytes of every file it holds.
    const message = messagesOf(controls).find((candidate) => candidate.id === id);
    if (!message || message.kind !== 'file') throw new SaveError({ kind: 'not-found' });
    const bytes = fakeFileBytes(message);
    const breakAt = controls.downloadBreaksAfterBytes;
    delete controls.downloadBreaksAfterBytes;
    let received = 0;
    while (received < bytes.size) {
      const delayMs = control().downloadDelayMs ?? 0;
      if (delayMs > 0) await delay(delayMs, signal, 'The download');
      if (aborted()) throw abortError('The download');
      if (isClosed() || control().unreachable) throw new SaveError({ kind: 'network' });
      if (control().sessionsEnded) throw new SaveError({ kind: 'session-ended' });
      let length = Math.min(FAKE_DOWNLOAD_CHUNK, bytes.size - received);
      if (breakAt !== undefined) length = Math.min(length, breakAt - received);
      if (length <= 0) throw new SaveError({ kind: 'network' });
      const chunk = bytes.read(received, length);
      received += length;
      onProgress?.(received);
      yield chunk;
    }
  }

  async function uploadFile(
    file: Blob,
    requested: string,
    { signal, onProgress }: UploadOptions,
    isClosed: () => boolean,
  ): Promise<CloudFile> {
    // A function, so TypeScript doesn't take `aborted` as still false after the awaits below.
    const aborted = () => signal.aborted;
    if (aborted()) throw abortError('The upload');
    const controls = control();
    controls.uploads = (controls.uploads ?? 0) + 1;
    if (file.size === 0 || file.size > uploadMaxBytes(controls.premium ?? false)) {
      throw new UploadError({ kind: 'refused' });
    }
    const breakAt = controls.uploadBreaksAfterBytes;
    delete controls.uploadBreaksAfterBytes;
    // What Telegram would answer at each step: before each part, and before the file is sent.
    const step = (sent: number) => {
      const now = control();
      if (isClosed() || now.unreachable) throw new UploadError({ kind: 'network' });
      if (now.sessionsEnded) throw new UploadError({ kind: 'session-ended' });
      const failure = now.uploadFailsAlways ?? now.uploadFails;
      if (failure !== undefined) {
        if (now.uploadFailsAlways === undefined) delete now.uploadFails;
        throw new UploadError(uploadFailure(failure));
      }
      if (breakAt !== undefined && sent >= breakAt) throw new UploadError({ kind: 'network' });
    };
    const parts: Uint8Array[] = [];
    let sent = 0;
    while (sent < file.size) {
      const delayMs = control().uploadDelayMs ?? 0;
      if (delayMs > 0) await delay(delayMs, signal, 'The upload');
      if (aborted()) throw abortError('The upload');
      step(sent);
      const end = Math.min(sent + UPLOAD_PART_BYTES, file.size);
      let part: ArrayBuffer;
      try {
        part = await file.slice(sent, end).arrayBuffer();
      } catch {
        throw new UploadError({ kind: 'unreadable' });
      }
      if (part.byteLength !== end - sent) throw new UploadError({ kind: 'unreadable' });
      if (aborted()) throw abortError('The upload');
      parts.push(new Uint8Array(part));
      sent = end;
      onProgress?.(sent);
    }
    step(sent);
    const received = control();
    // The newest message: one more than the largest id before it.
    const id = nextIdOf(received);
    const message: FakeFileMessage = {
      kind: 'file',
      media: 'document',
      name: uploadName(requested),
      size: file.size,
      mime: file.type || 'application/octet-stream',
      date: new Date().toISOString(),
      contentBase64: toBase64(concatenated(parts, file.size)),
      id,
    };
    received.uploaded = [message, ...(received.uploaded ?? [])];
    remember(received);
    return describeFile({ ...message, id });
  }

  async function waitForScan(signal: AbortSignal): Promise<void> {
    const controls = control();
    if (controls.scan !== 'manual') return delay(scanDelayMs, signal);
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
      if (control().unreachable) await untilAborted(signal);
      qrCount += 1;
      handlers.onQr(`tg://login?token=fake-qr-${qrCount}`, new Date(Date.now() + 30_000));
      await waitForScan(signal);
      if (control().cloudPassword) {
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
      if (control().unreachable) return { ok: false, failure: 'network' };
      const state = readState(storage);
      const number = sessionNumber(session);
      const known = number !== null && number <= state.issued && !state.ended.includes(session);
      if (!known || control().sessionsEnded) return { ok: false, failure: 'session-ended' };
      return { ok: true, cloud: cloudOf(session) };
    },
  };
}
