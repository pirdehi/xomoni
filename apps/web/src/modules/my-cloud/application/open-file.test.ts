import { bytes, download, fakeCloud, fakeDevice, fakeFolder } from '@test/fakes/my-cloud';
import { describe, expect, it, vi } from 'vitest';
import type { CloudFile } from '../domain/files';
import { DEVICE_DOWNLOAD_MAX, SaveError } from '../domain/saving';
import { isAbortError, openCloudFile } from './open-file';

/** A file in Saved Messages. */
function file(name: string, size: number, kind: CloudFile['kind'] = 'pdf', id = 7): CloudFile {
  return { id, name, size, mime: 'application/octet-stream', kind, date: '2026-12-14T09:05:00Z' };
}

const signal = () => new AbortController().signal;

/** The bytes of `file`, as text. */
const textOf = (saved: File) => saved.text();

describe('opening a file into memori (#700)', () => {
  it('saves the download under its safe name, says where, and how the page may show it', async () => {
    const cloud = fakeCloud();
    cloud.downloadFile.mockImplementation(download([bytes('%PDF-'), bytes('1.7')]));
    const { folder, files } = fakeFolder({ state: { kind: 'ready', name: 'Documents' } });
    const { device } = fakeDevice();
    const progress = vi.fn();
    const outcome = await openCloudFile(
      file('a/b:report?.pdf', 8),
      { cloud, folder, device },
      { signal: signal(), onProgress: progress },
    );
    expect(outcome).toMatchObject({
      ok: true,
      opened: {
        name: 'a_b_report_.pdf',
        where: 'memori',
        folderRefused: false,
        fromCopy: false,
        empty: false,
        preview: { kind: 'pdf', type: 'application/pdf' },
      },
    });
    expect(outcome.ok && (await textOf(outcome.opened.file))).toBe('%PDF-1.7');
    expect([...files.keys()]).toEqual(['a_b_report_.pdf']);
    expect(cloud.downloadFile).toHaveBeenCalledWith(7, expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(progress.mock.calls).toEqual([[5], [8]]);
    expect(device.download).not.toHaveBeenCalled();
  });

  it('opens the copy already in memori, of the same name and size, with nothing downloaded', async () => {
    const cloud = fakeCloud();
    const { folder, files } = fakeFolder({ state: { kind: 'ready', name: 'memori' } });
    files.set('plan.pdf', new File([bytes('12345')], 'plan.pdf'));
    const outcome = await openCloudFile(
      file('plan.pdf', 5),
      { cloud, folder, device: fakeDevice().device },
      { signal: signal() },
    );
    expect(outcome).toMatchObject({ ok: true, opened: { name: 'plan.pdf', fromCopy: true, where: 'memori' } });
    expect(cloud.downloadFile).not.toHaveBeenCalled();
    expect(folder.save).not.toHaveBeenCalled();
    expect(folder.find).toHaveBeenCalledWith('plan.pdf', 5);
  });

  it('saves beside a file of the same name and another size, never over it', async () => {
    const cloud = fakeCloud();
    cloud.downloadFile.mockImplementation(download([bytes('new one')]));
    const { folder, files } = fakeFolder({ state: { kind: 'ready', name: 'memori' } });
    const first = new File([bytes('old')], 'report.pdf');
    files.set('report.pdf', first);
    const outcome = await openCloudFile(
      file('report.pdf', 7),
      { cloud, folder, device: fakeDevice().device },
      { signal: signal() },
    );
    expect(outcome).toMatchObject({ ok: true, opened: { name: 'report (2).pdf', fromCopy: false } });
    expect(files.get('report.pdf')).toBe(first);
  });

  it('gives the preview its type by the name alone, whatever Telegram says, and none for a kind it can’t show', async () => {
    for (const [name, kind, preview] of [
      ['page.html', 'code', { kind: 'text', type: 'text/plain;charset=utf-8' }],
      ['logo.svg', 'picture', { kind: 'image', type: 'image/svg+xml' }],
      ['song.mp3', 'audio', { kind: 'audio', type: 'audio/mpeg' }],
      ['backup.zip', 'archive', null],
      ['letter.docx', 'document', null],
    ] as const) {
      const cloud = fakeCloud();
      cloud.downloadFile.mockImplementation(download([bytes('<b>x</b>')]));
      const outcome = await openCloudFile(
        { ...file(name, 8, kind), mime: 'text/html' },
        { cloud, folder: fakeFolder({ state: { kind: 'ready', name: 'm' } }).folder, device: fakeDevice().device },
        { signal: signal() },
      );
      expect(outcome.ok && outcome.opened.preview, name).toEqual(preview);
    }
  });

  it('says an empty file is empty, saved, with nothing to show', async () => {
    const outcome = await openCloudFile(
      file('empty.txt', 0, 'text'),
      {
        cloud: fakeCloud(),
        folder: fakeFolder({ state: { kind: 'ready', name: 'm' } }).folder,
        device: fakeDevice().device,
      },
      { signal: signal() },
    );
    expect(outcome).toMatchObject({ ok: true, opened: { name: 'empty.txt', empty: true, preview: null } });
    expect(outcome.ok && outcome.opened.file.size).toBe(0);
  });
});

describe('opening a file in a browser without a folder (#700)', () => {
  it('hands the file over as a download under its safe name, and still says how to show it', async () => {
    const cloud = fakeCloud();
    cloud.downloadFile.mockImplementation(download([bytes('GIF89a')]));
    const { folder } = fakeFolder({ supported: false });
    const { device, downloads } = fakeDevice();
    const outcome = await openCloudFile(file('CON.gif', 6, 'picture'), { cloud, folder, device }, { signal: signal() });
    expect(outcome).toMatchObject({
      ok: true,
      opened: {
        name: '_CON.gif',
        where: 'download',
        folderRefused: false,
        fromCopy: false,
        preview: { kind: 'image', type: 'image/gif' },
      },
    });
    expect(downloads.map((d) => d.name)).toEqual(['_CON.gif']);
    expect(folder.find).not.toHaveBeenCalled();
    expect(folder.save).not.toHaveBeenCalled();
  });

  it('refuses a file over the limit before anything downloads', async () => {
    const cloud = fakeCloud();
    const { device } = fakeDevice();
    const outcome = await openCloudFile(
      file('film.mp4', DEVICE_DOWNLOAD_MAX + 1, 'video'),
      { cloud, folder: fakeFolder({ supported: false }).folder, device },
      { signal: signal() },
    );
    expect(outcome).toEqual({ ok: false, problem: { kind: 'too-large', maxBytes: DEVICE_DOWNLOAD_MAX } });
    expect(cloud.downloadFile).not.toHaveBeenCalled();
    expect(device.download).not.toHaveBeenCalled();
  });

  it('downloads a file of exactly the limit', async () => {
    const cloud = fakeCloud();
    const { device } = fakeDevice();
    const outcome = await openCloudFile(
      file('film.mp4', DEVICE_DOWNLOAD_MAX, 'video'),
      { cloud, folder: fakeFolder({ supported: false }).folder, device },
      { signal: signal() },
    );
    expect(outcome.ok).toBe(true);
    expect(device.download).toHaveBeenCalledTimes(1);
  });
});

describe('a kind of file the browser won’t put in a folder (#731)', () => {
  const ready = () => fakeFolder({ state: { kind: 'ready', name: 'memori' } });
  const refused = () => new SaveError({ kind: 'name-refused' });
  const ini = '[general]\nlanguage=fa\n';

  it('downloads it instead, byte for byte under its safe name, saying why, and still shows it', async () => {
    const cloud = fakeCloud();
    cloud.downloadFile.mockImplementation(download([bytes('[general]\n'), bytes('language=fa\n')]));
    const { folder, files } = ready();
    folder.save.mockRejectedValueOnce(refused());
    const { device, downloads } = fakeDevice();
    const progress = vi.fn();
    const outcome = await openCloudFile(
      { ...file('settings.ini', ini.length, 'text'), mime: 'text/plain' },
      { cloud, folder, device },
      { signal: signal(), onProgress: progress },
    );
    expect(outcome).toMatchObject({
      ok: true,
      opened: {
        name: 'settings.ini',
        where: 'download',
        folderRefused: true,
        fromCopy: false,
        empty: false,
        preview: { kind: 'text', type: 'text/plain;charset=utf-8' },
      },
    });
    expect(outcome.ok && (await textOf(outcome.opened.file))).toBe(ini);
    expect(downloads.map((d) => d.name)).toEqual(['settings.ini']);
    expect(await textOf(downloads[0]!.file)).toBe(ini);
    expect(folder.save).toHaveBeenCalledWith('settings.ini', expect.anything(), expect.any(AbortSignal));
    expect(files.size).toBe(0);
    expect(cloud.downloadFile).toHaveBeenCalledTimes(1);
    expect(progress.mock.calls).toEqual([[10], [22]]);
  });

  it('downloads it when the folder refuses even to look the name up, saving nothing', async () => {
    const cloud = fakeCloud();
    cloud.downloadFile.mockImplementation(download([bytes('x')]));
    const { folder } = ready();
    folder.find.mockRejectedValueOnce(refused());
    const { device, downloads } = fakeDevice();
    const outcome = await openCloudFile(file('a:b.dll', 1, 'other'), { cloud, folder, device }, { signal: signal() });
    expect(outcome).toMatchObject({
      ok: true,
      opened: { name: 'a_b.dll', where: 'download', folderRefused: true, preview: null },
    });
    expect(downloads.map((d) => d.name)).toEqual(['a_b.dll']);
    expect(folder.save).not.toHaveBeenCalled();
  });

  it('starts the download afresh from Telegram, whatever the folder took of it first', async () => {
    const cloud = fakeCloud();
    cloud.downloadFile.mockImplementation(download([bytes('one'), bytes('two')]));
    const { folder } = ready();
    folder.save.mockImplementationOnce(async (_name, chunks) => {
      for await (const _chunk of chunks) break;
      throw refused();
    });
    const { device, downloads } = fakeDevice();
    const outcome = await openCloudFile(file('a.ini', 6, 'other'), { cloud, folder, device }, { signal: signal() });
    expect(outcome.ok).toBe(true);
    expect(cloud.downloadFile).toHaveBeenCalledTimes(2);
    expect(await textOf(downloads[0]!.file)).toBe('onetwo');
  });

  it('says an empty file is empty, downloaded instead, with nothing to show', async () => {
    const { folder } = ready();
    folder.save.mockRejectedValueOnce(refused());
    const outcome = await openCloudFile(
      file('empty.ini', 0, 'text'),
      { cloud: fakeCloud(), folder, device: fakeDevice().device },
      { signal: signal() },
    );
    expect(outcome).toMatchObject({ ok: true, opened: { empty: true, folderRefused: true, preview: null } });
  });

  it('is name-refused over the download limit, downloading nothing', async () => {
    const cloud = fakeCloud();
    const { folder } = ready();
    folder.save.mockRejectedValueOnce(refused());
    const { device } = fakeDevice();
    const outcome = await openCloudFile(
      file('huge.ini', DEVICE_DOWNLOAD_MAX + 1, 'other'),
      { cloud, folder, device },
      { signal: signal() },
    );
    expect(outcome).toEqual({ ok: false, problem: { kind: 'name-refused' } });
    expect(cloud.downloadFile).not.toHaveBeenCalled();
    expect(device.download).not.toHaveBeenCalled();
  });

  it('downloads a file of exactly the limit', async () => {
    const { folder } = ready();
    folder.save.mockRejectedValueOnce(refused());
    const { device } = fakeDevice();
    const outcome = await openCloudFile(
      file('big.ini', DEVICE_DOWNLOAD_MAX, 'other'),
      { cloud: fakeCloud(), folder, device },
      { signal: signal() },
    );
    expect(outcome).toMatchObject({ ok: true, opened: { folderRefused: true } });
    expect(device.download).toHaveBeenCalledTimes(1);
  });

  it('names a failure of the download it falls back to, as for any download', async () => {
    for (const failure of [{ kind: 'network' }, { kind: 'flood', waitSeconds: 60 }, { kind: 'not-found' }] as const) {
      const cloud = fakeCloud();
      cloud.downloadFile.mockImplementation(download([bytes('half')], { failure }));
      const { folder } = ready();
      folder.save.mockRejectedValueOnce(refused());
      const { device, downloads } = fakeDevice();
      expect(await openCloudFile(file('a.ini', 9), { cloud, folder, device }, { signal: signal() })).toEqual({
        ok: false,
        problem: failure,
      });
      expect(downloads).toEqual([]);
    }
  });

  it('says the device failed when it couldn’t hand the download over', async () => {
    const { folder } = ready();
    folder.save.mockRejectedValueOnce(refused());
    const { device } = fakeDevice();
    device.download.mockRejectedValueOnce(new RangeError('Array buffer allocation failed'));
    expect(await openCloudFile(file('a.ini', 1), { cloud: fakeCloud(), folder, device }, { signal: signal() })).toEqual(
      { ok: false, problem: { kind: 'folder-failed' } },
    );
  });

  it('is cancelled, downloading nothing, when the person cancelled as the folder refused', async () => {
    const controller = new AbortController();
    const { folder } = ready();
    folder.save.mockImplementationOnce(() => {
      controller.abort();
      return Promise.reject(refused());
    });
    const { device } = fakeDevice();
    expect(
      await openCloudFile(file('a.ini', 1), { cloud: fakeCloud(), folder, device }, { signal: controller.signal }),
    ).toEqual({ ok: false, problem: { kind: 'cancelled' } });
    expect(device.download).not.toHaveBeenCalled();
  });

  it('is cancelled when the signal aborts during the download it falls back to', async () => {
    const controller = new AbortController();
    const cloud = fakeCloud();
    cloud.downloadFile.mockImplementation(
      download([bytes('one'), bytes('two')], {
        wait: () => {
          controller.abort();
          return Promise.resolve();
        },
      }),
    );
    const { folder } = ready();
    folder.save.mockRejectedValueOnce(refused());
    const { device, downloads } = fakeDevice();
    expect(await openCloudFile(file('a.ini', 6), { cloud, folder, device }, { signal: controller.signal })).toEqual({
      ok: false,
      problem: { kind: 'cancelled' },
    });
    expect(downloads).toEqual([]);
  });

  it('falls back for name-refused alone: the folder’s other failures download nothing', async () => {
    for (const failure of [{ kind: 'folder-denied' }, { kind: 'folder-failed' }] as const) {
      const { folder } = ready();
      folder.save.mockRejectedValueOnce(new SaveError(failure));
      const { device } = fakeDevice();
      expect(
        await openCloudFile(file('a.pdf', 1), { cloud: fakeCloud(), folder, device }, { signal: signal() }),
      ).toEqual({ ok: false, problem: failure });
      expect(device.download).not.toHaveBeenCalled();
    }
  });

  it('doesn’t fall back for a name-refused of Telegram’s side, only of the folder’s', async () => {
    const cloud = fakeCloud();
    cloud.downloadFile.mockImplementation(download([], { failure: { kind: 'name-refused' } }));
    const { folder } = ready();
    const { device } = fakeDevice();
    expect(await openCloudFile(file('a.ini', 1), { cloud, folder, device }, { signal: signal() })).toEqual({
      ok: false,
      problem: { kind: 'name-refused' },
    });
    expect(device.download).not.toHaveBeenCalled();
  });
});

describe('a file that doesn’t open (#700)', () => {
  const ready = () => fakeFolder({ state: { kind: 'ready', name: 'memori' } });

  it('names each failure of the download, even as it passes through the folder, and leaves nothing', async () => {
    for (const failure of [
      { kind: 'network' },
      { kind: 'flood', waitSeconds: 120 },
      { kind: 'not-found' },
      { kind: 'session-ended' },
    ] as const) {
      const cloud = fakeCloud();
      cloud.downloadFile.mockImplementation(download([bytes('half')], { failure }));
      const { folder, files } = ready();
      expect(
        await openCloudFile(file('a.pdf', 9), { cloud, folder, device: fakeDevice().device }, { signal: signal() }),
      ).toEqual({
        ok: false,
        problem: failure,
      });
      expect(files.size).toBe(0);
    }
  });

  it('reads any other failure of the download as the network’s, even when the folder wraps it', async () => {
    const cloud = fakeCloud();
    cloud.downloadFile.mockImplementation(download([], { failure: new TypeError('Failed to fetch') }));
    const { folder } = ready();
    folder.save.mockImplementationOnce(async (_name, chunks) => {
      try {
        for await (const _chunk of chunks) {
          // drain
        }
      } catch {
        throw new SaveError({ kind: 'folder-failed' });
      }
      throw new Error('unreachable');
    });
    expect(
      await openCloudFile(file('a.pdf', 9), { cloud, folder, device: fakeDevice().device }, { signal: signal() }),
    ).toEqual({
      ok: false,
      problem: { kind: 'network' },
    });
  });

  it('says the folder’s own failures: denied, or couldn’t write', async () => {
    for (const failure of [{ kind: 'folder-denied' }, { kind: 'folder-failed' }] as const) {
      const { folder } = ready();
      folder.save.mockRejectedValueOnce(new SaveError(failure));
      const cloud = fakeCloud();
      cloud.downloadFile.mockImplementation(download([bytes('x')]));
      expect(
        await openCloudFile(file('a.pdf', 1), { cloud, folder, device: fakeDevice().device }, { signal: signal() }),
      ).toEqual({
        ok: false,
        problem: failure,
      });
    }
  });

  it('says the folder failed for any other failure of the folder or of finding the copy', async () => {
    const { folder } = ready();
    folder.find.mockRejectedValueOnce(new DOMException('gone', 'NotFoundError'));
    expect(
      await openCloudFile(
        file('a.pdf', 1),
        { cloud: fakeCloud(), folder, device: fakeDevice().device },
        { signal: signal() },
      ),
    ).toEqual({ ok: false, problem: { kind: 'folder-failed' } });
  });

  it('says the device failed for a download it couldn’t hand over', async () => {
    const { device } = fakeDevice();
    device.download.mockRejectedValueOnce(new RangeError('Array buffer allocation failed'));
    expect(
      await openCloudFile(
        file('a.pdf', 1),
        { cloud: fakeCloud(), folder: fakeFolder({ supported: false }).folder, device },
        { signal: signal() },
      ),
    ).toEqual({ ok: false, problem: { kind: 'folder-failed' } });
  });

  it('is cancelled when the signal aborts while the bytes arrive, and leaves nothing', async () => {
    const controller = new AbortController();
    const cloud = fakeCloud();
    cloud.downloadFile.mockImplementation(
      download([bytes('one'), bytes('two')], {
        wait: () => {
          controller.abort();
          return Promise.resolve();
        },
      }),
    );
    const { folder, files } = ready();
    expect(
      await openCloudFile(
        file('a.pdf', 6),
        { cloud, folder, device: fakeDevice().device },
        { signal: controller.signal },
      ),
    ).toEqual({
      ok: false,
      problem: { kind: 'cancelled' },
    });
    expect(files.size).toBe(0);
  });

  it('is cancelled at once with a signal already aborted, asking nothing', async () => {
    const controller = new AbortController();
    controller.abort();
    const { folder } = ready();
    expect(
      await openCloudFile(
        file('a.pdf', 6),
        { cloud: fakeCloud(), folder, device: fakeDevice().device },
        { signal: controller.signal },
      ),
    ).toEqual({ ok: false, problem: { kind: 'cancelled' } });
    expect(folder.find).not.toHaveBeenCalled();
  });

  it('is cancelled when the device’s download is', async () => {
    const { device } = fakeDevice();
    device.download.mockRejectedValueOnce(new DOMException('stop', 'AbortError'));
    expect(
      await openCloudFile(
        file('a.pdf', 1),
        { cloud: fakeCloud(), folder: fakeFolder({ supported: false }).folder, device },
        { signal: signal() },
      ),
    ).toEqual({ ok: false, problem: { kind: 'cancelled' } });
  });
});

describe('an AbortError (#700)', () => {
  it('is told by its name, from the DOM or not', () => {
    expect(isAbortError(new DOMException('x', 'AbortError'))).toBe(true);
    expect(isAbortError(Object.assign(new Error('x'), { name: 'AbortError' }))).toBe(true);
    expect(isAbortError(new DOMException('x', 'NotAllowedError'))).toBe(false);
    expect(isAbortError('AbortError')).toBe(false);
    expect(isAbortError(null)).toBe(false);
  });
});
