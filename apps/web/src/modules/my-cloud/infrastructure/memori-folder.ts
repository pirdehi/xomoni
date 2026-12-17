// The person's `memori` folder in this browser (#700, ADR-0069 §7), through the File System Access API of Chromium on
// a computer. Only the folder's handle is kept, in this site's IndexedDB (`MEMORI_HANDLE_STORE`); never a file's name
// or bytes. Nothing in the folder is overwritten or deleted, except the partial file `save` itself made and was
// writing when it failed or was cancelled.
import type { MemoriFolder, MemoriState, SavedFile } from '../application/ports';
import { MEMORI_FOLDER, SaveError, copyName } from '../domain/saving';

/** The part of a `FileSystemWritableFileStream` a save uses. */
export interface MemoriWritable {
  write(data: BufferSource): Promise<void>;
  close(): Promise<void>;
  abort(reason?: unknown): Promise<void>;
}

/** The part of a `FileSystemFileHandle` the folder uses. */
export interface MemoriFileHandle {
  readonly kind: 'file';
  readonly name: string;
  getFile(): Promise<File>;
  createWritable(options?: { keepExistingData?: boolean }): Promise<MemoriWritable>;
}

/** What the browser says about the page's access to a folder. */
export type FolderPermission = 'granted' | 'prompt' | 'denied';

/**
 * The part of a `FileSystemDirectoryHandle` the folder uses. `queryPermission` and `requestPermission` are Chromium's
 * and not in TypeScript's DOM types; a handle without them (the origin private file system's, in other browsers) is
 * always allowed.
 */
export interface MemoriDirectory {
  readonly kind: 'directory';
  readonly name: string;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<MemoriDirectory>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<MemoriFileHandle>;
  removeEntry(name: string): Promise<void>;
  queryPermission?(descriptor: { mode: 'readwrite' }): Promise<FolderPermission>;
  requestPermission?(descriptor: { mode: 'readwrite' }): Promise<FolderPermission>;
}

/** Where the folder's handle is kept between visits: one value, the handle, and nothing else. */
export interface FolderHandleStore {
  /** The kept value: the handle, `undefined` when none, or anything an older version kept. */
  get(): Promise<unknown>;
  set(directory: MemoriDirectory): Promise<void>;
  remove(): Promise<void>;
}

/** What `fileSystemMemoriFolder` uses. Each defaults to the browser's own; tests and the e2e fake replace them. */
export interface MemoriFolderOptions {
  /** Whether this browser can keep a folder. Default: it has `showDirectoryPicker` (Chromium on a computer). */
  supported?: () => boolean;
  /**
   * Shows the folder picker; called before any `await` of the click that asks for it. Rejects with `AbortError` when
   * the person closes it. Default: `showDirectoryPicker({ id: 'xomoni-memori', mode: 'readwrite' })`.
   */
  pickDirectory?: () => Promise<MemoriDirectory>;
  /** The access the page has to a folder now, asking nobody. Default: the handle's `queryPermission`. */
  queryPermission?: (directory: MemoriDirectory) => Promise<FolderPermission>;
  /** Asks the person for access again, right after a click. Default: the handle's `requestPermission`. */
  requestPermission?: (directory: MemoriDirectory) => Promise<FolderPermission>;
  /** Where the handle is kept. Default: `indexedDbFolderStore()`. */
  store?: FolderHandleStore;
}

/**
 * Where the folder's handle is kept in this site's IndexedDB: database `xomoni-my-cloud`, object store `memori`, key
 * `folder`. The database holds this one value and nothing else (S700-15).
 */
export const MEMORI_HANDLE_STORE = { database: 'xomoni-my-cloud', store: 'memori', key: 'folder' } as const;

/** The picker's id: Chromium opens it where the person last chose a folder for Cloud. */
const PICKER_ID = 'xomoni-memori';

/** The most copies of one name `save` looks through: `name (999).ext` is the last. */
export const COPIES_MAX = 999;

const READ_WRITE = { mode: 'readwrite' } as const;

/** Errors by which the browser refuses access: the person said no, or the page asked without a click. */
const DENIED = new Set(['NotAllowedError', 'SecurityError']);

/** Chromium's `showDirectoryPicker`, which TypeScript's DOM types don't have. */
interface PickerScope {
  showDirectoryPicker(options: { id: string; mode: 'readwrite' }): Promise<MemoriDirectory>;
}

function hasPicker(scope: object): scope is PickerScope {
  return 'showDirectoryPicker' in scope && typeof scope.showDirectoryPicker === 'function';
}

function nameOf(error: unknown): string {
  return typeof error === 'object' && error !== null && 'name' in error && typeof error.name === 'string'
    ? error.name
    : '';
}

function isMemoriDirectory(value: unknown): value is MemoriDirectory {
  return (
    typeof value === 'object' &&
    value !== null &&
    'kind' in value &&
    value.kind === 'directory' &&
    'name' in value &&
    typeof value.name === 'string' &&
    'getFileHandle' in value &&
    typeof value.getFileHandle === 'function'
  );
}

/** A failure of the folder itself as a `SaveError`: `folder-denied` when the browser refused access, else `folder-failed`. */
function folderError(error: unknown): SaveError {
  if (error instanceof SaveError) return error;
  return new SaveError({ kind: DENIED.has(nameOf(error)) ? 'folder-denied' : 'folder-failed' });
}

/**
 * A failure of `getFileHandle` as a `SaveError`. Chromium answers a name it won't let a site use with a `TypeError`
 * ("Name is not allowed"): the types Safe Browsing rates dangerous on its platform, such as `.ini` and `.dll` on
 * Windows. It checks the name on every lookup, with `create` or without, so that is `name-refused` (#731) wherever
 * it comes; any other failure is `folderError`'s.
 */
function handleError(error: unknown): SaveError {
  return nameOf(error) === 'TypeError' ? new SaveError({ kind: 'name-refused' }) : folderError(error);
}

function cancelled(): DOMException {
  return new DOMException('The save was cancelled.', 'AbortError');
}

/** A failure of the bytes' source (Telegram's download), kept apart from the folder's own so it passes on unchanged. */
class SourceFailure extends Error {
  constructor(readonly source: unknown) {
    super('The bytes to save failed.');
  }
}

/** `chunks`, with any failure of theirs wrapped in a `SourceFailure`. Stopping early stops `chunks` too. */
async function* fromSource(chunks: AsyncIterable<Uint8Array>): AsyncGenerator<Uint8Array, void, undefined> {
  try {
    yield* chunks;
  } catch (error) {
    throw new SourceFailure(error);
  }
}

/** `chunk` as the `BufferSource` the File System Access API takes, copied only when its memory is shared. */
function bufferOf(chunk: Uint8Array): Uint8Array<ArrayBuffer> {
  const { buffer } = chunk;
  return buffer instanceof ArrayBuffer
    ? new Uint8Array(buffer, chunk.byteOffset, chunk.byteLength)
    : new Uint8Array(chunk);
}

function showPicker(): Promise<MemoriDirectory> {
  if (typeof window === 'undefined' || !hasPicker(window)) {
    return Promise.reject(new DOMException('This browser keeps no folder.', 'NotSupportedError'));
  }
  return window.showDirectoryPicker({ id: PICKER_ID, mode: 'readwrite' });
}

/** Runs one request in the handle store and settles once its transaction has. */
async function inStore<T>(
  factory: () => IDBFactory,
  mode: IDBTransactionMode,
  request: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const opening = factory().open(MEMORI_HANDLE_STORE.database, 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore(MEMORI_HANDLE_STORE.store);
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error ?? new Error('IndexedDB did not open.'));
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(MEMORI_HANDLE_STORE.store, mode);
      const pending = request(transaction.objectStore(MEMORI_HANDLE_STORE.store));
      transaction.oncomplete = () => resolve(pending.result);
      transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB failed.'));
      transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB gave up.'));
    });
  } finally {
    database.close();
  }
}

/**
 * The folder's handle in this site's IndexedDB (`MEMORI_HANDLE_STORE`). Chromium keeps a directory handle there as it
 * is, so the next visit finds the same folder; the browser then asks for access again unless the person allowed it on
 * every visit. `factory` is the browser's `indexedDB` unless a test gives another.
 */
export function indexedDbFolderStore(factory: () => IDBFactory = () => indexedDB): FolderHandleStore {
  const { key } = MEMORI_HANDLE_STORE;
  return {
    get: () => inStore<unknown>(factory, 'readonly', (store) => store.get(key)),
    set: async (directory) => {
      await inStore(factory, 'readwrite', (store) => store.put(directory, key));
    },
    remove: () => inStore(factory, 'readwrite', (store) => store.delete(key)),
  };
}

/**
 * The `memori` folder through the File System Access API (`MemoriFolder`).
 *
 * - `choose` shows the picker at once (it must run before any `await` of the click). A folder named `memori`, in any
 *   case, is used as it is; inside any other, `memori` is found or made. Only that `memori` folder's handle is kept,
 *   so after a restart the browser asks again for `memori` alone, never the folder around it. Its `name` in
 *   `MemoriState` is that folder's own (`memori`). Closing the picker rejects with `AbortError`; a refusal with
 *   `SaveError` `folder-denied`; any other failure with `folder-failed`. A handle the store can't keep still works
 *   until the page closes.
 * - `current` is `none` before a folder is chosen, `ready` while the page has access, else `needs-permission`;
 *   `allow` asks for access again (right after a click) and rejects with `folder-denied` when it isn't given.
 * - `find` and `save` need the folder ready, else reject with `folder-denied`. `find` gives the file of exactly that
 *   name and size, or null.
 * - `save` never opens a file that is there: it takes the first name of `name`, `copyName(name, 2)` …
 *   `copyName(name, COPIES_MAX)` with no entry, makes that file and writes the chunks to it as they come (Chromium
 *   writes to a hidden swap file and puts it in place on `close`). On a failure or a cancel it removes the file it
 *   made, and rethrows: the chunks' own failure (`SaveError` from Telegram, `AbortError`) as it is; `AbortError` once
 *   `signal` aborted; `folder-denied` for an access refused; `folder-failed` for anything else of the folder (full,
 *   moved, read-only, blocked by Safe Browsing on `close`).
 * - A name the browser won't let a site use in a folder (Chromium's `TypeError` from `getFileHandle`, for the types
 *   Safe Browsing rates dangerous on the platform, such as `.ini` on Windows) rejects `find` and `save` with
 *   `name-refused` (#731) before anything is made.
 * - `forget` drops the kept handle.
 */
export function fileSystemMemoriFolder(options: MemoriFolderOptions = {}): MemoriFolder {
  const isSupported = options.supported ?? (() => typeof window !== 'undefined' && hasPicker(window));
  const pickDirectory = options.pickDirectory ?? showPicker;
  const queryPermission =
    options.queryPermission ??
    ((directory) => directory.queryPermission?.(READ_WRITE) ?? Promise.resolve<FolderPermission>('granted'));
  const requestPermission =
    options.requestPermission ??
    ((directory) => directory.requestPermission?.(READ_WRITE) ?? Promise.resolve<FolderPermission>('granted'));
  const store = options.store ?? indexedDbFolderStore();
  /** The folder in use: `undefined` until the store is read, null when none is kept. */
  let kept: MemoriDirectory | null | undefined;

  async function remembered(): Promise<MemoriDirectory | null> {
    if (kept === undefined) {
      const value = await store.get();
      kept = isMemoriDirectory(value) ? value : null;
    }
    return kept;
  }

  async function permissionOf(directory: MemoriDirectory): Promise<FolderPermission> {
    try {
      return await queryPermission(directory);
    } catch (error) {
      throw folderError(error);
    }
  }

  /** The folder, with access: else `folder-denied`, as nothing can be read or written without it. */
  async function ready(): Promise<MemoriDirectory> {
    const directory = await remembered();
    if (!directory || (await permissionOf(directory)) !== 'granted') throw new SaveError({ kind: 'folder-denied' });
    return directory;
  }

  /** The first of `name`, `name (2)` … with no entry in `directory`. */
  async function freeName(directory: MemoriDirectory, name: string): Promise<string> {
    for (let n = 1; n <= COPIES_MAX; n += 1) {
      const candidate = n === 1 ? name : copyName(name, n);
      try {
        await directory.getFileHandle(candidate);
      } catch (error) {
        if (nameOf(error) === 'NotFoundError') return candidate;
        // A folder of that name (`TypeMismatchError`) takes the name too.
        if (nameOf(error) !== 'TypeMismatchError') throw handleError(error);
      }
    }
    throw new SaveError({ kind: 'folder-failed' });
  }

  return {
    supported: () => isSupported(),

    async current(): Promise<MemoriState> {
      if (!isSupported()) return { kind: 'unsupported' };
      const directory = await remembered();
      if (!directory) return { kind: 'none' };
      const permission = await permissionOf(directory);
      return { kind: permission === 'granted' ? 'ready' : 'needs-permission', name: directory.name };
    },

    async choose(): Promise<MemoriState> {
      if (!isSupported()) return { kind: 'unsupported' };
      let memori: MemoriDirectory;
      try {
        // Called before any await: the browser shows its picker only right after a click.
        const picked = await pickDirectory();
        memori =
          picked.name.toLowerCase() === MEMORI_FOLDER
            ? picked
            : await picked.getDirectoryHandle(MEMORI_FOLDER, { create: true });
      } catch (error) {
        if (nameOf(error) === 'AbortError') throw error;
        throw folderError(error);
      }
      kept = memori;
      try {
        await store.set(memori);
      } catch {
        // Not kept: the folder works until the page closes, and the next visit asks for one again.
      }
      return { kind: 'ready', name: memori.name };
    },

    async allow(): Promise<MemoriState> {
      if (!isSupported()) return { kind: 'unsupported' };
      // The kept handle at once when there is one, so the browser still counts the click.
      const directory = kept === undefined ? await remembered() : kept;
      if (!directory) return { kind: 'none' };
      let permission: FolderPermission;
      try {
        permission = await requestPermission(directory);
      } catch (error) {
        throw folderError(error);
      }
      if (permission !== 'granted') throw new SaveError({ kind: 'folder-denied' });
      return { kind: 'ready', name: directory.name };
    },

    async find(name: string, size: number): Promise<File | null> {
      const directory = await ready();
      let handle: MemoriFileHandle;
      try {
        handle = await directory.getFileHandle(name);
      } catch (error) {
        const kind = nameOf(error);
        if (kind === 'NotFoundError' || kind === 'TypeMismatchError') return null;
        throw handleError(error);
      }
      try {
        const file = await handle.getFile();
        return file.size === size ? file : null;
      } catch (error) {
        const kind = nameOf(error);
        if (kind === 'NotFoundError' || kind === 'TypeMismatchError') return null;
        throw folderError(error);
      }
    },

    async save(name: string, chunks: AsyncIterable<Uint8Array>, signal: AbortSignal): Promise<SavedFile> {
      // A function, so TypeScript doesn't take `aborted` as still false after the awaits below.
      const aborted = () => signal.aborted;
      if (aborted()) throw cancelled();
      const directory = await ready();
      const free = await freeName(directory, name);
      let handle: MemoriFileHandle | null = null;
      let writable: MemoriWritable | null = null;
      try {
        handle = await directory.getFileHandle(free, { create: true }).catch((error: unknown) => {
          throw handleError(error);
        });
        writable = await handle.createWritable({ keepExistingData: false });
        for await (const chunk of fromSource(chunks)) {
          if (aborted()) throw cancelled();
          await writable.write(bufferOf(chunk));
        }
        if (aborted()) throw cancelled();
        const closing = writable;
        writable = null;
        await closing.close();
      } catch (error) {
        await writable?.abort().catch(() => undefined);
        if (handle) await directory.removeEntry(free).catch(() => undefined);
        if (error instanceof SourceFailure) throw error.source;
        // An abort of the folder's own (Safe Browsing on `close`) is a failure, unless the person cancelled.
        if (aborted()) throw cancelled();
        throw folderError(error);
      }
      try {
        return { name: free, file: await handle.getFile() };
      } catch (error) {
        throw folderError(error);
      }
    },

    async forget(): Promise<void> {
      kept = null;
      await store.remove();
    },
  };
}
