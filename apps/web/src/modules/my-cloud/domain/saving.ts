// Saving a file to the person's `memori` folder and showing it (#700, ADR-0069 §7). Pure: the name a file gets on
// disk, the name of a second copy, whether and how the browser may show a file, and the limits.
//
// Two rules hold everywhere:
// - Nothing in the person's `memori` folder is ever overwritten or deleted by Cloud. A file that is already there
//   with the same name and size is opened as it is; another file with that name is saved beside it as `name (2).ext`.
// - A file's bytes are never shown as a page. Its preview's type comes from `previewOf`, by the extension, never from
//   the type Telegram reports: an HTML or SVG file could carry script that would run as xomoni.com.
import { extensionOf, fileKind, type FileKind } from './files';
import { withoutHiddenCharacters } from './names';

/** The folder Cloud saves into, and the name it looks for or makes inside the folder the person chooses. */
export const MEMORI_FOLDER = 'memori';

/**
 * The largest file a browser without a folder of its own (Safari, Firefox, phones) may save, as a download built in
 * memory: 512 MiB. Larger files need Chrome or Edge on a computer, which write to `memori` as the bytes arrive.
 */
export const DEVICE_DOWNLOAD_MAX = 512 * 1024 * 1024;

/** The most of a text file the preview reads and shows: 1 MiB. */
export const TEXT_PREVIEW_MAX = 1024 * 1024;

/** The most UTF-8 bytes a saved file's name may have, well under the 255 every common file system allows. */
export const DISK_NAME_MAX_BYTES = 200;

/**
 * Characters a saved name may not hold, each replaced by `_`: those no common file system allows (`<>:"/\|?*`), `~`
 * (Chromium refuses it in a file's name, for downloads and for folders written through the File System Access API,
 * since it can stand for a Windows short name), control characters (C0 and C1), lone surrogates and noncharacters.
 */
const FORBIDDEN = /[<>:"/\\|?*~\p{Cc}\p{Cs}\p{Noncharacter_Code_Point}]/gu;

/**
 * The zero-width non-joiner (U+200C) that `withoutHiddenCharacters` keeps between two letters: Persian's half-space.
 * Chromium refuses it in a file's name, as its illegal-anywhere set includes `[:Cf:]`, every format character
 * (`base::i18n::IsFilenameLegal`, which the File System Access API applies to every folder the person picks). On disk
 * it becomes an ordinary space, which Persian readers use when a half-space can't be had and which keeps the letters
 * unjoined: `گزارش` + U+200C + `ها.pdf` is saved as `گزارش ها.pdf`.
 */
const HALF_SPACE = /\u200C/gu;

/**
 * The zero-width joiner (U+200D) that `withoutHiddenCharacters` keeps, in an emoji or an Indic conjunct: refused by
 * Chromium for the same reason, and removed, so man + U+200D + woman + U+200D + girl is saved as three emoji side by
 * side.
 */
const JOINER = /\u200D/gu;

/**
 * Windows' reserved device names. Windows takes a name for the device whatever follows its first dot (`NUL.txt` and
 * `NUL.tar.gz` both open `NUL`), in any case, and with spaces before the dot.
 */
const RESERVED = /^(con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³])$/i;

/**
 * Shell-integrated extensions, which Chromium's File System Access API refuses to write on every platform: `.lnk` and
 * `.scf` (a Windows shortcut or shell command file can run code), `.url` (an Internet shortcut can read any file), and
 * a CLSID such as `.{20D04FE0-3AEA-1069-A2D8-08002B30309D}` (it can hide a file's real type). A saved name gets `_`
 * after them.
 */
const REFUSED_EXTENSION = /^(lnk|scf|url|\{.*\})$/i;

/** The most UTF-8 bytes of an extension kept when a long name is cut. */
const EXTENSION_MAX_BYTES = 16;

const encoder = new TextEncoder();

/** The UTF-8 length of `text`. */
function utf8Bytes(text: string): number {
  return encoder.encode(text).length;
}

/** `text` cut, at a code point, to at most `maxBytes` UTF-8 bytes. */
function cutToBytes(text: string, maxBytes: number): string {
  let result = '';
  let bytes = 0;
  for (const char of text) {
    bytes += utf8Bytes(char);
    if (bytes > maxBytes) break;
    result += char;
  }
  return result;
}

/** `name` split before its extension (`extensionOf`'s), keeping the extension's own case: `[stem, extension]`. */
function splitExtension(name: string): [string, string] {
  const length = extensionOf(name).length;
  return length === 0 ? [name, ''] : [name.slice(0, name.length - length - 1), name.slice(name.length - length)];
}

/**
 * The name a file is saved under on any system, from its name in Telegram:
 * - the characters that hide in a name are removed (`withoutHiddenCharacters`: bidirectional, zero-width and other
 *   format characters, and line separators); of the joiners it keeps, which Chromium refuses, a half-space becomes a
 *   space (`HALF_SPACE`) and a zero-width joiner is removed (`JOINER`);
 * - forbidden and control characters become `_` (`FORBIDDEN`);
 * - leading spaces and trailing spaces and dots are trimmed, and a leading run of dots becomes one (`.bashrc` stays);
 * - a Windows device name (`CON`, `nul.txt`, `COM1.tar.gz`, …) gets a leading `_`;
 * - an extension Chromium refuses to write (`.lnk`, `.scf`, `.url`, a CLSID) gets a trailing `_`;
 * - at most `DISK_NAME_MAX_BYTES` UTF-8 bytes, cut in the stem so the extension stays (cut to 16 bytes if longer);
 * - `file` when nothing is left.
 * The list still shows the file's own name; only the copy on disk carries this one.
 */
export function diskName(name: string): string {
  let safe = withoutHiddenCharacters(name)
    .replace(HALF_SPACE, ' ')
    .replace(JOINER, '')
    .replace(FORBIDDEN, '_')
    .replace(/^\s+/, '')
    .replace(/[\s.]+$/, '')
    .replace(/^\.[\s.]*/, '.');
  if (safe === '') return 'file';
  if (RESERVED.test((safe.split('.')[0] ?? '').trimEnd())) safe = `_${safe}`;
  // Chromium reads the extension after the last dot even in `.lnk`, which `extensionOf` takes for a hidden name.
  if (REFUSED_EXTENSION.test(safe.slice(safe.lastIndexOf('.') + 1)) && safe.includes('.')) safe = `${safe}_`;
  if (utf8Bytes(safe) <= DISK_NAME_MAX_BYTES) return safe;
  const [stem, extension] = splitExtension(safe);
  // A cut extension may end in a space, or turn into one Chromium refuses: both are mended as above.
  let tail = extension ? `.${cutToBytes(extension, EXTENSION_MAX_BYTES).trimEnd()}` : '';
  if (tail === '.') tail = '';
  if (REFUSED_EXTENSION.test(tail.slice(1))) tail = `${tail}_`;
  const head = cutToBytes(stem, DISK_NAME_MAX_BYTES - utf8Bytes(tail));
  return `${head.replace(/[\s.]+$/, '') || 'file'}${tail}`;
}

/**
 * The name of the `n`th copy of `name` (n ≥ 2), before its extension, which keeps its case: `report.PDF` →
 * `report (2).PDF`, `notes` → `notes (2)`. Kept within `DISK_NAME_MAX_BYTES` by cutting the stem, and the extension
 * too when it alone would leave no room.
 */
export function copyName(name: string, n: number): string {
  const [stem, extension] = splitExtension(name);
  const suffix = ` (${n})`;
  let tail = extension ? `.${extension}` : '';
  if (utf8Bytes(suffix + tail) > DISK_NAME_MAX_BYTES - EXTENSION_MAX_BYTES) {
    tail = `.${cutToBytes(extension, EXTENSION_MAX_BYTES)}`;
  }
  const head = cutToBytes(stem, DISK_NAME_MAX_BYTES - utf8Bytes(suffix + tail)) || 'file';
  return `${head}${suffix}${tail}`;
}

/** How the page shows a file: as a picture, a PDF, a video, a sound or plain text. Never as a page. */
export type PreviewKind = 'image' | 'pdf' | 'video' | 'audio' | 'text';

/** What the page needs to show a file: how, and the type its bytes are given, by the extension alone. */
export interface Preview {
  kind: PreviewKind;
  /**
   * The type the bytes are given for the preview. Never `text/html`, never an XML type, and SVG only as an `<img>`,
   * where it can't run script. Text is read and shown as text, whatever it holds.
   */
  type: string;
}

const PREVIEWS: Readonly<Record<string, Preview>> = {
  jpg: { kind: 'image', type: 'image/jpeg' },
  jpeg: { kind: 'image', type: 'image/jpeg' },
  png: { kind: 'image', type: 'image/png' },
  gif: { kind: 'image', type: 'image/gif' },
  webp: { kind: 'image', type: 'image/webp' },
  avif: { kind: 'image', type: 'image/avif' },
  bmp: { kind: 'image', type: 'image/bmp' },
  svg: { kind: 'image', type: 'image/svg+xml' },
  pdf: { kind: 'pdf', type: 'application/pdf' },
  mp4: { kind: 'video', type: 'video/mp4' },
  m4v: { kind: 'video', type: 'video/mp4' },
  webm: { kind: 'video', type: 'video/webm' },
  ogv: { kind: 'video', type: 'video/ogg' },
  mp3: { kind: 'audio', type: 'audio/mpeg' },
  m4a: { kind: 'audio', type: 'audio/mp4' },
  aac: { kind: 'audio', type: 'audio/aac' },
  ogg: { kind: 'audio', type: 'audio/ogg' },
  oga: { kind: 'audio', type: 'audio/ogg' },
  opus: { kind: 'audio', type: 'audio/ogg' },
  wav: { kind: 'audio', type: 'audio/wav' },
  flac: { kind: 'audio', type: 'audio/flac' },
};

/**
 * How the page may show a file, or null when it can't (a Word document, an archive, HEIC…): then it is only saved,
 * and the person opens it from `memori`. Text and code are shown as plain text. A picture whose name has no extension
 * this code knows is a JPEG (`image/jpeg`), as Telegram stores every photo: a photo has no name of its own, and the
 * one Cloud gives it (`Photo 2026-12-14 09.05`, `fallbackName`) ends in what reads as an extension, `05`.
 */
export function previewOf(kind: FileKind, name: string): Preview | null {
  const byExtension = PREVIEWS[extensionOf(name)];
  if (byExtension) return byExtension;
  if (kind === 'text' || kind === 'code') return { kind: 'text', type: 'text/plain;charset=utf-8' };
  // `fileKind` with no MIME type is `other` exactly when the name has no extension it knows (HEIC and TIFF it knows).
  if (kind === 'picture' && fileKind('document', name, '') === 'other') return { kind: 'image', type: 'image/jpeg' };
  return null;
}

/** Why a file couldn't be saved or shown. */
export type SaveFailure =
  /** Telegram asked to wait longer than the adapter waits by itself. */
  | { kind: 'flood'; waitSeconds: number }
  /** Telegram no longer knows the session. */
  | { kind: 'session-ended' }
  /** The file is no longer in Saved Messages (deleted since it was listed). */
  | { kind: 'not-found' }
  /** Telegram couldn't be reached, or the download broke off. */
  | { kind: 'network' }
  /** The person refused access to the folder, or the browser took it back. */
  | { kind: 'folder-denied' }
  /** The folder couldn't be written: full, removed, or read-only. */
  | { kind: 'folder-failed' }
  /**
   * The browser won't let a site put a file of this name in a folder: Chromium's "Name is not allowed" for the types
   * Safe Browsing rates dangerous on its platform, such as `.ini` and `.dll` on Windows (#731).
   */
  | { kind: 'name-refused' }
  /** The file is over `DEVICE_DOWNLOAD_MAX` in a browser without a folder of its own. */
  | { kind: 'too-large'; maxBytes: number };

/** The error the download and the folder reject with, carrying their failure. Cancelling rejects with `AbortError`. */
export class SaveError extends Error {
  /** What went wrong, for the page to say. */
  readonly failure: SaveFailure;

  constructor(failure: SaveFailure) {
    super(`save: ${failure.kind}`);
    this.name = 'SaveError';
    this.failure = failure;
  }
}
