// Fakes for My Cloud's page tests (#698): a Telegram connector whose sign-in the test drives step by step, a lock that
// "encrypts" by wrapping, and a server vault in memory. Every call is recorded, so a test can prove what was sent where.
import { vi } from 'vitest';
import type {
  QrSignInHandlers,
  ResumeFailure,
  SessionLock,
  TelegramCloud,
  TelegramConnector,
} from '@/modules/my-cloud/application/ports';
import type {
  ForgetSessionResult,
  OpenSessionResult,
  SaveSessionResult,
  SessionVault,
} from '@/modules/my-cloud/application/connect';
import type { FilesCursor, FilesPage } from '@/modules/my-cloud/domain/files';

/** The session string the fake Telegram issues. */
export const FAKE_SESSION = 'fake-telegram-session-string';

/** A fake connection to Saved Messages, each method a spy. */
export function fakeCloud(session: string = FAKE_SESSION) {
  return {
    account: vi.fn(() => Promise.resolve({ premium: false })),
    exportSession: vi.fn(() => Promise.resolve(session)),
    logOut: vi.fn(() => Promise.resolve()),
    close: vi.fn(() => Promise.resolve()),
    /** An empty Saved Messages by default; a test sets the pages it needs with `mockResolvedValueOnce`. */
    listFiles: vi.fn((_cursor: FilesCursor) => Promise.resolve<FilesPage>({ files: [], next: null })),
  } satisfies TelegramCloud;
}

/** A fake cloud's type. */
export type FakeCloud = ReturnType<typeof fakeCloud>;

/** A fake connector whose QR sign-in waits for the test: `handlers()` are the page's, `finish`/`fail` end it. */
export function fakeConnector() {
  let current: {
    handlers: QrSignInHandlers;
    resolve: (cloud: TelegramCloud) => void;
    reject: (e: Error) => void;
  } | null = null;
  let resumeAnswer: { ok: true; cloud: TelegramCloud } | { ok: false; failure: ResumeFailure } = {
    ok: true,
    cloud: fakeCloud(),
  };
  const connector = {
    signInWithQr: vi.fn(
      (handlers: QrSignInHandlers) =>
        new Promise<TelegramCloud>((resolve, reject) => {
          current = { handlers, resolve, reject };
          handlers.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
    ),
    resume: vi.fn((_session: string) => Promise.resolve(resumeAnswer)),
  } satisfies TelegramConnector;
  const running = () => {
    if (!current) throw new Error('No sign-in is running');
    return current;
  };
  return {
    connector,
    /** The page's handlers of the running sign-in. */
    handlers: () => running().handlers,
    /** Telegram gives a QR link. */
    qr: (link: string) => running().handlers.onQr(link, new Date(Date.now() + 30_000)),
    /**
     * Telegram asks for the cloud password; resolves with what the page sends, rejects when the page cancels (marked
     * handled, as mtcute handles it, so a test needn't await it).
     */
    askPassword: (hint: string | null, retry = false) => {
      const answer = running().handlers.askPassword(hint, retry);
      answer.catch(() => undefined);
      return answer;
    },
    /** The sign-in finishes with `cloud`. */
    finish: (cloud: TelegramCloud = fakeCloud()) => running().resolve(cloud),
    /** The sign-in fails. */
    fail: () => running().reject(new Error('Telegram refused')),
    /** What `resume` answers next. */
    resumeWith: (answer: typeof resumeAnswer) => {
      resumeAnswer = answer;
    },
  };
}

/**
 * A fake lock: `lock` keeps the session with its passphrase and user under an opaque envelope id, which holds neither;
 * `unlock` opens only with the same passphrase and user, else null.
 */
export function fakeLock() {
  const locked = new Map<string, { session: string; passphrase: string; userId: string }>();
  return {
    lock: vi.fn((session: string, passphrase: string, userId: string) => {
      const envelope = `envelope-${String(locked.size + 1)}`;
      locked.set(envelope, { session, passphrase, userId });
      return Promise.resolve(envelope);
    }),
    unlock: vi.fn((envelope: string, passphrase: string, userId: string) => {
      const entry = locked.get(envelope);
      return Promise.resolve(
        entry && entry.passphrase === passphrase && entry.userId === userId ? entry.session : null,
      );
    }),
  } satisfies SessionLock;
}

/** A vault in memory: the kept envelope, and each action's next answer when a test overrides it. */
export function fakeVault(kept: string | null = null) {
  const state: { envelope: string | null } = { envelope: kept };
  const vault = {
    save: vi.fn((envelope: string): Promise<SaveSessionResult> => {
      state.envelope = envelope;
      return Promise.resolve({ ok: true });
    }),
    open: vi.fn((): Promise<OpenSessionResult> =>
      Promise.resolve(state.envelope ? { ok: true, envelope: state.envelope } : { ok: false, error: 'none' }),
    ),
    forget: vi.fn((): Promise<ForgetSessionResult> => {
      state.envelope = null;
      return Promise.resolve({ ok: true });
    }),
  } satisfies SessionVault;
  return { vault, state };
}
