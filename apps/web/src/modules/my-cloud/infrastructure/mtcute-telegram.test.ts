import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QrSignInHandlers } from '../application/ports';
import { FILES_PER_PAGE, FOLDER_INDEX_NAME, ListFilesError, type CloudFile } from '../domain/files';
import { HISTORY_PAGE, HISTORY_REQUESTS_PER_CALL } from './files-paging';
import { FLOOD_WAIT_MAX_SECONDS, RESUME_TIMEOUT_MS, mtcuteConnector } from './mtcute-telegram';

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

  /** A message as the adapter reads it from mtcute: id, date and media (or null for text). */
  type FakeMessage = { id: number; date: Date; media: Record<string, unknown> | null };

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

    async getHistory(peer: unknown, params: { offset: { id: number; date: number }; limit: number }) {
      this.calls.push('getHistory');
      state.historyCalls.push({ peer, offsetId: params.offset.id, limit: params.limit });
      const error = state.historyErrors.shift();
      if (error) throw error;
      const below = state.history.filter((message) => params.offset.id === 0 || message.id < params.offset.id);
      return below.slice(0, params.limit);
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
    /** Saved Messages, newest first. */
    history: [] as FakeMessage[],
    /** Errors the next history requests throw, in order. */
    historyErrors: [] as Error[],
    historyCalls: [] as { peer: unknown; offsetId: number; limit: number }[],
    reset() {
      state.clients.length = 0;
      state.history = [];
      state.historyErrors = [];
      state.historyCalls = [];
      state.script = { signIn: 'success', getMe: 'ok', importFails: false, logOutFails: false, premium: false };
    },
  };
  class FloodError extends RpcLikeError {
    constructor(readonly seconds: number) {
      super(420, 'FLOOD_WAIT_%d');
    }
  }
  return { state, FakeBase, FakeClient, FakeStorage, FloodError };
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

describe('mtcuteConnector: listFiles', () => {
  const DATE = new Date('2026-12-14T09:05:00Z');
  const doc = (fileName: string | null, mimeType = 'application/octet-stream', fileSize = 1000) => ({
    type: 'document',
    fileName,
    mimeType,
    fileSize,
  });
  /** A Saved Messages history, newest first: message `id` holds `media(id)`. */
  function history(ids: number[], media: (id: number) => Record<string, unknown> | null) {
    state.history = [...ids].sort((a, b) => b - a).map((id) => ({ id, date: DATE, media: media(id) }));
  }
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

  async function cloud(sleep = vi.fn((_ms: number) => Promise.resolve())) {
    const result = await mtcuteConnector(SETTINGS, { sleep }).resume('s');
    if (!result.ok) throw new Error('resume failed');
    return { cloud: result.cloud, sleep };
  }

  /** Every page from the newest to the end, as one list, checking each page's size. */
  async function everything(listing: Awaited<ReturnType<typeof cloud>>['cloud']) {
    const all: CloudFile[] = [];
    let cursor: number | null = null;
    for (let call = 0; call < 100; call += 1) {
      const page = await listing.listFiles(cursor);
      expect(page.files.length).toBeLessThanOrEqual(FILES_PER_PAGE);
      all.push(...page.files);
      if (page.next === null) return all;
      cursor = page.next;
    }
    throw new Error('listFiles never ended');
  }

  it('maps each kind of file message, newest first', async () => {
    state.history = [
      { id: 9, date: DATE, media: { type: 'photo', fileSize: 2048 } },
      {
        id: 8,
        date: DATE,
        media: {
          type: 'video',
          isAnimation: false,
          isRound: false,
          fileName: 'trip.mp4',
          mimeType: 'video/mp4',
          fileSize: 5,
        },
      },
      {
        id: 7,
        date: DATE,
        media: { type: 'video', isAnimation: false, isRound: true, fileName: null, mimeType: 'video/mp4', fileSize: 6 },
      },
      {
        id: 6,
        date: DATE,
        media: {
          type: 'video',
          isAnimation: true,
          isRound: false,
          fileName: 'cat.mp4',
          mimeType: 'video/mp4',
          fileSize: 7,
        },
      },
      { id: 5, date: DATE, media: { type: 'audio', fileName: 'song.mp3', mimeType: 'audio/mpeg', fileSize: 8 } },
      { id: 4, date: DATE, media: { type: 'voice', fileName: null, mimeType: 'audio/ogg', fileSize: 9 } },
      { id: 3, date: DATE, media: doc('report.pdf', 'application/pdf', 10) },
      { id: 2, date: DATE, media: doc('', 'application/zip', 11) },
      { id: 1, date: DATE, media: { type: 'document', fileName: 'no-size.txt', mimeType: 'text/plain' } },
    ];
    const { cloud: listing } = await cloud();
    const page = await listing.listFiles(null);
    expect(page.next).toBeNull();
    expect(page.files).toEqual<CloudFile[]>([
      {
        id: 9,
        name: 'Photo 2026-12-14 09.05',
        size: 2048,
        mime: 'image/jpeg',
        kind: 'picture',
        date: DATE.toISOString(),
      },
      { id: 8, name: 'trip.mp4', size: 5, mime: 'video/mp4', kind: 'video', date: DATE.toISOString() },
      { id: 7, name: 'Video 2026-12-14 09.05', size: 6, mime: 'video/mp4', kind: 'video', date: DATE.toISOString() },
      { id: 6, name: 'cat.mp4', size: 7, mime: 'video/mp4', kind: 'video', date: DATE.toISOString() },
      { id: 5, name: 'song.mp3', size: 8, mime: 'audio/mpeg', kind: 'audio', date: DATE.toISOString() },
      {
        id: 4,
        name: 'Voice message 2026-12-14 09.05',
        size: 9,
        mime: 'audio/ogg',
        kind: 'audio',
        date: DATE.toISOString(),
      },
      { id: 3, name: 'report.pdf', size: 10, mime: 'application/pdf', kind: 'pdf', date: DATE.toISOString() },
      {
        id: 2,
        name: 'File 2026-12-14 09.05',
        size: 11,
        mime: 'application/zip',
        kind: 'other',
        date: DATE.toISOString(),
      },
      { id: 1, name: 'no-size.txt', size: 0, mime: 'text/plain', kind: 'text', date: DATE.toISOString() },
    ]);
  });

  it('names a GIF without a name as a GIF', async () => {
    history([1], () => ({
      type: 'video',
      isAnimation: true,
      isRound: false,
      fileName: null,
      mimeType: 'video/mp4',
      fileSize: 1,
    }));
    const { cloud: listing } = await cloud();
    expect((await listing.listFiles(null)).files[0]?.name).toBe('GIF 2026-12-14 09.05');
  });

  it('skips text and media that are not files, and the folder index', async () => {
    const notFiles = [
      'sticker',
      'contact',
      'location',
      'live_location',
      'venue',
      'poll',
      'dice',
      'webpage',
      'game',
      'invoice',
      'story',
      'paid_media',
      'todo',
      'widget',
    ];
    state.history = [
      { id: 100, date: DATE, media: doc('keep.pdf') },
      { id: 99, date: DATE, media: null },
      ...notFiles.map((type, index) => ({ id: 98 - index, date: DATE, media: { type } })),
      { id: 50, date: DATE, media: doc(FOLDER_INDEX_NAME, 'application/json') },
      { id: 49, date: DATE, media: doc('XOMONI-MY-CLOUD.json.bak') },
    ];
    const { cloud: listing } = await cloud();
    const page = await listing.listFiles(null);
    expect(page.files.map((file) => file.id)).toEqual([100, 49]);
  });

  it('asks only for Saved Messages, 100 messages a request, from the cursor', async () => {
    history(range(1, 10), (id) => doc(`f${id}.txt`));
    const { cloud: listing } = await cloud();
    await listing.listFiles(null);
    await listing.listFiles(6);
    expect(state.historyCalls[0]).toEqual({ peer: 'me', offsetId: 0, limit: HISTORY_PAGE });
    expect(state.historyCalls.every((call) => call.peer === 'me' && call.limit === HISTORY_PAGE)).toBe(true);
    expect(state.historyCalls.map((call) => call.offsetId)).toContain(6);
  });

  it('pages 120 files as 50, 50 and 20, with no file twice and none lost', async () => {
    history(range(1, 120), (id) => doc(`f${id}.txt`));
    const { cloud: listing } = await cloud();
    const first = await listing.listFiles(null);
    expect(first.files.map((file) => file.id)).toEqual(range(71, 120).reverse());
    expect(first.next).toBe(71);
    const second = await listing.listFiles(first.next);
    expect(second.files.map((file) => file.id)).toEqual(range(21, 70).reverse());
    const third = await listing.listFiles(second.next);
    expect(third.files.map((file) => file.id)).toEqual(range(1, 20).reverse());
    expect(third.next).toBeNull();
  });

  it('keeps the files of one history request that do not fit for the next call', async () => {
    // 100 files in one history request: the first 50 fit, the next call starts after the 50th.
    history(range(1, 100), (id) => doc(`f${id}.txt`));
    const { cloud: listing } = await cloud();
    const first = await listing.listFiles(null);
    expect(state.historyCalls).toHaveLength(1);
    expect(first.files).toHaveLength(FILES_PER_PAGE);
    expect(first.next).toBe(51);
    expect(await everything(listing)).toHaveLength(100);
  });

  it('lists every file exactly once across many pages of mixed messages', async () => {
    // 1,000 messages: a file in every third, a sticker in every seventh, text otherwise, and the index once.
    history(range(1, 1000), (id) => {
      if (id === 500) return doc(FOLDER_INDEX_NAME, 'application/json');
      if (id % 3 === 0) return doc(`f${id}.bin`);
      return id % 7 === 0 ? { type: 'sticker' } : null;
    });
    const { cloud: listing } = await cloud();
    const ids = (await everything(listing)).map((file) => file.id);
    const expected = range(1, 1000)
      .filter((id) => id % 3 === 0)
      .reverse();
    expect(ids).toEqual(expected);
  });

  it(`reads at most ${HISTORY_REQUESTS_PER_CALL} history requests a call, then says where to go on`, async () => {
    // 700 text messages and one file at the very bottom.
    state.history = [
      ...range(2, 701)
        .reverse()
        .map((id) => ({ id, date: DATE, media: null })),
      { id: 1, date: DATE, media: doc('bottom.txt') },
    ];
    const { cloud: listing } = await cloud();
    const first = await listing.listFiles(null);
    expect(state.historyCalls).toHaveLength(HISTORY_REQUESTS_PER_CALL);
    expect(first).toEqual({ files: [], next: 702 - HISTORY_REQUESTS_PER_CALL * HISTORY_PAGE });
    const second = await listing.listFiles(first.next);
    expect(second.files.map((file) => file.id)).toEqual([1]);
    expect(second.next).toBeNull();
  });

  it('ends with an empty page for an empty Saved Messages', async () => {
    const { cloud: listing } = await cloud();
    await expect(listing.listFiles(null)).resolves.toEqual({ files: [], next: null });
  });

  it('ends exactly at 50 files when they are the last, with one empty page after', async () => {
    history(range(1, FILES_PER_PAGE), (id) => doc(`f${id}.txt`));
    const { cloud: listing } = await cloud();
    const first = await listing.listFiles(null);
    expect(first.files).toHaveLength(FILES_PER_PAGE);
    await expect(listing.listFiles(first.next)).resolves.toEqual({ files: [], next: null });
  });

  it(`sits out a FLOOD_WAIT of up to ${FLOOD_WAIT_MAX_SECONDS} s once, then asks again`, async () => {
    history([1], () => doc('a.txt'));
    state.historyErrors = [new h.FloodError(FLOOD_WAIT_MAX_SECONDS)];
    const { cloud: listing, sleep } = await cloud();
    await expect(listing.listFiles(null)).resolves.toMatchObject({ files: [{ id: 1 }], next: null });
    expect(sleep).toHaveBeenCalledWith(FLOOD_WAIT_MAX_SECONDS * 1000);
  });

  it('says flood, with the wait, for a longer FLOOD_WAIT, without waiting', async () => {
    state.historyErrors = [new h.FloodError(FLOOD_WAIT_MAX_SECONDS + 1)];
    const { cloud: listing, sleep } = await cloud();
    const error = await listing.listFiles(null).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ListFilesError);
    expect((error as ListFilesError).failure).toEqual({ kind: 'flood', waitSeconds: FLOOD_WAIT_MAX_SECONDS + 1 });
    expect(sleep).not.toHaveBeenCalled();
  });

  it('waits only once a call: a second FLOOD_WAIT says flood', async () => {
    state.historyErrors = [new h.FloodError(5), new h.FloodError(7)];
    const { cloud: listing, sleep } = await cloud();
    await expect(listing.listFiles(null)).rejects.toMatchObject({ failure: { kind: 'flood', waitSeconds: 7 } });
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it('reads the wait of a flood error mtcute left unparsed', async () => {
    state.historyErrors = [new h.state.RpcLikeError(420, 'FLOOD_PREMIUM_WAIT_300')];
    const { cloud: listing } = await cloud();
    await expect(listing.listFiles(null)).rejects.toMatchObject({ failure: { kind: 'flood', waitSeconds: 300 } });
  });

  it.each([
    [401, 'AUTH_KEY_UNREGISTERED'],
    [401, 'SESSION_REVOKED'],
    [406, 'AUTH_KEY_DUPLICATED'],
  ])('says session-ended when Telegram answers %i %s', async (code, text) => {
    state.historyErrors = [new h.state.RpcLikeError(code, text)];
    const { cloud: listing } = await cloud();
    await expect(listing.listFiles(null)).rejects.toMatchObject({ failure: { kind: 'session-ended' } });
  });

  it('says network for anything else', async () => {
    for (const error of [
      new Error('WebSocket closed'),
      new h.state.RpcLikeError(500, 'INTERNAL'),
      new h.state.RpcLikeError(400, 'PEER_ID_INVALID'),
    ]) {
      state.historyErrors = [error];
      const { cloud: listing } = await cloud();
      await expect(listing.listFiles(null)).rejects.toMatchObject({
        name: 'ListFilesError',
        failure: { kind: 'network' },
      });
    }
  });

  it('says network when a later history request fails, returning nothing of the first', async () => {
    history(range(1, 300), () => null);
    state.historyErrors = [];
    const { cloud: listing } = await cloud();
    const getHistory = vi.spyOn(client(), 'getHistory');
    getHistory.mockImplementationOnce(async (peer, params) => {
      getHistory.mockRejectedValueOnce(new Error('dropped'));
      return h.FakeClient.prototype.getHistory.call(client(), peer, params);
    });
    await expect(listing.listFiles(null)).rejects.toMatchObject({ failure: { kind: 'network' } });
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
