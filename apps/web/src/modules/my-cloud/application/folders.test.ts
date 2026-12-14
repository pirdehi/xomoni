import { fakeCloud, savedIn } from '@test/fakes/my-cloud';
import { describe, expect, it } from 'vitest';
import { type CloudFile, FILES_PER_PAGE, ListFilesError } from '../domain/files';
import {
  EMPTY_FOLDER_INDEX,
  FOLDER_INDEX_MAX_BYTES,
  FOLDER_INDEX_VERSION,
  FolderError,
  type FolderIndex,
  writeFolderIndex,
} from '../domain/folders';
import { EMPTY_PAGES_PER_READ } from './files';
import { FOLDER_INDEX_CANDIDATES, changeFolders, loadFolders, readFolderFiles } from './folders';

const INVOICES = { id: 'invoices0001', name: 'Invoices', files: [11, 12] };
const PHOTOS = { id: 'photos000001', name: 'Photos', files: [] };

/** A cloud whose Saved Messages hold `text` as the folder index, in message 700. */
function cloudWith(text: string | null) {
  const cloud = fakeCloud();
  savedIn(cloud).index = { id: 700, text };
  return cloud;
}

/** A cloud whose Saved Messages hold `index` as My Cloud's folder index, in message 700. */
const cloudWithIndex = (index: FolderIndex) => cloudWith(writeFolderIndex(index));

/** A file in Saved Messages, message `id`. */
function file(id: number): CloudFile {
  return {
    id,
    name: `file-${String(id)}.pdf`,
    size: 10,
    mime: 'application/pdf',
    kind: 'pdf',
    date: '2026-12-14T09:00:00Z',
  };
}

describe('loading the folders (#702)', () => {
  it('reads My Cloud’s index, and keeps its message as the one a change replaces', async () => {
    const cloud = cloudWithIndex({ folders: [INVOICES] });
    expect(await loadFolders(cloud)).toEqual({ kind: 'ready', index: { folders: [INVOICES] }, replaces: 700 });
  });

  it('reads no index as no folder, replacing nothing', async () => {
    expect(await loadFolders(fakeCloud())).toEqual({ kind: 'ready', index: EMPTY_FOLDER_INDEX, replaces: null });
  });

  it('reads a file of that name that isn’t My Cloud’s as no folder, so it is never replaced', async () => {
    for (const text of [
      JSON.stringify({ app: 'someone-else', version: 1, folders: [] }),
      '{"notes": "my own json"}',
      'not json at all',
      null,
    ]) {
      expect(await loadFolders(cloudWith(text)), String(text)).toEqual({
        kind: 'ready',
        index: EMPTY_FOLDER_INDEX,
        replaces: null,
      });
    }
  });

  it('says an index written by a newer Xomoni is newer', async () => {
    const newer = JSON.stringify({ app: 'xomoni-my-cloud', version: FOLDER_INDEX_VERSION + 1, folders: [] });
    expect(await loadFolders(cloudWith(newer))).toEqual({ kind: 'newer' });
  });

  it('steps past a file of that name that isn’t My Cloud’s, newer than the index, which it never replaces', async () => {
    const cloud = fakeCloud();
    // Forwarded from someone else, after the person's own index: it must not hide their folders.
    savedIn(cloud).index = { id: 900, text: '{"app":"someone-else"}' };
    savedIn(cloud).older = [{ id: 700, text: writeFolderIndex({ folders: [INVOICES] }) }];
    expect(await loadFolders(cloud)).toEqual({ kind: 'ready', index: { folders: [INVOICES] }, replaces: 700 });
    expect(cloud.loadFolderIndex.mock.calls).toEqual([[], [900]]);
    expect(await changeFolders(cloud, { kind: 'create', id: PHOTOS.id, name: 'Photos' })).toMatchObject({
      kind: 'changed',
    });
    expect(cloud.saveFolderIndex).toHaveBeenCalledExactlyOnceWith(expect.any(String), 700);
    expect(savedIn(cloud).older).toEqual([{ id: 900, text: '{"app":"someone-else"}' }]);
  });

  it('steps past a file too large or not UTF-8, and finds a newer Xomoni’s index behind another app’s', async () => {
    const cloud = fakeCloud();
    savedIn(cloud).index = { id: 950, text: null };
    savedIn(cloud).older = [
      { id: 940, text: 'not json' },
      { id: 930, text: JSON.stringify({ app: 'xomoni-my-cloud', version: FOLDER_INDEX_VERSION + 1, folders: [] }) },
      { id: 920, text: writeFolderIndex({ folders: [INVOICES] }) },
    ];
    expect(await loadFolders(cloud)).toEqual({ kind: 'newer' });
    expect(cloud.loadFolderIndex.mock.calls).toEqual([[], [950], [940]]);
    expect(await changeFolders(cloud, { kind: 'create', id: PHOTOS.id, name: 'Photos' })).toEqual({
      kind: 'refused',
      problem: 'newer',
      index: null,
    });
    expect(cloud.saveFolderIndex).not.toHaveBeenCalled();
  });

  it(`reads at most ${String(FOLDER_INDEX_CANDIDATES)} files of that name: none of them My Cloud’s is no folder`, async () => {
    const cloud = fakeCloud();
    const foreign = Array.from({ length: FOLDER_INDEX_CANDIDATES }, (_, at) => ({
      id: 990 - at,
      text: `{"n":${String(at)}}`,
    }));
    savedIn(cloud).index = foreign[0] ?? null;
    savedIn(cloud).older = [...foreign.slice(1), { id: 700, text: writeFolderIndex({ folders: [INVOICES] }) }];
    expect(FOLDER_INDEX_CANDIDATES).toBe(5);
    expect(await loadFolders(cloud)).toEqual({ kind: 'ready', index: EMPTY_FOLDER_INDEX, replaces: null });
    expect(cloud.loadFolderIndex).toHaveBeenCalledTimes(FOLDER_INDEX_CANDIDATES);
    // A change starts a new index, and deletes none of them.
    expect(await changeFolders(cloud, { kind: 'create', id: PHOTOS.id, name: 'Photos' })).toEqual({
      kind: 'changed',
      index: { folders: [PHOTOS] },
    });
    expect(cloud.saveFolderIndex).toHaveBeenCalledExactlyOnceWith(writeFolderIndex({ folders: [PHOTOS] }), null);
    expect(savedIn(cloud).older.map((stored) => stored.id)).toEqual([990, 989, 988, 987, 986, 700]);
  });

  it('stops at the first that is no more, and fails as a later read fails', async () => {
    const cloud = fakeCloud();
    savedIn(cloud).index = { id: 900, text: 'not json' };
    expect(await loadFolders(cloud)).toEqual({ kind: 'ready', index: EMPTY_FOLDER_INDEX, replaces: null });
    expect(cloud.loadFolderIndex.mock.calls).toEqual([[], [900]]);
    cloud.loadFolderIndex
      .mockResolvedValueOnce({ id: 900, text: 'not json' })
      .mockRejectedValueOnce(new FolderError({ kind: 'flood', waitSeconds: 30 }));
    expect(await loadFolders(cloud)).toEqual({ kind: 'failed', failure: { kind: 'flood', waitSeconds: 30 } });
  });

  it('answers each failure Telegram’s adapter names, and any other error as the network’s', async () => {
    for (const failure of [
      { kind: 'network' },
      { kind: 'flood', waitSeconds: 90 },
      { kind: 'session-ended' },
      { kind: 'refused' },
    ] as const) {
      const cloud = fakeCloud();
      cloud.loadFolderIndex.mockRejectedValueOnce(new FolderError(failure));
      expect(await loadFolders(cloud)).toEqual({ kind: 'failed', failure });
    }
    const cloud = fakeCloud();
    cloud.loadFolderIndex.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await loadFolders(cloud)).toEqual({ kind: 'failed', failure: { kind: 'network' } });
  });
});

describe('changing the folders (#702)', () => {
  it('reads the newest index first, so another device’s folder is kept, and replaces the index it read', async () => {
    const cloud = cloudWithIndex({ folders: [INVOICES] });
    const outcome = await changeFolders(cloud, { kind: 'create', id: 'photos000001', name: '  Photos ' });
    const index = { folders: [INVOICES, PHOTOS] };
    expect(outcome).toEqual({ kind: 'changed', index });
    expect(cloud.loadFolderIndex).toHaveBeenCalledOnce();
    expect(cloud.saveFolderIndex).toHaveBeenCalledExactlyOnceWith(writeFolderIndex(index), 700);
  });

  it('renames, deletes and moves, each on the index just read', async () => {
    const cloud = cloudWithIndex({ folders: [INVOICES, PHOTOS] });
    expect(await changeFolders(cloud, { kind: 'rename', id: INVOICES.id, name: 'Bills' })).toEqual({
      kind: 'changed',
      index: { folders: [{ ...INVOICES, name: 'Bills' }, PHOTOS] },
    });
    expect(await changeFolders(cloud, { kind: 'move', files: [12, 30], to: PHOTOS.id })).toEqual({
      kind: 'changed',
      index: {
        folders: [
          { ...INVOICES, name: 'Bills', files: [11] },
          { ...PHOTOS, files: [12, 30] },
        ],
      },
    });
    expect(await changeFolders(cloud, { kind: 'delete', id: PHOTOS.id })).toEqual({
      kind: 'changed',
      index: { folders: [{ ...INVOICES, name: 'Bills', files: [11] }] },
    });
    // Each change replaced the index the one before it kept.
    expect(cloud.saveFolderIndex.mock.calls.map(([, replaces]) => replaces)).toEqual([700, 8001, 8002]);
  });

  it('keeps the first folder in a new index, replacing nothing, where none or another app’s file was', async () => {
    for (const cloud of [fakeCloud(), cloudWith('{"app":"another-app"}'), cloudWith(null)]) {
      expect(await changeFolders(cloud, { kind: 'create', id: INVOICES.id, name: 'Invoices' })).toEqual({
        kind: 'changed',
        index: { folders: [{ ...INVOICES, files: [] }] },
      });
      expect(cloud.saveFolderIndex).toHaveBeenCalledExactlyOnceWith(expect.any(String), null);
    }
  });

  it('refuses a change the index doesn’t allow, writing nothing, and answers the index it read', async () => {
    const index = { folders: [INVOICES] };
    for (const [change, problem] of [
      [{ kind: 'create', id: 'another00001', name: 'invoices' }, 'taken'],
      [{ kind: 'create', id: 'another00001', name: ' \u200B ' }, 'empty'],
      [{ kind: 'rename', id: INVOICES.id, name: 'x'.repeat(101) }, 'too-long'],
      [{ kind: 'rename', id: 'gone00000001', name: 'Bills' }, 'gone'],
      [{ kind: 'move', files: [3], to: 'gone00000001' }, 'gone'],
    ] as const) {
      const cloud = cloudWithIndex(index);
      expect(await changeFolders(cloud, change)).toEqual({ kind: 'refused', problem, index });
      expect(cloud.saveFolderIndex).not.toHaveBeenCalled();
    }
  });

  it('refuses a change to an index written by a newer Xomoni, and never writes over it', async () => {
    const cloud = cloudWith(JSON.stringify({ app: 'xomoni-my-cloud', version: 2, folders: [] }));
    expect(await changeFolders(cloud, { kind: 'create', id: INVOICES.id, name: 'Invoices' })).toEqual({
      kind: 'refused',
      problem: 'newer',
      index: null,
    });
    expect(cloud.saveFolderIndex).not.toHaveBeenCalled();
  });

  it('refuses a change that would make the index larger than it may be', async () => {
    // Ids of seven digits, eight bytes each with their comma: an index a little under the limit.
    const empty = writeFolderIndex({ folders: [{ ...INVOICES, files: [] }, PHOTOS] }).length;
    const count = Math.floor((FOLDER_INDEX_MAX_BYTES - 40 - empty) / 8);
    const index = {
      folders: [{ ...INVOICES, files: Array.from({ length: count }, (_, at) => 1_000_000 + at) }, PHOTOS],
    };
    expect(writeFolderIndex(index).length).toBeLessThan(FOLDER_INDEX_MAX_BYTES - 40);
    const cloud = cloudWithIndex(index);
    // Six ids of ten digits: 66 bytes more.
    const files = Array.from({ length: 6 }, (_, at) => 2_000_000_001 + at);
    expect(await changeFolders(cloud, { kind: 'move', files, to: PHOTOS.id })).toEqual({
      kind: 'refused',
      problem: 'full',
      index,
    });
    expect(cloud.saveFolderIndex).not.toHaveBeenCalled();
  });

  it('writes nothing for a change already made, as after an answer that was lost', async () => {
    const index = { folders: [INVOICES] };
    for (const change of [
      { kind: 'create', id: INVOICES.id, name: 'Invoices' },
      { kind: 'delete', id: 'gone00000001' },
      { kind: 'move', files: [11], to: INVOICES.id },
    ] as const) {
      const cloud = cloudWithIndex(index);
      expect(await changeFolders(cloud, change)).toEqual({ kind: 'changed', index });
      expect(cloud.saveFolderIndex).not.toHaveBeenCalled();
    }
  });

  it('fails as reading the index failed, writing nothing', async () => {
    const cloud = cloudWithIndex({ folders: [INVOICES] });
    cloud.loadFolderIndex.mockRejectedValueOnce(new FolderError({ kind: 'session-ended' }));
    expect(await changeFolders(cloud, { kind: 'delete', id: INVOICES.id })).toEqual({
      kind: 'failed',
      failure: { kind: 'session-ended' },
    });
    expect(cloud.saveFolderIndex).not.toHaveBeenCalled();
  });

  it('fails as keeping the new index failed, and any other error as the network’s', async () => {
    const cloud = cloudWithIndex({ folders: [INVOICES] });
    cloud.saveFolderIndex
      .mockRejectedValueOnce(new FolderError({ kind: 'flood', waitSeconds: 75 }))
      .mockRejectedValueOnce(new FolderError({ kind: 'refused' }))
      .mockRejectedValueOnce(new Error('socket closed'));
    const change = { kind: 'delete', id: INVOICES.id } as const;
    expect(await changeFolders(cloud, change)).toEqual({ kind: 'failed', failure: { kind: 'flood', waitSeconds: 75 } });
    expect(await changeFolders(cloud, change)).toEqual({ kind: 'failed', failure: { kind: 'refused' } });
    expect(await changeFolders(cloud, change)).toEqual({ kind: 'failed', failure: { kind: 'network' } });
    // The index is as it was: trying again deletes the folder.
    expect(await changeFolders(cloud, change)).toEqual({ kind: 'changed', index: { folders: [] } });
  });
});

describe('reading a folder’s files (#702)', () => {
  it('reads the newest page of its messages first, then the next from the oldest asked, newest first', async () => {
    const ids = Array.from({ length: FILES_PER_PAGE + 3 }, (_, at) => 100 + at);
    const cloud = fakeCloud();
    savedIn(cloud).files = ids.map(file);
    const first = await readFolderFiles(cloud, ids, null);
    const newest = ids.slice(3).reverse();
    expect(first).toEqual({ ok: true, page: { files: newest.map(file), next: 103 } });
    expect(cloud.filesById).toHaveBeenLastCalledWith(newest);
    expect(await readFolderFiles(cloud, ids, 103)).toEqual({
      ok: true,
      page: { files: [file(102), file(101), file(100)], next: null },
    });
  });

  it('leaves out a message gone from Saved Messages, and reads past a page of them', async () => {
    const ids = Array.from({ length: 2 * FILES_PER_PAGE + 1 }, (_, at) => 1 + at);
    const cloud = fakeCloud();
    savedIn(cloud).files = [file(1)];
    expect(await readFolderFiles(cloud, ids, null)).toEqual({ ok: true, page: { files: [file(1)], next: null } });
    expect(cloud.filesById).toHaveBeenCalledTimes(3);
  });

  it('stops reading past gone messages after a bounded number of calls, and says where it stopped', async () => {
    const ids = Array.from({ length: (EMPTY_PAGES_PER_READ + 2) * FILES_PER_PAGE }, (_, at) => 1 + at);
    const cloud = fakeCloud();
    const outcome = await readFolderFiles(cloud, ids, null);
    expect(cloud.filesById).toHaveBeenCalledTimes(EMPTY_PAGES_PER_READ);
    expect(outcome).toEqual({ ok: true, page: { files: [], next: 2 * FILES_PER_PAGE + 1 } });
  });

  it('answers an empty folder at once, asking Telegram for nothing', async () => {
    const cloud = fakeCloud();
    expect(await readFolderFiles(cloud, [], null)).toEqual({ ok: true, page: { files: [], next: null } });
    expect(cloud.filesById).not.toHaveBeenCalled();
  });

  it('answers each failure the adapter names, and any other error as the network’s', async () => {
    const cloud = fakeCloud();
    cloud.filesById
      .mockRejectedValueOnce(new ListFilesError({ kind: 'flood', waitSeconds: 30 }))
      .mockRejectedValueOnce(new ListFilesError({ kind: 'session-ended' }))
      .mockRejectedValueOnce(new Error('socket closed'));
    expect(await readFolderFiles(cloud, [5], null)).toEqual({ ok: false, failure: { kind: 'flood', waitSeconds: 30 } });
    expect(await readFolderFiles(cloud, [5], null)).toEqual({ ok: false, failure: { kind: 'session-ended' } });
    expect(await readFolderFiles(cloud, [5], null)).toEqual({ ok: false, failure: { kind: 'network' } });
  });
});
