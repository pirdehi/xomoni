// The files in the person's Saved Messages as My Cloud shows them (#699, ADR-0067 §2, §9): what a file is, its kind
// for the icon, and how its name and size read. Pure. Nothing here is sent anywhere: the adapter builds these from
// Telegram's answer in the browser, and the page shows them.

/** The kinds My Cloud draws an icon for. `other` is any file whose kind isn't known. */
export const FILE_KINDS = [
  'picture',
  'video',
  'audio',
  'pdf',
  'document',
  'spreadsheet',
  'presentation',
  'archive',
  'code',
  'text',
  'other',
] as const;

/** One of `FILE_KINDS`. */
export type FileKind = (typeof FILE_KINDS)[number];

/**
 * What Telegram says a message's media is, as far as My Cloud cares. `sticker`, `contact`, `location`, `poll`,
 * `webpage` and the rest are not files and never become one.
 */
export type TelegramMediaType = 'photo' | 'video' | 'audio' | 'voice' | 'document' | 'animation';

/** One file in Saved Messages. */
export interface CloudFile {
  /** The message's id in Saved Messages: unique there, and newer files have larger ids. */
  id: number;
  /** The file's name as Telegram has it, or one made from its kind and date when it has none (`fallbackName`). */
  name: string;
  /** Bytes. */
  size: number;
  /** The MIME type Telegram reports, or the empty string. */
  mime: string;
  kind: FileKind;
  /** When the message was sent, ISO 8601 in UTC. */
  date: string;
}

/** Where the next page of files starts: the id of the oldest message already read, or null at the end. */
export type FilesCursor = number | null;

/** One page of files, newest first, and where the next one starts. */
export interface FilesPage {
  files: CloudFile[];
  next: FilesCursor;
}

/** The most files one page shows; the person scrolls for more (ADR-0067 §2). */
export const FILES_PER_PAGE = 50;

/** The name of My Cloud's folder index in Saved Messages (#702); it is never listed as one of the person's files. */
export const FOLDER_INDEX_NAME = 'xomoni-my-cloud.json';

const BY_EXTENSION: Readonly<Record<string, FileKind>> = {
  jpg: 'picture',
  jpeg: 'picture',
  png: 'picture',
  gif: 'picture',
  webp: 'picture',
  heic: 'picture',
  heif: 'picture',
  bmp: 'picture',
  tif: 'picture',
  tiff: 'picture',
  svg: 'picture',
  avif: 'picture',
  mp4: 'video',
  mov: 'video',
  mkv: 'video',
  webm: 'video',
  avi: 'video',
  m4v: 'video',
  mp3: 'audio',
  m4a: 'audio',
  ogg: 'audio',
  oga: 'audio',
  opus: 'audio',
  wav: 'audio',
  flac: 'audio',
  aac: 'audio',
  pdf: 'pdf',
  doc: 'document',
  docx: 'document',
  odt: 'document',
  rtf: 'document',
  pages: 'document',
  xls: 'spreadsheet',
  xlsx: 'spreadsheet',
  ods: 'spreadsheet',
  csv: 'spreadsheet',
  numbers: 'spreadsheet',
  ppt: 'presentation',
  pptx: 'presentation',
  odp: 'presentation',
  key: 'presentation',
  zip: 'archive',
  rar: 'archive',
  '7z': 'archive',
  tar: 'archive',
  gz: 'archive',
  tgz: 'archive',
  bz2: 'archive',
  xz: 'archive',
  js: 'code',
  ts: 'code',
  tsx: 'code',
  jsx: 'code',
  py: 'code',
  java: 'code',
  c: 'code',
  cpp: 'code',
  h: 'code',
  cs: 'code',
  go: 'code',
  rs: 'code',
  rb: 'code',
  php: 'code',
  swift: 'code',
  kt: 'code',
  sh: 'code',
  sql: 'code',
  html: 'code',
  css: 'code',
  json: 'code',
  xml: 'code',
  yaml: 'code',
  yml: 'code',
  txt: 'text',
  md: 'text',
  log: 'text',
};

/** The lower-case extension of `name` after its last dot, or the empty string. A leading dot alone isn't one. */
export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLowerCase() : '';
}

/**
 * The kind of a file, for its icon: Telegram's media type first (a photo, video, voice note or GIF is known whatever
 * its name), then the extension, then the MIME type's family, else `other`.
 */
export function fileKind(media: TelegramMediaType, name: string, mime: string): FileKind {
  if (media === 'photo') return 'picture';
  if (media === 'video' || media === 'animation') return 'video';
  if (media === 'audio' || media === 'voice') return 'audio';
  const byExtension = BY_EXTENSION[extensionOf(name)];
  if (byExtension) return byExtension;
  const type = mime.toLowerCase();
  if (type === 'application/pdf') return 'pdf';
  if (type.startsWith('image/')) return 'picture';
  if (type.startsWith('video/')) return 'video';
  if (type.startsWith('audio/')) return 'audio';
  if (type.startsWith('text/')) return 'text';
  return 'other';
}

const FALLBACK_LABEL: Readonly<Record<TelegramMediaType, string>> = {
  photo: 'Photo',
  video: 'Video',
  audio: 'Audio',
  voice: 'Voice message',
  document: 'File',
  animation: 'GIF',
};

/**
 * A name for a file Telegram gives none (a photo, a voice message, a video recorded in the app): its kind and the
 * date and time it was sent, in UTC, e.g. `Photo 2026-12-14 09.05`. Dots, not colons, so it is a valid file name
 * on every system when it is saved (#700). Just the kind when the date is invalid.
 */
export function fallbackName(media: TelegramMediaType, date: Date): string {
  // An invalid date would make `toISOString` throw and lose the whole page; the kind alone still names the file.
  if (Number.isNaN(date.getTime())) return FALLBACK_LABEL[media];
  const iso = date.toISOString();
  return `${FALLBACK_LABEL[media]} ${iso.slice(0, 10)} ${iso.slice(11, 13)}.${iso.slice(14, 16)}`;
}

/**
 * A size as people read it: bytes under 1 KB, then KB, MB, GB and TB with one decimal under 10 (1,024-based). Always
 * rounded down, so a file just under a limit never reads as the limit. The empty string for a negative or non-finite
 * size.
 */
export function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${Math.floor(bytes)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'] as const;
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const shown = value < 10 ? (Math.floor(value * 10) / 10).toFixed(1) : String(Math.floor(value));
  return `${shown} ${units[unit]}`;
}

/** Why a page of files couldn't be read. */
export type ListFilesFailure =
  /** Telegram asked to wait longer than the adapter waits by itself; `waitSeconds` says how long. */
  | { kind: 'flood'; waitSeconds: number }
  /** Telegram no longer knows the session (ended from Telegram's Devices). */
  | { kind: 'session-ended' }
  /** Telegram couldn't be reached, or answered with an error. */
  | { kind: 'network' };

/** The error `TelegramCloud.listFiles` rejects with, carrying its failure. */
export class ListFilesError extends Error {
  /** What went wrong, for the page to say. */
  readonly failure: ListFilesFailure;

  constructor(failure: ListFilesFailure) {
    super(`listFiles: ${failure.kind}`);
    this.name = 'ListFilesError';
    this.failure = failure;
  }
}
