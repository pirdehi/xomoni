// An in-memory Telegram for unit and end-to-end tests (ADR-0067 §12). The page takes it only when the server's
// settings say `fake` (`XOMONI_E2E_FAKE_TELEGRAM=1`, never on Vercel's production), through `load-telegram.ts`. It
// makes no network request and holds no real session.

import type { TelegramCloud, TelegramConnector } from '../application/ports';

/** The fake account's cloud password, when `FakeTelegramControl.cloudPassword` is on. */
export const FAKE_CLOUD_PASSWORD = 'cloud-pass';

/** The hint the fake gives with its cloud password. */
export const FAKE_PASSWORD_HINT = 'the fake hint';

/** How long after showing its QR code the fake "scans" it, unless `scan` is `manual`. */
export const FAKE_SCAN_DELAY_MS = 300;

/**
 * Where the fake keeps the sessions it issued and the ones logged out, so they survive a reload in the end-to-end tests
 * (a real Telegram remembers them too). Only the fake writes it, and only in fake mode; it holds no secret, just
 * `fake-session-<n>` names. The real adapter never touches the browser's storage (ADR-0067 §4).
 */
export const FAKE_TELEGRAM_STORAGE_KEY = 'xomoni-e2e-fake-telegram';

/** The global the fake reads its controls from: Playwright sets it with `page.addInitScript`. */
export const FAKE_TELEGRAM_CONTROL = '__xomoniFakeTelegram';

/**
 * What a test can make the fake Telegram do. In the end-to-end tests it is `window.__xomoniFakeTelegram`, set before
 * the page loads, e.g. `page.addInitScript(() => { window.__xomoniFakeTelegram = { cloudPassword: true } })`, and
 * changed later with `page.evaluate`. It is read at each step, so a change applies from the next one. Only the fake
 * reads it; the real adapter never does.
 */
export interface FakeTelegramControl {
  /** `auto` (default): the QR code is scanned `FAKE_SCAN_DELAY_MS` after it shows. `manual`: only by `scanNow()`. */
  scan?: 'auto' | 'manual';
  /** The account has a cloud password (`FAKE_CLOUD_PASSWORD`): the sign-in asks for it, again after a wrong one. */
  cloudPassword?: boolean;
  /** The account has Telegram Premium. */
  premium?: boolean;
  /**
   * Telegram can't be reached: a sign-in shows no QR code and waits until cancelled, `resume` says `network`, and a
   * cloud's calls reject.
   */
  unreachable?: boolean;
  /** Every session was ended from Telegram (Settings › Devices): `resume` says `session-ended`. */
  sessionsEnded?: boolean;
  /** Set by the fake while a QR code waits with `scan: 'manual'`: scans it. Removed once scanned or cancelled. */
  scanNow?: () => void;
}

/** The part of the browser's `Storage` the fake uses. */
export type FakeTelegramStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** How a test builds the fake. Every field is optional; the defaults suit the end-to-end tests. */
export interface FakeTelegramOptions {
  /** Where the controls come from. Default: `globalThis.__xomoniFakeTelegram`. */
  control?: () => FakeTelegramControl | undefined;
  /** Where the issued and logged-out sessions are kept. Default: `localStorage` in a browser, else memory. */
  storage?: FakeTelegramStorage;
  /** Overrides `FAKE_SCAN_DELAY_MS`. */
  scanDelayMs?: number;
}

interface FakeState {
  issued: number;
  ended: string[];
}

function abortError(): DOMException {
  return new DOMException('The Telegram sign-in was cancelled.', 'AbortError');
}

/** Waits `ms`, or rejects with `AbortError` when `signal` aborts first. */
function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError());
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(abortError());
    }
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/** Never resolves; rejects with `AbortError` when `signal` aborts. */
function untilAborted(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    if (signal.aborted) {
      reject(abortError());
      return;
    }
    signal.addEventListener('abort', () => reject(abortError()), { once: true });
  });
}

function memoryStorage(): FakeTelegramStorage {
  const items = new Map<string, string>();
  return { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => void items.set(key, value) };
}

function readState(storage: FakeTelegramStorage): FakeState {
  try {
    const value: unknown = JSON.parse(storage.getItem(FAKE_TELEGRAM_STORAGE_KEY) ?? 'null');
    if (typeof value === 'object' && value !== null && 'issued' in value && 'ended' in value) {
      const { issued, ended } = value;
      if (typeof issued === 'number' && Array.isArray(ended)) {
        return { issued, ended: ended.filter((item): item is string => typeof item === 'string') };
      }
    }
  } catch {
    // A damaged entry starts the fake afresh.
  }
  return { issued: 0, ended: [] };
}

function sessionNumber(session: string): number | null {
  const match = /^fake-session-([1-9][0-9]*)$/.exec(session);
  return match ? Number(match[1]) : null;
}

/**
 * An in-memory `TelegramConnector` that behaves like Telegram as the page sees it. A sign-in shows the QR link
 * `tg://login?token=fake-qr-<n>`, then is scanned (after `FAKE_SCAN_DELAY_MS`, or on `scanNow()`), asks for the cloud
 * password when the control says so (until `FAKE_CLOUD_PASSWORD`), and gives the session `fake-session-<n>`. `resume`
 * opens a session it issued and that wasn't logged out; any other is `session-ended`. Cancelling rejects with
 * `AbortError`, as the real adapter does. See `FakeTelegramControl` for what a test can change.
 */
export function fakeTelegramConnector(options: FakeTelegramOptions = {}): TelegramConnector {
  const control =
    options.control ?? (() => (globalThis as { [FAKE_TELEGRAM_CONTROL]?: FakeTelegramControl })[FAKE_TELEGRAM_CONTROL]);
  // `window.localStorage`, not the bare global: Node has a `localStorage` of its own that warns when read.
  const storage = options.storage ?? (typeof window === 'undefined' ? memoryStorage() : window.localStorage);
  const scanDelayMs = options.scanDelayMs ?? FAKE_SCAN_DELAY_MS;
  let qrCount = 0;

  const save = (state: FakeState) => storage.setItem(FAKE_TELEGRAM_STORAGE_KEY, JSON.stringify(state));
  const reachable = () => {
    if (control()?.unreachable) throw new Error('Telegram cannot be reached (fake).');
  };

  function cloudOf(session: string): TelegramCloud {
    let closed = false;
    const open = () => {
      if (closed) throw new Error('This Telegram connection is closed (fake).');
      reachable();
    };
    // `Promise.try`-like: a throw in `work` becomes a rejection, as in the real adapter's async calls.
    const later = <T>(work: () => T) => new Promise<T>((resolve) => resolve(work()));
    return {
      account: () =>
        later(() => {
          open();
          return { premium: control()?.premium ?? false };
        }),
      exportSession: () =>
        later(() => {
          open();
          return session;
        }),
      logOut: () =>
        later(() => {
          open();
          const state = readState(storage);
          if (!state.ended.includes(session)) save({ ...state, ended: [...state.ended, session] });
          closed = true;
        }),
      close: () =>
        later(() => {
          closed = true;
        }),
    };
  }

  async function waitForScan(signal: AbortSignal): Promise<void> {
    const controls = control();
    if (controls?.scan !== 'manual') return delay(scanDelayMs, signal);
    try {
      await new Promise<void>((resolve, reject) => {
        controls.scanNow = resolve;
        untilAborted(signal).catch(reject);
      });
    } finally {
      delete controls.scanNow;
    }
  }

  return {
    async signInWithQr(handlers) {
      const { signal } = handlers;
      // A function, so TypeScript doesn't take `aborted` as still false after the awaits below.
      const cancelled = () => signal.aborted;
      if (cancelled()) throw abortError();
      if (control()?.unreachable) await untilAborted(signal);
      qrCount += 1;
      handlers.onQr(`tg://login?token=fake-qr-${qrCount}`, new Date(Date.now() + 30_000));
      await waitForScan(signal);
      if (control()?.cloudPassword) {
        let retry = false;
        for (;;) {
          let password: string;
          try {
            password = await handlers.askPassword(FAKE_PASSWORD_HINT, retry);
          } catch (error) {
            if (cancelled()) throw abortError();
            throw error;
          }
          if (cancelled()) throw abortError();
          if (password === FAKE_CLOUD_PASSWORD) break;
          retry = true;
        }
      }
      const state = readState(storage);
      const issued = state.issued + 1;
      save({ ...state, issued });
      return cloudOf(`fake-session-${issued}`);
    },

    async resume(session) {
      await Promise.resolve();
      if (control()?.unreachable) return { ok: false, failure: 'network' };
      const state = readState(storage);
      const number = sessionNumber(session);
      const known = number !== null && number <= state.issued && !state.ended.includes(session);
      if (!known || control()?.sessionsEnded) return { ok: false, failure: 'session-ended' };
      return { ok: true, cloud: cloudOf(session) };
    },
  };
}
