// The `memori` folder in fake mode (#700, ADR-0069 §12): the real `fileSystemMemoriFolder`, with the folder picker and
// the browser's answers about access taken from the end-to-end tests' controls (`FakeTelegramControl`), as no test can
// click a real picker. The folder handed over is in the browser's own private folder (the origin private file system),
// which the tests read back byte for byte; the handle is kept in the real IndexedDB store. Only fake mode uses it.
import type { MemoriFolder } from '../application/ports';
import { MEMORI_FOLDER } from '../domain/saving';
import { fakeTelegramControl, type FakeTelegramControl } from './fake-control';
import {
  fileSystemMemoriFolder,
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

/**
 * A `MemoriFolder` for the end-to-end tests, steered by `control` (default: `window.__xomoniFakeTelegram`, read at each
 * step): `memoriPick` says what the picker hands over or how it ends, `memoriPermission` what the browser answers
 * about access to the kept folder, `memoriUnsupported` turns the folder off. Access, once given in this page (a folder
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
      return picked;
    },
    queryPermission: () => Promise.resolve(given ? 'granted' : asked()),
    requestPermission: () => {
      if (asked() !== 'denied') given = true;
      return Promise.resolve(given ? 'granted' : 'denied');
    },
    ...(deps.store ? { store: deps.store } : {}),
  });
}
