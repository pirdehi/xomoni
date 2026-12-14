// What the end-to-end tests can make the fake Telegram and the fake `memori` folder do (ADR-0069 §12), read from
// `window.__xomoniFakeTelegram`. Its own small module, so the page's fake folder reads it without loading the fake
// Telegram's files (`fake-telegram.ts`, loaded only in fake mode). Only the fakes read it; the real adapters never do.
import type { TelegramMediaType } from '../domain/files';

/** The global the fakes read their controls from: Playwright sets it with `page.addInitScript`. */
export const FAKE_TELEGRAM_CONTROL = '__xomoniFakeTelegram';

/**
 * One message in the fake Saved Messages. Plain data, so Playwright can pass it through `addInitScript`. A `file`
 * without `name` is named as the real adapter names it (`fallbackName`); `date` is ISO 8601. Its bytes are `content`
 * (UTF-8) or `contentBase64` when set, and then its size is theirs; else `size` bytes (0 when unset) made up by
 * `sampleBytes`: a real file of its kind where the page can show one, else noise.
 */
export type FakeMessage =
  | {
      kind: 'file';
      media: TelegramMediaType;
      name?: string;
      size?: number;
      mime: string;
      date: string;
      content?: string;
      contentBase64?: string;
    }
  | { kind: 'text' }
  | { kind: 'sticker' | 'contact' | 'location' | 'poll' };

/** A file message of the fake Saved Messages. */
export type FakeFileMessage = Extract<FakeMessage, { kind: 'file' }>;

/** How the fake's `listFiles` fails: Telegram unreachable, the session ended, or a `FLOOD_WAIT` of `flood` seconds. */
export type FakeListFailure = 'network' | 'session-ended' | { flood: number };

/** How the fake's `downloadFile` fails: as `listFiles` can, or the message is gone (`not-found`). */
export type FakeDownloadFailure = FakeListFailure | 'not-found';

/** How the fake's `uploadFile` fails: as `listFiles` can, or Telegram turns the file down (`refused`). */
export type FakeUploadFailure = FakeListFailure | 'refused';

/**
 * What a test can make the fakes do. In the end-to-end tests it is `window.__xomoniFakeTelegram`, set before the page
 * loads, e.g. `page.addInitScript(() => { window.__xomoniFakeTelegram = { cloudPassword: true } })`, and changed
 * later with `page.evaluate`. It is read at each step, so a change applies from the next one.
 */
export interface FakeTelegramControl {
  /** `auto` (default): the QR code is scanned `FAKE_SCAN_DELAY_MS` after it shows. `manual`: only by `scanNow()`. */
  scan?: 'auto' | 'manual';
  /** The account has a cloud password (`FAKE_CLOUD_PASSWORD`): the sign-in asks for it, again after a wrong one. */
  cloudPassword?: boolean;
  /** The account has Telegram Premium. */
  premium?: boolean;
  /**
   * Telegram can't be reached: a sign-in shows no QR code and waits until cancelled, `resume` says `network`, and a
   * cloud's calls reject (a download or an upload as `network`, at its next chunk or part when it has started).
   */
  unreachable?: boolean;
  /**
   * Every session was ended from Telegram (Settings › Devices): `resume` says `session-ended`, and so do a connected
   * cloud's files, downloads and uploads (at their next chunk or part when they have started).
   */
  sessionsEnded?: boolean;
  /** Set by the fake while a QR code waits with `scan: 'manual'`: scans it. Removed once scanned or cancelled. */
  scanNow?: () => void;
  /**
   * Saved Messages, newest first: the first message has the largest id (`savedMessages.length`), the last id 1.
   * Takes precedence over `fileCount`. Unset with no `fileCount`: `FAKE_DEFAULT_SAVED_MESSAGES`.
   */
  savedMessages?: FakeMessage[];
  /** Saved Messages of this many files and nothing else, from `fakeFiles` (deterministic, every kind in turn). */
  fileCount?: number;
  /**
   * The next `listFiles` call fails so, once: the fake then deletes this field, so the page's *Try again* works. With
   * `unreachable` set, every call fails as `network` instead.
   */
  listFails?: FakeListFailure;
  /** Every `listFiles` call fails so, until the test removes it. Takes precedence over `listFails`. */
  listFailsAlways?: FakeListFailure;
  /** Milliseconds each `listFiles` call waits before it answers, so a test can act while the files load. */
  listDelayMs?: number;
  /** Ids of messages deleted from Saved Messages: no longer listed, and their download says `not-found`. */
  deletedIds?: number[];
  /** Milliseconds the fake waits before each chunk of a download (64 KB), so a test can follow it or cancel. */
  downloadDelayMs?: number;
  /** The next download fails so before its first chunk, once: the fake then deletes this field. */
  downloadFails?: FakeDownloadFailure;
  /** Every download fails so, until the test removes it. Takes precedence over `downloadFails`. */
  downloadFailsAlways?: FakeDownloadFailure;
  /** The next download breaks off as `network` once it has sent this many bytes, once: then the field is deleted. */
  downloadBreaksAfterBytes?: number;
  /** Set by the fake: how many downloads have started, so a test can prove a file opened with none. */
  downloads?: number;
  /**
   * Milliseconds the fake waits before reading each part of an upload (512 KB) from the file, so a test can follow it,
   * cancel it, or delete the file from the disk on the way (`unreadable`).
   */
  uploadDelayMs?: number;
  /**
   * The next upload fails so at its next step, once: before its next part is read, or, with all of them read, before
   * the file is sent. The fake then deletes this field. Set before an upload, it fails before anything is sent.
   */
  uploadFails?: FakeUploadFailure;
  /** Every upload fails so, until the test removes it. Takes precedence over `uploadFails`. */
  uploadFailsAlways?: FakeUploadFailure;
  /**
   * The next upload breaks off as `network` once it has sent this many bytes or more (whole parts of 512 KB, so `0`
   * breaks it before its first part, and its size after its last, before the file is sent), once: then the field is
   * deleted.
   */
  uploadBreaksAfterBytes?: number;
  /**
   * Set by the fake: how many uploads have started, so a test can prove the page refused a file before asking for one.
   * Every `uploadFile` call not already cancelled counts, one the fake itself refuses as empty or too large included.
   */
  uploads?: number;
  /**
   * Set by the fake: the files Telegram received, newest first, each a `document` message with the name and type it
   * was sent under, its bytes in `contentBase64`, its `size` and the time it was sent (`date`). They are Saved Messages'
   * newest, above `savedMessages` (each id one more than the largest before it), so the list shows them first and a
   * download gives their bytes back. Kept only in the page's memory, as the rest of the controls: to keep them over a
   * reload, as Telegram does, a test puts them at the top of `savedMessages` (`[...uploaded, ...savedMessages]`).
   */
  uploaded?: FakeFileMessage[];
  /**
   * What the fake folder picker hands over, from the browser's own private folder (the origin private file system):
   * `opfs` (default) its top, so `memori` is made there; `opfs-memori` a folder named `memori` there, used as it is;
   * `{ folder }` a folder of that name there (made when missing), with `memori` made inside it; `cancel` the picker
   * closed (`AbortError`); `deny` access refused (`folder-denied`).
   */
  memoriPick?: 'opfs' | 'opfs-memori' | { folder: string } | 'cancel' | 'deny';
  /**
   * The access the browser gives to the kept folder: `granted` (default); `prompt` as after a restart, so the page
   * says `needs-permission` until the person allows it again (then granted until the page reloads); `denied`, so
   * allowing it fails with `folder-denied`. A folder chosen in the picker is always allowed.
   */
  memoriPermission?: 'granted' | 'prompt' | 'denied';
  /** The browser keeps no folder (Safari, Firefox, phones): files are normal downloads. */
  memoriUnsupported?: boolean;
}

/** The controls set on this page, if any: `globalThis.__xomoniFakeTelegram`, read each time. */
export function fakeTelegramControl(): FakeTelegramControl | undefined {
  return (globalThis as { [FAKE_TELEGRAM_CONTROL]?: FakeTelegramControl })[FAKE_TELEGRAM_CONTROL];
}
