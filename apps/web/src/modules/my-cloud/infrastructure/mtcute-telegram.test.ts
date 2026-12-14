import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QrSignInHandlers } from '../application/ports';
import { RESUME_TIMEOUT_MS, mtcuteConnector } from './mtcute-telegram';

// mtcute is replaced by a scripted client: these tests never open a connection to Telegram.
const h = vi.hoisted(() => {
  type Script = {
    /** What signInQr does after showing its QR code. */
    signIn: 'success' | 'password' | 'hang' | 'fail';
    /** getMe: resolves, rejects with this error, or never answers. */
    getMe: 'ok' | 'hang' | Error;
    importFails: boolean;
    logOutFails: boolean;
    premium: boolean;
  };

  class RpcLikeError extends Error {
    constructor(
      readonly code: number,
      readonly text: string,
    ) {
      super(`Telegram API error ${code}: ${text}`);
    }
  }

  class FakeBase {
    constructor(readonly opts: Record<string, unknown>) {}
  }

  class FakeStorage {
    readonly kind = 'memory';
  }

  class FakeClient {
    readonly base: FakeBase;
    readonly opts: Record<string, unknown>;
    readonly calls: string[] = [];
    readonly imported: string[] = [];
    destroyed = 0;

    constructor(opts: { client: FakeBase } & Record<string, unknown>) {
      this.base = opts.client;
      this.opts = opts;
      state.clients.push(this);
    }

    async signInQr(params: {
      onUrlUpdated: (url: string, expires: Date) => void;
      password?: () => Promise<string>;
      invalidPasswordCallback?: () => void | Promise<void>;
      abortSignal?: AbortSignal;
    }) {
      this.calls.push('signInQr');
      params.onUrlUpdated('tg://login?token=abc', new Date(60_000));
      switch (state.script.signIn) {
        case 'success':
          return { isPremium: false };
        case 'fail':
          throw new RpcLikeError(400, 'AUTH_TOKEN_INVALID');
        case 'hang':
          return new Promise((_, reject) => {
            // mtcute rejects with the signal's reason; the adapter must turn any of them into AbortError.
            params.abortSignal?.addEventListener('abort', () => reject(new Error('aborted inside mtcute')));
          });
        case 'password':
          // mtcute's handle2fa: ask, check, and on PASSWORD_HASH_INVALID call back and ask again.
          for (;;) {
            const password = await params.password?.();
            if (password === 'right') return { isPremium: false };
            await params.invalidPasswordCallback?.();
          }
      }
    }

    async getPasswordHint() {
      this.calls.push('getPasswordHint');
      return 'my pet';
    }

    async importSession(session: string) {
      this.calls.push('importSession');
      if (state.script.importFails) throw new Error('Invalid session string');
      this.imported.push(session);
    }

    async getMe() {
      this.calls.push('getMe');
      const outcome = state.script.getMe;
      if (outcome === 'hang') return new Promise(() => undefined);
      if (outcome instanceof Error) throw outcome;
      return { isPremium: state.script.premium };
    }

    async exportSession() {
      this.calls.push('exportSession');
      return 'exported-session';
    }

    async logOut() {
      this.calls.push('logOut');
      if (state.script.logOutFails) throw new Error('offline');
      return {};
    }

    async destroy() {
      this.calls.push('destroy');
      this.destroyed += 1;
    }
  }

  const state = {
    clients: [] as FakeClient[],
    script: {} as Script,
    RpcLikeError,
    FakeStorage,
    reset() {
      state.clients.length = 0;
      state.script = { signIn: 'success', getMe: 'ok', importFails: false, logOutFails: false, premium: false };
    },
  };
  return { state, FakeBase, FakeClient, FakeStorage };
});

vi.mock('@mtcute/web', () => ({
  BaseTelegramClient: h.FakeBase,
  TelegramClient: h.FakeClient,
  MemoryStorage: h.FakeStorage,
}));

const SETTINGS = { apiId: 1234567, apiHash: '0123456789abcdef0123456789abcdef' };
const { state } = h;

function client(index = 0) {
  const found = state.clients[index];
  if (!found) throw new Error(`no client ${index}`);
  return found;
}

function handlers() {
  const controller = new AbortController();
  const passwords = ['wrong', 'right'];
  const value = {
    onQr: vi.fn<QrSignInHandlers['onQr']>(),
    askPassword: vi.fn<QrSignInHandlers['askPassword']>(async () => passwords.shift() ?? 'right'),
    signal: controller.signal,
  };
  return { handlers: value, controller };
}

beforeEach(() => state.reset());
afterEach(() => vi.useRealTimers());

describe('mtcuteConnector: signInWithQr', () => {
  it('keeps the session in memory only, with the updates manager off and pushed updates on for the QR', async () => {
    const { handlers: hs } = handlers();
    await mtcuteConnector(SETTINGS).signInWithQr(hs);
    const opts = client().base.opts;
    expect(opts.apiId).toBe(SETTINGS.apiId);
    expect(opts.apiHash).toBe(SETTINGS.apiHash);
    expect(opts.storage).toBeInstanceOf(h.FakeStorage);
    expect(opts.updates).toBe(false);
    expect(opts.disableUpdates).toBe(false);
    expect(client().opts.disableUpdates).toBe(false);
  });

  it('shows each QR link and resolves with a cloud once it is scanned', async () => {
    const { handlers: hs } = handlers();
    const cloud = await mtcuteConnector(SETTINGS).signInWithQr(hs);
    expect(hs.onQr).toHaveBeenCalledWith('tg://login?token=abc', new Date(60_000));
    expect(hs.askPassword).not.toHaveBeenCalled();
    await expect(cloud.exportSession()).resolves.toBe('exported-session');
    expect(client().destroyed).toBe(0);
  });

  it('asks for the cloud password with the hint, read once, and asks again after a wrong one', async () => {
    state.script.signIn = 'password';
    const { handlers: hs } = handlers();
    await mtcuteConnector(SETTINGS).signInWithQr(hs);
    expect(hs.askPassword.mock.calls).toEqual([
      ['my pet', false],
      ['my pet', true],
    ]);
    expect(client().calls.filter((call) => call === 'getPasswordHint')).toHaveLength(1);
  });

  it('rejects with AbortError and closes the client when cancelled while waiting for the scan', async () => {
    state.script.signIn = 'hang';
    const { handlers: hs, controller } = handlers();
    const signing = mtcuteConnector(SETTINGS).signInWithQr(hs);
    await vi.waitFor(() => expect(hs.onQr).toHaveBeenCalled());
    controller.abort();
    await expect(signing).rejects.toMatchObject({ name: 'AbortError' });
    expect(client().destroyed).toBeGreaterThan(0);
  });

  it('rejects with AbortError when the person cancels at the password', async () => {
    state.script.signIn = 'password';
    const { handlers: hs, controller } = handlers();
    hs.askPassword.mockImplementation(async () => {
      controller.abort();
      throw new Error('cancelled');
    });
    await expect(mtcuteConnector(SETTINGS).signInWithQr(hs)).rejects.toBeInstanceOf(DOMException);
    expect(client().destroyed).toBeGreaterThan(0);
  });

  it('rejects with AbortError and closes the client when cancelled as the sign-in finishes', async () => {
    const { handlers: hs, controller } = handlers();
    hs.onQr.mockImplementation(() => controller.abort());
    await expect(mtcuteConnector(SETTINGS).signInWithQr(hs)).rejects.toMatchObject({ name: 'AbortError' });
    expect(client().destroyed).toBeGreaterThan(0);
  });

  it('rejects at once, making no client, when already cancelled', async () => {
    const { handlers: hs, controller } = handlers();
    controller.abort();
    await expect(mtcuteConnector(SETTINGS).signInWithQr(hs)).rejects.toMatchObject({ name: 'AbortError' });
    expect(state.clients).toHaveLength(0);
  });

  it('closes the client and passes on any other failure', async () => {
    state.script.signIn = 'fail';
    const { handlers: hs } = handlers();
    await expect(mtcuteConnector(SETTINGS).signInWithQr(hs)).rejects.toMatchObject({ text: 'AUTH_TOKEN_INVALID' });
    expect(client().destroyed).toBe(1);
  });
});

describe('mtcuteConnector: resume', () => {
  it('imports the session in memory with pushed updates off, checks it with getMe and gives a cloud', async () => {
    const result = await mtcuteConnector(SETTINGS).resume('stored-session');
    expect(result.ok).toBe(true);
    expect(client().imported).toEqual(['stored-session']);
    expect(client().calls).toEqual(['importSession', 'getMe']);
    expect(client().base.opts.storage).toBeInstanceOf(h.FakeStorage);
    expect(client().base.opts.disableUpdates).toBe(true);
    expect(client().opts.disableUpdates).toBe(true);
    expect(client().destroyed).toBe(0);
  });

  it.each([
    [401, 'AUTH_KEY_UNREGISTERED'],
    [401, 'SESSION_REVOKED'],
    [401, 'USER_DEACTIVATED'],
    [401, 'SOMETHING_NEW'],
    [406, 'AUTH_KEY_DUPLICATED'],
  ])('says session-ended when Telegram answers %i %s, and closes the client', async (code, text) => {
    state.script.getMe = new h.state.RpcLikeError(code, text);
    await expect(mtcuteConnector(SETTINGS).resume('s')).resolves.toEqual({ ok: false, failure: 'session-ended' });
    expect(client().destroyed).toBe(1);
  });

  it('says session-ended for a session string mtcute cannot read', async () => {
    state.script.importFails = true;
    await expect(mtcuteConnector(SETTINGS).resume('garbage')).resolves.toEqual({ ok: false, failure: 'session-ended' });
    expect(client().calls).not.toContain('getMe');
    expect(client().destroyed).toBe(1);
  });

  it('says network for any other failure', async () => {
    for (const error of [
      new Error('WebSocket closed'),
      new h.state.RpcLikeError(500, 'INTERNAL'),
      new h.state.RpcLikeError(420, 'FLOOD_WAIT_%d'),
    ]) {
      state.reset();
      state.script.getMe = error;
      await expect(mtcuteConnector(SETTINGS).resume('s')).resolves.toEqual({ ok: false, failure: 'network' });
      expect(client().destroyed).toBe(1);
    }
  });

  it('says network when Telegram does not answer in time', async () => {
    vi.useFakeTimers();
    state.script.getMe = 'hang';
    const resuming = mtcuteConnector(SETTINGS).resume('s');
    await vi.advanceTimersByTimeAsync(RESUME_TIMEOUT_MS);
    await expect(resuming).resolves.toEqual({ ok: false, failure: 'network' });
    expect(client().destroyed).toBe(1);
  });
});

describe('mtcuteConnector: the cloud', () => {
  async function resumed() {
    const result = await mtcuteConnector(SETTINGS).resume('s');
    if (!result.ok) throw new Error('resume failed');
    return result.cloud;
  }

  it('reads only the Premium flag of the account', async () => {
    state.script.premium = true;
    await expect((await resumed()).account()).resolves.toEqual({ premium: true });
  });

  it('logs out at Telegram, then closes', async () => {
    const cloud = await resumed();
    await cloud.logOut();
    expect(client().calls.slice(-2)).toEqual(['logOut', 'destroy']);
  });

  it('closes even when logging out fails, and says so', async () => {
    state.script.logOutFails = true;
    const cloud = await resumed();
    await expect(cloud.logOut()).rejects.toThrow('offline');
    expect(client().destroyed).toBe(1);
  });

  it('closes without logging out', async () => {
    const cloud = await resumed();
    await cloud.close();
    expect(client().calls).not.toContain('logOut');
    expect(client().destroyed).toBe(1);
  });
});

// ADR-0069 §2: the adapter reaches only the person's own account and Saved Messages. This reads the source, so a new
// Telegram call has to be added to these lists on purpose, in review.
const ALLOWED = new Set([
  'connect',
  'destroy',
  'disconnect',
  'exportSession',
  'getMe',
  'getPasswordHint',
  'importSession',
  'logOut',
  'signInQr',
]);
/** Methods that take a chat first: allowed only with the literal `'me'` (Saved Messages). */
const SAVED_MESSAGES_ONLY = new Set([
  'deleteMessages',
  'downloadAsIterable',
  'downloadAsStream',
  'editMessage',
  'getHistory',
  'getMessages',
  'iterHistory',
  'searchMessages',
  'sendMedia',
]);
/** Methods that send no chat at all but are needed for files (#700, #701). */
const NO_CHAT = new Set(['uploadFile']);

/** Every way `source` reaches beyond ADR-0069 §2, as readable lines; empty when it doesn't. */
function outsideAllowlist(source: string): string[] {
  const problems: string[] = [];
  for (const match of source.matchAll(/\bclient\s*\.\s*([A-Za-z_$][\w$]*)\s*\(\s*([^,)]*)/g)) {
    const [, method = '', first = ''] = match;
    if (ALLOWED.has(method) || NO_CHAT.has(method)) continue;
    if (SAVED_MESSAGES_ONLY.has(method)) {
      if (first.trim() !== "'me'") problems.push(`client.${method}(${first.trim()}…) names a chat other than 'me'`);
      continue;
    }
    problems.push(`client.${method}() is not allowed`);
  }
  if (/\.\s*call\s*\(|\binvoke\w*\s*\(/.test(source)) problems.push('raw Telegram calls (call/invoke) are not allowed');
  if (/\bclient\s*\[/.test(source)) problems.push('computed client access is not allowed');
  for (const match of source.matchAll(/\binput(Peer|User|Channel)\w*/g)) {
    if (match[0] !== 'inputPeerSelf' && match[0] !== 'inputUserSelf') problems.push(`${match[0]} names another chat`);
  }
  return problems;
}

describe('ADR-0069 §2: only the person’s own chat', () => {
  const source = readFileSync(path.join(import.meta.dirname, 'mtcute-telegram.ts'), 'utf8');

  it('calls only allowed methods, and any chat it names is Saved Messages', () => {
    expect(outsideAllowlist(source)).toEqual([]);
  });

  it('talks to Telegram through clients named `client` alone', () => {
    // Another name for a client would slip past the check above.
    expect(source.match(/new TelegramClient\(/g)).toHaveLength(1);
    expect(source).not.toMatch(/\b(const|let|var)\s+(?!client\b)\w+\s*=\s*(client|newClient\()/);
  });

  it('catches calls that reach further', () => {
    expect(outsideAllowlist("client.sendText('durov', 'hi')")).toHaveLength(1);
    expect(outsideAllowlist('client.iterHistory(peer)')).toHaveLength(1);
    expect(outsideAllowlist("client.sendMedia( 'me' , file)")).toEqual([]);
    expect(outsideAllowlist("client.getMessages('@someone', [1])")).toHaveLength(1);
    expect(outsideAllowlist("client.call({ _: 'messages.getDialogs' })")).toHaveLength(2);
    expect(outsideAllowlist("client['getDialogs']()")).toHaveLength(1);
    expect(outsideAllowlist("{ _: 'inputPeerUser', userId }")).toHaveLength(1);
    expect(outsideAllowlist("{ _: 'inputPeerSelf' }")).toEqual([]);
  });
});
