import { describe, expect, it, vi } from 'vitest';
import { FAKE_SESSION, fakeCloud, fakeConnector, fakeLock, fakeVault } from '@test/fakes/my-cloud';
import { closeQuietly, disconnect, discardSession, forgetSealedCopy, lockAndSave, unlockAndResume } from './connect';

const USER = 'user-1';
const PASSPHRASE = 'correct horse battery';

describe('locking and keeping a new session (#698)', () => {
  it('locks the session in the browser and sends the server only the envelope', async () => {
    const lock = fakeLock();
    const { vault, state } = fakeVault();
    const cloud = fakeCloud();
    expect(await lockAndSave({ lock, vault }, cloud, PASSPHRASE, USER)).toEqual({ ok: true });
    expect(lock.lock).toHaveBeenCalledWith(FAKE_SESSION, PASSPHRASE, USER);
    expect(vault.save).toHaveBeenCalledTimes(1);
    const [sent] = vault.save.mock.calls[0] ?? [];
    expect(sent).toBe(state.envelope);
    expect(sent).not.toContain(FAKE_SESSION);
    expect(sent).not.toContain(PASSPHRASE);
  });

  it('refuses a passphrase that breaks the rules before anything is locked or sent', async () => {
    const lock = fakeLock();
    const { vault } = fakeVault();
    const cloud = fakeCloud();
    for (const passphrase of ['short', 'x'.repeat(257)])
      expect(await lockAndSave({ lock, vault }, cloud, passphrase, USER)).toEqual({ ok: false, problem: 'passphrase' });
    expect(cloud.exportSession).not.toHaveBeenCalled();
    expect(lock.lock).not.toHaveBeenCalled();
    expect(vault.save).not.toHaveBeenCalled();
  });

  it('says failed when Telegram can’t export the session or the lock throws, and sends nothing', async () => {
    const { vault } = fakeVault();
    const cloud = fakeCloud();
    cloud.exportSession.mockRejectedValueOnce(new Error('closed'));
    expect(await lockAndSave({ lock: fakeLock(), vault }, cloud, PASSPHRASE, USER)).toEqual({
      ok: false,
      problem: 'failed',
    });
    const lock = fakeLock();
    lock.lock.mockRejectedValueOnce(new Error('no WebCrypto'));
    expect(await lockAndSave({ lock, vault }, fakeCloud(), PASSPHRASE, USER)).toEqual({ ok: false, problem: 'failed' });
    expect(vault.save).not.toHaveBeenCalled();
  });

  it('passes on the server’s unauthenticated and unavailable, and folds invalid, failed and a lost network into failed', async () => {
    const cases = [
      [{ ok: false, error: 'unauthenticated' }, 'unauthenticated'],
      [{ ok: false, error: 'unavailable' }, 'unavailable'],
      [{ ok: false, error: 'invalid' }, 'failed'],
      [{ ok: false, error: 'failed' }, 'failed'],
    ] as const;
    for (const [answer, problem] of cases) {
      const { vault } = fakeVault();
      vault.save.mockResolvedValueOnce(answer);
      expect(await lockAndSave({ lock: fakeLock(), vault }, fakeCloud(), PASSPHRASE, USER)).toEqual({
        ok: false,
        problem,
      });
    }
    const { vault } = fakeVault();
    vault.save.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await lockAndSave({ lock: fakeLock(), vault }, fakeCloud(), PASSPHRASE, USER)).toEqual({
      ok: false,
      problem: 'failed',
    });
  });
});

describe('unlocking a kept session (#698)', () => {
  /** A vault holding an envelope the fake lock made with `PASSPHRASE` for `USER`. */
  async function kept() {
    const lock = fakeLock();
    const envelope = await lock.lock(FAKE_SESSION, PASSPHRASE, USER);
    const { vault, state } = fakeVault(envelope);
    const telegram = fakeConnector();
    return { lock, vault, state, telegram, deps: { lock, vault, connector: telegram.connector } };
  }

  it('opens the server’s lock, then the person’s, and resumes the session with Telegram', async () => {
    const { deps, lock, telegram } = await kept();
    const cloud = fakeCloud();
    telegram.resumeWith({ ok: true, cloud });
    expect(await unlockAndResume(deps, PASSPHRASE, USER)).toEqual({ ok: true, cloud });
    expect(lock.unlock).toHaveBeenCalledWith('envelope-1', PASSPHRASE, USER);
    expect(telegram.connector.resume).toHaveBeenCalledWith(FAKE_SESSION);
  });

  it('says wrong-passphrase when the person’s lock doesn’t open, and keeps the copy', async () => {
    const { deps, vault, state, telegram } = await kept();
    expect(await unlockAndResume(deps, 'not the passphrase', USER)).toEqual({ ok: false, problem: 'wrong-passphrase' });
    // Another account's id doesn't open it either.
    expect(await unlockAndResume(deps, PASSPHRASE, 'user-2')).toEqual({ ok: false, problem: 'wrong-passphrase' });
    expect(telegram.connector.resume).not.toHaveBeenCalled();
    expect(vault.forget).not.toHaveBeenCalled();
    expect(state.envelope).toBe('envelope-1');
  });

  it('passes on the server’s none, rate-limited, unauthenticated, unavailable and failed without unlocking', async () => {
    for (const error of ['none', 'rate-limited', 'unauthenticated', 'unavailable', 'failed'] as const) {
      const { deps, vault, lock } = await kept();
      vault.open.mockResolvedValueOnce({ ok: false, error });
      expect(await unlockAndResume(deps, PASSPHRASE, USER)).toEqual({ ok: false, problem: error });
      expect(lock.unlock).not.toHaveBeenCalled();
      expect(vault.forget).not.toHaveBeenCalled();
    }
  });

  it('deletes a copy the server can’t read, and says ended', async () => {
    const { deps, vault, state } = await kept();
    vault.open.mockResolvedValueOnce({ ok: false, error: 'unreadable' });
    expect(await unlockAndResume(deps, PASSPHRASE, USER)).toEqual({ ok: false, problem: 'ended' });
    expect(vault.forget).toHaveBeenCalledTimes(1);
    expect(state.envelope).toBeNull();
  });

  it('deletes the copy of a session Telegram ended, and says ended', async () => {
    const { deps, vault, telegram } = await kept();
    telegram.resumeWith({ ok: false, failure: 'session-ended' });
    expect(await unlockAndResume(deps, PASSPHRASE, USER)).toEqual({ ok: false, problem: 'ended' });
    expect(vault.forget).toHaveBeenCalledTimes(1);
  });

  it('still says ended when deleting the copy fails: the next unlock tries again', async () => {
    const { deps, vault, telegram } = await kept();
    telegram.resumeWith({ ok: false, failure: 'session-ended' });
    vault.forget.mockRejectedValueOnce(new Error('offline'));
    expect(await unlockAndResume(deps, PASSPHRASE, USER)).toEqual({ ok: false, problem: 'ended' });
  });

  it('says network when Telegram can’t be reached or resuming throws, and keeps the copy', async () => {
    const { deps, vault, telegram } = await kept();
    telegram.resumeWith({ ok: false, failure: 'network' });
    expect(await unlockAndResume(deps, PASSPHRASE, USER)).toEqual({ ok: false, problem: 'network' });
    telegram.connector.resume.mockRejectedValueOnce(new Error('socket closed'));
    expect(await unlockAndResume(deps, PASSPHRASE, USER)).toEqual({ ok: false, problem: 'network' });
    expect(vault.forget).not.toHaveBeenCalled();
  });

  it('says failed when the request or the lock throws', async () => {
    const first = await kept();
    first.vault.open.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await unlockAndResume(first.deps, PASSPHRASE, USER)).toEqual({ ok: false, problem: 'failed' });
    const second = await kept();
    second.lock.unlock.mockRejectedValueOnce(new Error('no WebCrypto'));
    expect(await unlockAndResume(second.deps, PASSPHRASE, USER)).toEqual({ ok: false, problem: 'failed' });
    expect(second.telegram.connector.resume).not.toHaveBeenCalled();
  });
});

describe('disconnecting (#698)', () => {
  it('ends the session at Telegram, then deletes the copy', async () => {
    const { vault, state } = fakeVault('envelope-1');
    const cloud = fakeCloud();
    expect(await disconnect(vault, cloud)).toEqual({ loggedOut: true, forgotten: true });
    expect(cloud.logOut).toHaveBeenCalledTimes(1);
    expect(cloud.logOut.mock.invocationCallOrder[0]).toBeLessThan(vault.forget.mock.invocationCallOrder[0] ?? 0);
    expect(state.envelope).toBeNull();
  });

  it('still deletes the copy when Telegram can’t be told, closes the connection, and says so', async () => {
    const { vault } = fakeVault('envelope-1');
    const cloud = fakeCloud();
    cloud.logOut.mockRejectedValueOnce(new Error('offline'));
    expect(await disconnect(vault, cloud)).toEqual({ loggedOut: false, forgotten: true });
    expect(cloud.close).toHaveBeenCalledTimes(1);
    expect(vault.forget).toHaveBeenCalledTimes(1);
  });

  it('says the copy stays when the server refuses or can’t be reached', async () => {
    const { vault } = fakeVault('envelope-1');
    vault.forget.mockResolvedValueOnce({ ok: false, error: 'failed' });
    expect(await disconnect(vault, fakeCloud())).toEqual({ loggedOut: true, forgotten: false });
    vault.forget.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await forgetSealedCopy(vault)).toBe(false);
    vault.forget.mockResolvedValueOnce({ ok: false, error: 'unauthenticated' });
    expect(await forgetSealedCopy(vault)).toBe(false);
    expect(await forgetSealedCopy(vault)).toBe(true);
  });
});

describe('letting go of a connection (#698)', () => {
  it('logs out a session never kept, and closes it when Telegram can’t be told', async () => {
    const cloud = fakeCloud();
    await discardSession(cloud);
    expect(cloud.logOut).toHaveBeenCalledTimes(1);
    expect(cloud.close).not.toHaveBeenCalled();
    const offline = fakeCloud();
    offline.logOut.mockRejectedValueOnce(new Error('offline'));
    await discardSession(offline);
    expect(offline.close).toHaveBeenCalledTimes(1);
  });

  it('closes a kept session without ending it, and never throws', async () => {
    const cloud = fakeCloud();
    cloud.close.mockRejectedValueOnce(new Error('already closed'));
    await expect(closeQuietly(cloud)).resolves.toBeUndefined();
    expect(cloud.logOut).not.toHaveBeenCalled();
    const spy = vi.fn();
    await closeQuietly({ ...fakeCloud(), close: () => Promise.resolve(spy()) });
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
