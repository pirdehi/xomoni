import { describe, expect, it } from 'vitest';
import {
  FILE_KINDS,
  FILES_PER_PAGE,
  FOLDER_INDEX_NAME,
  ListFilesError,
  extensionOf,
  fallbackName,
  fileKind,
  formatSize,
  type FileKind,
  type TelegramMediaType,
} from './files';

const KB = 1024;
const MB = KB * 1024;
const GB = MB * 1024;
const TB = GB * 1024;

describe('constants', () => {
  it('pages 50 files at a time and names the folder index', () => {
    expect(FILES_PER_PAGE).toBe(50);
    expect(FOLDER_INDEX_NAME).toBe('xomoni-my-cloud.json');
  });

  it('has `other` among the kinds, each kind once', () => {
    expect(FILE_KINDS).toContain('other');
    expect(new Set(FILE_KINDS).size).toBe(FILE_KINDS.length);
  });
});

describe('extensionOf', () => {
  it.each([
    ['report.pdf', 'pdf'],
    ['Photo.JPG', 'jpg'],
    ['ARCHIVE.TAR.GZ', 'gz'],
    ['my.notes.v2.md', 'md'],
    ['a.b', 'b'],
  ])('%s → %s', (name, extension) => {
    expect(extensionOf(name)).toBe(extension);
  });

  it.each([
    ['.bashrc', 'a leading dot alone'],
    ['a.', 'a trailing dot'],
    ['README', 'no dot'],
    ['', 'an empty name'],
    ['.', 'a dot alone'],
    ['..', 'two dots'],
  ])('is empty for %j (%s)', (name) => {
    expect(extensionOf(name)).toBe('');
  });

  it('takes the last dot of a hidden file with an extension', () => {
    expect(extensionOf('.env.local')).toBe('local');
    expect(extensionOf('.config.json')).toBe('json');
  });
});

describe('fileKind', () => {
  it('trusts Telegram’s media type over the name and MIME type', () => {
    expect(fileKind('photo', 'scan.pdf', 'application/pdf')).toBe('picture');
    expect(fileKind('video', 'clip.zip', '')).toBe('video');
    expect(fileKind('animation', 'funny.gif', 'image/gif')).toBe('video');
    expect(fileKind('audio', 'song.txt', 'text/plain')).toBe('audio');
    expect(fileKind('voice', '', 'audio/ogg')).toBe('audio');
  });

  it.each<[string, FileKind]>([
    ['a.jpg', 'picture'],
    ['a.HEIC', 'picture'],
    ['a.svg', 'picture'],
    ['a.mov', 'video'],
    ['a.mkv', 'video'],
    ['a.flac', 'audio'],
    ['a.opus', 'audio'],
    ['a.pdf', 'pdf'],
    ['a.docx', 'document'],
    ['a.rtf', 'document'],
    ['a.xlsx', 'spreadsheet'],
    ['a.csv', 'spreadsheet'],
    ['a.pptx', 'presentation'],
    ['a.key', 'presentation'],
    ['a.zip', 'archive'],
    ['ARCHIVE.TAR.GZ', 'archive'],
    ['a.7z', 'archive'],
    ['a.ts', 'code'],
    ['a.json', 'code'],
    ['a.yml', 'code'],
    ['a.txt', 'text'],
    ['a.md', 'text'],
    ['a.log', 'text'],
  ])('a document named %s is %s', (name, kind) => {
    expect(fileKind('document', name, 'application/octet-stream')).toBe(kind);
  });

  it('reads the extension before the MIME type', () => {
    expect(fileKind('document', 'table.csv', 'text/plain')).toBe('spreadsheet');
    expect(fileKind('document', 'notes.txt', 'application/pdf')).toBe('text');
  });

  it.each<[string, FileKind]>([
    ['application/pdf', 'pdf'],
    ['APPLICATION/PDF', 'pdf'],
    ['image/png', 'picture'],
    ['video/mp4', 'video'],
    ['audio/mpeg', 'audio'],
    ['text/x-whatever', 'text'],
    ['application/zip', 'other'],
    ['application/octet-stream', 'other'],
    ['', 'other'],
  ])('without a known extension, MIME %j is %s', (mime, kind) => {
    expect(fileKind('document', 'no-extension', mime)).toBe(kind);
    expect(fileKind('document', 'file.unknownext', mime)).toBe(kind);
  });

  it('gives `other` for a hidden file whose name looks like an extension', () => {
    expect(fileKind('document', '.pdf', '')).toBe('other');
  });
});

describe('fallbackName', () => {
  const date = new Date('2026-12-14T09:05:59.999Z');

  it.each<[TelegramMediaType, string]>([
    ['photo', 'Photo 2026-12-14 09.05'],
    ['video', 'Video 2026-12-14 09.05'],
    ['audio', 'Audio 2026-12-14 09.05'],
    ['voice', 'Voice message 2026-12-14 09.05'],
    ['document', 'File 2026-12-14 09.05'],
    ['animation', 'GIF 2026-12-14 09.05'],
  ])('names a %s by its kind and UTC time', (media, name) => {
    expect(fallbackName(media, date)).toBe(name);
  });

  it('uses UTC, whatever the offset the date was written with', () => {
    expect(fallbackName('photo', new Date('2026-12-14T01:30:00+03:30'))).toBe('Photo 2026-12-13 22.00');
  });

  it('has no colon or slash, so it is a valid file name everywhere', () => {
    expect(fallbackName('voice', date)).not.toMatch(/[:/\\]/);
  });

  it('is the kind alone for an invalid date, instead of throwing', () => {
    expect(fallbackName('photo', new Date(Number.NaN))).toBe('Photo');
  });
});

describe('formatSize', () => {
  it.each([
    [0, '0 B'],
    [1, '1 B'],
    [1023, '1023 B'],
    [1023.9, '1023 B'],
    [KB, '1.0 KB'],
    [KB + 51, '1.0 KB'],
    [KB + 103, '1.1 KB'],
    [1.99 * KB, '1.9 KB'],
    [10 * KB - 1, '9.9 KB'],
    [10 * KB, '10 KB'],
    [1023 * KB, '1023 KB'],
    [MB - 1, '1023 KB'],
    [MB, '1.0 MB'],
    [9.99 * MB, '9.9 MB'],
    [10 * MB, '10 MB'],
    [10.9 * MB, '10 MB'],
    [2 * GB - 1, '1.9 GB'],
    [2 * GB, '2.0 GB'],
    [4 * GB, '4.0 GB'],
    [TB, '1.0 TB'],
    [5000 * TB, '5000 TB'],
  ])('%d bytes read as %s (rounded down)', (bytes, text) => {
    expect(formatSize(bytes)).toBe(text);
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])('is empty for %d', (bytes) => {
    expect(formatSize(bytes)).toBe('');
  });
});

describe('ListFilesError', () => {
  it('carries its failure and names itself', () => {
    const error = new ListFilesError({ kind: 'flood', waitSeconds: 120 });
    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(ListFilesError);
    expect(error.name).toBe('ListFilesError');
    expect(error.message).toBe('listFiles: flood');
    expect(error.failure).toEqual({ kind: 'flood', waitSeconds: 120 });
  });

  it('says nothing of the files in its message', () => {
    expect(new ListFilesError({ kind: 'network' }).message).toBe('listFiles: network');
    expect(new ListFilesError({ kind: 'session-ended' }).failure.kind).toBe('session-ended');
  });
});
