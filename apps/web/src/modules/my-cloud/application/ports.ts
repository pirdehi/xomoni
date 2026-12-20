// Cloud's ports (ADR-0069): what the page and the server need from the outside, each small and named for its one
// use (ADR-0015 §2, interface segregation). Browser adapters: `infrastructure/mtcute-telegram.ts` (Telegram, through
// mtcute), `infrastructure/fake-telegram.ts` (in memory, for tests) and `infrastructure/session-lock.ts` (WebCrypto,
// the person's lock). Server adapters: `infrastructure/seal.ts` (the server's lock) and
// `infrastructure/supabase-sessions.ts` (the sealed rows, with the person's own session).
import type { CloudFile, FilesCursor, FilesPage } from '../domain/files';

/** What Telegram said about the signed-in account that Cloud needs: only whether it has Premium (upload limit). */
export interface TelegramAccount {
  premium: boolean;
}

/** The handlers a QR sign-in calls while it waits for the person. */
export interface QrSignInHandlers {
  /** A new QR code to show: a `tg://login?token=…` link, and when Telegram will replace it. */
  onQr(link: string, expires: Date): void;
  /**
   * The account has a cloud password: ask the person for it. `hint` is Telegram's hint, or null. `retry` is true after
   * a wrong one. Rejects when the person cancels.
   */
  askPassword(hint: string | null, retry: boolean): Promise<string>;
  /** Cancels the sign-in. */
  signal: AbortSignal;
}

/**
 * A connection to the person's own Saved Messages. Every method acts only on the person's own chat (ADR-0069 §2).
 * #699 to #702 add the files, saving, uploads and folders.
 */
export interface TelegramCloud {
  /** The account's Premium flag. */
  account(): Promise<TelegramAccount>;
  /** The session as a string, to lock and keep (ADR-0069 §4). */
  exportSession(): Promise<string>;
  /** Ends the session at Telegram, then closes the connection. */
  logOut(): Promise<void>;
  /** Closes the connection; the session stays valid. */
  close(): Promise<void>;
  /**
   * One page of the files in Saved Messages, newest first, from `cursor` (null for the newest): at most
   * `FILES_PER_PAGE`, never the folder index (`FOLDER_INDEX_NAME`), and only messages whose media is a file
   * (`TelegramMediaType`). Reads at most a few pages of history a call, so a page may hold fewer files while `next`
   * is not null. Rejects with `ListFilesError` (`domain/files.ts`).
   */
  listFiles(cursor: FilesCursor): Promise<FilesPage>;
  /**
   * The bytes of the file in Saved Messages message `id`, in order, as Telegram sends them (#700). The message is read
   * again by id from the person's own chat, so a file listed earlier still downloads after Telegram renews its
   * reference. `onProgress` gets the bytes received so far. Rejects with `SaveError` (`domain/saving.ts`):
   * `not-found` when the message or its file is gone, `flood`, `session-ended` or `network`; with an `AbortError`
   * when `signal` aborts.
   */
  downloadFile(id: number, options: DownloadOptions): AsyncIterable<Uint8Array>;
  /**
   * Sends `file` from the person's computer to their Saved Messages as a document under `name` (#701): never as a
   * photo or a video, so Telegram keeps its bytes and name. The file is read from the disk in parts as they are
   * sent, never whole into memory. `onProgress` gets the bytes sent so far. Resolves with the new file as the list
   * shows it. Rejects with `UploadError` (`domain/upload.ts`), or with an `AbortError` when `signal` aborts; a
   * cancelled upload leaves nothing in Saved Messages.
   */
  uploadFile(file: Blob, name: string, options: UploadOptions): Promise<CloudFile>;
  /**
   * A folder index in Saved Messages (#702, ADR-0069 §6): the newest message holding a document named
   * `FOLDER_INDEX_NAME` whose id is below `before`, or the newest of all when `before` is undefined, with its text; null
   * when there is none. Given the id of a file of that name that isn't Cloud's index, `before` steps back past it:
   * such a file is never written over or deleted. A `before` that isn't a message id (an integer from 1 to
   * 2,147,483,647) finds none. Its `text` is null when the file is over `FOLDER_INDEX_MAX_BYTES` or isn't UTF-8.
   * Rejects with `FolderError`.
   */
  loadFolderIndex(before?: number): Promise<StoredFolderIndex | null>;
  /**
   * Keeps `text` as the folder index (#702): sends it to `'me'` as a new document named `FOLDER_INDEX_NAME`, of type
   * `application/json`, with a caption that says what it is. It then deletes `replaces`, the index the change was made
   * from, but only if that message still holds a document of that name. Resolves with the new message's id, also when
   * `replaces` couldn't be deleted: the newest index is the one read. Rejects with `FolderError`.
   */
  saveFolderIndex(text: string, replaces: number | null): Promise<number>;
  /**
   * The files among these messages of Saved Messages, as the list shows them, newest first: a folder's files (#702).
   * A message that is gone, holds no file, or holds the folder index is left out. Rejects with `ListFilesError`.
   */
  filesById(ids: readonly number[]): Promise<CloudFile[]>;
}

/** The folder index as Saved Messages holds it: its message, and its text (null when too large or not UTF-8). */
export interface StoredFolderIndex {
  readonly id: number;
  readonly text: string | null;
}

/** How an upload is followed and cancelled. */
export interface UploadOptions {
  signal: AbortSignal;
  onProgress?: (sentBytes: number) => void;
}

/** How a download is followed and cancelled. */
export interface DownloadOptions {
  signal: AbortSignal;
  onProgress?: (receivedBytes: number) => void;
}

/**
 * The person's `memori` folder in this browser (#700, ADR-0069 §7), through the File System Access API. Only the
 * folder's handle is kept, in this site's IndexedDB on this computer; never a file's name or bytes. Nothing in the
 * folder is ever overwritten or deleted, except a partial file this adapter itself was writing when it failed.
 */
export interface MemoriFolder {
  /** Whether this browser can keep a folder at all (Chromium on a computer). Without it, files are downloads. */
  supported(): boolean;
  /**
   * The folder this browser remembers: `none` before one is chosen; `needs-permission` when the browser must ask the
   * person again (after a restart), which only a click may do; `ready` with its name.
   */
  current(): Promise<MemoriState>;
  /**
   * Asks the person to choose a folder. Call it first in a click handler, before any other `await`: the browser
   * allows the picker only right after a click. A folder named `memori` is used as it is; inside any other, `memori`
   * is found or made. Rejects with an `AbortError` when the person closes the picker, and with `SaveError`
   * `folder-denied` when they refuse access.
   */
  choose(): Promise<MemoriState>;
  /** Asks the person again for access to the remembered folder; like `choose`, only right after a click. */
  allow(): Promise<MemoriState>;
  /**
   * The saved copy of a file: the file of exactly `name` and `size` bytes in the folder, or null. Rejects with
   * `SaveError` `name-refused` when the browser won't let a site touch a file of that name (#731).
   */
  find(name: string, size: number): Promise<File | null>;
  /**
   * Writes `chunks` to a new file named `name`, or `copyName(name, n)` for the first free `n` when the name is taken,
   * and returns the saved file and the name it got. The file appears only once complete: on a failure or an abort it
   * is removed, and the error passes on (`SaveError` `folder-failed` or `folder-denied` for the folder's own;
   * `name-refused`, with nothing made, when the browser won't put a file of that name in a folder).
   */
  save(name: string, chunks: AsyncIterable<Uint8Array>, signal: AbortSignal): Promise<SavedFile>;
  /** Forgets the remembered folder in this browser, so the next save asks for one (*Change folder*). */
  forget(): Promise<void>;
}

/** The `memori` folder's state in this browser. */
export type MemoriState =
  | { kind: 'unsupported' }
  | { kind: 'none' }
  | { kind: 'needs-permission'; name: string }
  | { kind: 'ready'; name: string };

/** A file saved to `memori`: the name it was saved under and the file itself, read back from the disk. */
export interface SavedFile {
  name: string;
  file: File;
}

/**
 * Saving where the browser keeps no folder (Safari, Firefox, phones): the bytes are gathered in memory, at most
 * `DEVICE_DOWNLOAD_MAX`, then handed to the browser as a normal download under `name`. Returns the gathered file, so
 * the page can still show it.
 */
export interface DeviceDownload {
  /** Gathers `chunks` and starts the download. Rejects with `AbortError` when `signal` aborts. */
  download(name: string, chunks: AsyncIterable<Uint8Array>, signal: AbortSignal): Promise<File>;
}

/** Why opening a stored session failed. */
export type ResumeFailure = 'session-ended' | 'network';

/** Makes connections to Telegram from the browser. */
export interface TelegramConnector {
  /** Signs in by QR code (and the cloud password when asked). Rejects with `AbortError` when cancelled. */
  signInWithQr(handlers: QrSignInHandlers): Promise<TelegramCloud>;
  /**
   * Connects with a stored session. `session-ended` when Telegram no longer knows it (logged out from Telegram's
   * Devices), `network` when Telegram can't be reached.
   */
  resume(session: string): Promise<{ ok: true; cloud: TelegramCloud } | { ok: false; failure: ResumeFailure }>;
}

/** The person's lock (layer 1), in the browser. The passphrase and its key never leave it. */
export interface SessionLock {
  /** Encrypts `session` with a key from `passphrase`, bound to `userId`. Returns `serializeEnvelope`'s string. */
  lock(session: string, passphrase: string, userId: string): Promise<string>;
  /** Opens an envelope string; null for a wrong passphrase, another account's envelope or a damaged one. */
  unlock(envelope: string, passphrase: string, userId: string): Promise<string | null>;
}

/** The server's lock (layer 2). Server only: it holds `MY_CLOUD_SEAL_KEY`. */
export interface Sealer {
  /** Seals an envelope string for `userId` with the current key. */
  seal(envelope: string, userId: string): { sealed: string; keyVersion: number };
  /** Opens a sealed value; null when its key is gone, it was tampered with, or it belongs to another account. */
  open(sealed: string, keyVersion: number, userId: string): string | null;
}

/** One person's stored session row, as the server reads it. */
export interface StoredSession {
  sealed: string;
  keyVersion: number;
}

/** The sealed rows, read and written with the person's own session (owner-only RLS). */
export interface SessionStore {
  /** The signed-in person's row, or null. */
  get(): Promise<StoredSession | null>;
  /** Saves or replaces the signed-in person's row. */
  put(row: StoredSession): Promise<void>;
  /** Deletes the signed-in person's row; no row is not an error. */
  remove(): Promise<void>;
  /**
   * Counts one unlock now and says whether it is within `UNLOCKS_PER_HOUR` (`domain/limits.ts`), atomically in the database, so two tabs
   * can't both take the last one.
   */
  takeUnlock(): Promise<boolean>;
}
