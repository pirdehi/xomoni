// @vitest-environment happy-dom
// My Cloud's hook (#698): the effects behind the state machine, on fakes. The page's tests (`ui/my-cloud.test.tsx`)
// walk every step through the screen; these check what the screen can't reach: calls out of turn change nothing.
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FAKE_SESSION, type FakeCloud, fakeCloud, fakeConnector, fakeLock, fakeVault } from '@test/fakes/my-cloud';
import { type CloudFile, type FilesPage, ListFilesError } from '../domain/files';
import type { FilesState } from './my-cloud-machine';
import { type MyCloudControls, type MyCloudServices, useMyCloud } from './use-my-cloud';

const USER = 'user-ana';
const LIVE = { mode: 'live', apiId: 12345, apiHash: 'a'.repeat(32) } as const;

/** The hook on fakes, with `saved`. */
async function setup(saved = false) {
  const telegram = fakeConnector();
  const lock = fakeLock();
  const envelope = saved ? await lock.lock(FAKE_SESSION, 'a passphrase', USER) : null;
  const { vault, state } = fakeVault(envelope);
  const services = {
    loadConnector: vi.fn(() => Promise.resolve(telegram.connector)),
    lock,
    vault,
  } satisfies MyCloudServices;
  const hook = renderHook(() => useMyCloud({ connection: LIVE, userId: USER, saved, services }));
  return { hook, telegram, lock, vault, state, services };
}

describe('My Cloud’s hook (#698)', () => {
  it('starts on the introduction or the unlock form, and on unavailable without the settings', async () => {
    expect((await setup()).hook.result.current.state.view.step).toBe('intro');
    expect((await setup(true)).hook.result.current.state.view.step).toBe('unlock');
    const services = { loadConnector: vi.fn(), lock: fakeLock(), vault: fakeVault().vault };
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
