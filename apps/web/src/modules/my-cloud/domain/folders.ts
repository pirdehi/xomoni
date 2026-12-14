// Folders in My Cloud (#702, ADR-0069 §6). The person's folders, and which file is in which, are one small JSON file in
// their own Saved Messages (`FOLDER_INDEX_NAME`), never on Xomoni's server. Pure: the index's format, how it is read
// (strict about what it is, forgiving about what it holds), folder names, and the changes a person makes.
//
// Folders are flat in version 1: a folder holds files, not folders. A file is in one folder at most, and a file in none
// is at the top level. Deleting a folder never deletes a file: its files go back to the top level.
import { FOLDER_INDEX_NAME } from './files';
import { withoutHiddenCharacters } from './names';

/** What the index says it is: My Cloud's. A JSON file that says otherwise isn't read, written over or deleted. */
export const FOLDER_INDEX_APP = 'xomoni-my-cloud';

/** The index's format. An index of a later version was written by a newer Xomoni: read as `newer`, never written over. */
export const FOLDER_INDEX_VERSION = 1;

/**
 * The caption the index is sent with. It holds the file's name, so a text search of Saved Messages finds the index by
 * its caption even where Telegram doesn't search a document's name; and it tells the person who comes across the file
 * what it is and what deleting it does. In English, as Telegram shows it as it is.
 */
export const FOLDER_INDEX_CAPTION = `My Cloud's folders for Xomoni (${FOLDER_INDEX_NAME}). Deleting this file empties your folders in Xomoni; your files stay.`;

/** The largest index read or written: 1 MiB, room for about 100,000 files in folders. */
export const FOLDER_INDEX_MAX_BYTES = 1024 * 1024;

/** The most folders a person keeps. */
export const FOLDERS_MAX = 500;

/** The most characters (code points) in a folder's name. */
export const FOLDER_NAME_MAX = 100;

/** A message id Telegram can give: a positive 32-bit integer. */
const MESSAGE_ID_MAX = 2_147_483_647;

/** A folder's id: made once (`newFolderId`), never shown, kept through a rename. */
const FOLDER_ID = /^[a-z0-9]{12}$/;

/** The characters of a folder's id. */
const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** Control characters, lone surrogates and noncharacters: never part of a folder's name. */
const CONTROL = /[\p{Cc}\p{Cs}\p{Noncharacter_Code_Point}]/gu;

/**
 * Whitespace that isn't a space: a tab; a line feed, vertical tab, form feed or carriage return; the next-line control;
 * the line and paragraph separators. Each becomes a space before the rest of a name is cleaned.
 */
const BREAK = /[\t\n\v\f\r\u0085\u2028\u2029]/gu;

/** One folder. */
export interface Folder {
  /** Its id, `[a-z0-9]{12}`. */
  readonly id: string;
  /** Its name, as `folderName` keeps it. */
  readonly name: string;
  /** The message ids of its files in Saved Messages, ascending, none of them in another folder. */
  readonly files: readonly number[];
}

/** The person's folders, in the order they were made. */
export interface FolderIndex {
  readonly folders: readonly Folder[];
}

/** No folder yet: every file is at the top level. */
export const EMPTY_FOLDER_INDEX: FolderIndex = { folders: [] };

/** What a stored index came to once read. */
export type ReadFolderIndex =
  /** My Cloud's index of this version, with whatever in it was unusable left out. */
  | { kind: 'index'; index: FolderIndex }
  /** My Cloud's index of a later version: its folders can't be shown here, and it must not be written over. */
  | { kind: 'newer' }
  /** Not My Cloud's index (another app's file of that name, or a damaged one): never read, written over or deleted. */
  | { kind: 'foreign' };

/** True for a plain object: not null, not an array. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * True for a message id Telegram can give: an integer from 1 to 2,147,483,647. Anything else is never sent to Telegram,
 * which reads 0 as an offset as "from the newest".
 */
export function isMessageId(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MESSAGE_ID_MAX;
}

/** The size of `text` in UTF-8. */
function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

/**
 * Reads a stored index. Strict about what it is: JSON of at most `FOLDER_INDEX_MAX_BYTES`, an object whose `app` is
 * `FOLDER_INDEX_APP` and whose `version` is a whole number (a later one is `newer`), with a `folders` array; anything
 * else is `foreign`. Forgiving about what it holds, so one bad entry never costs the rest: a folder without a valid id
 * (or with one already seen), or with no name left once `folderName` has cleaned it, is left out, its files back at the
 * top level; a name over `FOLDER_NAME_MAX` is cut; folders past `FOLDERS_MAX` are left out; a file id that isn't a
 * message id, or that an earlier folder already holds, is left out. Unknown fields are ignored.
 */
export function readFolderIndex(text: string): ReadFolderIndex {
  if (utf8Bytes(text) > FOLDER_INDEX_MAX_BYTES) return { kind: 'foreign' };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { kind: 'foreign' };
  }
  if (!isRecord(data) || data.app !== FOLDER_INDEX_APP) return { kind: 'foreign' };
  const { version } = data;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) return { kind: 'foreign' };
  if (version > FOLDER_INDEX_VERSION) return { kind: 'newer' };
  if (!Array.isArray(data.folders)) return { kind: 'foreign' };
  const ids = new Set<string>();
  const placed = new Set<number>();
  const folders: Folder[] = [];
  for (const entry of data.folders as unknown[]) {
    if (folders.length === FOLDERS_MAX) break;
    if (!isRecord(entry) || typeof entry.id !== 'string' || !FOLDER_ID.test(entry.id) || ids.has(entry.id)) continue;
    if (typeof entry.name !== 'string') continue;
    // Cleaned again after the cut, which may leave a space or a joiner at the end.
    const name = folderName(Array.from(folderName(entry.name)).slice(0, FOLDER_NAME_MAX).join(''));
    if (name === '') continue;
    const files = (Array.isArray(entry.files) ? (entry.files as unknown[]) : []).filter(
      (id): id is number => isMessageId(id) && !placed.has(id),
    );
    const unique = [...new Set(files)].sort((a, b) => a - b);
    for (const id of unique) placed.add(id);
    ids.add(entry.id);
    folders.push({ id: entry.id, name, files: unique });
  }
  return { kind: 'index', index: { folders } };
}

/** The index as stored: compact JSON, its folders in order, each folder's files ascending. */
export function writeFolderIndex(index: FolderIndex): string {
  return JSON.stringify({
    app: FOLDER_INDEX_APP,
    version: FOLDER_INDEX_VERSION,
    folders: index.folders.map(({ id, name, files }) => ({ id, name, files: [...files].sort((a, b) => a - b) })),
  });
}

/**
 * A folder's name as kept: in NFC; a tab or a line or page break (`BREAK`) a space, so a name pasted over two lines
 * keeps its words apart; without control characters or the characters that hide in a name (`withoutHiddenCharacters`,
 * which keeps a Persian half-space); every run of spaces one space; trimmed.
 */
export function folderName(name: string): string {
  return withoutHiddenCharacters(name.normalize('NFC').replace(BREAK, ' ').replace(CONTROL, ''))
    .replace(/\s+/gu, ' ')
    .trim();
}

/** The key two names are compared by: the same name in another case is taken. */
function nameKey(name: string): string {
  return folderName(name).toLowerCase();
}

/** Why a folder's name is refused: nothing left once cleaned, longer than `FOLDER_NAME_MAX`, or another folder's. */
export type FolderNameProblem = 'empty' | 'too-long' | 'taken';

/** Checks a name the person typed for a new folder, or for the folder `except` (its own name is never taken). */
export function folderNameProblem(name: string, index: FolderIndex, except?: string): FolderNameProblem | null {
  const clean = folderName(name);
  if (clean === '') return 'empty';
  if (Array.from(clean).length > FOLDER_NAME_MAX) return 'too-long';
  const key = clean.toLowerCase();
  if (index.folders.some((folder) => folder.id !== except && nameKey(folder.name) === key)) return 'taken';
  return null;
}

/**
 * A new folder's id from 12 random bytes (`crypto.getRandomValues`): 12 characters of `[a-z0-9]`. Throws on fewer
 * bytes, as a short id would be a bug.
 */
export function newFolderId(random: Uint8Array): string {
  if (random.length < 12) throw new RangeError('newFolderId needs 12 random bytes');
  return Array.from(random.subarray(0, 12), (byte) => ID_ALPHABET[byte % ID_ALPHABET.length]).join('');
}

/** A change the person makes to their folders. */
export type FolderChange =
  /** Make a folder, with the id the page made for it (`newFolderId`). */
  | { kind: 'create'; id: string; name: string }
  /** Rename a folder. */
  | { kind: 'rename'; id: string; name: string }
  /** Delete a folder; its files go back to the top level. */
  | { kind: 'delete'; id: string }
  /** Put files in a folder, or back at the top level (`to: null`), out of any folder they were in. */
  | { kind: 'move'; files: readonly number[]; to: string | null };

/** Why a change is refused: its name's problem, its folder no longer there, or `FOLDERS_MAX` reached. */
export type FolderChangeProblem = FolderNameProblem | 'gone' | 'too-many';

/** A change applied: the index after it, or why it was refused (the index then unchanged). */
export type FolderChangeResult = { ok: true; index: FolderIndex } | { ok: false; problem: FolderChangeProblem };

/**
 * Applies `change` to `index`. Made to be applied to the newest index just read, so a change made on another device in
 * the meantime is kept, and a change applied twice (after an answer that was lost) changes nothing the second time:
 * - `create` with an id already there succeeds without change if the name is that folder's, else is `taken`;
 * - `delete` of a folder already gone succeeds without change;
 * - `rename` of a folder that is gone, or `move` into one, is `gone`;
 * - `move` takes the files out of every folder, then puts them in `to`; ids that aren't message ids are left out.
 */
export function applyFolderChange(index: FolderIndex, change: FolderChange): FolderChangeResult {
  const { folders } = index;
  switch (change.kind) {
    case 'create': {
      const existing = folders.find((folder) => folder.id === change.id);
      if (existing) {
        return nameKey(existing.name) === nameKey(change.name) ? { ok: true, index } : { ok: false, problem: 'taken' };
      }
      if (!FOLDER_ID.test(change.id)) throw new RangeError('applyFolderChange: a folder id is [a-z0-9]{12}');
      const problem = folderNameProblem(change.name, index);
      if (problem) return { ok: false, problem };
      if (folders.length >= FOLDERS_MAX) return { ok: false, problem: 'too-many' };
      return {
        ok: true,
        index: { folders: [...folders, { id: change.id, name: folderName(change.name), files: [] }] },
      };
    }
    case 'rename': {
      if (!folders.some((folder) => folder.id === change.id)) return { ok: false, problem: 'gone' };
      const problem = folderNameProblem(change.name, index, change.id);
      if (problem) return { ok: false, problem };
      const name = folderName(change.name);
      return {
        ok: true,
        index: { folders: folders.map((folder) => (folder.id === change.id ? { ...folder, name } : folder)) },
      };
    }
    case 'delete':
      return { ok: true, index: { folders: folders.filter((folder) => folder.id !== change.id) } };
    case 'move': {
      if (change.to !== null && !folders.some((folder) => folder.id === change.to))
        return { ok: false, problem: 'gone' };
      const moving = new Set(change.files.filter(isMessageId));
      return {
        ok: true,
        index: {
          folders: folders.map((folder) => {
            const kept = folder.files.filter((id) => !moving.has(id));
            const files = folder.id === change.to ? [...kept, ...moving].sort((a, b) => a - b) : kept;
            return files.length === folder.files.length && files.every((id, i) => id === folder.files[i])
              ? folder
              : { ...folder, files };
          }),
        },
      };
    }
  }
}

/** The folder `fileId` is in, or null at the top level. */
export function folderOf(index: FolderIndex, fileId: number): Folder | null {
  return index.folders.find((folder) => folder.files.includes(fileId)) ?? null;
}

/** Every file id in a folder: the files the top level doesn't show. */
export function filesInFolders(index: FolderIndex): ReadonlySet<number> {
  return new Set(index.folders.flatMap((folder) => folder.files));
}

/** Why reading or writing the index failed: as listing can, or Telegram refused the index file. */
export type FolderFailure =
  /** Telegram asked to wait longer than the adapter waits by itself. */
  | { kind: 'flood'; waitSeconds: number }
  /** Telegram no longer knows the session. */
  | { kind: 'session-ended' }
  /** Telegram couldn't be reached. */
  | { kind: 'network' }
  /** Telegram refused the index file. */
  | { kind: 'refused' };

/** The error `TelegramCloud.loadFolderIndex` and `saveFolderIndex` reject with. */
export class FolderError extends Error {
  /** What went wrong, for the page to say. */
  readonly failure: FolderFailure;

  constructor(failure: FolderFailure) {
    super(`folders: ${failure.kind}`);
    this.name = 'FolderError';
    this.failure = failure;
  }
}
