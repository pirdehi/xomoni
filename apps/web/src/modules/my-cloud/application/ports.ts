// My Cloud's ports (ADR-0067): what the page and the server need from the outside, each small and named for its one
// use (ADR-0015 §2, interface segregation). Browser adapters: `infrastructure/mtcute-telegram.ts` (Telegram, through
// mtcute), `infrastructure/fake-telegram.ts` (in memory, for tests) and `infrastructure/session-lock.ts` (WebCrypto,
// the person's lock). Server adapters: `infrastructure/seal.ts` (the server's lock) and
// `infrastructure/supabase-sessions.ts` (the sealed rows, with the person's own session).
import type { FilesCursor, FilesPage } from '../domain/files';

/** What Telegram said about the signed-in account that My Cloud needs: only whether it has Premium (upload limit). */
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
 * A connection to the person's own Saved Messages. Every method acts only on the person's own chat (ADR-0067 §2).
 * #699 to #702 add the files, saving, uploads and folders.
 */
export interface TelegramCloud {
  /** The account's Premium flag. */
  account(): Promise<TelegramAccount>;
  /** The session as a string, to lock and keep (ADR-0067 §4). */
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
