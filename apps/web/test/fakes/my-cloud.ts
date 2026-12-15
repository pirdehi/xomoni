// Fakes for My Cloud's page tests (#698, #700, #701, #702): a Telegram connector whose sign-in the test drives step by
// step, a lock that "encrypts" by wrapping, a server vault in memory, the `memori` folder and the browser's download in
// memory, uploads that the test can follow, hold, fail or cancel, and a folder index kept as Saved Messages keep it.
// Every call is recorded, so a test can prove what was sent where.
import { vi } from 'vitest';
import type {
  DeviceDownload,
  DownloadOptions,
  MemoriFolder,
  MemoriState,
  QrSignInHandlers,
  ResumeFailure,
  SessionLock,
  StoredFolderIndex,
  TelegramCloud,
  TelegramConnector,
  UploadOptions,
} from '@/modules/my-cloud/application/ports';
import type {
  ForgetSessionResult,
  OpenSessionResult,
  SaveSessionResult,
  SessionVault,
} from '@/modules/my-cloud/application/connect';
import { type CloudFile, type FilesCursor, type FilesPage, fileKind } from '@/modules/my-cloud/domain/files';
import { SaveError, type SaveFailure, copyName } from '@/modules/my-cloud/domain/saving';
import { UploadError, type UploadFailure } from '@/modules/my-cloud/domain/upload';

/** The session string the fake Telegram issues. */
export const FAKE_SESSION = 'fake-telegram-session-string';

/**
 * What a fake cloud's Saved Messages hold for its folders (#702): the newest file named as the folder index (null for
 * none), the older ones (`older`, any order), the id the next message gets, and the files `filesById` can find. A test
 * seeds it, or reads what the page saved.
 */
export interface FakeSavedMessages {
  index: StoredFolderIndex | null;
  older: StoredFolderIndex[];
  nextId: number;
  files: CloudFile[];
}

/** Each fake cloud's Saved Messages, by the cloud. */
const savedMessages = new WeakMap<object, FakeSavedMessages>();

/** A fake connection to Saved Messages, each method a spy. */
export function fakeCloud(session: string = FAKE_SESSION) {
  const saved: FakeSavedMessages = { index: null, older: [], nextId: 8000, files: [] };
  /** Every file named as the index, newest first. */
  const indexes = () =>
    [saved.index, ...saved.older]
      .filter((stored): stored is StoredFolderIndex => stored !== null)
      .sort((a, b) => b.id - a.id);
  const cloud = {
    account: vi.fn(() => Promise.resolve({ premium: false })),
    exportSession: vi.fn(() => Promise.resolve(session)),
    logOut: vi.fn(() => Promise.resolve()),
    close: vi.fn(() => Promise.resolve()),
    /** An empty Saved Messages by default; a test sets the pages it needs with `mockResolvedValueOnce`. */
    listFiles: vi.fn((_cursor: FilesCursor) => Promise.resolve<FilesPage>({ files: [], next: null })),
    /** An empty file by default; a test sets the bytes with `mockImplementation(download(…))`. */
    downloadFile: vi.fn(download([])),
    /** Sends at once by default; a test holds, fails or follows it with `mockImplementation(upload(…))`. */
    uploadFile: vi.fn(upload()),
    /** The newest file named as the index that `savedIn(cloud)` keeps, below message `before`: none by default. */
    loadFolderIndex: vi.fn((before?: number) =>
      Promise.resolve<StoredFolderIndex | null>(
        indexes().find((stored) => before === undefined || stored.id < before) ?? null,
      ),
    ),
    /**
     * Keeps `text` as the newest index under a new message id, as Telegram would, deletes `replaces`, and answers the
     * id; the other files of that name stay.
     */
    saveFolderIndex: vi.fn((text: string, replaces: number | null) => {
      saved.nextId += 1;
      saved.older = indexes().filter((stored) => stored.id !== replaces);
      saved.index = { id: saved.nextId, text };
      return Promise.resolve(saved.nextId);
    }),
    /** The files of `savedIn(cloud)` among `ids`, newest first: none by default. */
    filesById: vi.fn((ids: readonly number[]) =>
      Promise.resolve(saved.files.filter((file) => ids.includes(file.id)).sort((a, b) => b.id - a.id)),
    ),
  } satisfies TelegramCloud;
  savedMessages.set(cloud, saved);
  return cloud;
}

/** What `cloud`'s Saved Messages hold for its folders: a test seeds the index and the files, or reads what was saved. */
export function savedIn(cloud: FakeCloud): FakeSavedMessages {
  const saved = savedMessages.get(cloud);
  if (!saved) throw new Error('Not a fake cloud');
  return saved;
}

/** The id the next file sent to a fake cloud gets: above any a test lists, and new for each. */
let nextSentId = 9000;

/**
 * An `uploadFile` that reports its progress in `parts` equal steps (the bytes sent so far), then resolves with the new
 * file as the list shows it: a new id, the name it was sent under, the blob's size, its kind by the name. With `wait`,
 * it waits on it before each part after the first, so a test can look at the progress, cancel, or leave; `failure`
 * then rejects instead (an `UploadFailure` as an `UploadError`). It rejects with an `AbortError` once the signal aborts.
 */
export function upload({
  wait,
  failure,
  parts = 2,
}: { wait?: () => Promise<void>; failure?: UploadFailure | Error; parts?: number } = {}) {
  return async (file: Blob, name: string, { signal, onProgress }: UploadOptions): Promise<CloudFile> => {
    for (let part = 1; part <= parts; part += 1) {
      if (part > 1 && wait) await wait();
      if (signal.aborted) throw new DOMException('The upload was cancelled.', 'AbortError');
      onProgress?.(Math.round((file.size * part) / parts));
    }
    if (wait && failure) await wait();
    if (signal.aborted) throw new DOMException('The upload was cancelled.', 'AbortError');
    if (failure) throw failure instanceof Error ? failure : new UploadError(failure);
    nextSentId += 1;
    return {
      id: nextSentId,
      name,
      size: file.size,
      mime: '',
      kind: fileKind('document', name, ''),
      date: '2026-12-14T10:00:00.000Z',
    };
  };
}

/** `text` as UTF-8 bytes. */
export function bytes(text: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(text);
}

/** The `AbortError` a cancelled download rejects with. */
function abortError(): DOMException {
  return new DOMException('The download was cancelled.', 'AbortError');
}

/**
 * A `downloadFile` that sends `parts` in order, each counted as progress, then `failure` if given. With `wait`, it waits
 * on it before each part after the first, so a test can look at the progress, cancel, or leave. It rejects with an
 * `AbortError` once the signal aborts.
 */
export function download(
  parts: readonly Uint8Array[],
  { wait, failure }: { wait?: () => Promise<void>; failure?: SaveFailure | Error } = {},
) {
  return (_id: number, options: DownloadOptions): AsyncIterable<Uint8Array> => ({
    async *[Symbol.asyncIterator]() {
      let received = 0;
      for (const [index, part] of parts.entries()) {
        if (index > 0 && wait) await wait();
        if (options.signal.aborted) throw abortError();
        received += part.length;
        options.onProgress?.(received);
        yield part;
      }
      if (wait && failure) await wait();
      if (options.signal.aborted) throw abortError();
      if (failure) throw failure instanceof Error ? failure : new SaveError(failure);
    },
  });
}

/** Gathers `chunks` into one file named `name`; rejects with an `AbortError` once `signal` aborts. */
async function gather(name: string, chunks: AsyncIterable<Uint8Array>, signal: AbortSignal): Promise<File> {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  for await (const chunk of chunks) {
    if (signal.aborted) throw abortError();
    parts.push(new Uint8Array(chunk));
  }
  if (signal.aborted) throw abortError();
  return new File(parts, name);
}

/**
 * A `memori` folder in memory: `files` by name. `choose` makes it `ready` as `folderName` (`memori`, as the adapter
 * names the folder it keeps), `allow` makes the remembered folder `ready` under its own name (each answers what a test
 * sets with `mockImplementationOnce` instead), `save` never overwrites (a taken name gets `copyName`'s), and a save
 * that fails or is cancelled leaves nothing.
 */
export function fakeFolder({
  supported = true,
  state = { kind: 'none' },
  folderName = 'memori',
}: { supported?: boolean; state?: MemoriState; folderName?: string } = {}) {
  const files = new Map<string, File>();
  const memory: { state: MemoriState } = { state: supported ? state : { kind: 'unsupported' } };
  const ready = (name: string): Promise<MemoriState> => {
    memory.state = { kind: 'ready', name };
    return Promise.resolve(memory.state);
  };
  const folder = {
    supported: vi.fn(() => supported),
    current: vi.fn(() => Promise.resolve(memory.state)),
    choose: vi.fn(() => ready(folderName)),
    allow: vi.fn(() => ready('name' in memory.state ? memory.state.name : folderName)),
    find: vi.fn((name: string, size: number) => {
      const file = files.get(name);
      return Promise.resolve(file && file.size === size ? file : null);
    }),
    save: vi.fn(async (name: string, chunks: AsyncIterable<Uint8Array>, signal: AbortSignal) => {
      const gathered = await gather(name, chunks, signal);
      let saved = name;
      for (let n = 2; files.has(saved); n += 1) saved = copyName(name, n);
      const file = new File([gathered], saved);
      files.set(saved, file);
      return { name: saved, file };
    }),
    forget: vi.fn(() => {
      memory.state = { kind: 'none' };
      return Promise.resolve();
    }),
  } satisfies MemoriFolder;
  return { folder, files, memory };
}

/** A browser's download in memory: each download's name and file, in order. */
export function fakeDevice() {
  const downloads: { name: string; file: File }[] = [];
  const device = {
    download: vi.fn(async (name: string, chunks: AsyncIterable<Uint8Array>, signal: AbortSignal) => {
      const file = await gather(name, chunks, signal);
      downloads.push({ name, file });
      return file;
    }),
  } satisfies DeviceDownload;
  return { device, downloads };
}

/** A fake cloud's type. */
export type FakeCloud = ReturnType<typeof fakeCloud>;

/** A fake connector whose QR sign-in waits for the test: `handlers()` are the page's, `finish`/`fail` end it. */
export function fakeConnector() {
  let current: {
    handlers: QrSignInHandlers;
    resolve: (cloud: TelegramCloud) => void;
    reject: (e: Error) => void;
  } | null = null;
  let resumeAnswer: { ok: true; cloud: TelegramCloud } | { ok: false; failure: ResumeFailure } = {
    ok: true,
    cloud: fakeCloud(),
  };
  const connector = {
    signInWithQr: vi.fn(
      (handlers: QrSignInHandlers) =>
        new Promise<TelegramCloud>((resolve, reject) => {
          current = { handlers, resolve, reject };
          handlers.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
    ),
    resume: vi.fn((_session: string) => Promise.resolve(resumeAnswer)),
  } satisfies TelegramConnector;
  const running = () => {
    if (!current) throw new Error('No sign-in is running');
    return current;
  };
  return {
    connector,
    /** The page's handlers of the running sign-in. */
    handlers: () => running().handlers,
    /** Telegram gives a QR link. */
    qr: (link: string) => running().handlers.onQr(link, new Date(Date.now() + 30_000)),
    /**
     * Telegram asks for the cloud password; resolves with what the page sends, rejects when the page cancels (marked
     * handled, as mtcute handles it, so a test needn't await it).
     */
    askPassword: (hint: string | null, retry = false) => {
      const answer = running().handlers.askPassword(hint, retry);
      answer.catch(() => undefined);
      return answer;
    },
    /** The sign-in finishes with `cloud`. */
    finish: (cloud: TelegramCloud = fakeCloud()) => running().resolve(cloud),
    /** The sign-in fails. */
    fail: () => running().reject(new Error('Telegram refused')),
    /** What `resume` answers next. */
    resumeWith: (answer: typeof resumeAnswer) => {
      resumeAnswer = answer;
    },
  };
}

/**
 * A fake lock: `lock` keeps the session with its passphrase and user under an opaque envelope id, which holds neither;
 * `unlock` opens only with the same passphrase and user, else null.
 */
export function fakeLock() {
  const locked = new Map<string, { session: string; passphrase: string; userId: string }>();
  return {
    lock: vi.fn((session: string, passphrase: string, userId: string) => {
      const envelope = `envelope-${String(locked.size + 1)}`;
      locked.set(envelope, { session, passphrase, userId });
      return Promise.resolve(envelope);
    }),
    unlock: vi.fn((envelope: string, passphrase: string, userId: string) => {
      const entry = locked.get(envelope);
      return Promise.resolve(
        entry && entry.passphrase === passphrase && entry.userId === userId ? entry.session : null,
      );
    }),
  } satisfies SessionLock;
}

/** A vault in memory: the kept envelope, and each action's next answer when a test overrides it. */
export function fakeVault(kept: string | null = null) {
  const state: { envelope: string | null } = { envelope: kept };
  const vault = {
    save: vi.fn((envelope: string): Promise<SaveSessionResult> => {
      state.envelope = envelope;
      return Promise.resolve({ ok: true });
    }),
    open: vi.fn((): Promise<OpenSessionResult> =>
      Promise.resolve(state.envelope ? { ok: true, envelope: state.envelope } : { ok: false, error: 'none' }),
    ),
    forget: vi.fn((): Promise<ForgetSessionResult> => {
      state.envelope = null;
      return Promise.resolve({ ok: true });
    }),
  } satisfies SessionVault;
  return { vault, state };
}
