// @vitest-environment happy-dom
// My Cloud's hook (#698): the effects behind the state machine, on fakes. The page's tests (`ui/my-cloud.test.tsx`)
// walk every step through the screen; these check what the screen can't reach: calls out of turn change nothing.
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FAKE_SESSION, fakeCloud, fakeConnector, fakeLock, fakeVault } from '@test/fakes/my-cloud';
import { type MyCloudServices, useMyCloud } from './use-my-cloud';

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
