import { describe, expect, it } from 'vitest';
import {
  BRAND_DELETE_WORD,
  BRAND_EXPORT_LIMIT,
  DELETE_MESSAGES,
  EXPORT_MESSAGES,
  brandExportFileName,
  fileNameFromDisposition,
  isBrandExport,
  isDeleteConfirmed,
} from './my-data';

describe('confirming a deletion of brand data (#547)', () => {
  it('takes exactly the word delete', () => {
    expect(BRAND_DELETE_WORD).toBe('delete');
    expect(isDeleteConfirmed('delete')).toBe(true);
  });

  it.each([['DELETE'], ['Delete'], [' delete'], ['delete '], ['delet'], [''], [null], [undefined], [1], [['delete']]])(
    'refuses %j',
    (typed) => {
      expect(isDeleteConfirmed(typed)).toBe(false);
    },
  );
});

describe('the export’s shape', () => {
  it('knows the database’s format, version 1', () => {
    expect(isBrandExport({ format: 'xomoni-brand-export', version: 1, profile: null, tests: [] })).toBe(true);
  });

  it.each([
    ['nothing', null],
    ['a list', [{ format: 'xomoni-brand-export', version: 1 }]],
    ['text', 'xomoni-brand-export'],
    ['another format', { format: 'xomoni-export', version: 1 }],
    ['a later version', { format: 'xomoni-brand-export', version: 2 }],
    ['a version as text', { format: 'xomoni-brand-export', version: '1' }],
  ])('refuses %s', (_case, value) => {
    expect(isBrandExport(value)).toBe(false);
  });
});

describe('the file’s name', () => {
  it('is dated by the UTC day', () => {
    expect(brandExportFileName(new Date('2026-12-01T09:30:00Z'))).toBe('xomoni-brand-data-2026-12-01.json');
    expect(brandExportFileName(new Date('2026-12-31T23:59:59Z'))).toBe('xomoni-brand-data-2026-12-31.json');
  });

  it('is read back from a Content-Disposition the site writes', () => {
    expect(fileNameFromDisposition('attachment; filename="xomoni-brand-data-2026-12-01.json"')).toBe(
      'xomoni-brand-data-2026-12-01.json',
    );
  });

  it.each([
    ['no header', null],
    ['no name', 'attachment'],
    ['another name', 'attachment; filename="passwords.json"'],
    ['a path', 'attachment; filename="../xomoni-brand-data-2026-12-01.json"'],
    ['another kind of file', 'attachment; filename="xomoni-brand-data-2026-12-01.html"'],
  ])('is not taken from %s', (_case, header) => {
    expect(fileNameFromDisposition(header)).toBeNull();
  });
});

describe('the messages', () => {
  it('say the download’s limit with its numbers', () => {
    expect(BRAND_EXPORT_LIMIT).toEqual({ max: 5, minutes: 10 });
    expect(EXPORT_MESSAGES.too_many).toBe(
      'You downloaded your brand data 5 times in the last 10 minutes. Try again in a few minutes.',
    );
  });

  it('say nothing was deleted when nothing was, and never say so when it can’t be known', () => {
    expect(DELETE_MESSAGES.not_confirmed).toBe('Type delete to confirm. Nothing was deleted.');
    expect(DELETE_MESSAGES.unavailable).toContain('Nothing was deleted.');
    expect(DELETE_MESSAGES.network).not.toContain('Nothing was deleted');
  });
});
