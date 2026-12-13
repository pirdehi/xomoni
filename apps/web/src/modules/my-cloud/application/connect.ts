// Connecting My Cloud from the browser (ADR-0067 §3 to §5): what the page does with the person's Telegram session
// between Telegram, the person's lock (layer 1) and the server's sealed copy. Each use case takes its ports, so the
// page's tests run them on fakes. The session string and the passphrase only pass through: nothing here keeps them, logs
// them or sends them anywhere but the lock. Every failure becomes a named problem; nothing here throws.
import { passphraseProblem } from '../domain/envelope';
import type { SessionLock, TelegramCloud, TelegramConnector } from './ports';

/** What saving a locked session came to: the Server Action `saveMyCloudSession`'s answer. */
export type SaveSessionResult =
  { ok: true } | { ok: false; error: 'unauthenticated' | 'unavailable' | 'invalid' | 'failed' };

/** What opening the sealed copy came to: the Server Action `openMyCloudSession`'s answer, the person's envelope. */
export type OpenSessionResult =
  | { ok: true; envelope: string }
  | { ok: false; error: 'unauthenticated' | 'unavailable' | 'none' | 'rate-limited' | 'unreadable' | 'failed' };

/** What deleting the sealed copy came to: the Server Action `forgetMyCloudSession`'s answer. */
export type ForgetSessionResult = { ok: true } | { ok: false; error: 'unauthenticated' | 'failed' };

/**
 * The server's sealed copy of the person's locked session, as the page reaches it: the three Server Actions. The page
 * hands them only the envelope the person's lock made, never the session or the passphrase.
 */
export interface SessionVault {
  /** Seals and keeps an envelope, replacing any older one. */
  save(envelope: string): Promise<SaveSessionResult>;
  /** Opens the server's lock and gives back the envelope; counts one unlock (`UNLOCKS_PER_HOUR`). */
  open(): Promise<OpenSessionResult>;
  /** Deletes the sealed copy; none is not an error. */
  forget(): Promise<ForgetSessionResult>;
}

/**
 * Why a new session couldn't be kept: the person's Xomoni sign-in ended, My Cloud isn't set up on the server, the
 * passphrase breaks `passphraseProblem`'s rules, or anything else (the network, Telegram, the lock, the server).
 */
export type SaveProblem = 'unauthenticated' | 'unavailable' | 'passphrase' | 'failed';

/** What locking and keeping a new session came to. */
export type SaveOutcome = { ok: true } | { ok: false; problem: SaveProblem };

/**
 * Why a kept session didn't open:
 * - `wrong-passphrase`: the person's lock didn't open with it (or the envelope isn't theirs);
 * - `rate-limited`: more than `UNLOCKS_PER_HOUR` unlocks in the last hour;
 * - `none`: no sealed copy is kept any more (deleted from another tab or device);
 * - `ended`: the copy is unreadable, or Telegram ended the session; the copy is deleted and the person connects again;
 * - `network`: Telegram can't be reached; the copy stays, and trying again may work;
 * - `unauthenticated`, `unavailable`, `failed`: as for saving.
 */
export type UnlockProblem =
  'wrong-passphrase' | 'rate-limited' | 'none' | 'ended' | 'network' | 'unauthenticated' | 'unavailable' | 'failed';

/** What unlocking came to: an open connection to the person's Saved Messages, or why not. */
export type UnlockOutcome = { ok: true; cloud: TelegramCloud } | { ok: false; problem: UnlockProblem };

/**
 * What disconnecting came to. `loggedOut` says whether Telegram ended the session; `forgotten` whether the sealed copy
 * is gone. A session Telegram didn't end still shows in Telegram › Settings › Devices, where the person can end it.
 */
export interface DisconnectOutcome {
  loggedOut: boolean;
  forgotten: boolean;
}

/** Runs `task`, and turns a throw (a lost network, a closed connection) into `fallback`. */
async function settle<T>(task: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await task();
  } catch {
    return fallback;
  }
}

/** Deletes the sealed copy, and says whether it is gone; a throw counts as not gone. */
export async function forgetSealedCopy(vault: SessionVault): Promise<boolean> {
  const result = await settle(() => vault.forget(), { ok: false, error: 'failed' } as const);
  return result.ok;
}

/** Closes a connection, ignoring a failure: the page is leaving it either way. */
export async function closeQuietly(cloud: TelegramCloud): Promise<void> {
  await settle(() => cloud.close(), undefined);
}

/**
 * Ends a session that was never kept (the person cancelled before choosing a passphrase, or left the page), so it
 * doesn't stay in Telegram's list of devices; when Telegram can't be told, the connection is closed anyway.
 */
export async function discardSession(cloud: TelegramCloud): Promise<void> {
  const loggedOut = await settle(async () => {
    await cloud.logOut();
    return true;
  }, false);
  if (!loggedOut) await closeQuietly(cloud);
}

/**
 * Locks the newly signed-in session with `passphrase` for `userId` in the browser, then has the server seal and keep
 * the envelope. The session string lives only inside this call.
 */
export async function lockAndSave(
  deps: { lock: SessionLock; vault: SessionVault },
  cloud: TelegramCloud,
  passphrase: string,
  userId: string,
): Promise<SaveOutcome> {
  if (passphraseProblem(passphrase)) return { ok: false, problem: 'passphrase' };
  const envelope = await settle<string | null>(
    async () => deps.lock.lock(await cloud.exportSession(), passphrase, userId),
    null,
  );
  if (envelope === null) return { ok: false, problem: 'failed' };
  const result = await settle(() => deps.vault.save(envelope), { ok: false, error: 'failed' } as const);
  if (result.ok) return { ok: true };
  if (result.error === 'unauthenticated' || result.error === 'unavailable') return { ok: false, problem: result.error };
  return { ok: false, problem: 'failed' };
}

/**
 * Opens the kept session on this device: the server removes its lock (counting one unlock), the passphrase removes the
 * person's, and the session connects to Telegram. An unreadable copy, or a session Telegram ended, is deleted, so the
 * person can connect again.
 */
export async function unlockAndResume(
  deps: { lock: SessionLock; vault: SessionVault; connector: TelegramConnector },
  passphrase: string,
  userId: string,
): Promise<UnlockOutcome> {
  const opened = await settle(() => deps.vault.open(), { ok: false, error: 'failed' } as const);
  if (!opened.ok) {
    if (opened.error === 'unreadable') {
      await forgetSealedCopy(deps.vault);
      return { ok: false, problem: 'ended' };
    }
    return { ok: false, problem: opened.error };
  }
  const unlocked = await settle<string | null | undefined>(
    () => deps.lock.unlock(opened.envelope, passphrase, userId),
    undefined,
  );
  if (unlocked === undefined) return { ok: false, problem: 'failed' };
  if (unlocked === null) return { ok: false, problem: 'wrong-passphrase' };
  const resumed = await settle(() => deps.connector.resume(unlocked), { ok: false, failure: 'network' } as const);
  if (resumed.ok) return { ok: true, cloud: resumed.cloud };
  if (resumed.failure === 'session-ended') {
    await forgetSealedCopy(deps.vault);
    return { ok: false, problem: 'ended' };
  }
  return { ok: false, problem: 'network' };
}

/**
 * Disconnects: ends the session at Telegram, then deletes the sealed copy. When Telegram can't be told, the connection
 * is closed and the copy is still deleted, and the outcome says so.
 */
export async function disconnect(vault: SessionVault, cloud: TelegramCloud): Promise<DisconnectOutcome> {
  const loggedOut = await settle(async () => {
    await cloud.logOut();
    return true;
  }, false);
  if (!loggedOut) await closeQuietly(cloud);
  return { loggedOut, forgotten: await forgetSealedCopy(vault) };
}
