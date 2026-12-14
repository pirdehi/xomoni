import { fakeCloud } from '@test/fakes/my-cloud';
import { describe, expect, it } from 'vitest';
import { type CloudFile, ListFilesError } from '../domain/files';
import { EMPTY_PAGES_PER_READ, readFilesPage } from './files';

const FILE: CloudFile = {
  id: 7,
  name: 'plan.pdf',
  size: 2048,
  mime: 'application/pdf',
  kind: 'pdf',
  date: '2026-12-14T09:05:00Z',
};

describe('reading a page of files (#699)', () => {
  it('reads from the cursor it is given, and answers the page', async () => {
    const cloud = fakeCloud();
    cloud.listFiles.mockResolvedValueOnce({ files: [FILE], next: 6 });
    expect(await readFilesPage(cloud, 40)).toEqual({ ok: true, page: { files: [FILE], next: 6 } });
    expect(cloud.listFiles).toHaveBeenCalledExactlyOnceWith(40);
  });

  it('answers an empty last page as it is: Saved Messages hold no file', async () => {
    const cloud = fakeCloud();
    expect(await readFilesPage(cloud, null)).toEqual({ ok: true, page: { files: [], next: null } });
    expect(cloud.listFiles).toHaveBeenCalledTimes(1);
  });

  it('reads past pages of messages without files, from where each ends, until one holds a file', async () => {
    const cloud = fakeCloud();
    cloud.listFiles
      .mockResolvedValueOnce({ files: [], next: 90 })
      .mockResolvedValueOnce({ files: [], next: 80 })
      .mockResolvedValueOnce({ files: [FILE], next: 6 });
    expect(await readFilesPage(cloud, null)).toEqual({ ok: true, page: { files: [FILE], next: 6 } });
    expect(cloud.listFiles.mock.calls).toEqual([[null], [90], [80]]);
  });

  it('stops after a bounded number of empty pages, and answers where the next one starts', async () => {
    const cloud = fakeCloud();
    let next = 1000;
    cloud.listFiles.mockImplementation(() => Promise.resolve({ files: [], next: (next -= 10) }));
    const outcome = await readFilesPage(cloud, null);
    expect(cloud.listFiles).toHaveBeenCalledTimes(EMPTY_PAGES_PER_READ);
    expect(outcome).toEqual({ ok: true, page: { files: [], next: 1000 - 10 * EMPTY_PAGES_PER_READ } });
  });

  it('stops when Telegram answers the same cursor again, rather than asking for ever', async () => {
    const cloud = fakeCloud();
    cloud.listFiles.mockResolvedValue({ files: [], next: 50 });
    expect(await readFilesPage(cloud, 50)).toEqual({ ok: true, page: { files: [], next: 50 } });
    expect(cloud.listFiles).toHaveBeenCalledTimes(1);
  });

  it('answers each failure Telegram’s adapter names', async () => {
    for (const failure of [
      { kind: 'network' },
      { kind: 'flood', waitSeconds: 120 },
      { kind: 'session-ended' },
    ] as const) {
      const cloud = fakeCloud();
      cloud.listFiles.mockRejectedValueOnce(new ListFilesError(failure));
      expect(await readFilesPage(cloud, null)).toEqual({ ok: false, failure });
    }
  });

  it('reads any other failure as the network’s, so the person can try again', async () => {
    const cloud = fakeCloud();
    cloud.listFiles.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await readFilesPage(cloud, null)).toEqual({ ok: false, failure: { kind: 'network' } });
  });

  it('fails a later page of an empty run as it would the first', async () => {
    const cloud = fakeCloud();
    cloud.listFiles
      .mockResolvedValueOnce({ files: [], next: 30 })
      .mockRejectedValueOnce(new ListFilesError({ kind: 'flood', waitSeconds: 5 }));
    expect(await readFilesPage(cloud, null)).toEqual({ ok: false, failure: { kind: 'flood', waitSeconds: 5 } });
  });
});
