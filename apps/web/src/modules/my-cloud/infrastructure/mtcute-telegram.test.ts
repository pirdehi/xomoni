import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QrSignInHandlers } from '../application/ports';
import { FILES_PER_PAGE, FOLDER_INDEX_NAME, ListFilesError, type CloudFile } from '../domain/files';
import { SaveError } from '../domain/saving';
import { HISTORY_PAGE, HISTORY_REQUESTS_PER_CALL } from './files-paging';
import { DOWNLOAD_STALL_MS, FLOOD_WAIT_MAX_SECONDS, RESUME_TIMEOUT_MS, mtcuteConnector } from './mtcute-telegram';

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

  /** What one `downloadAsIterable` call does. */
  type DownloadScript = {
    /** The sizes of the parts it yields, in order; their bytes are `bytes(offset…)`. */
    sizes: number[];
    /** Thrown after the parts. */
    error?: Error;
    /** After the parts it never answers again and ignores the abort signal, like mtcute stuck connecting. */
    hang?: boolean;
  };

  /** The bytes of a fake file from `offset`, the same whichever call reads them. */
  function bytes(offset: number, length: number): Uint8Array {
    return Uint8Array.from({ length }, (_, i) => (offset + i) % 251);
  }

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

    async getMessages(peer: unknown, id: number) {
      this.calls.push('getMessages');
      state.messageCalls.push({ peer, id });
      const next = state.messageErrors.shift();
      if (next === 'hang') return new Promise<never>(() => undefined);
      if (next) throw next;
      // mtcute answers null for a message that is gone (or of another chat).
      return [state.history.find((message) => message.id === id) ?? null];
    }

    downloadAsIterable(media: unknown, params: { offset?: number; abortSignal?: AbortSignal; stallTimeout?: number }) {
      this.calls.push('downloadAsIterable');
      const offset = params.offset ?? 0;
      state.downloadCalls.push({ media, offset, abortSignal: params.abortSignal, stallTimeout: params.stallTimeout });
      const script = state.downloads.shift() ?? { sizes: [] };
      return (async function* parts() {
        try {
          let at = offset;
          for (const size of script.sizes) {
            // mtcute rejects with the signal's reason; the adapter must turn any of them into AbortError.
            if (params.abortSignal?.aborted) throw new Error('aborted inside mtcute');
            yield bytes(at, size);
            at += size;
          }
          if (script.hang) await new Promise<never>(() => undefined);
          if (script.error) throw script.error;
        } finally {
          state.partsClosed += 1;
        }
      })();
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
    /** What the next `getMessages` calls do instead of answering, in order: throw, or never answer. */
    messageErrors: [] as (Error | 'hang')[],
    messageCalls: [] as { peer: unknown; id: number }[],
    /** What the next `downloadAsIterable` calls do, in order; with none left, a call yields nothing. */
    downloads: [] as DownloadScript[],
    downloadCalls: [] as { media: unknown; offset: number; abortSignal?: AbortSignal; stallTimeout?: number }[],
    /** How many of the downloads mtcute ran have stopped. */
    partsClosed: 0,
    reset() {
      state.clients.length = 0;
      state.history = [];
      state.historyErrors = [];
      state.historyCalls = [];
      state.messageErrors = [];
      state.messageCalls = [];
      state.downloads = [];
      state.downloadCalls = [];
      state.partsClosed = 0;
      state.script = { signIn: 'success', getMe: 'ok', importFails: false, logOutFails: false, premium: false };
    },
  };
  class FloodError extends RpcLikeError {
    constructor(readonly seconds: number) {
      super(420, 'FLOOD_WAIT_%d');
    }
  }
  return { state, FakeBase, FakeClient, FakeStorage, FloodError, bytes };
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

  it('sits the wait out with a timer by default', async () => {
    history([1], () => doc('a.txt'));
    state.historyErrors = [new h.FloodError(2)];
    const result = await mtcuteConnector(SETTINGS).resume('s');
    if (!result.ok) throw new Error('resume failed');
    vi.useFakeTimers();
    const listing = result.cloud.listFiles(null);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(state.historyCalls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    await expect(listing).resolves.toMatchObject({ files: [{ id: 1 }] });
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

describe('mtcuteConnector: downloadFile', () => {
  const DATE = new Date('2026-12-14T09:05:00Z');
  const PDF = { type: 'document', fileName: 'plan.pdf', mimeType: 'application/pdf', fileSize: 10_000 };
  const expired = () => new h.state.RpcLikeError(400, 'FILE_REFERENCE_EXPIRED');

  async function cloud(sleep = vi.fn((_ms: number) => Promise.resolve())) {
    const result = await mtcuteConnector(SETTINGS, { sleep }).resume('s');
    if (!result.ok) throw new Error('resume failed');
    return { cloud: result.cloud, sleep };
  }

  /** Reads a download to its end: the chunks it gave and what it rejected with (null when it finished). */
  async function drain(chunks: AsyncIterable<Uint8Array>) {
    const all: Uint8Array[] = [];
    try {
      for await (const chunk of chunks) all.push(chunk);
      return { chunks: all, error: null };
    } catch (error) {
      return { chunks: all, error };
    }
  }

  function joined(chunks: Uint8Array[]): Uint8Array {
    const all = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
    let at = 0;
    for (const chunk of chunks) {
      all.set(chunk, at);
      at += chunk.length;
    }
    return all;
  }

  /** The failure a download rejected with, checking it is a `SaveError`. */
  function failureOf(error: unknown) {
    expect(error).toBeInstanceOf(SaveError);
    return (error as SaveError).failure;
  }

  const signal = () => new AbortController().signal;

  beforeEach(() => {
    state.history = [{ id: 5, date: DATE, media: PDF }];
  });

  it('reads the message again from Saved Messages and streams its file in order, saying the bytes so far', async () => {
    state.downloads = [{ sizes: [4096, 4096, 1808] }];
    const { cloud: files } = await cloud();
    const controller = new AbortController();
    const onProgress = vi.fn<(receivedBytes: number) => void>();
    const { chunks, error } = await drain(files.downloadFile(5, { signal: controller.signal, onProgress }));
    expect(error).toBeNull();
    expect(chunks.map((chunk) => chunk.length)).toEqual([4096, 4096, 1808]);
    expect(joined(chunks)).toEqual(h.bytes(0, 10_000));
    expect(onProgress.mock.calls).toEqual([[4096], [8192], [10_000]]);
    expect(state.messageCalls).toEqual([{ peer: 'me', id: 5 }]);
    expect(state.downloadCalls).toEqual([
      { media: PDF, offset: 0, abortSignal: controller.signal, stallTimeout: DOWNLOAD_STALL_MS },
    ]);
  });

  it('asks nothing of Telegram until it is read', async () => {
    const { cloud: files } = await cloud();
    files.downloadFile(5, { signal: signal() });
    await Promise.resolve();
    expect(state.messageCalls).toHaveLength(0);
  });

  it.each(['photo', 'video', 'audio', 'voice', 'document'])('downloads a %s', async (type) => {
    state.history = [{ id: 1, date: DATE, media: { type, fileName: null, mimeType: 'x/y', fileSize: 3 } }];
    state.downloads = [{ sizes: [3] }];
    const { cloud: files } = await cloud();
    const { chunks, error } = await drain(files.downloadFile(1, { signal: signal() }));
    expect(error).toBeNull();
    expect(joined(chunks)).toEqual(h.bytes(0, 3));
  });

  it.each<[string, Record<string, unknown> | null | 'gone']>([
    ['a message that is gone, or of another chat', 'gone'],
    ['a text message', null],
    ['a sticker', { type: 'sticker' }],
    ['a contact', { type: 'contact' }],
    ['a poll', { type: 'poll' }],
    ['a web page preview', { type: 'webpage' }],
  ])('says not-found for %s, downloading nothing', async (_, media) => {
    state.history = media === 'gone' ? [] : [{ id: 5, date: DATE, media }];
    const { cloud: files } = await cloud();
    const { chunks, error } = await drain(files.downloadFile(5, { signal: signal() }));
    expect(failureOf(error)).toEqual({ kind: 'not-found' });
    expect(chunks).toHaveLength(0);
    expect(state.downloadCalls).toHaveLength(0);
  });

  it.each([
    ['Telegram', expired],
    ['mtcute', () => new Error('File ref expired!')],
  ])(
    'reads the message once more when %s says the file reference expired, going on from the bytes received',
    async (_, error) => {
      state.downloads = [{ sizes: [4096, 4096], error: error() }, { sizes: [1808] }];
      const { cloud: files } = await cloud();
      const onProgress = vi.fn<(receivedBytes: number) => void>();
      const result = await drain(files.downloadFile(5, { signal: signal(), onProgress }));
      expect(result.error).toBeNull();
      expect(joined(result.chunks)).toEqual(h.bytes(0, 10_000));
      expect(state.messageCalls).toEqual([
        { peer: 'me', id: 5 },
        { peer: 'me', id: 5 },
      ]);
      expect(state.downloadCalls.map((call) => call.offset)).toEqual([0, 8192]);
      expect(onProgress.mock.calls.at(-1)).toEqual([10_000]);
    },
  );

  it('says network when the reference expires a second time', async () => {
    state.downloads = [
      { sizes: [4096], error: expired() },
      { sizes: [4096], error: expired() },
    ];
    const { cloud: files } = await cloud();
    const { chunks, error } = await drain(files.downloadFile(5, { signal: signal() }));
    expect(failureOf(error)).toEqual({ kind: 'network' });
    expect(chunks).toHaveLength(2);
    expect(state.messageCalls).toHaveLength(2);
  });

  it('says network when the reference expires where Telegram could not go on (not at a 4 KB boundary)', async () => {
    state.downloads = [{ sizes: [100], error: expired() }];
    const { cloud: files } = await cloud();
    const { error } = await drain(files.downloadFile(5, { signal: signal() }));
    expect(failureOf(error)).toEqual({ kind: 'network' });
    expect(state.messageCalls).toHaveLength(1);
  });

  it('says not-found when the message is gone by the time the reference is renewed', async () => {
    state.downloads = [{ sizes: [4096], error: expired() }];
    const { cloud: files } = await cloud();
    const reading = drain(files.downloadFile(5, { signal: signal() }));
    state.history = [];
    const { chunks, error } = await reading;
    expect(failureOf(error)).toEqual({ kind: 'not-found' });
    expect(chunks).toHaveLength(1);
  });

  it(`sits out a FLOOD_WAIT of up to ${FLOOD_WAIT_MAX_SECONDS} s on reading the message once`, async () => {
    state.messageErrors = [new h.FloodError(FLOOD_WAIT_MAX_SECONDS)];
    state.downloads = [{ sizes: [10] }];
    const { cloud: files, sleep } = await cloud();
    const { error } = await drain(files.downloadFile(5, { signal: signal() }));
    expect(error).toBeNull();
    expect(sleep).toHaveBeenCalledWith(FLOOD_WAIT_MAX_SECONDS * 1000);
    expect(state.messageCalls).toHaveLength(2);
  });

  it.each([
    ['a longer FLOOD_WAIT', [new h.FloodError(FLOOD_WAIT_MAX_SECONDS + 1)], FLOOD_WAIT_MAX_SECONDS + 1, 0],
    ['a second FLOOD_WAIT', [new h.FloodError(5), new h.FloodError(7)], 7, 1],
  ])('says flood, with the wait, for %s on reading the message', async (_, errors, waitSeconds, sleeps) => {
    state.messageErrors = errors;
    const { cloud: files, sleep } = await cloud();
    const { error } = await drain(files.downloadFile(5, { signal: signal() }));
    expect(failureOf(error)).toEqual({ kind: 'flood', waitSeconds });
    expect(sleep).toHaveBeenCalledTimes(sleeps);
    expect(state.downloadCalls).toHaveLength(0);
  });

  it('says flood for a FLOOD_WAIT that stops the download itself', async () => {
    state.downloads = [{ sizes: [4096], error: new h.FloodError(3600) }];
    const { cloud: files, sleep } = await cloud();
    const { error } = await drain(files.downloadFile(5, { signal: signal() }));
    expect(failureOf(error)).toEqual({ kind: 'flood', waitSeconds: 3600 });
    expect(sleep).not.toHaveBeenCalled();
  });

  it.each([
    ['reading the message', () => (state.messageErrors = [new h.state.RpcLikeError(401, 'AUTH_KEY_UNREGISTERED')])],
    ['downloading', () => (state.downloads = [{ sizes: [], error: new h.state.RpcLikeError(401, 'SESSION_REVOKED') }])],
    [
      'downloading (406)',
      () => (state.downloads = [{ sizes: [], error: new h.state.RpcLikeError(406, 'AUTH_KEY_DUPLICATED') }]),
    ],
  ])('says session-ended when Telegram ends the session while %s', async (_, script) => {
    script();
    const { cloud: files } = await cloud();
    const { error } = await drain(files.downloadFile(5, { signal: signal() }));
    expect(failureOf(error)).toEqual({ kind: 'session-ended' });
  });

  it.each([
    ['a dropped connection while reading the message', () => (state.messageErrors = [new Error('WebSocket closed')])],
    ['a dropped connection', () => (state.downloads = [{ sizes: [4096], error: new Error('WebSocket closed') }])],
    ['a stalled download', () => (state.downloads = [{ sizes: [], error: new Error('Timeout') }])],
    [
      'an unknown file',
      () => (state.downloads = [{ sizes: [], error: new h.state.RpcLikeError(400, 'FILE_ID_INVALID') }]),
    ],
    ['a server error', () => (state.downloads = [{ sizes: [], error: new h.state.RpcLikeError(500, 'INTERNAL') }])],
  ])('says network for %s', async (_, script) => {
    script();
    const { cloud: files } = await cloud();
    const { error } = await drain(files.downloadFile(5, { signal: signal() }));
    expect(failureOf(error)).toEqual({ kind: 'network' });
  });

  it('rejects with AbortError at once, asking Telegram nothing, when already cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    const { cloud: files } = await cloud();
    const { error } = await drain(files.downloadFile(5, { signal: controller.signal }));
    expect(error).toMatchObject({ name: 'AbortError' });
    expect(state.messageCalls).toHaveLength(0);
  });

  it('rejects with AbortError when cancelled while Telegram has not answered for the message', async () => {
    state.messageErrors = ['hang'];
    const controller = new AbortController();
    const { cloud: files } = await cloud();
    const reading = drain(files.downloadFile(5, { signal: controller.signal }));
    await vi.waitFor(() => expect(state.messageCalls).toHaveLength(1));
    controller.abort();
    const { error } = await reading;
    expect(error).toMatchObject({ name: 'AbortError' });
    expect(error).not.toBeInstanceOf(SaveError);
    expect(state.downloadCalls).toHaveLength(0);
  });

  it('rejects with AbortError, not a failure, when cancelled during the download', async () => {
    state.downloads = [{ sizes: [4096, 4096, 1808] }];
    const controller = new AbortController();
    const { cloud: files } = await cloud();
    const onProgress = vi.fn(() => controller.abort());
    const { chunks, error } = await drain(files.downloadFile(5, { signal: controller.signal, onProgress }));
    expect(error).toMatchObject({ name: 'AbortError' });
    expect(error).not.toBeInstanceOf(SaveError);
    expect(chunks).toHaveLength(1);
  });

  it('rejects with AbortError at once even while mtcute, stuck connecting, misses the abort', async () => {
    state.downloads = [{ sizes: [4096], hang: true }];
    const controller = new AbortController();
    const { cloud: files } = await cloud();
    const reader = files.downloadFile(5, { signal: controller.signal })[Symbol.asyncIterator]();
    await expect(reader.next()).resolves.toMatchObject({ done: false });
    const next = reader.next();
    controller.abort();
    await expect(next).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('stops mtcute’s download when the reader stops early', async () => {
    state.downloads = [{ sizes: [4096, 4096, 1808] }];
    const { cloud: files } = await cloud();
    const received: Uint8Array[] = [];
    for await (const chunk of files.downloadFile(5, { signal: signal() })) {
      received.push(chunk);
      break;
    }
    expect(received).toHaveLength(1);
    await vi.waitFor(() => expect(state.partsClosed).toBe(1));
  });

  it('stops each download mtcute ran, the expired one too', async () => {
    state.downloads = [{ sizes: [4096], error: expired() }, { sizes: [1] }];
    const { cloud: files } = await cloud();
    await drain(files.downloadFile(5, { signal: signal() }));
    expect(state.partsClosed).toBe(2);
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
  'editMessage',
  'getHistory',
  'getMessages',
  'iterHistory',
  'searchMessages',
  'sendMedia',
]);
/**
 * Methods that take a file first: allowed only with `media`, the name the adapter gives only to the file of a message
 * it read from `'me'` (checked below).
 */
const SAVED_FILE_ONLY = new Set(['downloadAsIterable', 'downloadAsStream', 'downloadAsBuffer']);
/** Methods that send no chat at all but are needed for files (#701). */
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
    if (SAVED_FILE_ONLY.has(method)) {
      if (first.trim() !== 'media')
        problems.push(`client.${method}(${first.trim()}…) takes a file other than \`media\``);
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

  it('gives the name `media` only to the file of a message read from Saved Messages', () => {
    // Every value `media` takes, so `client.downloadAs…(media…)` can't download a file of another chat.
    const values = [...source.matchAll(/\bmedia\s*=(?!=)\s*([^;]+);/g)].map((match) => match[1]);
    expect(values.length).toBeGreaterThan(0);
    for (const value of values) {
      expect(value).toMatch(
        /^(message\??\.media|fileMediaOf\(message\)|await Promise\.race\(\[readMedia\(\), abort\.aborted\]\))$/,
      );
    }
    expect(source).toMatch(/const \[message\] = await client\.getMessages\('me', id\);/);
  });

  it('talks to Telegram through clients named `client` alone', () => {
    // Another name for a client, or a method taken off it, would slip past the check above. A call's result is fine.
    const alias =
      /\b(?:const|let|var)\s+(?:(?!client\b)\w+|\{[^}]*\}|\[[^\]]*\])\s*=\s*(?:client\b(?!\s*\??\.)|newClient\()/;
    expect(source.match(/new TelegramClient\(/g)).toHaveLength(1);
    expect(source).not.toMatch(alias);
    expect('const c = client;').toMatch(alias);
    expect('const { getDialogs } = client;').toMatch(alias);
    expect('let other = newClient(settings, false);').toMatch(alias);
    expect('const parts = client.downloadAsIterable(media);').not.toMatch(alias);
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
    expect(outsideAllowlist('client.downloadAsIterable(media, { offset })')).toEqual([]);
    expect(outsideAllowlist('client.downloadAsIterable(location)')).toHaveLength(1);
    expect(outsideAllowlist("client.downloadAsStream({ _: 'inputDocumentFileLocation', id })")).toHaveLength(1);
  });
});
