// @vitest-environment happy-dom
// My Cloud's hook (#698, #699, #700, #701): the effects behind the state machine, on fakes. The page's tests
// (`ui/my-cloud.test.tsx`) walk every step through the screen; these check what the screen can't reach: calls out of
// turn change nothing, the folder is asked for first thing in the click, late answers are let go of, and uploads go
// one at a time, in order, refused before a byte is sent when Telegram wouldn't take them.
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  FAKE_SESSION,
  type FakeCloud,
  bytes,
  download,
  fakeCloud,
  fakeConnector,
  fakeDevice,
  fakeFolder,
  fakeLock,
  fakeVault,
  upload,
} from '@test/fakes/my-cloud';
import type { MemoriState } from '../application/ports';
import { type CloudFile, type FilesPage, ListFilesError } from '../domain/files';
import { SaveError } from '../domain/saving';
import { uploadMaxBytes } from '../domain/upload';
import type { FilesState, OpenState, UploadItem } from './my-cloud-machine';
import { type MyCloudControls, type MyCloudServices, type UploadPick, useMyCloud } from './use-my-cloud';

const USER = 'user-ana';
const LIVE = { mode: 'live', apiId: 12345, apiHash: 'a'.repeat(32) } as const;

/** The hook on fakes, with `saved`, and a `memori` folder from `folder` (none chosen by default). */
async function setup(saved = false, folderOptions: Parameters<typeof fakeFolder>[0] = {}) {
  const telegram = fakeConnector();
  const lock = fakeLock();
  const envelope = saved ? await lock.lock(FAKE_SESSION, 'a passphrase', USER) : null;
  const { vault, state } = fakeVault(envelope);
  const memori = fakeFolder(folderOptions);
  const device = fakeDevice();
  const services = {
    loadConnector: vi.fn(() => Promise.resolve(telegram.connector)),
    lock,
    vault,
    folder: memori.folder,
    device: device.device,
  } satisfies MyCloudServices;
  const hook = renderHook(() => useMyCloud({ connection: LIVE, userId: USER, saved, services }));
  return { hook, telegram, lock, vault, state, services, memori, device };
}

describe('My Cloud’s hook (#698)', () => {
  it('starts on the introduction or the unlock form, and on unavailable without the settings', async () => {
    expect((await setup()).hook.result.current.state.view.step).toBe('intro');
    expect((await setup(true)).hook.result.current.state.view.step).toBe('unlock');
    const services = {
      loadConnector: vi.fn(),
      lock: fakeLock(),
      vault: fakeVault().vault,
      folder: fakeFolder().folder,
      device: fakeDevice().device,
    };
    const { result } = renderHook(() =>
      useMyCloud({ connection: { mode: 'unavailable' }, userId: USER, saved: true, services }),
    );
    expect(result.current.state).toEqual({ saved: true, view: { step: 'unavailable' } });
  });

  it('does nothing for a passphrase, a password or a disconnect with no connection or question open', async () => {
    const { hook, lock, vault } = await setup();
    await act(async () => {
      hook.result.current.sendPassword('stray');
      await hook.result.current.choosePassphrase('correct horse battery');
      await hook.result.current.disconnect();
    });
    expect(lock.lock).not.toHaveBeenCalled();
    expect(vault.save).not.toHaveBeenCalled();
    expect(vault.forget).not.toHaveBeenCalled();
    expect(hook.result.current.state.view).toEqual({ step: 'intro', notice: null });
  });

  it('keeps a new session only once, with the passphrase it was given', async () => {
    const { hook, telegram, lock, vault } = await setup();
    act(() => hook.result.current.connect());
    await waitFor(() => expect(telegram.connector.signInWithQr).toHaveBeenCalled());
    act(() => telegram.finish(fakeCloud()));
    await waitFor(() => expect(hook.result.current.state.view.step).toBe('passphrase'));
    await act(() => hook.result.current.choosePassphrase('correct horse battery'));
    expect(hook.result.current.state.view.step).toBe('connected');
    // Once kept, a second choice is not another save.
    await act(() => hook.result.current.choosePassphrase('another passphrase'));
    expect(lock.lock).toHaveBeenCalledTimes(1);
    expect(vault.save).toHaveBeenCalledTimes(1);
  });

  it('a save that finishes after the person left is dropped', async () => {
    const { hook, telegram, vault } = await setup();
    act(() => hook.result.current.connect());
    await waitFor(() => expect(telegram.connector.signInWithQr).toHaveBeenCalled());
    const cloud = fakeCloud();
    act(() => telegram.finish(cloud));
    await waitFor(() => expect(hook.result.current.state.view.step).toBe('passphrase'));
    let saved: Promise<void> = Promise.resolve();
    act(() => {
      saved = hook.result.current.choosePassphrase('correct horse battery');
      window.dispatchEvent(new Event('pagehide'));
    });
    await act(() => saved);
    expect(vault.save).toHaveBeenCalledTimes(1);
    expect(hook.result.current.state.view.step).toBe('intro');
    // The session was never kept in this page, so leaving ended it.
    expect(cloud.logOut).toHaveBeenCalledTimes(1);
  });

  it('an unlock that fails after the person left is dropped', async () => {
    const { hook, telegram } = await setup(true);
    telegram.resumeWith({ ok: false, failure: 'network' });
    let unlocking: Promise<void> = Promise.resolve();
    act(() => {
      unlocking = hook.result.current.unlock('a passphrase');
      window.dispatchEvent(new Event('pagehide'));
    });
    await act(() => unlocking);
    // Back from the back-forward cache, the form is ready again, with no stale problem.
    expect(hook.result.current.state.view).toEqual({ step: 'unlock', busy: false, problem: null, notice: null });
  });

  it('a connector that arrives after the person cancelled starts nothing', async () => {
    const { hook, telegram, services } = await setup();
    let arrive: (value: typeof telegram.connector) => void = () => undefined;
    services.loadConnector.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          arrive = resolve;
        }),
    );
    act(() => hook.result.current.connect());
    act(() => hook.result.current.cancel());
    await act(async () => {
      arrive(telegram.connector);
      await Promise.resolve();
    });
    expect(telegram.connector.signInWithQr).not.toHaveBeenCalled();
    expect(hook.result.current.state.view).toEqual({ step: 'intro', notice: null });
  });

  it('a connector that arrives after the person left an unlock is let go of', async () => {
    const { hook, telegram, services, vault } = await setup(true);
    let arrive: (value: typeof telegram.connector) => void = () => undefined;
    services.loadConnector.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          arrive = resolve;
        }),
    );
    let unlocking: Promise<void> = Promise.resolve();
    act(() => {
      unlocking = hook.result.current.unlock('a passphrase');
      window.dispatchEvent(new Event('pagehide'));
    });
    await act(async () => {
      arrive(telegram.connector);
      await unlocking;
    });
    expect(vault.open).not.toHaveBeenCalled();
  });

  it('a password question asked after the person cancelled is refused at once', async () => {
    const { hook, telegram } = await setup();
    act(() => hook.result.current.connect());
    await waitFor(() => expect(telegram.connector.signInWithQr).toHaveBeenCalled());
    const { askPassword } = telegram.handlers();
    act(() => hook.result.current.cancel());
    await expect(askPassword(null, false)).rejects.toMatchObject({ name: 'AbortError' });
    expect(hook.result.current.state.view.step).toBe('intro');
  });

  it('removes its pagehide listener when it goes', async () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const { hook } = await setup();
    hook.unmount();
    expect(remove).toHaveBeenCalledWith('pagehide', expect.any(Function));
    remove.mockRestore();
  });
});

/** A file with `id`. */
function file(id: number): CloudFile {
  return { id, name: `f${String(id)}.txt`, size: 10, mime: 'text/plain', kind: 'text', date: '2026-12-14T09:05:00Z' };
}

/** A promise the test settles. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

/** The files of the hook's state, which must be connected. */
function filesOf(controls: MyCloudControls): FilesState {
  const { view } = controls.state;
  if (view.step !== 'connected') throw new Error(`not connected: ${view.step}`);
  return view.files;
}

/** The hook unlocked on a kept session, onto `cloud`, the first page still on its way (`first`). */
async function unlocked(cloud: FakeCloud = fakeCloud()) {
  const setupDone = await setup(true);
  const first = deferred<FilesPage>();
  cloud.listFiles.mockReturnValueOnce(first.promise);
  setupDone.telegram.resumeWith({ ok: true, cloud });
  await act(() => setupDone.hook.result.current.unlock('a passphrase'));
  return { ...setupDone, cloud, first };
}

describe('My Cloud’s hook: the files (#699)', () => {
  it('reads the first page once unlocked, then the next from where it ended, and stops at the end', async () => {
    const { hook, cloud, first } = await unlocked();
    expect(cloud.listFiles).toHaveBeenCalledExactlyOnceWith(null);
    expect(filesOf(hook.result.current)).toMatchObject({ loading: true, loaded: false });
    await act(async () => first.resolve({ files: [file(9), file(8)], next: 8 }));
    expect(filesOf(hook.result.current)).toMatchObject({ loading: false, loaded: true, next: 8 });
    cloud.listFiles.mockResolvedValueOnce({ files: [file(7)], next: null });
    await act(() => hook.result.current.moreFiles());
    expect(cloud.listFiles).toHaveBeenLastCalledWith(8);
    expect(filesOf(hook.result.current).files.map((f) => f.id)).toEqual([9, 8, 7]);
    await act(() => hook.result.current.moreFiles());
    expect(cloud.listFiles).toHaveBeenCalledTimes(2);
  });

  it('reads the first page once a new session is kept, too', async () => {
    const { hook, telegram } = await setup();
    act(() => hook.result.current.connect());
    await waitFor(() => expect(telegram.connector.signInWithQr).toHaveBeenCalled());
    const cloud = fakeCloud();
    cloud.listFiles.mockResolvedValueOnce({ files: [file(1)], next: null });
    act(() => telegram.finish(cloud));
    await waitFor(() => expect(hook.result.current.state.view.step).toBe('passphrase'));
    await act(() => hook.result.current.choosePassphrase('correct horse battery'));
    await waitFor(() => expect(filesOf(hook.result.current).files).toEqual([file(1)]));
    expect(cloud.listFiles).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('reads one page at a time: asking again while one is read asks Telegram nothing', async () => {
    const { hook, cloud, first } = await unlocked();
    await act(async () => {
      await Promise.all([hook.result.current.moreFiles(), hook.result.current.moreFiles()]);
    });
    expect(cloud.listFiles).toHaveBeenCalledTimes(1);
    await act(async () => first.resolve({ files: [file(3)], next: null }));
  });

  it('after a network failure, tries the same page again', async () => {
    const { hook, cloud, first } = await unlocked();
    await act(async () => first.reject(new ListFilesError({ kind: 'network' })));
    expect(filesOf(hook.result.current).problem).toEqual({ kind: 'network' });
    cloud.listFiles.mockResolvedValueOnce({ files: [file(2)], next: null });
    await act(() => hook.result.current.moreFiles());
    expect(cloud.listFiles.mock.calls).toEqual([[null], [null]]);
    expect(filesOf(hook.result.current)).toMatchObject({ problem: null, files: [file(2)] });
  });

  it('says how long Telegram asked to wait', async () => {
    const { hook, first } = await unlocked();
    await act(async () => first.reject(new ListFilesError({ kind: 'flood', waitSeconds: 300 })));
    expect(filesOf(hook.result.current).problem).toEqual({ kind: 'flood', waitSeconds: 300 });
  });

  it('when Telegram ended the session, lets the connection go, deletes the sealed copy and says so', async () => {
    const { hook, cloud, first, vault, state } = await unlocked();
    await act(async () => first.reject(new ListFilesError({ kind: 'session-ended' })));
    await waitFor(() => expect(hook.result.current.state.view).toEqual({ step: 'intro', notice: 'ended' }));
    expect(vault.forget).toHaveBeenCalledTimes(1);
    expect(state.envelope).toBeNull();
    expect(cloud.close).toHaveBeenCalled();
    expect(cloud.logOut).not.toHaveBeenCalled();
  });

  it('locking while the first page is read stops it: the page that arrives late is let go of', async () => {
    const { hook, cloud, first, telegram } = await unlocked();
    act(() => hook.result.current.lock());
    expect(cloud.close).toHaveBeenCalled();
    await act(async () => first.resolve({ files: [file(5)], next: null }));
    expect(hook.result.current.state.view).toEqual({ step: 'unlock', busy: false, problem: null, notice: 'locked' });
    // Unlocked again, the files are read afresh from the newest, and the late page isn't among them.
    const again = fakeCloud();
    again.listFiles.mockResolvedValueOnce({ files: [file(6)], next: null });
    telegram.resumeWith({ ok: true, cloud: again });
    await act(() => hook.result.current.unlock('a passphrase'));
    expect(again.listFiles).toHaveBeenCalledExactlyOnceWith(null);
    expect(filesOf(hook.result.current).files).toEqual([file(6)]);
  });

  it('a session ended that is found after the person locked changes nothing and deletes nothing', async () => {
    const { hook, first, vault } = await unlocked();
    act(() => hook.result.current.lock());
    await act(async () => first.reject(new ListFilesError({ kind: 'session-ended' })));
    expect(vault.forget).not.toHaveBeenCalled();
    expect(hook.result.current.state.view.step).toBe('unlock');
  });

  it('disconnecting while a page is read lets the late page go, and ends at the introduction', async () => {
    const { hook, cloud, first } = await unlocked();
    await act(() => hook.result.current.disconnect());
    expect(cloud.logOut).toHaveBeenCalled();
    await act(async () => first.resolve({ files: [file(5)], next: null }));
    expect(hook.result.current.state.view).toEqual({ step: 'intro', notice: 'disconnected' });
  });

  it('leaving the page while a page is read lets it go too', async () => {
    const { hook, cloud, first } = await unlocked();
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(cloud.close).toHaveBeenCalled();
    await act(async () => first.resolve({ files: [file(5)], next: null }));
    expect(hook.result.current.state.view.step).toBe('unlock');
  });

  it('reads nothing with no connection open', async () => {
    const { hook } = await setup(true);
    await act(() => hook.result.current.moreFiles());
    expect(hook.result.current.state.view.step).toBe('unlock');
  });
});

/** The opening state of the hook, which must be connected. */
function openOf(controls: MyCloudControls): OpenState {
  const { view } = controls.state;
  if (view.step !== 'connected') throw new Error(`not connected: ${view.step}`);
  return view.open;
}

const PDF: CloudFile = {
  id: 21,
  name: 'Plan.pdf',
  size: 8,
  mime: 'application/pdf',
  kind: 'pdf',
  date: '2026-12-14T09:05:00Z',
};
const ZIP: CloudFile = { ...PDF, id: 22, name: 'Backup.zip', mime: 'application/zip', kind: 'archive' };

/** The hook unlocked onto a cloud listing `PDF` and `ZIP`, with the folder as `folderOptions` says, once it is known. */
async function opened(folderOptions: Parameters<typeof fakeFolder>[0] = {}) {
  const page = await setup(true, folderOptions);
  const cloud = fakeCloud();
  cloud.listFiles.mockResolvedValueOnce({ files: [PDF, ZIP], next: null });
  cloud.downloadFile.mockImplementation(download([bytes('%PDF'), bytes('-1.7')]));
  page.telegram.resumeWith({ ok: true, cloud });
  await act(() => page.hook.result.current.unlock('a passphrase'));
  await waitFor(() => expect(openOf(page.hook.result.current).memori.kind).not.toBe('checking'));
  return { ...page, cloud };
}

describe('My Cloud’s hook: opening files (#700)', () => {
  it('looks up the folder once connected; a browser without the folder API has none to look up', async () => {
    const page = await opened({ state: { kind: 'ready', name: 'Documents' } });
    expect(openOf(page.hook.result.current).memori).toEqual({ kind: 'ready', name: 'Documents' });
    expect(page.memori.folder.current).toHaveBeenCalledTimes(1);
    const fallback = await opened({ supported: false });
    expect(openOf(fallback.hook.result.current).memori).toEqual({ kind: 'unsupported' });
    expect(fallback.memori.folder.current).not.toHaveBeenCalled();
  });

  it('takes no folder when the browser’s memory of it can’t be read: one is chosen again', async () => {
    const page = await setup(true);
    page.memori.folder.current.mockRejectedValueOnce(new Error('IndexedDB is closed'));
    page.telegram.resumeWith({ ok: true, cloud: fakeCloud() });
    await act(() => page.hook.result.current.unlock('a passphrase'));
    await waitFor(() => expect(openOf(page.hook.result.current).memori).toEqual({ kind: 'none' }));
  });

  it('with no folder yet, asks for one at once in the click, then saves the file there and shows it', async () => {
    const page = await opened();
    act(() => {
      page.hook.result.current.openFile(PDF);
      // Asked before anything was awaited: the browser's picker needs the click.
      expect(page.memori.folder.choose).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => expect(openOf(page.hook.result.current).viewing).not.toBeNull());
    const open = openOf(page.hook.result.current);
    expect(open.memori).toEqual({ kind: 'ready', name: 'memori' });
    expect(open.viewing).toMatchObject({ id: 21, title: 'Plan.pdf', opened: { name: 'Plan.pdf', fromCopy: false } });
    expect(await page.memori.files.get('Plan.pdf')?.text()).toBe('%PDF-1.7');
    expect(page.cloud.downloadFile).toHaveBeenCalledWith(21, expect.anything());
    act(() => page.hook.result.current.closeViewer());
    expect(openOf(page.hook.result.current).viewing).toBeNull();
  });

  it('asks the browser for access again at once in the click, when it needs it', async () => {
    const page = await opened({ state: { kind: 'needs-permission', name: 'Documents' } });
    act(() => {
      page.hook.result.current.openFile(ZIP);
      expect(page.memori.folder.allow).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => expect(openOf(page.hook.result.current).note?.kind).toBe('saved'));
    expect(page.memori.folder.choose).not.toHaveBeenCalled();
    expect(openOf(page.hook.result.current).note).toEqual({
      id: 22,
      kind: 'saved',
      name: 'Backup.zip',
      where: 'memori',
      fromCopy: false,
      empty: false,
    });
  });

  it('asks nothing when the folder is ready, and opens the copy already there with nothing downloaded', async () => {
    const page = await opened({ state: { kind: 'ready', name: 'memori' } });
    page.memori.files.set('Plan.pdf', new File([bytes('%PDF-1.7')], 'Plan.pdf'));
    act(() => page.hook.result.current.openFile(PDF));
    await waitFor(() => expect(openOf(page.hook.result.current).viewing?.opened.fromCopy).toBe(true));
    expect(page.memori.folder.choose).not.toHaveBeenCalled();
    expect(page.memori.folder.allow).not.toHaveBeenCalled();
    expect(page.cloud.downloadFile).not.toHaveBeenCalled();
  });

  it('with the picker closed, says a folder is needed, and saves nothing', async () => {
    const page = await opened();
    page.memori.folder.choose.mockRejectedValueOnce(new DOMException('closed', 'AbortError'));
    act(() => page.hook.result.current.openFile(PDF));
    await waitFor(() =>
      expect(openOf(page.hook.result.current).note).toEqual({
        id: 21,
        kind: 'problem',
        problem: { kind: 'no-folder' },
      }),
    );
    expect(page.cloud.downloadFile).not.toHaveBeenCalled();
    expect(openOf(page.hook.result.current).memori).toEqual({ kind: 'none' });
  });

  it('with access refused, says so and saves nothing; Choose folder asks for a folder even when one is known', async () => {
    const page = await opened({ state: { kind: 'needs-permission', name: 'Documents' } });
    page.memori.folder.allow.mockRejectedValueOnce(new SaveError({ kind: 'folder-denied' }));
    act(() => page.hook.result.current.openFile(PDF));
    await waitFor(() =>
      expect(openOf(page.hook.result.current).note).toMatchObject({ problem: { kind: 'folder-denied' } }),
    );
    expect(page.cloud.downloadFile).not.toHaveBeenCalled();
    act(() => {
      page.hook.result.current.openFile(PDF, { chooseFolder: true });
      expect(page.memori.folder.choose).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => expect(openOf(page.hook.result.current).viewing?.id).toBe(21));
  });

  it('says access was refused when the browser still has no access after asking', async () => {
    const page = await opened({ state: { kind: 'needs-permission', name: 'Documents' } });
    const still: MemoriState = { kind: 'needs-permission', name: 'Documents' };
    page.memori.folder.allow.mockResolvedValueOnce(still);
    act(() => page.hook.result.current.openFile(PDF));
    await waitFor(() =>
      expect(openOf(page.hook.result.current).note).toMatchObject({ problem: { kind: 'folder-denied' } }),
    );
    expect(openOf(page.hook.result.current).memori).toEqual(still);
  });

  it('opens one file at a time: another Open while one is saved does nothing', async () => {
    const page = await opened({ state: { kind: 'ready', name: 'memori' } });
    let release: () => void = () => undefined;
    page.cloud.downloadFile.mockImplementation(
      download([bytes('one'), bytes('two')], { wait: () => new Promise<void>((resolve) => (release = resolve)) }),
    );
    act(() => page.hook.result.current.openFile(PDF));
    await waitFor(() =>
      expect(openOf(page.hook.result.current).saving).toMatchObject({ id: 21, received: 3, total: 8 }),
    );
    act(() => page.hook.result.current.openFile(ZIP));
    expect(page.cloud.downloadFile).toHaveBeenCalledTimes(1);
    act(() => release());
    await waitFor(() => expect(openOf(page.hook.result.current).saving).toBeNull());
  });

  it('Cancel stops the save: nothing is left, and the row is as it was', async () => {
    const page = await opened({ state: { kind: 'ready', name: 'memori' } });
    let release: () => void = () => undefined;
    page.cloud.downloadFile.mockImplementation(
      download([bytes('one'), bytes('two')], { wait: () => new Promise<void>((resolve) => (release = resolve)) }),
    );
    act(() => page.hook.result.current.openFile(PDF));
    await waitFor(() => expect(openOf(page.hook.result.current).saving?.received).toBe(3));
    act(() => {
      page.hook.result.current.cancelOpen();
      release();
    });
    await waitFor(() => expect(openOf(page.hook.result.current).saving).toBeNull());
    expect(openOf(page.hook.result.current).note).toBeNull();
    expect(page.memori.files.size).toBe(0);
  });

  it('Lock or Disconnect while a file is saved stops it, and the late file is let go of', async () => {
    for (const how of ['lock', 'disconnect'] as const) {
      const page = await opened({ state: { kind: 'ready', name: 'memori' } });
      let release: () => void = () => undefined;
      page.cloud.downloadFile.mockImplementation(
        download([bytes('one'), bytes('two')], { wait: () => new Promise<void>((resolve) => (release = resolve)) }),
      );
      act(() => page.hook.result.current.openFile(PDF));
      await waitFor(() => expect(openOf(page.hook.result.current).saving?.received).toBe(3));
      if (how === 'lock') act(() => page.hook.result.current.lock());
      else await act(() => page.hook.result.current.disconnect());
      act(() => release());
      await waitFor(() => expect(page.memori.folder.save).toHaveBeenCalled());
      expect(page.hook.result.current.state.view.step).toBe(how === 'lock' ? 'unlock' : 'intro');
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(page.memori.files.size).toBe(0);
    }
  });

  it('when Telegram ended the session, deletes the sealed copy and goes back to the introduction', async () => {
    const page = await opened({ state: { kind: 'ready', name: 'memori' } });
    page.cloud.downloadFile.mockImplementation(download([], { failure: { kind: 'session-ended' } }));
    act(() => page.hook.result.current.openFile(PDF));
    await waitFor(() => expect(page.hook.result.current.state.view).toEqual({ step: 'intro', notice: 'ended' }));
    expect(page.vault.forget).toHaveBeenCalledTimes(1);
    expect(page.state.envelope).toBeNull();
  });

  it('says each other failure on the file’s row', async () => {
    for (const failure of [
      { kind: 'network' },
      { kind: 'flood', waitSeconds: 90 },
      { kind: 'not-found' },
      { kind: 'folder-failed' },
    ] as const) {
      const page = await opened({ state: { kind: 'ready', name: 'memori' } });
      page.cloud.downloadFile.mockImplementation(download([bytes('half')], { failure }));
      act(() => page.hook.result.current.openFile(PDF));
      await waitFor(() =>
        expect(openOf(page.hook.result.current).note).toEqual({ id: 21, kind: 'problem', problem: failure }),
      );
    }
  });

  it('in a browser without a folder, downloads the file, and refuses one too large', async () => {
    const page = await opened({ supported: false });
    act(() => page.hook.result.current.openFile(PDF));
    await waitFor(() => expect(openOf(page.hook.result.current).viewing?.opened.where).toBe('download'));
    expect(page.device.downloads.map((d) => d.name)).toEqual(['Plan.pdf']);
    expect(page.memori.folder.choose).not.toHaveBeenCalled();
    act(() => page.hook.result.current.closeViewer());
    act(() => page.hook.result.current.openFile({ ...ZIP, size: 600 * 1024 * 1024 }));
    await waitFor(() =>
      expect(openOf(page.hook.result.current).note).toMatchObject({ problem: { kind: 'too-large' } }),
    );
  });

  it('opens nothing before the folder is known, or with no connection', async () => {
    const page = await setup(true);
    let answer: (state: MemoriState) => void = () => undefined;
    page.memori.folder.current.mockReturnValueOnce(new Promise<MemoriState>((resolve) => (answer = resolve)));
    page.telegram.resumeWith({ ok: true, cloud: fakeCloud() });
    await act(() => page.hook.result.current.unlock('a passphrase'));
    act(() => page.hook.result.current.openFile(PDF));
    expect(page.memori.folder.choose).not.toHaveBeenCalled();
    expect(openOf(page.hook.result.current).saving).toBeNull();
    act(() => answer({ kind: 'none' }));
    const intro = await setup();
    act(() => intro.hook.result.current.openFile(PDF));
    expect(intro.memori.folder.choose).not.toHaveBeenCalled();
  });

  it('Change folder asks for a folder at once in the click; closing the picker keeps the folder', async () => {
    const page = await opened({ state: { kind: 'ready', name: 'Documents' }, folderName: 'Pictures' });
    page.memori.folder.choose.mockRejectedValueOnce(new DOMException('closed', 'AbortError'));
    act(() => {
      page.hook.result.current.changeFolder();
      expect(page.memori.folder.choose).toHaveBeenCalledTimes(1);
    });
    await act(() => Promise.resolve());
    expect(openOf(page.hook.result.current).memori).toEqual({ kind: 'ready', name: 'Documents' });
    act(() => page.hook.result.current.changeFolder());
    await waitFor(() => expect(openOf(page.hook.result.current).memori).toEqual({ kind: 'ready', name: 'Pictures' }));
    expect(page.memori.folder.forget).not.toHaveBeenCalled();
  });

  it('Allow access asks the browser at once in the click', async () => {
    const page = await opened({ state: { kind: 'needs-permission', name: 'Documents' } });
    act(() => {
      page.hook.result.current.allowFolder();
      expect(page.memori.folder.allow).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => expect(openOf(page.hook.result.current).memori).toEqual({ kind: 'ready', name: 'Documents' }));
  });

  it('the first look-up answering after the person chose a folder doesn’t undo the choice', async () => {
    const page = await setup(true);
    let answer: (state: MemoriState) => void = () => undefined;
    page.memori.folder.current.mockReturnValueOnce(new Promise<MemoriState>((resolve) => (answer = resolve)));
    page.telegram.resumeWith({ ok: true, cloud: fakeCloud() });
    await act(() => page.hook.result.current.unlock('a passphrase'));
    act(() => page.hook.result.current.changeFolder());
    await waitFor(() => expect(openOf(page.hook.result.current).memori).toEqual({ kind: 'ready', name: 'memori' }));
    await act(async () => answer({ kind: 'none' }));
    expect(openOf(page.hook.result.current).memori).toEqual({ kind: 'ready', name: 'memori' });
  });
});

/** The uploads of the hook's state, which must be connected. */
function uploadsOf(controls: MyCloudControls): readonly UploadItem[] {
  const { view } = controls.state;
  if (view.step !== 'connected') throw new Error(`not connected: ${view.step}`);
  return view.uploads;
}

/** Where each upload is, by name. */
function statuses(controls: MyCloudControls): Record<string, UploadItem['status']> {
  return Object.fromEntries(uploadsOf(controls).map((item) => [item.name, item.status]));
}

/** A file from the computer named `name`, holding `text`, or of `size` bytes (its bytes never made). */
function picked(name: string, text = `the bytes of ${name}`, size?: number): UploadPick {
  const file = new File([text], name, { type: 'text/plain' });
  if (size !== undefined) Object.defineProperty(file, 'size', { value: size });
  return { kind: 'file', file };
}

/** The hook connected onto `cloud`, its first page listed: one file. */
async function connectedTo(cloud: FakeCloud = fakeCloud()) {
  const page = await setup(true);
  cloud.listFiles.mockResolvedValueOnce({ files: [file(1)], next: null });
  page.telegram.resumeWith({ ok: true, cloud });
  await act(() => page.hook.result.current.unlock('a passphrase'));
  await waitFor(() => expect(filesOf(page.hook.result.current).loaded).toBe(true));
  return { ...page, cloud };
}

/** An upload the test holds before each part after the first, until it lets it go on with `go`. */
function heldUpload() {
  let gate = deferred<undefined>();
  return {
    send: upload({ wait: () => gate.promise }),
    go: () => {
      gate.resolve(undefined);
      gate = deferred<undefined>();
    },
  };
}

describe('My Cloud’s hook: uploading (#701)', () => {
  it('asks Telegram once whether the account has Premium, then sends a file under its name to the top of the list', async () => {
    const { hook, cloud } = await connectedTo();
    expect(cloud.account).toHaveBeenCalledTimes(1);
    const pick = picked('Brand book.pdf');
    act(() => hook.result.current.addUploads([pick]));
    await waitFor(() => expect(statuses(hook.result.current)['Brand book.pdf']?.kind).toBe('sent'));
    expect(cloud.uploadFile).toHaveBeenCalledExactlyOnceWith(
      pick.kind === 'file' ? pick.file : null,
      'Brand book.pdf',
      expect.objectContaining({ signal: expect.any(AbortSignal) as AbortSignal }),
    );
    expect(filesOf(hook.result.current).files.map((listed) => listed.name)).toEqual(['Brand book.pdf', 'f1.txt']);
    expect(uploadsOf(hook.result.current)[0]).toMatchObject({ sent: pick.kind === 'file' ? pick.file.size : 0 });
    expect(cloud.account).toHaveBeenCalledTimes(1);
  });

  it('keeps only names and sizes in the state, never the files themselves', async () => {
    const { hook } = await connectedTo();
    act(() => hook.result.current.addUploads([picked('a.txt'), picked('b.txt')]));
    await waitFor(() => expect(statuses(hook.result.current)['b.txt']?.kind).toBe('sent'));
    for (const item of uploadsOf(hook.result.current))
      expect(Object.values(item).some((value) => value instanceof Blob)).toBe(false);
  });

  it('sends one file at a time, in the order chosen, with the progress of the one being sent', async () => {
    const cloud = fakeCloud();
    const held = heldUpload();
    cloud.uploadFile.mockImplementation(held.send);
    const { hook } = await connectedTo(cloud);
    act(() => hook.result.current.addUploads([picked('one.txt', 'x'.repeat(10)), picked('two.txt')]));
    await waitFor(() => expect(uploadsOf(hook.result.current)[0]).toMatchObject({ sent: 5 }));
    expect(statuses(hook.result.current)).toEqual({ 'one.txt': { kind: 'sending' }, 'two.txt': { kind: 'waiting' } });
    expect(cloud.uploadFile).toHaveBeenCalledTimes(1);
    act(() => held.go());
    await waitFor(() => expect(cloud.uploadFile).toHaveBeenCalledTimes(2));
    expect(cloud.uploadFile.mock.calls[1]?.[1]).toBe('two.txt');
    act(() => held.go());
    await waitFor(() => expect(statuses(hook.result.current)['two.txt']?.kind).toBe('sent'));
    expect(filesOf(hook.result.current).files.map((listed) => listed.name)).toEqual(['two.txt', 'one.txt', 'f1.txt']);
  });

  it('refuses an empty file, a folder and a file over 2 GB at once, sending nothing of them, and sends the rest', async () => {
    const { hook, cloud } = await connectedTo();
    act(() =>
      hook.result.current.addUploads([
        picked('empty.txt', ''),
        { kind: 'folder', name: 'Photos' },
        picked('film.mp4', 'x', uploadMaxBytes(false) + 1),
        picked('notes.txt'),
      ]),
    );
    expect(statuses(hook.result.current)).toMatchObject({
      'empty.txt': { kind: 'refused', refusal: { reason: 'empty' } },
      Photos: { kind: 'refused', refusal: { reason: 'folder' } },
      'film.mp4': { kind: 'refused', refusal: { reason: 'too-large', premium: false } },
    });
    await waitFor(() => expect(statuses(hook.result.current)['notes.txt']?.kind).toBe('sent'));
    expect(cloud.uploadFile).toHaveBeenCalledExactlyOnceWith(expect.any(File), 'notes.txt', expect.anything());
  });

  it('with Premium, sends a file over 2 GB and refuses one over 4 GB, saying the 4 GB limit', async () => {
    const cloud = fakeCloud();
    cloud.account.mockResolvedValue({ premium: true });
    const { hook } = await connectedTo(cloud);
    await waitFor(() => expect(cloud.account).toHaveBeenCalled());
    act(() =>
      hook.result.current.addUploads([
        picked('big.mov', 'x', uploadMaxBytes(false) + 1),
        picked('huge.mov', 'x', uploadMaxBytes(true) + 1),
      ]),
    );
    expect(statuses(hook.result.current)['huge.mov']).toEqual({
      kind: 'refused',
      refusal: { reason: 'too-large', premium: true },
    });
    await waitFor(() => expect(statuses(hook.result.current)['big.mov']?.kind).toBe('sent'));
    expect(cloud.uploadFile).toHaveBeenCalledTimes(1);
  });

  it('asks the account again at its turn for a file over 2 GB, and says the upload broke off if Telegram still can’t say', async () => {
    const cloud = fakeCloud();
    cloud.account.mockRejectedValue(new Error('unreachable'));
    const { hook } = await connectedTo(cloud);
    act(() => hook.result.current.addUploads([picked('big.mov', 'x', uploadMaxBytes(false) + 1), picked('small.txt')]));
    await waitFor(() => expect(statuses(hook.result.current)['small.txt']?.kind).toBe('sent'));
    expect(statuses(hook.result.current)['big.mov']).toEqual({ kind: 'failed', failure: { kind: 'network' } });
    expect(cloud.uploadFile).toHaveBeenCalledTimes(1);
    // Telegram answers now: Try again asks once more, and the file goes.
    cloud.account.mockResolvedValue({ premium: true });
    const id = uploadsOf(hook.result.current)[0]?.id ?? 0;
    act(() => hook.result.current.retryUpload(id));
    await waitFor(() => expect(statuses(hook.result.current)['big.mov']?.kind).toBe('sent'));
    expect(cloud.account).toHaveBeenCalledTimes(3);
  });

  it('sends the name uploadName gives: no hidden direction or zero-width characters, and never the index’s', async () => {
    const { hook, cloud } = await connectedTo();
    act(() =>
      hook.result.current.addUploads([picked('photo\u202E\u200Bgpj.exe'), picked('xomoni-my-cloud.json', '{}')]),
    );
    await waitFor(() => expect(cloud.uploadFile).toHaveBeenCalledTimes(2));
    expect(uploadsOf(hook.result.current).map((item) => item.name)).toEqual([
      'photogpj.exe',
      'xomoni-my-cloud (2).json',
    ]);
    expect(cloud.uploadFile.mock.calls.map((call) => call[1])).toEqual(['photogpj.exe', 'xomoni-my-cloud (2).json']);
  });

  it('Cancel stops the file being sent: nothing of it is listed, and the waiting one goes next', async () => {
    const cloud = fakeCloud();
    const held = heldUpload();
    cloud.uploadFile.mockImplementation(held.send);
    const { hook } = await connectedTo(cloud);
    act(() => hook.result.current.addUploads([picked('one.txt'), picked('two.txt')]));
    await waitFor(() => expect(statuses(hook.result.current)['one.txt']?.kind).toBe('sending'));
    const [one] = uploadsOf(hook.result.current);
    act(() => hook.result.current.cancelUpload(one?.id ?? 0));
    const signal = cloud.uploadFile.mock.calls[0]?.[2].signal;
    expect(signal?.aborted).toBe(true);
    act(() => held.go());
    await waitFor(() => expect(statuses(hook.result.current)['one.txt']).toEqual({ kind: 'cancelled' }));
    await waitFor(() => expect(cloud.uploadFile).toHaveBeenCalledTimes(2));
    act(() => held.go());
    await waitFor(() => expect(statuses(hook.result.current)['two.txt']?.kind).toBe('sent'));
    expect(filesOf(hook.result.current).files.map((listed) => listed.name)).toEqual(['two.txt', 'f1.txt']);
  });

  it('Cancel on a waiting file takes it from the line: it is never sent', async () => {
    const cloud = fakeCloud();
    const held = heldUpload();
    cloud.uploadFile.mockImplementation(held.send);
    const { hook } = await connectedTo(cloud);
    act(() => hook.result.current.addUploads([picked('one.txt'), picked('two.txt')]));
    await waitFor(() => expect(statuses(hook.result.current)['one.txt']?.kind).toBe('sending'));
    act(() => hook.result.current.cancelUpload(uploadsOf(hook.result.current)[1]?.id ?? 0));
    expect(statuses(hook.result.current)['two.txt']).toEqual({ kind: 'cancelled' });
    act(() => held.go());
    await waitFor(() => expect(statuses(hook.result.current)['one.txt']?.kind).toBe('sent'));
    expect(cloud.uploadFile).toHaveBeenCalledTimes(1);
    // A cancel for a file done, or none, changes nothing.
    const before = hook.result.current.state;
    act(() => hook.result.current.cancelUpload(uploadsOf(hook.result.current)[0]?.id ?? 0));
    act(() => hook.result.current.cancelUpload(99));
    expect(hook.result.current.state).toBe(before);
  });

  it('says why a file broke off, and Try again sends it again whole', async () => {
    const cloud = fakeCloud();
    cloud.uploadFile.mockImplementationOnce(upload({ failure: { kind: 'network' } }));
    const { hook } = await connectedTo(cloud);
    const pick = picked('report.pdf');
    act(() => hook.result.current.addUploads([pick]));
    await waitFor(() =>
      expect(statuses(hook.result.current)['report.pdf']).toEqual({ kind: 'failed', failure: { kind: 'network' } }),
    );
    expect(filesOf(hook.result.current).files.map((listed) => listed.name)).toEqual(['f1.txt']);
    act(() => hook.result.current.retryUpload(uploadsOf(hook.result.current)[0]?.id ?? 0));
    await waitFor(() => expect(statuses(hook.result.current)['report.pdf']?.kind).toBe('sent'));
    expect(cloud.uploadFile).toHaveBeenCalledTimes(2);
    expect(cloud.uploadFile.mock.calls[1]?.[0]).toBe(pick.kind === 'file' ? pick.file : null);
    expect(uploadsOf(hook.result.current)[0]?.tries).toBe(2);
  });

  it('says how long Telegram asked to wait, and keeps the file for Try again', async () => {
    const cloud = fakeCloud();
    cloud.uploadFile.mockImplementationOnce(upload({ failure: { kind: 'flood', waitSeconds: 120 } }));
    const { hook } = await connectedTo(cloud);
    act(() => hook.result.current.addUploads([picked('a.txt')]));
    await waitFor(() =>
      expect(statuses(hook.result.current)['a.txt']).toEqual({
        kind: 'failed',
        failure: { kind: 'flood', waitSeconds: 120 },
      }),
    );
    act(() => hook.result.current.retryUpload(uploadsOf(hook.result.current)[0]?.id ?? 0));
    await waitFor(() => expect(statuses(hook.result.current)['a.txt']?.kind).toBe('sent'));
  });

  it('a file Telegram refused or the browser couldn’t read can’t be tried again, and the next one still goes', async () => {
    const cloud = fakeCloud();
    cloud.uploadFile
      .mockImplementationOnce(upload({ failure: { kind: 'unreadable' } }))
      .mockImplementationOnce(upload({ failure: { kind: 'refused' } }));
    const { hook } = await connectedTo(cloud);
    act(() => hook.result.current.addUploads([picked('gone.txt'), picked('odd.bin'), picked('next.txt')]));
    await waitFor(() => expect(statuses(hook.result.current)['next.txt']?.kind).toBe('sent'));
    expect(statuses(hook.result.current)).toMatchObject({
      'gone.txt': { kind: 'failed', failure: { kind: 'unreadable' } },
      'odd.bin': { kind: 'failed', failure: { kind: 'refused' } },
    });
    for (const item of uploadsOf(hook.result.current)) act(() => hook.result.current.retryUpload(item.id));
    expect(cloud.uploadFile).toHaveBeenCalledTimes(3);
  });

  it('when Telegram ended the session while sending: the copy is deleted, nothing more is sent', async () => {
    const cloud = fakeCloud();
    cloud.uploadFile.mockImplementationOnce(upload({ failure: { kind: 'session-ended' } }));
    const { hook, vault, state } = await connectedTo(cloud);
    act(() => hook.result.current.addUploads([picked('one.txt'), picked('two.txt')]));
    await waitFor(() => expect(hook.result.current.state.view).toEqual({ step: 'intro', notice: 'ended' }));
    expect(vault.forget).toHaveBeenCalledTimes(1);
    expect(state.envelope).toBeNull();
    expect(cloud.uploadFile).toHaveBeenCalledTimes(1);
  });

  it('Lock while a file is sent cancels it and lets go of the waiting ones: unlocked again, nothing is sent', async () => {
    const cloud = fakeCloud();
    const held = heldUpload();
    cloud.uploadFile.mockImplementation(held.send);
    const { hook, telegram } = await connectedTo(cloud);
    act(() => hook.result.current.addUploads([picked('one.txt'), picked('two.txt')]));
    await waitFor(() => expect(statuses(hook.result.current)['one.txt']?.kind).toBe('sending'));
    act(() => hook.result.current.lock());
    expect(cloud.uploadFile.mock.calls[0]?.[2].signal.aborted).toBe(true);
    act(() => held.go());
    const again = fakeCloud();
    again.listFiles.mockResolvedValueOnce({ files: [], next: null });
    telegram.resumeWith({ ok: true, cloud: again });
    await act(() => hook.result.current.unlock('a passphrase'));
    expect(uploadsOf(hook.result.current)).toEqual([]);
    expect(cloud.uploadFile).toHaveBeenCalledTimes(1);
    expect(again.uploadFile).not.toHaveBeenCalled();
    expect(again.account).toHaveBeenCalledTimes(1);
  });

  it('Disconnect or leaving the page while a file is sent cancels it', async () => {
    for (const leave of ['disconnect', 'pagehide'] as const) {
      const cloud = fakeCloud();
      const held = heldUpload();
      cloud.uploadFile.mockImplementation(held.send);
      const { hook } = await connectedTo(cloud);
      act(() => hook.result.current.addUploads([picked('one.txt'), picked('two.txt')]));
      await waitFor(() => expect(statuses(hook.result.current)['one.txt']?.kind).toBe('sending'));
      if (leave === 'disconnect') await act(() => hook.result.current.disconnect());
      else act(() => void window.dispatchEvent(new Event('pagehide')));
      expect(cloud.uploadFile.mock.calls[0]?.[2].signal.aborted).toBe(true);
      act(() => held.go());
      await waitFor(() => expect(hook.result.current.state.view.step).not.toBe('connected'));
      expect(cloud.uploadFile).toHaveBeenCalledTimes(1);
      hook.unmount();
    }
  });

  it('uploads nothing unless connected', async () => {
    const { hook } = await setup(true);
    act(() => hook.result.current.addUploads([picked('a.txt')]));
    act(() => hook.result.current.retryUpload(1));
    act(() => hook.result.current.cancelUpload(1));
    expect(hook.result.current.state.view).toEqual({ step: 'unlock', busy: false, problem: null, notice: null });
  });

  it('Clear finished keeps the files on their way, and a cleared file can’t be tried again', async () => {
    const cloud = fakeCloud();
    const held = heldUpload();
    cloud.uploadFile.mockImplementationOnce(upload({ failure: { kind: 'network' } })).mockImplementation(held.send);
    const { hook } = await connectedTo(cloud);
    act(() => hook.result.current.addUploads([picked('broke.txt'), picked('slow.txt')]));
    await waitFor(() => expect(statuses(hook.result.current)['slow.txt']?.kind).toBe('sending'));
    const broke = uploadsOf(hook.result.current)[0]?.id ?? 0;
    act(() => hook.result.current.clearUploads());
    expect(uploadsOf(hook.result.current).map((item) => item.name)).toEqual(['slow.txt']);
    act(() => hook.result.current.retryUpload(broke));
    act(() => held.go());
    await waitFor(() => expect(statuses(hook.result.current)['slow.txt']?.kind).toBe('sent'));
    expect(cloud.uploadFile).toHaveBeenCalledTimes(2);
  });
});
