// The `memori` folder in fake mode (#700, ADR-0069 §12): the real `fileSystemMemoriFolder`, with the folder picker and
// the browser's answers about access taken from the end-to-end tests' controls (`FakeTelegramControl`), as no test can
// click a real picker. The folder handed over is in the browser's own private folder (the origin private file system),
// which the tests read back byte for byte; the handle is kept in the real IndexedDB store. The private folder has no
// names it refuses, so the names Chromium refuses on Windows (#731) are refused by a thin wrapper around its handles.
// Only fake mode uses it.
import type { MemoriFolder } from '../application/ports';
import { MEMORI_FOLDER } from '../domain/saving';
import { fakeTelegramControl, type FakeTelegramControl } from './fake-control';
import {
  fileSystemMemoriFolder,
  indexedDbFolderStore,
  type FolderHandleStore,
  type FolderPermission,
  type MemoriDirectory,
} from './memori-folder';

/** What the fake folder uses besides the controls. Each defaults to the browser's own; unit tests replace them. */
export interface FakeMemoriDeps {
  /** The browser's private folder. Default: `navigator.storage.getDirectory()`. */
  root?: () => Promise<MemoriDirectory>;
  /** Where the folder's handle is kept. Default: the real store, `indexedDbFolderStore()`. */
  store?: FolderHandleStore;
}

/** True for a value that looks like a directory handle: what the store keeps. */
function isDirectory(value: unknown): value is MemoriDirectory {
  return (
    typeof value === 'object' &&
    value !== null &&
    'kind' in value &&
    value.kind === 'directory' &&
    'getFileHandle' in value &&
    typeof value.getFileHandle === 'function'
  );
}

/** True when `name`'s extension, after its last dot, is one of `refused` (no dot, any case). */
function isRefusedName(name: string, refused: readonly string[]): boolean {
  const dot = name.lastIndexOf('.');
  if (dot < 0) return false;
  const extension = name.slice(dot + 1).toLowerCase();
  return refused.some((each) => each.replace(/^\./, '').toLowerCase() === extension);
}

/**
 * Wraps the private folder's directory handles so that `getFileHandle` of a name with a refused extension throws
 * Chromium's `TypeError` ("Name is not allowed"), with `create` or without, as Chromium checks every lookup (#731).
 * `refused` is read at each call. `raw` keeps each wrapper's own handle, which is what IndexedDB stores.
 */
function refusing(
  directory: MemoriDirectory,
  refused: () => readonly string[],
  raw: WeakMap<MemoriDirectory, MemoriDirectory>,
): MemoriDirectory {
  const wrapped: MemoriDirectory = {
    kind: 'directory',
    name: directory.name,
    getDirectoryHandle: async (name, options) =>
      refusing(await directory.getDirectoryHandle(name, options), refused, raw),
    getFileHandle: (name, options) =>
      isRefusedName(name, refused())
        ? Promise.reject(new TypeError('Name is not allowed.'))
        : directory.getFileHandle(name, options),
    removeEntry: (name) => directory.removeEntry(name),
  };
  raw.set(wrapped, directory);
  return wrapped;
}

/**
 * A `MemoriFolder` for the end-to-end tests, steered by `control` (default: `window.__xomoniFakeTelegram`, read at each
 * step): `memoriPick` says what the picker hands over or how it ends, `memoriPermission` what the browser answers
 * about access to the kept folder, `memoriUnsupported` turns the folder off, `memoriRefusedExtensions` names the kinds
 * of file the folder refuses as Chromium does on Windows (#731). Access, once given in this page (a folder
 * chosen, or allowed again), lasts until the page reloads, as a browser forgets it on a restart. Everything else is
 * the real adapter's, saving and finding included.
 */
export function fakeMemoriFolder(
  control: () => FakeTelegramControl | undefined = fakeTelegramControl,
  deps: FakeMemoriDeps = {},
): MemoriFolder {
  const root = deps.root ?? (() => navigator.storage.getDirectory());
  let given = false;
  const asked = (): FolderPermission => control()?.memoriPermission ?? 'granted';
  const raw = new WeakMap<MemoriDirectory, MemoriDirectory>();
  const wrap = (directory: MemoriDirectory) => refusing(directory, () => control()?.memoriRefusedExtensions ?? [], raw);
  const kept = deps.store ?? indexedDbFolderStore();
  /** The kept handle is the private folder's own, so IndexedDB can store it; it is wrapped again when read. */
  const store: FolderHandleStore = {
    get: async () => {
      const value = await kept.get();
      return isDirectory(value) ? wrap(value) : value;
    },
    set: (directory) => kept.set(raw.get(directory) ?? directory),
    remove: () => kept.remove(),
  };
  return fileSystemMemoriFolder({
    supported: () => !control()?.memoriUnsupported,
    async pickDirectory() {
      const pick = control()?.memoriPick ?? 'opfs';
      if (pick === 'cancel') throw new DOMException('The user aborted a request.', 'AbortError');
      if (pick === 'deny') throw new DOMException('The request is not allowed.', 'NotAllowedError');
      const top = await root();
      const picked =
        pick === 'opfs'
          ? top
          : await top.getDirectoryHandle(pick === 'opfs-memori' ? MEMORI_FOLDER : pick.folder, { create: true });
      given = true;
      return wrap(picked);
    },
    queryPermission: () => Promise.resolve(given ? 'granted' : asked()),
    requestPermission: () => {
      if (asked() !== 'denied') given = true;
      return Promise.resolve(given ? 'granted' : 'denied');
    },
    store,
  });
}
