import { describe, expect, it, vi } from 'vitest';
import { FILES_PER_PAGE, type CloudFile, type FilesPage } from '../domain/files';
import { HISTORY_PAGE, HISTORY_REQUESTS_PER_CALL, collectFiles } from './files-paging';

type Message = { id: number; file: boolean };

/** A history of messages `1..count`, newest first; `isFile(id)` says which hold a file. */
function historyOf(count: number, isFile: (id: number) => boolean) {
  const messages: Message[] = Array.from({ length: count }, (_, i) => ({ id: count - i, file: isFile(count - i) }));
  return vi.fn((offsetId: number) =>
    Promise.resolve(messages.filter((m) => offsetId === 0 || m.id < offsetId).slice(0, HISTORY_PAGE)),
  );
}

const fileOf = (message: Message): CloudFile | null =>
  message.file
    ? { id: message.id, name: `f${message.id}`, size: 1, mime: '', kind: 'other', date: '2026-12-14T00:00:00.000Z' }
    : null;

async function all(read: ReturnType<typeof historyOf>) {
  const ids: number[] = [];
  let cursor: number | null = null;
  for (let call = 0; call < 1000; call += 1) {
    const page: FilesPage = await collectFiles(cursor, read, fileOf);
    expect(page.files.length).toBeLessThanOrEqual(FILES_PER_PAGE);
    ids.push(...page.files.map((file) => file.id));
    if (page.next === null) return ids;
    cursor = page.next;
  }
  throw new Error('never ended');
}

describe('collectFiles', () => {
  it('starts from the newest (offset 0) and reads from the cursor after', async () => {
    const read = historyOf(10, () => true);
    await collectFiles(null, read, fileOf);
    await collectFiles(4, read, fileOf);
    expect(read.mock.calls.map(([offset]) => offset)).toEqual([0, 1, 4, 1]);
  });

  it('cuts 50 files out of one history request and keeps the rest for the next call', async () => {
    const read = historyOf(HISTORY_PAGE, () => true);
    const page = await collectFiles(null, read, fileOf);
    expect(read).toHaveBeenCalledTimes(1);
    expect(page.files.map((file) => file.id)).toEqual(Array.from({ length: 50 }, (_, i) => 100 - i));
    expect(page.next).toBe(51);
  });

  it('lists every file once, newest first, whatever the mix', async () => {
    for (const isFile of [() => true, (id: number) => id % 2 === 0, (id: number) => id % 97 === 0, () => false]) {
      const read = historyOf(1234, isFile);
      const expected = Array.from({ length: 1234 }, (_, i) => 1234 - i).filter(isFile);
      expect(await all(read)).toEqual(expected);
    }
  });

  it(`stops after ${HISTORY_REQUESTS_PER_CALL} history requests, saying where to go on`, async () => {
    const read = historyOf(1000, () => false);
    await expect(collectFiles(null, read, fileOf)).resolves.toEqual({
      files: [],
      next: 1001 - HISTORY_REQUESTS_PER_CALL * HISTORY_PAGE,
    });
    expect(read).toHaveBeenCalledTimes(HISTORY_REQUESTS_PER_CALL);
  });

  it('says the end only when the history is empty', async () => {
    await expect(
      collectFiles(
        null,
        historyOf(0, () => true),
        fileOf,
      ),
    ).resolves.toEqual({ files: [], next: null });
    const short = await collectFiles(
      null,
      historyOf(3, () => true),
      fileOf,
    );
    expect(short).toMatchObject({ next: null });
    expect(short.files).toHaveLength(3);
  });

  it('passes on what the history throws', async () => {
    const read = vi.fn(() => Promise.reject(new Error('offline')));
    await expect(collectFiles(null, read, fileOf)).rejects.toThrow('offline');
  });
});
