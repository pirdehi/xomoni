// My Cloud's Telegram adapter (ADR-0069 §1, §2), with mtcute in the person's browser. The only code in Xomoni that
// calls Telegram. It reaches nothing but the person's own account and, from #699, their own Saved Messages ('me'):
// `mtcute-telegram.test.ts` reads this file and fails on any client method outside its allowlist or any peer but 'me'.
// So keep every Telegram call written as `client.<method>(…)` on a client made by `newClient`.
//
// Loaded only by `load-telegram.ts`'s dynamic import, so mtcute and its WebAssembly crypto are in the My Cloud page's
// chunks alone.
import { BaseTelegramClient, MemoryStorage, TelegramClient } from '@mtcute/web';
import type { ResumeFailure, TelegramCloud, TelegramConnector } from '../application/ports';

/** Xomoni's own Telegram app (ADR-0069 §11): its `api_id` and `api_hash` from my.telegram.org. */
export interface MtcuteSettings {
  apiId: number;
  apiHash: string;
}

/**
 * How long opening a stored session waits for Telegram before it says `network`. mtcute keeps reconnecting while
 * Telegram can't be reached, so without a limit the page would wait for ever.
 */
export const RESUME_TIMEOUT_MS = 20_000;

/** Telegram's answers that mean the stored session is gone for good: logged out, revoked or the account deleted. */
const SESSION_ENDED = new Set([
  'AUTH_KEY_UNREGISTERED',
  'AUTH_KEY_INVALID',
  'AUTH_KEY_PERM_EMPTY',
  'AUTH_KEY_DUPLICATED',
  'SESSION_REVOKED',
  'SESSION_EXPIRED',
  'USER_DEACTIVATED',
  'USER_DEACTIVATED_BAN',
]);

/** True for an mtcute `RpcError` that says the session no longer works (code 401, or one of `SESSION_ENDED`). */
function sessionEnded(error: unknown): boolean {
  if (!(error instanceof Error) || !('code' in error) || !('text' in error)) return false;
  return error.code === 401 || (typeof error.text === 'string' && SESSION_ENDED.has(error.text));
}

function abortError(): DOMException {
  return new DOMException('The Telegram sign-in was cancelled.', 'AbortError');
}

/**
 * A client whose session lives only in this page's memory (`MemoryStorage`; mtcute's web default is IndexedDB, which
 * ADR-0069 §4 forbids). The updates manager stays off, so the client never catches up on the account's other chats.
 * `pushed` keeps Telegram's pushed updates on, which the QR sign-in needs (`updateLoginToken`); a resumed session
 * turns them off, so Telegram doesn't push the account's other chats to the page.
 */
function newClient(settings: MtcuteSettings, pushed: boolean): TelegramClient {
  const base = new BaseTelegramClient({
    apiId: settings.apiId,
    apiHash: settings.apiHash,
    storage: new MemoryStorage(),
    updates: false,
    disableUpdates: !pushed,
  });
  return new TelegramClient({ client: base, disableUpdates: !pushed });
}

/** Closes a client and ignores errors: called on paths that already have an answer. Safe to call twice. */
async function destroyQuietly(client: TelegramClient): Promise<void> {
  try {
    await client.destroy();
  } catch {
    // Already closed or never connected.
  }
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Telegram did not answer in time.')), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

function cloudOf(client: TelegramClient): TelegramCloud {
  return {
    async account() {
      const me = await client.getMe();
      return { premium: me.isPremium };
    },
    exportSession: () => client.exportSession(),
    async logOut() {
      try {
        await client.logOut();
      } finally {
        await destroyQuietly(client);
      }
    },
    close: () => destroyQuietly(client),
  };
}

/**
 * The real Telegram, through mtcute's web client (WebSockets to `*.web.telegram.org`, WebAssembly crypto).
 *
 * - `signInWithQr` runs mtcute's `signInQr`. The cloud password is asked through `askPassword` with Telegram's hint,
 *   fetched once; after a wrong one (`PASSWORD_HASH_INVALID`) it asks again with `retry` true. mtcute checks it by
 *   SRP, so the password goes to Telegram only as a proof. Cancelling closes the client and rejects with `AbortError`;
 *   any other failure closes it and rejects with mtcute's error. While Telegram can't be reached it waits, showing no
 *   QR, until cancelled.
 * - `resume` imports the session and checks it with `getMe`: Telegram's 401 answers (logged out from Devices, revoked,
 *   account deleted) or a session string mtcute can't read give `session-ended`; anything else, including no answer
 *   within `RESUME_TIMEOUT_MS`, gives `network`. A failed resume closes its client.
 */
export function mtcuteConnector(settings: MtcuteSettings): TelegramConnector {
  return {
    async signInWithQr(handlers) {
      const { signal } = handlers;
      // A function, so TypeScript doesn't take `aborted` as still false after the awaits below.
      const cancelled = () => signal.aborted;
      if (cancelled()) throw abortError();
      const client = newClient(settings, true);
      const stop = () => void destroyQuietly(client);
      signal.addEventListener('abort', stop, { once: true });
      let hint: string | null = null;
      let hintRead = false;
      let retry = false;
      try {
        await client.signInQr({
          onUrlUpdated: (link, expires) => handlers.onQr(link, expires),
          password: async () => {
            if (!hintRead) {
              hint = await client.getPasswordHint();
              hintRead = true;
            }
            return handlers.askPassword(hint, retry);
          },
          invalidPasswordCallback: () => {
            retry = true;
          },
          abortSignal: signal,
        });
      } catch (error) {
        await destroyQuietly(client);
        if (cancelled()) throw abortError();
        throw error;
      } finally {
        signal.removeEventListener('abort', stop);
      }
      if (cancelled()) {
        // Cancelled as the sign-in finished: the person no longer waits for it.
        await destroyQuietly(client);
        throw abortError();
      }
      return cloudOf(client);
    },

    async resume(session) {
      const client = newClient(settings, false);
      let failure: ResumeFailure;
      try {
        await client.importSession(session);
      } catch {
        await destroyQuietly(client);
        return { ok: false, failure: 'session-ended' };
      }
      try {
        await withTimeout(client.getMe(), RESUME_TIMEOUT_MS);
        return { ok: true, cloud: cloudOf(client) };
      } catch (error) {
        failure = sessionEnded(error) ? 'session-ended' : 'network';
      }
      await destroyQuietly(client);
      return { ok: false, failure };
    },
  };
}
