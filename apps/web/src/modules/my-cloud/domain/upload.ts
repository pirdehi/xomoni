// Uploading a file from the person's computer to their Saved Messages (#701, ADR-0069 §8). Pure: Telegram's size
// limits, the checks made before a byte is sent, the name a file is sent under, and the failures.
//
// A file always goes as a document, never as a photo or a video, so Telegram keeps it byte for byte under its own
// name: a photo sent as a photo would be recompressed and lose its name.
import { FOLDER_INDEX_NAME } from './files';
import { withoutHiddenCharacters } from './names';
import { copyName } from './saving';

/** The size of one part Telegram takes: 512 KiB, its largest. */
export const UPLOAD_PART_BYTES = 512 * 1024;

/** The most parts one file may have: 4,000 for an account, 8,000 with Telegram Premium. */
export const UPLOAD_PARTS_MAX = { free: 4000, premium: 8000 } as const;

/**
 * The largest file Telegram takes from this account: 4,000 or 8,000 parts of 512 KiB, that is 2,097,152,000 bytes
 * (Telegram's "2 GB") or 4,194,304,000 with Premium ("4 GB").
 */
export function uploadMaxBytes(premium: boolean): number {
  return (premium ? UPLOAD_PARTS_MAX.premium : UPLOAD_PARTS_MAX.free) * UPLOAD_PART_BYTES;
}

/** The most characters a sent file's name keeps; Telegram shows longer names cut anyway. */
export const UPLOAD_NAME_MAX = 255;

/** Why a file is refused before anything is sent: Telegram keeps no empty file, nor one over its limit. */
export type UploadProblem = 'empty' | 'too-large' | null;

/** Checks a chosen file against Telegram's rules, before any byte is sent. */
export function uploadProblem(size: number, premium: boolean): UploadProblem {
  if (size <= 0) return 'empty';
  if (size > uploadMaxBytes(premium)) return 'too-large';
  return null;
}

/** Control, surrogate and noncharacter code points: never part of a name sent to Telegram. */
const CONTROL = /[\p{Cc}\p{Cs}\p{Noncharacter_Code_Point}]/gu;

/** The most characters of an extension, its dot included, that a cut keeps. */
const EXTENSION_MAX = 17;

/**
 * The first `max` code points of `text`, with no space left at the end, nor a joiner: a cut can leave one with nothing
 * after it to join, and the rule for hidden characters removes it.
 */
function cut(text: string, max: number): string {
  return withoutHiddenCharacters(Array.from(text).slice(0, max).join('')).trimEnd();
}

/**
 * The name a file is sent under: its own, cleaned so it can't pretend to be another kind of file in the list, here or
 * in Telegram, and then:
 * - control characters are removed, and the characters that hide in a name (`withoutHiddenCharacters`): format
 *   characters and line separators, but for a zero-width non-joiner or joiner between two characters beyond ASCII,
 *   which Persian (its half-space), Arabic, the Indic scripts and emoji need;
 * - spaces at either end are trimmed;
 * - at most `UPLOAD_NAME_MAX` characters (code points), cut before an extension of up to 16 characters, which is kept;
 * - `file` when nothing is left.
 * A file named as My Cloud's folder index (`FOLDER_INDEX_NAME`), which the list never shows, is sent as
 * `xomoni-my-cloud (2).json`, so it neither vanishes nor takes the index's place. Characters a computer's file system
 * refuses are kept: they are fine in Telegram, and `diskName` makes them safe when the file is saved again.
 */
export function uploadName(name: string): string {
  const clean = withoutHiddenCharacters(name.replace(CONTROL, '')).trim();
  if (clean === '') return 'file';
  if (clean === FOLDER_INDEX_NAME) return copyName(clean, 2);
  if (Array.from(clean).length <= UPLOAD_NAME_MAX) return clean;
  const dot = clean.lastIndexOf('.');
  const extension = dot > 0 ? clean.slice(dot) : '';
  const extensionLength = Array.from(extension).length;
  if (extensionLength === 0 || extensionLength > EXTENSION_MAX) return cut(clean, UPLOAD_NAME_MAX);
  return `${cut(clean.slice(0, dot), UPLOAD_NAME_MAX - extensionLength)}${extension}`;
}

/** Why an upload didn't finish. Cancelling rejects with an `AbortError` instead. */
export type UploadFailure =
  /** Telegram asked to wait longer than the adapter waits by itself. */
  | { kind: 'flood'; waitSeconds: number }
  /** Telegram no longer knows the session. */
  | { kind: 'session-ended' }
  /** Telegram couldn't be reached, or the upload broke off. */
  | { kind: 'network' }
  /** Telegram refused the file itself (too large for it after all, or not a file it takes). */
  | { kind: 'refused' }
  /** The browser couldn't read the file from the computer (moved, deleted, or changed while sending). */
  | { kind: 'unreadable' };

/** The error `TelegramCloud.uploadFile` rejects with, carrying its failure. */
export class UploadError extends Error {
  /** What went wrong, for the page to say. */
  readonly failure: UploadFailure;

  constructor(failure: UploadFailure) {
    super(`upload: ${failure.kind}`);
    this.name = 'UploadError';
    this.failure = failure;
  }
}
