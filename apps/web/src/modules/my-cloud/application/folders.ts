// Folders in My Cloud (#702, ADR-0069 §6), in the browser: reading the person's folder index from their own Saved
// Messages, changing it without undoing another device's change, and reading a folder's files. Pure over its port: the
// open connection (`TelegramCloud`). The index, the folders' names and which file is in which never reach Xomoni's
// server. Which folder is open, the order of the person's changes and the uploads that go into a folder are the page's
// (`client/`, `ui/`).
import { FILES_PER_PAGE, type FilesCursor, ListFilesError } from '../domain/files';
import {
  EMPTY_FOLDER_INDEX,
  FOLDER_INDEX_MAX_BYTES,
  type FolderChange,
  type FolderChangeProblem,
  FolderError,
  type FolderFailure,
  type FolderIndex,
  applyFolderChange,
  readFolderIndex,
  writeFolderIndex,
} from '../domain/folders';
import { EMPTY_PAGES_PER_READ, type ReadFilesOutcome } from './files';
import type { StoredFolderIndex, TelegramCloud } from './ports';

/**
 * The most files named `FOLDER_INDEX_NAME` read, newest first, to find My Cloud's own index: a file of that name that
 * isn't My Cloud's (forwarded from someone, or another app's) is stepped past, so it never hides the person's folders.
 */
export const FOLDER_INDEX_CANDIDATES = 5;

/** What loading the folders came to. */
export type LoadFoldersOutcome =
  /**
   * The folders, and the stored index a change replaces: its message when it was read as My Cloud's index, else null,
   * so a file of that name that isn't My Cloud's is never deleted. No index, or one that isn't My Cloud's, is no folder.
   */
  | { kind: 'ready'; index: FolderIndex; replaces: number | null }
  /** An index written by a newer Xomoni: its folders can't be shown here, and it is never written over. */
  | { kind: 'newer' }
  /** Telegram's reason the index couldn't be read, or `network` for any other error. */
  | { kind: 'failed'; failure: FolderFailure };

/** A failure as a `FolderError` names it, else `network`: nothing else says what happened. */
function folderFailure(error: unknown): FolderFailure {
  return error instanceof FolderError ? error.failure : { kind: 'network' };
}

/** A stored file of the index's name, read strictly: one too large or not UTF-8 (no `text`) isn't My Cloud's. */
function readStored(stored: StoredFolderIndex) {
  return stored.text === null ? ({ kind: 'foreign' } as const) : readFolderIndex(stored.text);
}

/**
 * The person's folders: the newest file named `FOLDER_INDEX_NAME` in Saved Messages that reads as My Cloud's index
 * (`readFolderIndex`), or as a newer Xomoni's, looking back past up to `FOLDER_INDEX_CANDIDATES` files of that name.
 * A file that is too large, isn't UTF-8 or isn't My Cloud's is stepped past, and never replaced. None of them My
 * Cloud's is no folder.
 */
export async function loadFolders(cloud: Pick<TelegramCloud, 'loadFolderIndex'>): Promise<LoadFoldersOutcome> {
  let before: number | null = null;
  try {
    for (let read = 0; read < FOLDER_INDEX_CANDIDATES; read += 1) {
      const stored: StoredFolderIndex | null = await (before === null
        ? cloud.loadFolderIndex()
        : cloud.loadFolderIndex(before));
      if (stored === null) break;
      const found = readStored(stored);
      if (found.kind === 'index') return { kind: 'ready', index: found.index, replaces: stored.id };
      if (found.kind === 'newer') return { kind: 'newer' };
      before = stored.id;
    }
  } catch (error) {
    return { kind: 'failed', failure: folderFailure(error) };
  }
  return { kind: 'ready', index: EMPTY_FOLDER_INDEX, replaces: null };
}

/** What a change to the folders came to. */
export type ChangeFoldersOutcome =
  /** Kept. `index` is the folders after it: the newest index read, with every other device's change, and this one. */
  | { kind: 'changed'; index: FolderIndex }
  /**
   * Refused, with nothing written: the change's own problem, or the index grown past `FOLDER_INDEX_MAX_BYTES`
   * (`full`). `index` is the newest index read, so the page shows what made the change fail, such as a folder deleted
   * or named so on another device.
   */
  | { kind: 'refused'; problem: FolderChangeProblem | 'full'; index: FolderIndex }
  /** Refused, with nothing written: the index is a newer Xomoni's, never written over. */
  | { kind: 'refused'; problem: 'newer'; index: null }
  /** Telegram's reason, or `network` for any other error. The change may not be kept: trying it again is safe. */
  | { kind: 'failed'; failure: FolderFailure };

/** The size of `text` in UTF-8. */
function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

/**
 * Makes `change`, never on top of another device's: the newest index is read first, the change applied to it
 * (`applyFolderChange`), and the result sent as a new index that replaces the one read (`saveFolderIndex`). A change
 * that changes nothing, such as one already made whose answer was lost, writes nothing.
 */
export async function changeFolders(
  cloud: Pick<TelegramCloud, 'loadFolderIndex' | 'saveFolderIndex'>,
  change: FolderChange,
): Promise<ChangeFoldersOutcome> {
  const loaded = await loadFolders(cloud);
  if (loaded.kind === 'failed') return loaded;
  if (loaded.kind === 'newer') return { kind: 'refused', problem: 'newer', index: null };
  const applied = applyFolderChange(loaded.index, change);
  if (!applied.ok) return { kind: 'refused', problem: applied.problem, index: loaded.index };
  const text = writeFolderIndex(applied.index);
  if (text === writeFolderIndex(loaded.index)) return { kind: 'changed', index: applied.index };
  if (utf8Bytes(text) > FOLDER_INDEX_MAX_BYTES) return { kind: 'refused', problem: 'full', index: loaded.index };
  try {
    await cloud.saveFolderIndex(text, loaded.replaces);
  } catch (error) {
    return { kind: 'failed', failure: folderFailure(error) };
  }
  return { kind: 'changed', index: applied.index };
}

/**
 * The next page of a folder's files, newest first: the folder holds the messages `ids`, and `cursor` is the oldest id
 * already asked for (null for the newest). The next `FILES_PER_PAGE` ids below it are read (`filesById`); a message gone
 * from Saved Messages, or no longer a file, is left out. The page's `next` is the oldest id it asked for while older
 * ones are left, else null. A page whose files are all gone is read past, up to `EMPTY_PAGES_PER_READ` calls. A failure
 * that isn't a `ListFilesError` reads as `network`.
 */
export async function readFolderFiles(
  cloud: Pick<TelegramCloud, 'filesById'>,
  ids: readonly number[],
  cursor: FilesCursor,
): Promise<ReadFilesOutcome> {
  const newestFirst = [...new Set(ids)].sort((a, b) => b - a);
  let from = cursor;
  try {
    for (let call = 1; ; call += 1) {
      const below = from === null ? newestFirst : newestFirst.filter((id) => from !== null && id < from);
      const asked = below.slice(0, FILES_PER_PAGE);
      if (asked.length === 0) return { ok: true, page: { files: [], next: null } };
      const next = below.length > asked.length ? (asked[asked.length - 1] ?? null) : null;
      const files = [...(await cloud.filesById(asked))].sort((a, b) => b.id - a.id);
      if (files.length > 0 || next === null || call >= EMPTY_PAGES_PER_READ) return { ok: true, page: { files, next } };
      from = next;
    }
  } catch (error) {
    return { ok: false, failure: error instanceof ListFilesError ? error.failure : { kind: 'network' } };
  }
}
