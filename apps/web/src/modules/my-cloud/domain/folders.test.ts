import { describe, expect, it } from 'vitest';
import {
  EMPTY_FOLDER_INDEX,
  FOLDERS_MAX,
  FOLDER_INDEX_APP,
  FOLDER_INDEX_CAPTION,
  FOLDER_INDEX_MAX_BYTES,
  FOLDER_INDEX_VERSION,
  FOLDER_NAME_MAX,
  FolderError,
  applyFolderChange,
  filesInFolders,
  folderName,
  folderNameProblem,
  folderOf,
  isMessageId,
  newFolderId,
  readFolderIndex,
  writeFolderIndex,
  type Folder,
  type FolderFailure,
  type FolderIndex,
} from './folders';
import { FOLDER_INDEX_NAME } from './files';

/** A valid folder id for `n`: `f` then the number, padded to 12 characters. */
const id = (n: number) => `f${String(n).padStart(11, '0')}`;

/** A folder, files given in any order. */
const folder = (n: number, name: string, files: number[] = []): Folder => ({ id: id(n), name, files });

/** An index of these folders. */
const indexOf = (...folders: Folder[]): FolderIndex => ({ folders });

/** The stored text of an object, as an index would hold it. */
const stored = (value: unknown) => JSON.stringify(value);

/** A stored index of version 1 with these folder entries. */
const v1 = (folders: unknown, extra: Record<string, unknown> = {}) =>
  stored({ app: FOLDER_INDEX_APP, version: FOLDER_INDEX_VERSION, folders, ...extra });

/** What `readFolderIndex` made of an index it took: its folders. */
function foldersOf(text: string): readonly Folder[] {
  const read = readFolderIndex(text);
  if (read.kind !== 'index') throw new Error(`read as ${read.kind}`);
  return read.index.folders;
}

const utf8 = (text: string) => new TextEncoder().encode(text).length;

describe('constants', () => {
  it('are the index’s name in it, its version and its limits (ADR-0069 §6)', () => {
    expect(FOLDER_INDEX_APP).toBe('xomoni-my-cloud');
    expect(FOLDER_INDEX_VERSION).toBe(1);
    expect(FOLDER_INDEX_MAX_BYTES).toBe(1_048_576);
    expect(FOLDERS_MAX).toBe(500);
    expect(FOLDER_NAME_MAX).toBe(100);
    expect(EMPTY_FOLDER_INDEX).toEqual({ folders: [] });
  });

  it('caption the index in English: what it is, its file name, and that deleting it keeps the files', () => {
    expect(FOLDER_INDEX_CAPTION).toBe(
      "My Cloud's folders for Xomoni (xomoni-my-cloud.json). Deleting this file empties your folders in Xomoni; your files stay.",
    );
    // The file's name is in the caption, so a text search finds the index by its caption as well.
    expect(FOLDER_INDEX_CAPTION).toContain(`(${FOLDER_INDEX_NAME})`);
    // Telegram takes captions of up to 1,024 characters, and the caption hides nothing.
    expect(FOLDER_INDEX_CAPTION.length).toBeLessThan(1024);
    expect(FOLDER_INDEX_CAPTION).not.toMatch(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u);
  });
});

describe('readFolderIndex: strict about what it is', () => {
  it.each(['', 'not json', '{', '{"app":', 'xomoni-my-cloud'])('takes %j, which isn’t JSON, as foreign', (text) => {
    expect(readFolderIndex(text)).toEqual({ kind: 'foreign' });
  });

  it.each(['null', '[]', '"xomoni-my-cloud"', '42', 'true', stored([{ app: FOLDER_INDEX_APP, version: 1 }])])(
    'takes %j, which isn’t an object, as foreign',
    (text) => {
      expect(readFolderIndex(text)).toEqual({ kind: 'foreign' });
    },
  );

  it.each([
    ['no app', { version: 1, folders: [] }],
    ['another app', { app: 'someone-else', version: 1, folders: [] }],
    ['the app in another case', { app: 'XOMONI-MY-CLOUD', version: 1, folders: [] }],
    ['the app as a number', { app: 1, version: 1, folders: [] }],
  ])('takes an index with %s as foreign', (_, value) => {
    expect(readFolderIndex(stored(value))).toEqual({ kind: 'foreign' });
  });

  it.each([
    ['no version', undefined],
    ['version 0', 0],
    ['a negative version', -1],
    ['a fractional version', 1.5],
    ['the version as a string', '1'],
    ['the version as null', null],
    ['the version as true', true],
  ])('takes an index with %s as foreign', (_, version) => {
    expect(readFolderIndex(stored({ app: FOLDER_INDEX_APP, version, folders: [] }))).toEqual({ kind: 'foreign' });
  });

  it.each([
    ['no folders', undefined],
    ['folders as an object', {}],
    ['folders as a string', 'Invoices'],
    ['folders as null', null],
  ])('takes an index of this version with %s as foreign', (_, folders) => {
    expect(readFolderIndex(stored({ app: FOLDER_INDEX_APP, version: 1, folders }))).toEqual({ kind: 'foreign' });
  });

  it.each([2, 3, 99])('takes an index of version %i as newer, whatever it holds', (version) => {
    expect(readFolderIndex(stored({ app: FOLDER_INDEX_APP, version, folders: [] }))).toEqual({ kind: 'newer' });
    expect(readFolderIndex(stored({ app: FOLDER_INDEX_APP, version, shelves: {} }))).toEqual({ kind: 'newer' });
  });

  it(`reads an index of exactly ${String(FOLDER_INDEX_MAX_BYTES)} bytes, and takes one byte more as foreign`, () => {
    const empty = v1([]);
    // Padding in an unknown field, which a reader ignores.
    const exact = v1([], { pad: 'x'.repeat(FOLDER_INDEX_MAX_BYTES - utf8(empty) - utf8(',"pad":""')) });
    expect(utf8(exact)).toBe(FOLDER_INDEX_MAX_BYTES);
    expect(readFolderIndex(exact)).toEqual({ kind: 'index', index: { folders: [] } });
    const over = exact.replace('"pad":"', '"pad":"x');
    expect(utf8(over)).toBe(FOLDER_INDEX_MAX_BYTES + 1);
    expect(readFolderIndex(over)).toEqual({ kind: 'foreign' });
  });

  it('counts the size in UTF-8 bytes, not in characters', () => {
    // Persian letters take two bytes each: under the limit in characters, over it in bytes.
    const text = v1([], { pad: 'ن'.repeat(FOLDER_INDEX_MAX_BYTES / 2) });
    expect(text.length).toBeLessThan(FOLDER_INDEX_MAX_BYTES);
    expect(readFolderIndex(text)).toEqual({ kind: 'foreign' });
  });
});

describe('readFolderIndex: forgiving about what it holds', () => {
  it('reads an index with no folder', () => {
    expect(readFolderIndex(v1([]))).toEqual({ kind: 'index', index: { folders: [] } });
  });

  it('reads folders in their order, each with its id, name and files', () => {
    const text = v1([
      { id: id(2), name: 'Invoices', files: [12, 3] },
      { id: id(1), name: 'Brand', files: [] },
    ]);
    expect(foldersOf(text)).toEqual([folder(2, 'Invoices', [3, 12]), folder(1, 'Brand')]);
  });

  it.each([
    ['not an object', 'Invoices'],
    ['null', null],
    ['an array', [id(1), 'Invoices']],
    ['no id', { name: 'Invoices', files: [1] }],
    ['an id as a number', { id: 42, name: 'Invoices' }],
    ['an id too short', { id: 'f0000000001', name: 'Invoices' }],
    ['an id too long', { id: 'f000000000001', name: 'Invoices' }],
    ['an id in capitals', { id: 'F00000000001', name: 'Invoices' }],
    ['an id with a dash', { id: 'f0000-000001', name: 'Invoices' }],
    ['no name', { id: id(1), files: [1] }],
    ['a name as a number', { id: id(1), name: 7 }],
    ['an empty name', { id: id(1), name: '' }],
    ['a name of spaces and hidden characters', { id: id(1), name: ' \u200B\u202E\u00A0 ' }],
  ])('leaves out a folder that is %s, its files back at the top level, and keeps the rest', (_, entry) => {
    const text = v1([entry, { id: id(9), name: 'Kept', files: [5] }]);
    expect(foldersOf(text)).toEqual([folder(9, 'Kept', [5])]);
  });

  it('leaves out a folder whose id an earlier one has, and its files with it', () => {
    const text = v1([
      { id: id(1), name: 'First', files: [1] },
      { id: id(1), name: 'Second', files: [2] },
    ]);
    expect(foldersOf(text)).toEqual([folder(1, 'First', [1])]);
  });

  it('gives a folder left out for its name no hold on its id', () => {
    const text = v1([
      { id: id(1), name: '' },
      { id: id(1), name: 'Second' },
    ]);
    expect(foldersOf(text)).toEqual([folder(1, 'Second')]);
  });

  it('cleans each name as `folderName` does', () => {
    const text = v1([
      { id: id(1), name: '  Tax\u202E   returns\u200B 2026 ' },
      { id: id(2), name: 'Bank\nstatements\u2028' },
    ]);
    expect(foldersOf(text)).toEqual([folder(1, 'Tax returns 2026'), folder(2, 'Bank statements')]);
  });

  it(`cuts a name to ${String(FOLDER_NAME_MAX)} characters, an emoji counted once, with no space left at the end`, () => {
    expect(foldersOf(v1([{ id: id(1), name: '😀'.repeat(150) }]))[0]?.name).toBe('😀'.repeat(FOLDER_NAME_MAX));
    expect(foldersOf(v1([{ id: id(1), name: `${'a'.repeat(99)} b` }]))[0]?.name).toBe('a'.repeat(99));
  });

  it('leaves no half-space at the end of a cut name, where it would hide', () => {
    const name = `${'ن'.repeat(99)}\u200C${'ه'.repeat(10)}`;
    expect(foldersOf(v1([{ id: id(1), name }]))[0]?.name).toBe('ن'.repeat(99));
  });

  it(`keeps the first ${String(FOLDERS_MAX)} folders it can read, and leaves out the rest`, () => {
    const entries = [
      { id: 'bad', name: 'Not counted' },
      ...Array.from({ length: FOLDERS_MAX + 5 }, (_, n) => ({
        id: id(n),
        name: `Folder ${String(n)}`,
        files: [n + 1],
      })),
    ];
    const folders = foldersOf(v1(entries));
    expect(folders).toHaveLength(FOLDERS_MAX);
    expect(folders.at(-1)).toEqual(folder(FOLDERS_MAX - 1, `Folder ${String(FOLDERS_MAX - 1)}`, [FOLDERS_MAX]));
  });

  it.each([
    ['missing', undefined],
    ['an object', { 1: 2 }],
    ['a string', '1,2'],
    ['null', null],
  ])('reads a folder whose files are %s as empty', (_, files) => {
    expect(foldersOf(v1([{ id: id(1), name: 'A', files }]))).toEqual([folder(1, 'A')]);
  });

  it('leaves out a file id that isn’t a message id', () => {
    const files = [0, -1, 1.5, '3', null, true, {}, 2_147_483_648, Number.MAX_SAFE_INTEGER, 1, 2_147_483_647];
    expect(foldersOf(v1([{ id: id(1), name: 'A', files }]))).toEqual([folder(1, 'A', [1, 2_147_483_647])]);
  });

  it('keeps a file once, sorted, and in the first folder that holds it', () => {
    const text = v1([
      { id: id(1), name: 'A', files: [9, 3, 9, 3, 7] },
      { id: id(2), name: 'B', files: [7, 8, 3] },
    ]);
    expect(foldersOf(text)).toEqual([folder(1, 'A', [3, 7, 9]), folder(2, 'B', [8])]);
  });

  it('places no file through a folder it leaves out', () => {
    const text = v1([
      { id: id(1), name: '', files: [4] },
      { id: id(2), name: 'B', files: [4] },
    ]);
    expect(foldersOf(text)).toEqual([folder(2, 'B', [4])]);
  });

  it('ignores fields it doesn’t know, in the index and in a folder', () => {
    const text = v1([{ id: id(1), name: 'A', files: [1], colour: 'red', parent: id(2) }], {
      createdBy: 'a newer field',
      shelves: [],
    });
    expect(foldersOf(text)).toEqual([folder(1, 'A', [1])]);
  });

  it('reads `__proto__` keys as plain data', () => {
    const text =
      '{"app":"xomoni-my-cloud","version":1,"__proto__":{"folders":[]},"folders":[{"id":"f00000000001","name":"A","__proto__":{"files":[1]}}]}';
    expect(foldersOf(text)).toEqual([folder(1, 'A')]);
    expect(({} as Record<string, unknown>).files).toBeUndefined();
  });
});

describe('writeFolderIndex', () => {
  it('writes compact JSON: the app, the version, then the folders, each folder’s files ascending', () => {
    expect(writeFolderIndex(EMPTY_FOLDER_INDEX)).toBe('{"app":"xomoni-my-cloud","version":1,"folders":[]}');
    expect(writeFolderIndex(indexOf(folder(1, 'Invoices', [12, 3])))).toBe(
      '{"app":"xomoni-my-cloud","version":1,"folders":[{"id":"f00000000001","name":"Invoices","files":[3,12]}]}',
    );
  });

  it('writes what `readFolderIndex` reads back the same', () => {
    const index = indexOf(
      folder(1, 'Invoices', [3, 12]),
      folder(2, 'گزارش\u200Cها', [1]),
      folder(3, 'Photos 📷'),
      folder(4, '<img src=x onerror=alert(1)>', [2_147_483_647]),
    );
    expect(readFolderIndex(writeFolderIndex(index))).toEqual({ kind: 'index', index });
  });

  it('leaves the index it is given as it was', () => {
    const files = [12, 3];
    writeFolderIndex(indexOf(folder(1, 'A', files)));
    expect(files).toEqual([12, 3]);
  });
});

describe('isMessageId', () => {
  it.each([1, 42, 2_147_483_647])('takes %s', (id) => {
    expect(isMessageId(id)).toBe(true);
  });

  it.each([0, -1, 1.5, 2_147_483_648, Number.NaN, Number.POSITIVE_INFINITY, '3', null, undefined, [3]])(
    'refuses %s',
    (value) => {
      expect(isMessageId(value)).toBe(false);
    },
  );
});

describe('folderName', () => {
  it('composes the name (NFC), so a name typed two ways is one name', () => {
    expect(folderName('Café')).toBe('Café');
    expect(folderName('Café')).toBe(folderName('Café'));
  });

  it('removes the characters that hide in a name, and control characters', () => {
    expect(folderName('photo\u202Egpj')).toBe('photogpj');
    expect(folderName('\uFEFFIn\u200Bvoices\u2060')).toBe('Invoices');
    expect(folderName('a\u0000b\u007Fc\u001Bd\u009Fe')).toBe('abcde');
  });

  it.each([
    ['a tab', '\t'],
    ['a line feed', '\n'],
    ['a vertical tab', '\v'],
    ['a form feed', '\f'],
    ['a carriage return', '\r'],
    ['a carriage return and a line feed', '\r\n'],
    ['the next-line control', '\u0085'],
    ['a line separator', '\u2028'],
    ['a paragraph separator', '\u2029'],
  ])('makes %s a space, so a name pasted over two lines keeps its words apart', (_, between) => {
    expect(folderName(`Tax${between}Returns`)).toBe('Tax Returns');
    expect(folderName(`${between}Tax ${between} Returns${between}`)).toBe('Tax Returns');
  });

  it('makes a line break a space before the rest is cleaned: a half-space left before it is dropped', () => {
    expect(folderName('گزارش\u200C\nها')).toBe('گزارش ها');
    expect(folderName('Tax\n\u200B\nReturns')).toBe('Tax Returns');
  });

  it('keeps the half-space of a Persian name, and an emoji’s joiners', () => {
    expect(folderName('گزارش\u200Cها')).toBe('گزارش\u200Cها');
    expect(folderName('Family 👨\u200D👩\u200D👧')).toBe('Family 👨\u200D👩\u200D👧');
    expect(folderName('in\u200Cvoices')).toBe('invoices');
  });

  it('makes every run of spaces one space, and trims', () => {
    expect(folderName('  Tax   returns\u00A0\u3000 2026  ')).toBe('Tax returns 2026');
    expect(folderName('\u00A0')).toBe('');
  });

  it('keeps markup as the text it is: the page shows a name as text', () => {
    expect(folderName('<img src=x onerror=alert(1)>')).toBe('<img src=x onerror=alert(1)>');
  });

  it('changes nothing the second time', () => {
    for (const name of ['  A  b ', 'گزارش\u200Cها', 'x\u202E\u200By', 'Café', 'Tax\r\nReturns\t']) {
      expect(folderName(folderName(name))).toBe(folderName(name));
    }
  });
});

describe('folderNameProblem', () => {
  const index = indexOf(folder(1, 'Invoices'), folder(2, 'گزارش\u200Cها'));

  it.each(['', '   ', '\u200B\u202E', '\u00A0\u3000', '\u200C', '\n\t\r\n', '\u2028\u2029\u0085'])(
    'says empty for %j',
    (name) => {
      expect(folderNameProblem(name, index)).toBe('empty');
    },
  );

  it(`takes ${String(FOLDER_NAME_MAX)} characters, an emoji counted once, and refuses one more`, () => {
    expect(folderNameProblem('😀'.repeat(FOLDER_NAME_MAX), index)).toBeNull();
    expect(folderNameProblem('😀'.repeat(FOLDER_NAME_MAX + 1), index)).toBe('too-long');
    expect(folderNameProblem('a'.repeat(FOLDER_NAME_MAX + 1), index)).toBe('too-long');
  });

  it('counts the name once cleaned', () => {
    expect(folderNameProblem(`  ${'a'.repeat(FOLDER_NAME_MAX)}\u200B  `, index)).toBeNull();
  });

  it.each(['Invoices', 'invoices', ' INVOICES ', 'In\u200Bvoices', 'گزارش\u200Cها'])(
    'says %j is taken by another folder',
    (name) => {
      expect(folderNameProblem(name, index)).toBe('taken');
    },
  );

  it('lets a folder keep its own name, or change its case', () => {
    expect(folderNameProblem('Invoices', index, id(1))).toBeNull();
    expect(folderNameProblem('INVOICES', index, id(1))).toBeNull();
    expect(folderNameProblem('Invoices', index, id(2))).toBe('taken');
  });

  it('takes a name no folder has', () => {
    expect(folderNameProblem('Bills', index)).toBeNull();
    expect(folderNameProblem('گزارشها', index)).toBeNull();
    expect(folderNameProblem('Bills', EMPTY_FOLDER_INDEX)).toBeNull();
  });
});

describe('newFolderId', () => {
  it('maps 12 bytes to 12 characters of [a-z0-9]', () => {
    expect(newFolderId(Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]))).toBe('abcdefghijkl');
    expect(newFolderId(Uint8Array.from([25, 26, 35, 36, 255, 0, 0, 0, 0, 0, 0, 0]))).toBe('z09adaaaaaaa');
  });

  it('uses the first 12 bytes of more', () => {
    expect(newFolderId(new Uint8Array(20))).toBe('aaaaaaaaaaaa');
  });

  it('throws on fewer than 12 bytes', () => {
    expect(() => newFolderId(new Uint8Array(11))).toThrow(RangeError);
  });

  it('makes an id `readFolderIndex` and `applyFolderChange` take, a new one each time', () => {
    const ids = new Set(Array.from({ length: 50 }, () => newFolderId(crypto.getRandomValues(new Uint8Array(12)))));
    expect(ids.size).toBe(50);
    for (const made of ids) expect(made).toMatch(/^[a-z0-9]{12}$/);
    const [first = ''] = ids;
    expect(applyFolderChange(EMPTY_FOLDER_INDEX, { kind: 'create', id: first, name: 'A' }).ok).toBe(true);
  });
});

describe('applyFolderChange: create', () => {
  const index = indexOf(folder(1, 'Invoices', [3]));

  it('adds the folder last, named as `folderName` keeps it, with no file, and leaves the index given as it was', () => {
    const result = applyFolderChange(index, { kind: 'create', id: id(2), name: '  Bills\u200B ' });
    expect(result).toEqual({ ok: true, index: indexOf(folder(1, 'Invoices', [3]), folder(2, 'Bills')) });
    expect(index).toEqual(indexOf(folder(1, 'Invoices', [3])));
  });

  it('changes nothing when the folder is already there under that name (applied twice)', () => {
    const once = applyFolderChange(index, { kind: 'create', id: id(2), name: 'Bills' });
    if (!once.ok) throw new Error('refused');
    const twice = applyFolderChange(once.index, { kind: 'create', id: id(2), name: ' bills ' });
    expect(twice).toEqual({ ok: true, index: once.index });
    if (twice.ok) expect(twice.index).toBe(once.index);
  });

  it('says taken when a folder with that id has another name', () => {
    expect(applyFolderChange(index, { kind: 'create', id: id(1), name: 'Bills' })).toEqual({
      ok: false,
      problem: 'taken',
    });
  });

  it.each([
    ['empty', ' \u200B '],
    ['too-long', 'a'.repeat(FOLDER_NAME_MAX + 1)],
    ['taken', 'INVOICES'],
  ])('refuses a name that is %s, the index unchanged', (problem, name) => {
    expect(applyFolderChange(index, { kind: 'create', id: id(2), name })).toEqual({ ok: false, problem });
  });

  it(`refuses a folder past ${String(FOLDERS_MAX)} as too-many, after the name's problems`, () => {
    const full = indexOf(...Array.from({ length: FOLDERS_MAX }, (_, n) => folder(n, `Folder ${String(n)}`)));
    expect(applyFolderChange(full, { kind: 'create', id: id(FOLDERS_MAX), name: 'One more' })).toEqual({
      ok: false,
      problem: 'too-many',
    });
    expect(applyFolderChange(full, { kind: 'create', id: id(FOLDERS_MAX), name: '' })).toEqual({
      ok: false,
      problem: 'empty',
    });
    const fewer = indexOf(...full.folders.slice(1));
    expect(applyFolderChange(fewer, { kind: 'create', id: id(FOLDERS_MAX), name: 'One more' }).ok).toBe(true);
  });

  it.each(['', 'short', 'F00000000001', 'f0000000000!'])(
    'throws on the malformed id %j: a bug, not a choice',
    (bad) => {
      expect(() => applyFolderChange(index, { kind: 'create', id: bad, name: 'Bills' })).toThrow(RangeError);
    },
  );
});

describe('applyFolderChange: rename', () => {
  const index = indexOf(folder(1, 'Invoices', [3, 4]), folder(2, 'Brand'));

  it('renames the folder in its place, keeping its files', () => {
    expect(applyFolderChange(index, { kind: 'rename', id: id(1), name: ' Bills ' })).toEqual({
      ok: true,
      index: indexOf(folder(1, 'Bills', [3, 4]), folder(2, 'Brand')),
    });
  });

  it('takes the folder’s own name in another case, and the same name again (applied twice)', () => {
    const once = applyFolderChange(index, { kind: 'rename', id: id(1), name: 'INVOICES' });
    expect(once).toEqual({ ok: true, index: indexOf(folder(1, 'INVOICES', [3, 4]), folder(2, 'Brand')) });
    if (!once.ok) return;
    expect(applyFolderChange(once.index, { kind: 'rename', id: id(1), name: 'INVOICES' })).toEqual(once);
  });

  it('says gone when the folder is no longer there', () => {
    expect(applyFolderChange(index, { kind: 'rename', id: id(9), name: 'Bills' })).toEqual({
      ok: false,
      problem: 'gone',
    });
  });

  it.each([
    ['empty', '\u202E'],
    ['too-long', '😀'.repeat(FOLDER_NAME_MAX + 1)],
    ['taken', 'brand'],
  ])('refuses a name that is %s', (problem, name) => {
    expect(applyFolderChange(index, { kind: 'rename', id: id(1), name })).toEqual({ ok: false, problem });
  });
});

describe('applyFolderChange: delete', () => {
  const index = indexOf(folder(1, 'Invoices', [3, 4]), folder(2, 'Brand', [5]));

  it('removes the folder; its files go back to the top level, and no file is touched', () => {
    const result = applyFolderChange(index, { kind: 'delete', id: id(1) });
    expect(result).toEqual({ ok: true, index: indexOf(folder(2, 'Brand', [5])) });
    if (result.ok) expect([...filesInFolders(result.index)]).toEqual([5]);
  });

  it('changes nothing when the folder is already gone (applied twice)', () => {
    expect(applyFolderChange(index, { kind: 'delete', id: id(9) })).toEqual({ ok: true, index });
  });
});

describe('applyFolderChange: move', () => {
  const index = indexOf(folder(1, 'Invoices', [3, 4]), folder(2, 'Brand', [5]), folder(3, 'Empty'));

  it('takes the files out of every folder and puts them in `to`, sorted, once each', () => {
    const result = applyFolderChange(index, { kind: 'move', files: [9, 4, 5, 9], to: id(3) });
    expect(result).toEqual({
      ok: true,
      index: indexOf(folder(1, 'Invoices', [3]), folder(2, 'Brand'), folder(3, 'Empty', [4, 5, 9])),
    });
  });

  it('puts files back at the top level with `to: null`', () => {
    expect(applyFolderChange(index, { kind: 'move', files: [3, 5], to: null })).toEqual({
      ok: true,
      index: indexOf(folder(1, 'Invoices', [4]), folder(2, 'Brand'), folder(3, 'Empty')),
    });
  });

  it('keeps each folder it doesn’t change as it was, and changes nothing the second time', () => {
    const once = applyFolderChange(index, { kind: 'move', files: [3], to: id(2) });
    if (!once.ok) throw new Error('refused');
    expect(once.index.folders[2]).toBe(index.folders[2]);
    const twice = applyFolderChange(once.index, { kind: 'move', files: [3], to: id(2) });
    expect(twice).toEqual(once);
    if (twice.ok) twice.index.folders.forEach((each, i) => expect(each).toBe(once.index.folders[i]));
  });

  it('leaves out ids that aren’t message ids', () => {
    expect(applyFolderChange(index, { kind: 'move', files: [0, -4, 1.5, 2_147_483_648, 6], to: id(3) })).toEqual({
      ok: true,
      index: indexOf(folder(1, 'Invoices', [3, 4]), folder(2, 'Brand', [5]), folder(3, 'Empty', [6])),
    });
  });

  it('says gone when `to` is no longer there, the files where they were', () => {
    expect(applyFolderChange(index, { kind: 'move', files: [3], to: id(9) })).toEqual({ ok: false, problem: 'gone' });
  });
});

describe('folderOf and filesInFolders', () => {
  const index = indexOf(folder(1, 'Invoices', [3, 4]), folder(2, 'Brand', [5]));

  it('find the folder a file is in, or null at the top level', () => {
    expect(folderOf(index, 4)).toBe(index.folders[0]);
    expect(folderOf(index, 5)).toBe(index.folders[1]);
    expect(folderOf(index, 6)).toBeNull();
    expect(folderOf(EMPTY_FOLDER_INDEX, 1)).toBeNull();
  });

  it('give every file in a folder, which the top level doesn’t show', () => {
    expect([...filesInFolders(index)].sort((a, b) => a - b)).toEqual([3, 4, 5]);
    expect(filesInFolders(EMPTY_FOLDER_INDEX).size).toBe(0);
  });
});

describe('FolderError', () => {
  it.each<FolderFailure>([
    { kind: 'flood', waitSeconds: 90 },
    { kind: 'session-ended' },
    { kind: 'network' },
    { kind: 'refused' },
  ])('carries $kind and names itself, saying nothing of the folders', (failure) => {
    const error = new FolderError(failure);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('FolderError');
    expect(error.message).toBe(`folders: ${failure.kind}`);
    expect(error.failure).toEqual(failure);
  });
});
