import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  InputMedia,
  Long,
  MtArgumentError,
  SearchFilters,
  tl,
  type ITelegramClient,
  type UploadedFile,
} from '@mtcute/core';
import * as mtcuteMethods from '@mtcute/core/methods.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QrSignInHandlers } from '../application/ports';
import { FILES_PER_PAGE, FOLDER_INDEX_NAME, ListFilesError, type CloudFile } from '../domain/files';
import { FOLDER_INDEX_CAPTION, FOLDER_INDEX_MAX_BYTES, FolderError, type FolderFailure } from '../domain/folders';
import { SaveError } from '../domain/saving';
import { UPLOAD_PART_BYTES, UploadError } from '../domain/upload';
import { HISTORY_PAGE, HISTORY_REQUESTS_PER_CALL } from './files-paging';
import {
  DOWNLOAD_STALL_MS,
  FILES_BY_ID_REQUEST,
  FLOOD_WAIT_MAX_SECONDS,
  INDEX_SEARCH_LIMIT,
  INDEX_SEARCH_REQUESTS,
  RESUME_TIMEOUT_MS,
  UPLOAD_STALL_MS,
  mtcuteConnector,
} from './mtcute-telegram';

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

  /** The chat of a message as mtcute gives it: Saved Messages is the person's own user (`isSelf`). */
  type FakeChat = { type: 'user' | 'chat'; isSelf?: boolean };

  /**
   * A message as the adapter reads it from mtcute: id, date, media (or null for text), and its chat, which only the
   * folder index's lookups read. A fake document's `bytes` are what `downloadAsBuffer` gives for it.
   */
  type FakeMessage = { id: number; date: Date; media: Record<string, unknown> | null; chat?: FakeChat };

  /** A page of search results as mtcute gives it: the messages, newest first, the last one's id as `next`. */
  type SearchPage = FakeMessage[] & { total: number; next?: number };

  /** What one `downloadAsIterable` call does. */
  type DownloadScript = {
    /** The sizes of the parts it yields, in order; their bytes are `bytes(offset…)`. */
    sizes: number[];
    /** Thrown after the parts. */
    error?: Error;
    /** After the parts it never answers again and ignores the abort signal, like mtcute stuck connecting. */
    hang?: boolean;
  };

  /** What the adapter gives mtcute's `uploadFile`. */
  type UploadParams = {
    file: ReadableStream<Uint8Array>;
    fileName?: string;
    fileMime?: string;
    fileSize?: number;
    partSize?: number;
    abortSignal?: AbortSignal;
    progressCallback?: (uploaded: number, total: number) => void;
  };

  /** What one `uploadFile` call does; with none left, it takes the whole stream and answers. */
  type UploadScript = {
    /** Waits this long before each part, so a test can follow the parts with fake timers. */
    partDelayMs?: number;
    /** Never answers, and ignores the abort signal, once it has taken this many parts: mtcute stuck connecting. */
    hangAfterParts?: number;
    /** Rejects with `error` instead of taking part number `part` (0 first). */
    failAt?: { part: number; error: Error };
    /** Reports one more part a moment after it rejects, as mtcute's other parts still running do. */
    lateProgress?: boolean;
    /** The type mtcute's uploaded file says, as mtcute puts `audio/ogg` for `audio/opus`. */
    mime?: string;
  };

  /**
   * What one `sendMedia` call does; with none left, it answers with the new message: rejects, never answers, waits for
   * `gate` (then rejects with `error` when set), or answers with a message of this `media`.
   */
  type SendScript = Error | 'hang' | { gate: Promise<void>; error?: Error } | { media: Record<string, unknown> };

  /** When the fake Telegram makes a message. */
  const SENT_AT = new Date('2026-12-14T10:00:00Z');

  /** The chat of every message the fake Telegram makes: the person's own, Saved Messages. */
  const SELF: FakeChat = { type: 'user', isSelf: true };

  /** `messages` as a page of search results. */
  function pageOf(messages: FakeMessage[]): SearchPage {
    return Object.assign([...messages], { total: messages.length, next: messages.at(-1)?.id });
  }

  /** The bytes of a fake file from `offset`, the same whichever call reads them. */
  function bytes(offset: number, length: number): Uint8Array<ArrayBuffer> {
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

    async getMessages(peer: unknown, id: number | number[]) {
      this.calls.push('getMessages');
      state.messageCalls.push({ peer, id });
      const next = state.messageErrors.shift();
      if (next === 'hang') return new Promise<never>(() => undefined);
      if (next) throw next;
      // mtcute answers null for a message that is gone (or of another chat).
      return (Array.isArray(id) ? id : [id]).map(
        (each) => state.history.find((message) => message.id === each) ?? null,
      );
    }

    /**
     * Telegram's search as the adapter uses it: the next scripted page, else the documents of `history` whose name
     * holds the query (any case), older than `offset`, newest first, at most `limit`.
     */
    async searchMessages(params: { query?: string; offset?: number; limit?: number }) {
      this.calls.push('searchMessages');
      state.searchCalls.push(params);
      const error = state.searchErrors.shift();
      if (error) throw error;
      const scripted = state.searchPages.shift();
      if (scripted) return pageOf(scripted);
      const query = (params.query ?? '').toLowerCase();
      const offset = params.offset ?? 0;
      const found = state.history.filter((message) => {
        const name = message.media?.fileName;
        return (
          message.media?.type === 'document' &&
          typeof name === 'string' &&
          name.toLowerCase().includes(query) &&
          (offset === 0 || message.id < offset)
        );
      });
      return pageOf(found.slice(0, params.limit ?? 100));
    }

    async downloadAsBuffer(media: { bytes?: Uint8Array }, params: unknown) {
      this.calls.push('downloadAsBuffer');
      state.bufferCalls.push({ media, params });
      const error = state.bufferErrors.shift();
      if (error) throw error;
      return media.bytes ?? new Uint8Array();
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

    async uploadFile(params: UploadParams) {
      this.calls.push('uploadFile');
      state.uploadCalls.push(params);
      const script = state.uploads.shift() ?? {};
      const reader = params.file.getReader();
      const parts: Uint8Array[] = [];
      let sent = 0;
      for (let part = 0; ; part += 1) {
        if (script.partDelayMs) await new Promise((resolve) => setTimeout(resolve, script.partDelayMs));
        if (script.hangAfterParts === part) await new Promise<never>(() => undefined);
        // mtcute rejects with the signal's reason; the adapter must turn any of them into AbortError.
        if (params.abortSignal?.aborted) throw new Error('aborted inside mtcute');
        if (script.failAt?.part === part) {
          const late = sent + 1;
          if (script.lateProgress) setTimeout(() => params.progressCallback?.(late, params.fileSize ?? -1), 0);
          throw script.failAt.error;
        }
        const { value, done } = await reader.read();
        if (done) break;
        parts.push(value);
        sent += value.length;
        params.progressCallback?.(sent, params.fileSize ?? -1);
      }
      state.received.push(parts);
      return {
        inputFile: { _: 'inputFile', id: state.uploadCalls.length, parts: parts.length, name: params.fileName },
        size: sent,
        mime: script.mime ?? params.fileMime,
      };
    }

    async sendMedia(...args: unknown[]) {
      this.calls.push('sendMedia');
      state.sendCalls.push(args);
      const script = state.sends.shift();
      if (script === 'hang') return new Promise<never>(() => undefined);
      if (script instanceof Error) throw script;
      if (script && 'gate' in script) {
        await script.gate;
        if (script.error) throw script.error;
      }
      const media = args[1] as {
        fileName?: string;
        fileMime?: string;
        file: { size: number; mime: string } | Uint8Array;
      };
      // An uploaded file (`uploadFile`), or bytes that mtcute uploads itself (the folder index).
      const { file } = media;
      const message: FakeMessage = {
        id: Math.max(0, state.lastId, ...state.history.map((each) => each.id)) + 1,
        date: SENT_AT,
        chat: SELF,
        media:
          script && 'media' in script
            ? script.media
            : file instanceof Uint8Array
              ? {
                  type: 'document',
                  fileName: media.fileName ?? null,
                  mimeType: media.fileMime,
                  fileSize: file.length,
                  bytes: file,
                }
              : {
                  type: 'document',
                  fileName: media.fileName ?? null,
                  mimeType: file.mime,
                  fileSize: file.size,
                },
      };
      state.lastId = message.id;
      state.history.unshift(message);
      return message;
    }

    async deleteMessagesById(peer: unknown, ids: number[]) {
      this.calls.push('deleteMessagesById');
      state.deleteCalls.push({ peer, ids });
      const error = state.deleteErrors.shift();
      if (error) throw error;
      state.history = state.history.filter((message) => !ids.includes(message.id));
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
    messageCalls: [] as { peer: unknown; id: number | number[] }[],
    /** Errors the next searches throw, in order. */
    searchErrors: [] as Error[],
    /** What the next searches answer, in order, whatever they ask; with none left, a search reads `history`. */
    searchPages: [] as FakeMessage[][],
    searchCalls: [] as { query?: string; offset?: number; limit?: number }[],
    /** Errors the next `downloadAsBuffer` calls throw, in order. */
    bufferErrors: [] as Error[],
    bufferCalls: [] as { media: unknown; params: unknown }[],
    /** The id of the last message the fake Telegram made: a new one gets a higher id, even after a delete. */
    lastId: 0,
    /** What the next `downloadAsIterable` calls do, in order; with none left, a call yields nothing. */
    downloads: [] as DownloadScript[],
    downloadCalls: [] as { media: unknown; offset: number; abortSignal?: AbortSignal; stallTimeout?: number }[],
    /** How many of the downloads mtcute ran have stopped. */
    partsClosed: 0,
    /** What the next `uploadFile` calls do, in order. */
    uploads: [] as UploadScript[],
    uploadCalls: [] as UploadParams[],
    /** The parts each finished `uploadFile` call took from its stream, in order. */
    received: [] as Uint8Array[][],
    /** What the next `sendMedia` calls do, in order. */
    sends: [] as SendScript[],
    sendCalls: [] as unknown[][],
    deleteCalls: [] as { peer: unknown; ids: number[] }[],
    /** Errors the next deletes throw, in order. */
    deleteErrors: [] as Error[],
    reset() {
      state.clients.length = 0;
      state.history = [];
      state.historyErrors = [];
      state.historyCalls = [];
      state.messageErrors = [];
      state.messageCalls = [];
      state.searchErrors = [];
      state.searchPages = [];
      state.searchCalls = [];
      state.bufferErrors = [];
      state.bufferCalls = [];
      state.lastId = 0;
      state.downloads = [];
      state.downloadCalls = [];
      state.partsClosed = 0;
      state.uploads = [];
      state.uploadCalls = [];
      state.received = [];
      state.sends = [];
      state.sendCalls = [];
      state.deleteCalls = [];
      state.deleteErrors = [];
      state.script = { signIn: 'success', getMe: 'ok', importFails: false, logOutFails: false, premium: false };
    },
  };
  class FloodError extends RpcLikeError {
    constructor(readonly seconds: number) {
      super(420, 'FLOOD_WAIT_%d');
    }
  }
  return { state, FakeBase, FakeClient, FakeStorage, FloodError, SELF, bytes };
});

vi.mock('@mtcute/web', async () => {
  // mtcute's own `InputMedia` factories and `MtArgumentError`, so the adapter builds what mtcute takes.
  const core: Record<string, unknown> = await vi.importActual('@mtcute/core');
  return {
    BaseTelegramClient: h.FakeBase,
    TelegramClient: h.FakeClient,
    MemoryStorage: h.FakeStorage,
    InputMedia: core.InputMedia,
    MtArgumentError: core.MtArgumentError,
    SearchFilters: core.SearchFilters,
  };
});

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

/** A FLOOD_PREMIUM_WAIT of `seconds`, parsed as mtcute parses it: text `FLOOD_PREMIUM_WAIT_%d`, the wait in `seconds`. */
const premiumFlood = (seconds: number) =>
  tl.RpcError.fromTl({ errorCode: 420, errorMessage: `FLOOD_PREMIUM_WAIT_${String(seconds)}` });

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

  it('treats a FLOOD_PREMIUM_WAIT as mtcute gives it as a FLOOD_WAIT: a short one sat out, a longer one flood', async () => {
    history([1], () => doc('a.txt'));
    state.historyErrors = [premiumFlood(5)];
    const { cloud: listing, sleep } = await cloud();
    await expect(listing.listFiles(null)).resolves.toMatchObject({ files: [{ id: 1 }] });
    expect(sleep).toHaveBeenCalledWith(5_000);
    state.historyErrors = [premiumFlood(FLOOD_WAIT_MAX_SECONDS + 1)];
    await expect(listing.listFiles(null)).rejects.toMatchObject({
      failure: { kind: 'flood', waitSeconds: FLOOD_WAIT_MAX_SECONDS + 1 },
    });
    expect(sleep).toHaveBeenCalledTimes(1);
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

  it('treats a FLOOD_PREMIUM_WAIT as mtcute gives it as a FLOOD_WAIT: sat out on the message, flood on the file', async () => {
    state.messageErrors = [premiumFlood(5)];
    state.downloads = [{ sizes: [4096], error: premiumFlood(3600) }];
    const { cloud: files, sleep } = await cloud();
    const { chunks, error } = await drain(files.downloadFile(5, { signal: signal() }));
    expect(sleep).toHaveBeenCalledWith(5_000);
    expect(chunks).toHaveLength(1);
    expect(failureOf(error)).toEqual({ kind: 'flood', waitSeconds: 3600 });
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

describe('mtcuteConnector: uploadFile', () => {
  const PART = UPLOAD_PART_BYTES;

  async function cloud(sleep = vi.fn((_ms: number) => Promise.resolve())) {
    const result = await mtcuteConnector(SETTINGS, { sleep }).resume('s');
    if (!result.ok) throw new Error('resume failed');
    return { cloud: result.cloud, sleep };
  }

  /** A file of `size` bytes (`bytes(0, size)`) from the computer. */
  const blob = (size: number, type = '') => new Blob([h.bytes(0, size)], { type });

  /**
   * A file on the disk as the browser reads it: counts the parts read, and can fail one, as when the file is deleted
   * (`NotFoundError`) or changed (`NotReadableError`) on the way, or come back short.
   */
  class DiskFile extends Blob {
    reads = 0;

    constructor(
      size: number,
      readonly trouble: { part: number; error?: Error; short?: boolean } | null = null,
    ) {
      super([h.bytes(0, size)]);
    }

    override slice(start?: number, end?: number, type?: string): Blob {
      const part = this.reads;
      this.reads += 1;
      const trouble = this.trouble?.part === part ? this.trouble : null;
      if (trouble?.short) return super.slice(start, (end ?? this.size) - 1, type);
      const error = trouble?.error;
      if (error) {
        return new (class extends Blob {
          override arrayBuffer(): Promise<ArrayBuffer> {
            return Promise.reject(error);
          }
        })();
      }
      return super.slice(start, end, type);
    }
  }

  /** A promise the test opens. */
  function gate() {
    let open: () => void = () => undefined;
    const promise = new Promise<void>((resolve) => {
      open = resolve;
    });
    return { promise, open };
  }

  /** The failure an upload rejected with, checking it is an `UploadError`. */
  function failureOf(error: unknown) {
    expect(error).toBeInstanceOf(UploadError);
    return (error as UploadError).failure;
  }

  const signal = () => new AbortController().signal;
  const rpc = (code: number, text: string) => new h.state.RpcLikeError(code, text);
  /** An error as mtcute makes it from Telegram's answer. */
  const telegram = (code: number, message: string) => tl.RpcError.fromTl({ errorCode: code, errorMessage: message });

  function joined(parts: readonly Uint8Array[]): Uint8Array {
    const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let at = 0;
    for (const part of parts) {
      all.set(part, at);
      at += part.length;
    }
    return all;
  }

  it('sends the file to Saved Messages as a document, and gives it back as the list shows it', async () => {
    const { cloud: files } = await cloud();
    const file = await files.uploadFile(blob(3 * PART + 1000, 'application/pdf'), 'Plan.pdf', { signal: signal() });
    expect(file).toEqual({
      id: 1,
      name: 'Plan.pdf',
      size: 3 * PART + 1000,
      mime: 'application/pdf',
      kind: 'pdf',
      date: '2026-12-14T10:00:00.000Z',
    });
    const page = await files.listFiles(null);
    expect(page.files[0]).toEqual(file);
  });

  it('uploads the parts first, then sends one message to `me`: the uploaded file as a document, with no option', async () => {
    const { cloud: files } = await cloud();
    await files.uploadFile(blob(10, 'image/jpeg'), 'Photo.jpg', { signal: signal() });
    expect(client().calls.filter((call) => call !== 'getMe')).toEqual(['importSession', 'uploadFile', 'sendMedia']);
    expect(state.sendCalls).toEqual([
      [
        'me',
        {
          type: 'document',
          fileName: 'Photo.jpg',
          file: { inputFile: { _: 'inputFile', id: 1, parts: 1, name: 'Photo.jpg' }, size: 10, mime: 'image/jpeg' },
        },
      ],
    ]);
  });

  it('gives mtcute the file as a stream, with its size and type and the name it is sent under', async () => {
    const { cloud: files } = await cloud();
    const person = new AbortController();
    await files.uploadFile(blob(PART + 1, 'image/jpeg'), 'photo\u202E\u200Bgpj.exe', { signal: person.signal });
    const [params] = state.uploadCalls;
    expect(params?.file).toBeInstanceOf(ReadableStream);
    expect(params).toMatchObject({ fileName: 'photogpj.exe', fileMime: 'image/jpeg', fileSize: PART + 1 });
    // mtcute picks the part size for the file's size.
    expect(params?.partSize).toBeUndefined();
    // Its own signal, which stops the parts once the upload is over too.
    expect(params?.abortSignal).toBeInstanceOf(AbortSignal);
    expect(params?.abortSignal).not.toBe(person.signal);
    expect(state.sendCalls[0]?.[1]).toMatchObject({ fileName: 'photogpj.exe' });
  });

  it('sends a file with no type as application/octet-stream', async () => {
    const { cloud: files } = await cloud();
    const file = await files.uploadFile(blob(10), 'data.bin', { signal: signal() });
    expect(state.uploadCalls[0]?.fileMime).toBe('application/octet-stream');
    expect(file).toMatchObject({ mime: 'application/octet-stream', kind: 'other' });
  });

  it('keeps the file’s own type where mtcute would put another (audio/opus as audio/ogg)', async () => {
    state.uploads = [{ mime: 'audio/ogg' }];
    const { cloud: files } = await cloud();
    const file = await files.uploadFile(blob(10, 'audio/opus'), 'talk.opus', { signal: signal() });
    expect(state.sendCalls[0]?.[1]).toMatchObject({ file: { mime: 'audio/opus' } });
    expect(file.mime).toBe('audio/opus');
  });

  it('sends a file named as the folder index as its second copy, which the list shows (S701-14)', async () => {
    const { cloud: files } = await cloud();
    const file = await files.uploadFile(blob(2, 'application/json'), FOLDER_INDEX_NAME, { signal: signal() });
    expect(file.name).toBe('xomoni-my-cloud (2).json');
    expect((await files.listFiles(null)).files).toEqual([file]);
  });

  it('reads the file from the disk one part at a time, as mtcute takes them, and sends its bytes as they are', async () => {
    const { cloud: files } = await cloud();
    const file = new DiskFile(3 * PART + 5);
    const readsAtProgress: number[] = [];
    await files.uploadFile(file, 'big.bin', {
      signal: signal(),
      onProgress: () => readsAtProgress.push(file.reads),
    });
    expect(readsAtProgress).toEqual([1, 2, 3, 4]);
    const [parts = []] = state.received;
    expect(parts.map((part) => part.length)).toEqual([PART, PART, PART, 5]);
    expect(joined(parts)).toEqual(h.bytes(0, 3 * PART + 5));
  });

  it('reports the bytes Telegram has taken, as mtcute counts them', async () => {
    const { cloud: files } = await cloud();
    const onProgress = vi.fn();
    await files.uploadFile(blob(2 * PART + 7), 'a.bin', { signal: signal(), onProgress });
    expect(onProgress.mock.calls).toEqual([[PART], [2 * PART], [2 * PART + 7]]);
  });

  it('describes the file from what was sent should Telegram make it something the list doesn’t show', async () => {
    state.sends = [{ media: { type: 'sticker' } }];
    const { cloud: files } = await cloud();
    const file = await files.uploadFile(blob(4, 'image/webp'), 'cat.webp', { signal: signal() });
    expect(file).toEqual({
      id: 1,
      name: 'cat.webp',
      size: 4,
      mime: 'image/webp',
      kind: 'picture',
      date: '2026-12-14T10:00:00.000Z',
    });
  });

  it('refuses an empty file without sending anything', async () => {
    const { cloud: files } = await cloud();
    const error = await files.uploadFile(blob(0), 'empty.txt', { signal: signal() }).catch((e: unknown) => e);
    expect(failureOf(error)).toEqual({ kind: 'refused' });
    expect(state.uploadCalls).toHaveLength(0);
    expect(state.sendCalls).toHaveLength(0);
  });

  describe('cancelling', () => {
    it('rejects with AbortError and sends nothing when cancelled before it starts', async () => {
      const { cloud: files } = await cloud();
      await expect(files.uploadFile(blob(10), 'a.bin', { signal: AbortSignal.abort() })).rejects.toMatchObject({
        name: 'AbortError',
      });
      expect(state.uploadCalls).toHaveLength(0);
      expect(state.sendCalls).toHaveLength(0);
    });

    it('stops the parts at once and sends no message, even with mtcute stuck', async () => {
      state.uploads = [{ hangAfterParts: 1 }];
      const { cloud: files } = await cloud();
      const controller = new AbortController();
      const onProgress = vi.fn();
      const uploading = files.uploadFile(blob(3 * PART), 'a.bin', { signal: controller.signal, onProgress });
      await vi.waitFor(() => expect(onProgress).toHaveBeenCalledWith(PART));
      controller.abort();
      await expect(uploading).rejects.toMatchObject({ name: 'AbortError', message: 'The upload was cancelled.' });
      expect(state.uploadCalls[0]?.abortSignal?.aborted).toBe(true);
      expect(state.sendCalls).toHaveLength(0);
    });

    it('sends no message when cancelled as the last part goes', async () => {
      const { cloud: files } = await cloud();
      const controller = new AbortController();
      const uploading = files.uploadFile(blob(2 * PART), 'a.bin', {
        signal: controller.signal,
        onProgress: (sent) => {
          if (sent === 2 * PART) controller.abort();
        },
      });
      await expect(uploading).rejects.toMatchObject({ name: 'AbortError' });
      expect(state.sendCalls).toHaveLength(0);
    });

    it('rejects at once while Telegram makes the message, then deletes it when it comes', async () => {
      const sending = gate();
      state.sends = [{ gate: sending.promise }];
      const { cloud: files } = await cloud();
      const controller = new AbortController();
      const uploading = files.uploadFile(blob(10), 'a.bin', { signal: controller.signal });
      await vi.waitFor(() => expect(state.sendCalls).toHaveLength(1));
      controller.abort();
      await expect(uploading).rejects.toMatchObject({ name: 'AbortError' });
      expect(state.deleteCalls).toEqual([]);
      sending.open();
      await vi.waitFor(() => expect(state.deleteCalls).toEqual([{ peer: 'me', ids: [1] }]));
      expect(state.history).toEqual([]);
    });

    it('deletes nothing when the message it gave up on fails after all', async () => {
      const sending = gate();
      state.sends = [{ gate: sending.promise, error: rpc(400, 'MEDIA_INVALID') }];
      const { cloud: files } = await cloud();
      const controller = new AbortController();
      const uploading = files.uploadFile(blob(10), 'a.bin', { signal: controller.signal });
      await vi.waitFor(() => expect(state.sendCalls).toHaveLength(1));
      controller.abort();
      await expect(uploading).rejects.toMatchObject({ name: 'AbortError' });
      sending.open();
      await new Promise((resolve) => setTimeout(resolve, 5));
      expect(state.deleteCalls).toEqual([]);
    });

    it('rejects at once and sends nothing more when cancelled while it sits out a FLOOD_WAIT', async () => {
      state.sends = [new h.FloodError(30)];
      const { cloud: files, sleep } = await cloud(vi.fn(() => new Promise<void>(() => undefined)));
      const controller = new AbortController();
      const uploading = files.uploadFile(blob(10), 'a.bin', { signal: controller.signal });
      await vi.waitFor(() => expect(sleep).toHaveBeenCalledWith(30_000));
      controller.abort();
      await expect(uploading).rejects.toMatchObject({ name: 'AbortError' });
      expect(state.sendCalls).toHaveLength(1);
    });
  });

  describe('a stalled upload', () => {
    it(`stops as network after ${UPLOAD_STALL_MS / 1000} s without a part taken, and stops mtcute’s parts`, async () => {
      state.uploads = [{ hangAfterParts: 1 }];
      const { cloud: files } = await cloud();
      vi.useFakeTimers();
      let settled = false;
      const uploading = files
        .uploadFile(blob(2 * PART), 'a.bin', { signal: signal() })
        .catch((error: unknown) => error)
        .finally(() => (settled = true));
      await vi.advanceTimersByTimeAsync(UPLOAD_STALL_MS - 1);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(failureOf(await uploading)).toEqual({ kind: 'network' });
      expect(state.uploadCalls[0]?.abortSignal?.aborted).toBe(true);
      expect(state.sendCalls).toHaveLength(0);
    });

    it('waits as long as parts keep coming, however long the whole takes', async () => {
      state.uploads = [{ partDelayMs: UPLOAD_STALL_MS - 1000 }];
      const { cloud: files } = await cloud();
      vi.useFakeTimers();
      const uploading = files.uploadFile(blob(3 * PART + 1), 'a.bin', { signal: signal() });
      await vi.advanceTimersByTimeAsync(5 * UPLOAD_STALL_MS);
      await expect(uploading).resolves.toMatchObject({ name: 'a.bin', size: 3 * PART + 1 });
    });

    it('stops as network when Telegram doesn’t answer the message, and deletes it should it come later', async () => {
      const sending = gate();
      state.sends = [{ gate: sending.promise }];
      const { cloud: files } = await cloud();
      vi.useFakeTimers();
      const uploading = files.uploadFile(blob(10), 'a.bin', { signal: signal() }).catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(UPLOAD_STALL_MS);
      expect(failureOf(await uploading)).toEqual({ kind: 'network' });
      sending.open();
      await vi.waitFor(() => expect(state.deleteCalls).toEqual([{ peer: 'me', ids: [1] }]));
    });
  });

  describe('when Telegram pushes back', () => {
    it(`sits out a FLOOD_WAIT of up to ${FLOOD_WAIT_MAX_SECONDS} s on the message once, then sends it again, the parts kept`, async () => {
      state.sends = [new h.FloodError(FLOOD_WAIT_MAX_SECONDS)];
      const { cloud: files, sleep } = await cloud();
      await expect(files.uploadFile(blob(10), 'a.bin', { signal: signal() })).resolves.toMatchObject({ id: 1 });
      expect(sleep).toHaveBeenCalledWith(FLOOD_WAIT_MAX_SECONDS * 1000);
      expect(state.uploadCalls).toHaveLength(1);
      expect(state.sendCalls).toHaveLength(2);
    });

    it.each([
      ['a longer FLOOD_WAIT', [new h.FloodError(FLOOD_WAIT_MAX_SECONDS + 1)], FLOOD_WAIT_MAX_SECONDS + 1, 0],
      ['a second FLOOD_WAIT', [new h.FloodError(5), new h.FloodError(7)], 7, 1],
      ['a longer FLOOD_PREMIUM_WAIT, as mtcute gives it', [telegram(420, 'FLOOD_PREMIUM_WAIT_90')], 90, 0],
    ])('says flood, with the wait, for %s on the message', async (_, errors, waitSeconds, sleeps) => {
      state.sends = errors;
      const { cloud: files, sleep } = await cloud();
      const error = await files.uploadFile(blob(10), 'a.bin', { signal: signal() }).catch((e: unknown) => e);
      expect(failureOf(error)).toEqual({ kind: 'flood', waitSeconds });
      expect(sleep).toHaveBeenCalledTimes(sleeps);
      expect(state.history).toEqual([]);
    });

    it('sits out a short FLOOD_PREMIUM_WAIT as mtcute gives it', async () => {
      state.sends = [telegram(420, 'FLOOD_PREMIUM_WAIT_5')];
      const { cloud: files, sleep } = await cloud();
      await expect(files.uploadFile(blob(10), 'a.bin', { signal: signal() })).resolves.toMatchObject({ id: 1 });
      expect(sleep).toHaveBeenCalledWith(5000);
    });

    it('says flood for a flood that stops the parts', async () => {
      state.uploads = [{ failAt: { part: 1, error: new h.FloodError(3600) } }];
      const { cloud: files, sleep } = await cloud();
      const error = await files.uploadFile(blob(2 * PART), 'a.bin', { signal: signal() }).catch((e: unknown) => e);
      expect(failureOf(error)).toEqual({ kind: 'flood', waitSeconds: 3600 });
      expect(sleep).not.toHaveBeenCalled();
      expect(state.sendCalls).toHaveLength(0);
    });

    it.each([
      ['the parts', 'upload', rpc(401, 'AUTH_KEY_UNREGISTERED')],
      ['the message', 'send', rpc(401, 'SESSION_REVOKED')],
      ['the message (406)', 'send', rpc(406, 'AUTH_KEY_DUPLICATED')],
      ['the message, as mtcute gives it', 'send', telegram(401, 'AUTH_KEY_UNREGISTERED')],
    ] as const)('says session-ended when Telegram ends the session during %s', async (_, where, error) => {
      if (where === 'upload') state.uploads = [{ failAt: { part: 0, error } }];
      else state.sends = [error];
      const { cloud: files } = await cloud();
      const rejected = await files.uploadFile(blob(10), 'a.bin', { signal: signal() }).catch((e: unknown) => e);
      expect(failureOf(rejected)).toEqual({ kind: 'session-ended' });
    });

    it.each([
      ['FILE_PARTS_INVALID', 'send', rpc(400, 'FILE_PARTS_INVALID')],
      ['FILE_PART_3_MISSING', 'send', rpc(400, 'FILE_PART_3_MISSING')],
      ['FILE_PART_0_INVALID', 'upload', rpc(400, 'FILE_PART_0_INVALID')],
      ['FILE_PART_TOO_BIG', 'upload', rpc(400, 'FILE_PART_TOO_BIG')],
      ['FILE_PART_SIZE_INVALID', 'upload', rpc(400, 'FILE_PART_SIZE_INVALID')],
      ['MEDIA_EMPTY', 'send', rpc(400, 'MEDIA_EMPTY')],
      ['MEDIA_INVALID, as mtcute gives it', 'send', telegram(400, 'MEDIA_INVALID')],
      ['PREMIUM_ACCOUNT_REQUIRED', 'send', rpc(403, 'PREMIUM_ACCOUNT_REQUIRED')],
      [
        'mtcute’s own “File is too large”',
        'upload',
        new MtArgumentError('File is too large (max 4000 parts, got 4001)'),
      ],
    ] as const)('says refused for %s', async (_, where, error) => {
      if (where === 'upload') state.uploads = [{ failAt: { part: 0, error } }];
      else state.sends = [error];
      const { cloud: files } = await cloud();
      const rejected = await files.uploadFile(blob(10), 'a.bin', { signal: signal() }).catch((e: unknown) => e);
      expect(failureOf(rejected)).toEqual({ kind: 'refused' });
    });

    it.each([
      ['a closed connection during the parts', 'upload', new Error('WebSocket closed')],
      ['an internal error on the message', 'send', rpc(500, 'INTERNAL')],
      ['a timeout on the message', 'send', rpc(-503, 'Timeout')],
      ['anything else', 'send', new TypeError('x is undefined')],
    ] as const)('says network for %s', async (_, where, error) => {
      if (where === 'upload') state.uploads = [{ failAt: { part: 0, error } }];
      else state.sends = [error];
      const { cloud: files } = await cloud();
      const rejected = await files.uploadFile(blob(10), 'a.bin', { signal: signal() }).catch((e: unknown) => e);
      expect(failureOf(rejected)).toEqual({ kind: 'network' });
    });

    it('stops mtcute’s other parts once one fails, and reports no more progress', async () => {
      state.uploads = [{ failAt: { part: 1, error: rpc(400, 'FILE_PART_1_MISSING') }, lateProgress: true }];
      const { cloud: files } = await cloud();
      const onProgress = vi.fn();
      const error = await files
        .uploadFile(blob(3 * PART), 'a.bin', { signal: signal(), onProgress })
        .catch((e: unknown) => e);
      expect(failureOf(error)).toEqual({ kind: 'refused' });
      expect(state.uploadCalls[0]?.abortSignal?.aborted).toBe(true);
      await new Promise((resolve) => setTimeout(resolve, 5));
      expect(onProgress.mock.calls).toEqual([[PART]]);
    });
  });

  describe('a file the browser can’t read', () => {
    it.each([
      [
        'deleted from the computer on the way (NotFoundError)',
        { part: 1, error: new DOMException('x', 'NotFoundError') },
      ],
      ['changed on the way (NotReadableError)', { part: 0, error: new DOMException('x', 'NotReadableError') }],
      ['read back short', { part: 2, short: true }],
    ])('says unreadable for a file %s, and sends no message', async (_, trouble) => {
      const { cloud: files } = await cloud();
      const file = new DiskFile(3 * PART, trouble);
      const error = await files.uploadFile(file, 'a.bin', { signal: signal() }).catch((e: unknown) => e);
      expect(failureOf(error)).toEqual({ kind: 'unreadable' });
      expect(state.sendCalls).toHaveLength(0);
    });
  });
});

describe('mtcuteConnector: the folder index', () => {
  const DATE = new Date('2026-12-14T09:05:00Z');
  /** An index with a Persian name, a half-space and an emoji: read back byte for byte. */
  const INDEX =
    '{"app":"xomoni-my-cloud","version":1,"folders":[{"id":"f00000000001","name":"گزارش\u200Cها 📁","files":[3]}]}';
  const OLDER = '{"app":"xomoni-my-cloud","version":1,"folders":[]}';
  const MAX = FOLDER_INDEX_MAX_BYTES;
  const utf8 = (text: string) => new TextEncoder().encode(text);

  type Chat = { type: 'user' | 'chat'; isSelf?: boolean };

  /** A message of Saved Messages holding a file: by default the folder index, holding `INDEX`. */
  function saved(
    id: number,
    options: {
      name?: string | null;
      bytes?: Uint8Array;
      size?: number;
      noSize?: boolean;
      type?: string;
      chat?: Chat;
    } = {},
  ) {
    const bytes = options.bytes ?? utf8(INDEX);
    return {
      id,
      date: DATE,
      chat: options.chat ?? h.SELF,
      media: {
        type: options.type ?? 'document',
        fileName: options.name === undefined ? FOLDER_INDEX_NAME : options.name,
        mimeType: 'application/json',
        fileSize: options.noSize ? undefined : (options.size ?? bytes.length),
        bytes,
      },
    };
  }

  async function cloud(sleep = vi.fn((_ms: number) => Promise.resolve())) {
    const result = await mtcuteConnector(SETTINGS, { sleep }).resume('s');
    if (!result.ok) throw new Error('resume failed');
    return { folders: result.cloud, sleep };
  }

  /** The failure a call rejected with, checking it is a `FolderError`. */
  function failureOf(error: unknown) {
    expect(error).toBeInstanceOf(FolderError);
    return (error as FolderError).failure;
  }

  const rpc = (code: number, text: string) => new h.state.RpcLikeError(code, text);
  /** An error as mtcute makes it from Telegram's answer. */
  const telegram = (code: number, message: string) => tl.RpcError.fromTl({ errorCode: code, errorMessage: message });
  const ids = () => state.history.map((message) => message.id);

  describe('loadFolderIndex', () => {
    it('searches Saved Messages alone for documents by the index’s exact name, and reads the newest', async () => {
      state.history = [
        saved(30),
        saved(25, { name: `${FOLDER_INDEX_NAME}.bak`, bytes: utf8('backup') }),
        saved(20, { bytes: utf8(OLDER) }),
      ];
      const { folders } = await cloud();
      await expect(folders.loadFolderIndex()).resolves.toEqual({ id: 30, text: INDEX });
      expect(state.searchCalls).toEqual([
        {
          chatId: 'me',
          query: FOLDER_INDEX_NAME,
          filter: { _: 'inputMessagesFilterDocument' },
          offset: 0,
          limit: INDEX_SEARCH_LIMIT,
        },
      ]);
      expect(state.bufferCalls).toEqual([
        { media: state.history[0]?.media, params: { stallTimeout: DOWNLOAD_STALL_MS } },
      ]);
    });

    it('answers null when Saved Messages holds no index, downloading nothing', async () => {
      state.history = [saved(5, { name: 'report.pdf' })];
      const { folders } = await cloud();
      await expect(folders.loadFolderIndex()).resolves.toBeNull();
      expect(state.searchCalls).toHaveLength(1);
      expect(state.bufferCalls).toEqual([]);
    });

    it.each([
      ['that name in another case', { name: 'XOMONI-MY-CLOUD.JSON' }],
      ['a longer name', { name: `${FOLDER_INDEX_NAME}.bak` }],
      ['a space before the name', { name: ` ${FOLDER_INDEX_NAME}` }],
      ['no name', { name: null }],
      ['a video of that name', { type: 'video' }],
      ['an audio file of that name', { type: 'audio' }],
    ])('never takes %s for the index', async (_, options) => {
      state.searchPages = [[saved(9, options)]];
      const { folders } = await cloud();
      await expect(folders.loadFolderIndex()).resolves.toBeNull();
      expect(state.bufferCalls).toEqual([]);
    });

    it.each([
      ['another person’s chat', { type: 'user', isSelf: false }],
      ['a group', { type: 'chat' }],
    ] as const)('never reads an index the search answers with from %s', async (_, chat) => {
      state.searchPages = [[saved(40, { chat })]];
      const { folders } = await cloud();
      await expect(folders.loadFolderIndex()).resolves.toBeNull();
      expect(state.bufferCalls).toEqual([]);
    });

    it('pages past other files that match, by the last message, to the index on a later page', async () => {
      const others = Array.from({ length: INDEX_SEARCH_LIMIT }, (_, i) =>
        saved(500 - i, { name: `${FOLDER_INDEX_NAME}.${String(i)}.bak` }),
      );
      state.searchPages = [others, [saved(50)]];
      const { folders } = await cloud();
      await expect(folders.loadFolderIndex()).resolves.toEqual({ id: 50, text: INDEX });
      expect(state.searchCalls.map((call) => call.offset)).toEqual([0, 401]);
    });

    it('takes the newest index of a page, in whatever order Telegram gives it', async () => {
      state.searchPages = [[saved(10, { bytes: utf8(OLDER) }), saved(12)]];
      const { folders } = await cloud();
      await expect(folders.loadFolderIndex()).resolves.toEqual({ id: 12, text: INDEX });
    });

    it(`fails as network after ${String(INDEX_SEARCH_REQUESTS)} pages without the index, rather than say there is none`, async () => {
      state.searchPages = Array.from({ length: INDEX_SEARCH_REQUESTS + 1 }, (_, page) => [
        saved(1000 - page, { name: 'other.json' }),
      ]);
      const { folders } = await cloud();
      const error = await folders.loadFolderIndex().catch((e: unknown) => e);
      expect(failureOf(error)).toEqual({ kind: 'network' });
      expect(state.searchCalls).toHaveLength(INDEX_SEARCH_REQUESTS);
      expect(state.bufferCalls).toEqual([]);
    });

    it(`gives a file over ${String(MAX)} bytes, or of no size, no text, and never downloads it`, async () => {
      const { folders } = await cloud();
      state.history = [saved(7, { size: MAX + 1 })];
      await expect(folders.loadFolderIndex()).resolves.toEqual({ id: 7, text: null });
      state.history = [saved(8, { noSize: true })];
      await expect(folders.loadFolderIndex()).resolves.toEqual({ id: 8, text: null });
      expect(state.bufferCalls).toEqual([]);
    });

    it(`reads a file of exactly ${String(MAX)} bytes`, async () => {
      state.history = [saved(7, { bytes: new Uint8Array(MAX).fill(0x20) })];
      const { folders } = await cloud();
      await expect(folders.loadFolderIndex()).resolves.toEqual({ id: 7, text: ' '.repeat(MAX) });
    });

    it('gives a file whose bytes run past the limit no text, whatever size it said', async () => {
      state.history = [saved(7, { bytes: new Uint8Array(MAX + 1).fill(0x20), size: 10 })];
      const { folders } = await cloud();
      await expect(folders.loadFolderIndex()).resolves.toEqual({ id: 7, text: null });
    });

    it.each([
      ['a byte that starts no character', [0x7b, 0xff, 0x7d]],
      ['a character cut short', [0x7b, 0xd9]],
      ['an encoded surrogate', [0xed, 0xa0, 0x80]],
      ['an overlong slash', [0xc0, 0xaf]],
    ])('gives a file that isn’t UTF-8 (%s) no text', async (_, bytes) => {
      state.history = [saved(7, { bytes: Uint8Array.from(bytes) })];
      const { folders } = await cloud();
      await expect(folders.loadFolderIndex()).resolves.toEqual({ id: 7, text: null });
    });

    it(`sits out one FLOOD_WAIT of up to ${String(FLOOD_WAIT_MAX_SECONDS)} s among its requests, then asks again`, async () => {
      state.history = [saved(7)];
      state.searchErrors = [new h.FloodError(FLOOD_WAIT_MAX_SECONDS)];
      const { folders, sleep } = await cloud();
      await expect(folders.loadFolderIndex()).resolves.toEqual({ id: 7, text: INDEX });
      expect(sleep).toHaveBeenCalledWith(FLOOD_WAIT_MAX_SECONDS * 1000);
      expect(state.searchCalls).toHaveLength(2);
    });

    it.each([
      ['a longer FLOOD_WAIT', [new h.FloodError(FLOOD_WAIT_MAX_SECONDS + 1)], [], FLOOD_WAIT_MAX_SECONDS + 1, 0],
      ['a second FLOOD_WAIT, on the download', [new h.FloodError(5)], [new h.FloodError(7)], 7, 1],
      ['a longer FLOOD_PREMIUM_WAIT, as mtcute gives it', [premiumFlood(90)], [], 90, 0],
    ])('says flood, with the wait, for %s', async (_, searchErrors, bufferErrors, waitSeconds, sleeps) => {
      state.history = [saved(7)];
      state.searchErrors = searchErrors;
      state.bufferErrors = bufferErrors;
      const { folders, sleep } = await cloud();
      const error = await folders.loadFolderIndex().catch((e: unknown) => e);
      expect(failureOf(error)).toEqual({ kind: 'flood', waitSeconds });
      expect(sleep).toHaveBeenCalledTimes(sleeps);
    });

    it.each([
      ['the search', 'Telegram ends the session', rpc(401, 'AUTH_KEY_UNREGISTERED'), { kind: 'session-ended' }],
      [
        'the search',
        'Telegram ends the session, as mtcute says',
        telegram(401, 'SESSION_REVOKED'),
        { kind: 'session-ended' },
      ],
      ['the search', 'Telegram refuses it', rpc(400, 'SEARCH_QUERY_EMPTY'), { kind: 'network' }],
      ['the search', 'the connection closes', new Error('WebSocket closed'), { kind: 'network' }],
      ['the download', 'Telegram ends the session', rpc(401, 'SESSION_REVOKED'), { kind: 'session-ended' }],
      ['the download', 'it stalls', new Error('Timeout exceeded'), { kind: 'network' }],
    ] as const)('rejects with FolderError when, during %s, %s', async (where, _, error, failure) => {
      state.history = [saved(7)];
      if (where === 'the search') state.searchErrors = [error];
      else state.bufferErrors = [error];
      const { folders } = await cloud();
      expect(failureOf(await folders.loadFolderIndex().catch((e: unknown) => e))).toEqual(failure);
    });

    describe('below a message (`before`), to step back past a file of that name that isn’t My Cloud’s', () => {
      const FOREIGN = '{"app":"another-app"}';

      it('searches from `before` as Telegram’s offset, and reads the newest index below it', async () => {
        state.history = [saved(40, { bytes: utf8(FOREIGN) }), saved(30), saved(20, { bytes: utf8(OLDER) })];
        const { folders } = await cloud();
        await expect(folders.loadFolderIndex(40)).resolves.toEqual({ id: 30, text: INDEX });
        expect(state.searchCalls).toEqual([
          {
            chatId: 'me',
            query: FOLDER_INDEX_NAME,
            filter: { _: 'inputMessagesFilterDocument' },
            offset: 40,
            limit: INDEX_SEARCH_LIMIT,
          },
        ]);
        expect(state.bufferCalls).toEqual([
          { media: state.history[1]?.media, params: { stallTimeout: DOWNLOAD_STALL_MS } },
        ]);
      });

      it('steps back one file a call, as the page does, and deletes nothing', async () => {
        state.history = [saved(40, { bytes: utf8(FOREIGN) }), saved(30)];
        const { folders } = await cloud();
        await expect(folders.loadFolderIndex()).resolves.toEqual({ id: 40, text: FOREIGN });
        await expect(folders.loadFolderIndex(40)).resolves.toEqual({ id: 30, text: INDEX });
        await expect(folders.loadFolderIndex(30)).resolves.toBeNull();
        expect(state.searchCalls.map((call) => call.offset)).toEqual([0, 40, 30]);
        expect(state.deleteCalls).toEqual([]);
        expect(ids()).toEqual([40, 30]);
      });

      it('leaves out a result at or above `before`, should Telegram give one', async () => {
        state.searchPages = [[saved(45), saved(40), saved(35, { bytes: utf8(OLDER) })]];
        const { folders } = await cloud();
        await expect(folders.loadFolderIndex(40)).resolves.toEqual({ id: 35, text: OLDER });
      });

      it('pages below `before` by the last message, as from the newest', async () => {
        const others = Array.from({ length: INDEX_SEARCH_LIMIT }, (_, i) =>
          saved(300 - i, { name: `${FOLDER_INDEX_NAME}.${String(i)}.bak` }),
        );
        state.searchPages = [others, [saved(50)]];
        const { folders } = await cloud();
        await expect(folders.loadFolderIndex(301)).resolves.toEqual({ id: 50, text: INDEX });
        expect(state.searchCalls.map((call) => call.offset)).toEqual([301, 201]);
      });

      it('answers null when no index lies below `before`', async () => {
        state.history = [saved(40), saved(1)];
        const { folders } = await cloud();
        await expect(folders.loadFolderIndex(40)).resolves.toEqual({ id: 1, text: INDEX });
        await expect(folders.loadFolderIndex(1)).resolves.toBeNull();
        state.history = [saved(40)];
        await expect(folders.loadFolderIndex(40)).resolves.toBeNull();
        expect(state.bufferCalls).toHaveLength(1);
      });

      it.each([0, -5, 1.5, 2 ** 31, Number.NaN, Number.POSITIVE_INFINITY])(
        'finds none below %s, which is no message id, and asks Telegram nothing: 0 would search from the newest',
        async (before) => {
          state.history = [saved(30)];
          const { folders } = await cloud();
          await expect(folders.loadFolderIndex(before)).resolves.toBeNull();
          expect(state.searchCalls).toEqual([]);
          expect(state.messageCalls).toEqual([]);
        },
      );

      it('steps back to the index it has just sent, past a newer foreign file, when the search doesn’t show it yet', async () => {
        state.history = [saved(10, { bytes: utf8(OLDER) })];
        const { folders } = await cloud();
        const id = await folders.saveFolderIndex(INDEX, null);
        // Another app's file of that name arrives after it; the search shows that file and the older index, not the new one.
        state.history.unshift(saved(id + 1, { bytes: utf8(FOREIGN) }));
        state.searchPages = [
          [saved(id + 1, { bytes: utf8(FOREIGN) }), saved(10, { bytes: utf8(OLDER) })],
          [saved(10, { bytes: utf8(OLDER) })],
        ];
        await expect(folders.loadFolderIndex()).resolves.toEqual({ id: id + 1, text: FOREIGN });
        await expect(folders.loadFolderIndex(id + 1)).resolves.toEqual({ id, text: INDEX });
        // Read again from Saved Messages, not downloaded; the older index is never read, and nothing is deleted.
        expect(state.messageCalls).toEqual([{ peer: 'me', id }]);
        expect(state.bufferCalls).toHaveLength(1);
        expect(state.deleteCalls).toEqual([]);
      });

      it('steps back to the older index once Saved Messages no longer holds the one it sent', async () => {
        state.history = [saved(10, { bytes: utf8(OLDER) })];
        const { folders } = await cloud();
        const id = await folders.saveFolderIndex(INDEX, null);
        state.history = [saved(id + 1, { bytes: utf8(FOREIGN) }), saved(10, { bytes: utf8(OLDER) })];
        state.searchPages = [[saved(10, { bytes: utf8(OLDER) })]];
        await expect(folders.loadFolderIndex(id + 1)).resolves.toEqual({ id: 10, text: OLDER });
        expect(state.messageCalls).toEqual([{ peer: 'me', id }]);
      });

      it('never gives the index it has just sent when it isn’t below `before`', async () => {
        state.history = [saved(10, { bytes: utf8(OLDER) })];
        const { folders } = await cloud();
        const id = await folders.saveFolderIndex(INDEX, null);
        state.searchPages = [[saved(10, { bytes: utf8(OLDER) })], []];
        await expect(folders.loadFolderIndex(id)).resolves.toEqual({ id: 10, text: OLDER });
        await expect(folders.loadFolderIndex(5)).resolves.toBeNull();
        expect(state.messageCalls).toEqual([]);
      });

      it('rejects with FolderError as a load of the newest does', async () => {
        state.searchErrors = [rpc(401, 'AUTH_KEY_UNREGISTERED')];
        const { folders } = await cloud();
        const error = await folders.loadFolderIndex(40).catch((e: unknown) => e);
        expect(failureOf(error)).toEqual({ kind: 'session-ended' });
      });
    });

    describe('right after a save, when Telegram’s search may not show the new index yet', () => {
      it('finds the index it has just sent, read again from Saved Messages, without downloading it', async () => {
        const { folders } = await cloud();
        const id = await folders.saveFolderIndex(INDEX, null);
        state.searchPages = [[]];
        await expect(folders.loadFolderIndex()).resolves.toEqual({ id, text: INDEX });
        expect(state.messageCalls).toEqual([{ peer: 'me', id }]);
        expect(state.bufferCalls).toEqual([]);
      });

      it('takes the index it sent over an older one the search still shows', async () => {
        state.history = [saved(10, { bytes: utf8(OLDER) })];
        const { folders } = await cloud();
        const id = await folders.saveFolderIndex(INDEX, null);
        state.searchPages = [[saved(10, { bytes: utf8(OLDER) })]];
        await expect(folders.loadFolderIndex()).resolves.toEqual({ id, text: INDEX });
        expect(state.bufferCalls).toEqual([]);
      });

      it('takes a newer index the search shows: another device’s', async () => {
        const { folders } = await cloud();
        const id = await folders.saveFolderIndex(OLDER, null);
        state.history.unshift(saved(id + 5));
        await expect(folders.loadFolderIndex()).resolves.toEqual({ id: id + 5, text: INDEX });
      });

      it('reads the index it sent as Telegram keeps it once the search shows it', async () => {
        const { folders } = await cloud();
        const id = await folders.saveFolderIndex(INDEX, null);
        await expect(folders.loadFolderIndex()).resolves.toEqual({ id, text: INDEX });
        expect(state.bufferCalls).toHaveLength(1);
        expect(state.messageCalls).toEqual([]);
      });

      it('forgets the index it sent once Saved Messages no longer holds it', async () => {
        const { folders } = await cloud();
        await folders.saveFolderIndex(INDEX, null);
        state.history = [];
        state.searchPages = [[]];
        await expect(folders.loadFolderIndex()).resolves.toBeNull();
      });

      it('keeps it for its own connection alone', async () => {
        const first = await cloud();
        await first.folders.saveFolderIndex(INDEX, null);
        state.searchPages = [[]];
        const second = await cloud();
        await expect(second.folders.loadFolderIndex()).resolves.toBeNull();
      });
    });
  });

  describe('saveFolderIndex', () => {
    it('sends the index to Saved Messages under its name, as application/json, with the caption, and gives its id', async () => {
      state.history = [saved(41, { name: 'report.pdf' })];
      const { folders } = await cloud();
      await expect(folders.saveFolderIndex(INDEX, null)).resolves.toBe(42);
      expect(state.sendCalls).toEqual([
        [
          'me',
          {
            type: 'document',
            file: utf8(INDEX),
            fileName: FOLDER_INDEX_NAME,
            fileMime: 'application/json',
            caption: FOLDER_INDEX_CAPTION,
          },
        ],
      ]);
      expect(client().calls.filter((call) => call !== 'getMe')).toEqual(['importSession', 'sendMedia']);
    });

    it('deletes the index it replaces once the new one is sent, after reading it again from Saved Messages', async () => {
      state.history = [saved(10, { bytes: utf8(OLDER) })];
      const { folders } = await cloud();
      await expect(folders.saveFolderIndex(INDEX, 10)).resolves.toBe(11);
      expect(client().calls.slice(-3)).toEqual(['sendMedia', 'getMessages', 'deleteMessagesById']);
      expect(state.messageCalls).toEqual([{ peer: 'me', id: 10 }]);
      expect(state.deleteCalls).toEqual([{ peer: 'me', ids: [10] }]);
      expect(ids()).toEqual([11]);
      await expect(folders.loadFolderIndex()).resolves.toEqual({ id: 11, text: INDEX });
    });

    it.each([
      ['a file of another name', saved(10, { name: 'report.pdf' })],
      ['a file of that name in another case', saved(10, { name: 'XOMONI-MY-CLOUD.json' })],
      ['a video of that name', saved(10, { type: 'video' })],
      ['text', { id: 10, date: DATE, chat: h.SELF, media: null }],
      ['of another chat, should mtcute ever answer with one', saved(10, { chat: { type: 'user', isSelf: false } })],
    ])('never deletes a replaces id whose message is %s', async (_, message) => {
      state.history = [message];
      const { folders } = await cloud();
      await expect(folders.saveFolderIndex(INDEX, 10)).resolves.toBe(11);
      expect(state.deleteCalls).toEqual([]);
      expect(ids()).toEqual([11, 10]);
    });

    it('never deletes a replaces id whose message is gone', async () => {
      state.history = [saved(12, { name: 'report.pdf' })];
      const { folders } = await cloud();
      await expect(folders.saveFolderIndex(INDEX, 10)).resolves.toBe(13);
      expect(state.messageCalls).toEqual([{ peer: 'me', id: 10 }]);
      expect(state.deleteCalls).toEqual([]);
    });

    it('asks for nothing more with no index to replace, the message it has just sent, or an id that isn’t one', async () => {
      state.history = [saved(10)];
      const { folders } = await cloud();
      await expect(folders.saveFolderIndex(INDEX, null)).resolves.toBe(11);
      await expect(folders.saveFolderIndex(INDEX, 12)).resolves.toBe(12);
      for (const replaces of [0, -10, 1.5, 2 ** 31, Number.NaN]) await folders.saveFolderIndex(INDEX, replaces);
      expect(state.messageCalls).toEqual([]);
      expect(state.deleteCalls).toEqual([]);
      expect(ids()).toEqual([17, 16, 15, 14, 13, 12, 11, 10]);
    });

    it.each([
      ['reading the message it replaces', 'read'],
      ['deleting it', 'delete'],
    ])('resolves with the new id when %s fails, the old index left', async (_, where) => {
      state.history = [saved(10, { bytes: utf8(OLDER) })];
      if (where === 'read') state.messageErrors = [new Error('WebSocket closed')];
      else state.deleteErrors = [new h.FloodError(30)];
      const { folders, sleep } = await cloud();
      await expect(folders.saveFolderIndex(INDEX, 10)).resolves.toBe(11);
      expect(ids()).toEqual([11, 10]);
      expect(sleep).not.toHaveBeenCalled();
      await expect(folders.loadFolderIndex()).resolves.toEqual({ id: 11, text: INDEX });
    });

    it(`refuses text that is empty or over ${String(MAX)} bytes in UTF-8, before sending anything`, async () => {
      state.history = [saved(10)];
      const { folders } = await cloud();
      // The Persian letters take two bytes each: fewer characters than the limit, more bytes.
      for (const text of ['', 'x'.repeat(MAX + 1), 'ن'.repeat(MAX / 2 + 1)]) {
        expect(failureOf(await folders.saveFolderIndex(text, 10).catch((e: unknown) => e))).toEqual({
          kind: 'refused',
        });
      }
      expect(state.sendCalls).toEqual([]);
      expect(ids()).toEqual([10]);
    });

    it(`sends text of exactly ${String(MAX)} bytes`, async () => {
      const { folders } = await cloud();
      await expect(folders.saveFolderIndex('x'.repeat(MAX), null)).resolves.toBe(1);
    });

    it(`sits out a FLOOD_WAIT of up to ${String(FLOOD_WAIT_MAX_SECONDS)} s once, then sends the index again`, async () => {
      state.sends = [new h.FloodError(FLOOD_WAIT_MAX_SECONDS)];
      const { folders, sleep } = await cloud();
      await expect(folders.saveFolderIndex(INDEX, null)).resolves.toBe(1);
      expect(sleep).toHaveBeenCalledWith(FLOOD_WAIT_MAX_SECONDS * 1000);
      expect(state.sendCalls).toHaveLength(2);
    });

    it.each<[string, Error[], FolderFailure, number]>([
      ['a longer FLOOD_WAIT', [new h.FloodError(FLOOD_WAIT_MAX_SECONDS + 1)], { kind: 'flood', waitSeconds: 61 }, 0],
      ['a second FLOOD_WAIT', [new h.FloodError(5), new h.FloodError(7)], { kind: 'flood', waitSeconds: 7 }, 1],
      ['a longer FLOOD_PREMIUM_WAIT', [premiumFlood(90)], { kind: 'flood', waitSeconds: 90 }, 0],
      ['an ended session', [rpc(401, 'AUTH_KEY_UNREGISTERED')], { kind: 'session-ended' }, 0],
      ['an ended session (406)', [rpc(406, 'AUTH_KEY_DUPLICATED')], { kind: 'session-ended' }, 0],
      ['a file Telegram refuses', [telegram(400, 'MEDIA_INVALID')], { kind: 'refused' }, 0],
      ['a caption Telegram refuses', [rpc(400, 'MEDIA_CAPTION_TOO_LONG')], { kind: 'refused' }, 0],
      ['a 403', [rpc(403, 'CHAT_SEND_MEDIA_FORBIDDEN')], { kind: 'refused' }, 0],
      ['mtcute’s own refusal', [new MtArgumentError('File is too large')], { kind: 'refused' }, 0],
      ['an internal error', [rpc(500, 'INTERNAL')], { kind: 'network' }, 0],
      ['a closed connection', [new Error('WebSocket closed')], { kind: 'network' }, 0],
    ])('rejects with FolderError for %s, deleting nothing', async (_, errors, failure, sleeps) => {
      state.history = [saved(10)];
      state.sends = errors;
      const { folders, sleep } = await cloud();
      expect(failureOf(await folders.saveFolderIndex(INDEX, 10).catch((e: unknown) => e))).toEqual(failure);
      expect(sleep).toHaveBeenCalledTimes(sleeps);
      expect(state.deleteCalls).toEqual([]);
      expect(ids()).toEqual([10]);
    });
  });

  describe('filesById', () => {
    const pdf = (id: number) => ({
      id,
      date: DATE,
      media: { type: 'document', fileName: `f${String(id)}.pdf`, mimeType: 'application/pdf', fileSize: id },
    });
    const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

    it(`reads only Saved Messages, ${String(FILES_BY_ID_REQUEST)} ids a request, and gives the files newest first`, async () => {
      state.history = range(1, 250).reverse().map(pdf);
      // In no order: a folder keeps its files ascending, but a test shouldn't count on it.
      const asked = range(1, 250).sort((a, b) => ((a * 37) % 251) - ((b * 37) % 251));
      const { folders } = await cloud();
      const files = await folders.filesById(asked);
      expect(files.map((file) => file.id)).toEqual(range(1, 250).reverse());
      expect(state.messageCalls.map((call) => call.peer)).toEqual(['me', 'me', 'me']);
      expect(state.messageCalls.map((call) => (Array.isArray(call.id) ? call.id.length : 1))).toEqual([
        FILES_BY_ID_REQUEST,
        FILES_BY_ID_REQUEST,
        50,
      ]);
      expect(state.messageCalls.flatMap((call) => call.id)).toEqual(asked);
    });

    it('gives each file as the list shows it', async () => {
      state.history = [
        { id: 9, date: DATE, media: { type: 'photo', fileSize: 2048 } },
        {
          id: 8,
          date: DATE,
          media: {
            type: 'video',
            isAnimation: true,
            isRound: false,
            fileName: null,
            mimeType: 'video/mp4',
            fileSize: 7,
          },
        },
        pdf(3),
      ];
      const { folders } = await cloud();
      const listed = (await folders.listFiles(null)).files;
      expect(listed).toHaveLength(3);
      await expect(folders.filesById([3, 8, 9])).resolves.toEqual(listed);
    });

    it('leaves out a message that is gone, holds no file, or holds the folder index', async () => {
      state.history = [
        pdf(6),
        { id: 5, date: DATE, media: null },
        { id: 4, date: DATE, media: { type: 'sticker' } },
        saved(3),
      ];
      const { folders } = await cloud();
      const files = await folders.filesById([1, 3, 4, 5, 6]);
      expect(files.map((file) => file.id)).toEqual([6]);
    });

    it('asks once for an id given twice, and never for one that isn’t a message id', async () => {
      state.history = [pdf(3)];
      const { folders } = await cloud();
      const files = await folders.filesById([3, 3, 0, -1, 1.5, 2 ** 31, Number.NaN]);
      expect(files.map((file) => file.id)).toEqual([3]);
      expect(state.messageCalls).toEqual([{ peer: 'me', id: [3] }]);
    });

    it('answers no file for no id, without asking Telegram', async () => {
      const { folders } = await cloud();
      await expect(folders.filesById([])).resolves.toEqual([]);
      expect(state.messageCalls).toEqual([]);
    });

    it(`sits out one FLOOD_WAIT of up to ${String(FLOOD_WAIT_MAX_SECONDS)} s among its requests`, async () => {
      state.history = range(1, 150).reverse().map(pdf);
      state.messageErrors = [new h.FloodError(30)];
      const { folders, sleep } = await cloud();
      await expect(folders.filesById(range(1, 150))).resolves.toHaveLength(150);
      expect(sleep).toHaveBeenCalledExactlyOnceWith(30_000);
      expect(state.messageCalls).toHaveLength(3);
    });

    it.each([
      ['a longer FLOOD_WAIT', [new h.FloodError(FLOOD_WAIT_MAX_SECONDS + 1)], { kind: 'flood', waitSeconds: 61 }],
      ['a second FLOOD_WAIT', [new h.FloodError(5), new h.FloodError(7)], { kind: 'flood', waitSeconds: 7 }],
      ['an ended session', [rpc(401, 'SESSION_REVOKED')], { kind: 'session-ended' }],
      ['anything else', [new Error('WebSocket closed')], { kind: 'network' }],
    ])('rejects with ListFilesError for %s', async (_, errors, failure) => {
      state.history = [pdf(3)];
      state.messageErrors = errors;
      const { folders } = await cloud();
      const error = await folders.filesById([3]).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ListFilesError);
      expect((error as ListFilesError).failure).toEqual(failure);
    });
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
  'deleteMessagesById',
  'editMessage',
  'getHistory',
  'getMessages',
  'iterHistory',
  'sendMedia',
]);
/**
 * Searches, which take their chat as the `chatId` of their one argument (#702): allowed only as an object literal that
 * starts with `chatId: 'me'` and spreads nothing, so no other `chatId` can take its place. mtcute searches every
 * private chat when `chatId` is left out.
 */
const SAVED_MESSAGES_SEARCH = new Set(['searchMessages', 'iterSearchMessages']);
/**
 * Methods that take a file first: allowed only with `media`, the name the adapter gives only to the file of a message
 * it read from `'me'` (checked below).
 */
const SAVED_FILE_ONLY = new Set(['downloadAsIterable', 'downloadAsStream', 'downloadAsBuffer']);
/** Methods that send no chat at all but are needed for files (#701). */
const NO_CHAT = new Set(['uploadFile']);
/**
 * mtcute's options that name another chat or person, or send as or for someone else: a reply or comment elsewhere, a
 * quote, a story, a monoforum, another sender, a quick reply, a business connection, a thread, a schedule, the peer
 * an upload is made for, a search's sender. Saved Messages needs none of them.
 */
const ELSEWHERE =
  /\b(replyTo|commentTo|replyToStory|toMonoforumPeer|quote|quoteRich|sendAs|quickReply|businessConnectionId|threadId|schedule|uploadPeer|fromUser)\b/g;

/** `source` without its comments, which may name anything. */
function codeOf(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/** Every way `source` reaches beyond ADR-0069 §2, as readable lines; empty when it doesn't. */
function outsideAllowlist(source: string): string[] {
  const problems: string[] = [];
  const code = codeOf(source);
  for (const match of code.matchAll(ELSEWHERE)) problems.push(`${match[0]} reaches another chat`);
  // A message is sent only as a document; other media (a story, a forward…) can name another chat.
  for (const match of code.matchAll(/\bInputMedia\s*\.\s*(\w+)/g)) {
    if (match[1] !== 'document') problems.push(`InputMedia.${match[1] ?? ''} is not allowed`);
  }
  // A search's one argument, read whole: an object literal with no braces or calls inside.
  for (const match of source.matchAll(/\bclient\s*\.\s*(searchMessages|iterSearchMessages)\s*\(([^)]*)\)/g)) {
    const params = (match[2] ?? '').replace(/\s+/g, ' ').trim();
    const inMe = /^\{ chatId: 'me'(?:,[^{}]*)? ?\}$/.test(params) && !params.includes('...');
    if (!inMe || params.split(/\bchatId\b/).length > 2)
      problems.push(`client.${match[1] ?? ''}(${params}) searches beyond 'me'`);
  }
  for (const match of source.matchAll(/\bclient\s*\.\s*([A-Za-z_$][\w$]*)\s*\(\s*([^,)]*)/g)) {
    const [, method = '', first = ''] = match;
    if (ALLOWED.has(method) || NO_CHAT.has(method) || SAVED_MESSAGES_SEARCH.has(method)) continue;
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
        /^(message\??\.media|fileMediaOf\(message\)|folderIndexOf\(message\)|await Promise\.race\(\[readMedia\(\), abort\.aborted\]\))$/,
      );
    }
    expect(source).toMatch(/const \[message\] = await client\.getMessages\('me', id\);/);
    // The folder index's file: a message the search of `'me'` found, checked again to be of the person's own chat.
    expect(source).toMatch(/const message = await newestFolderIndex\(client, request, before\);/);
    expect(source).toMatch(/return chat\?\.type === 'user' && chat\.isSelf \? media : null;/);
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

  it('sends a file only as the document it uploaded, or the folder index’s own bytes, to Saved Messages, with no option', () => {
    expect(source.match(/\bclient\.sendMedia\([^;]*\);/g)).toEqual([
      "client.sendMedia('me', document);",
      "client.sendMedia('me', index));",
    ]);
    expect(source).toMatch(
      /const index = InputMedia\.document\(bytes, \{\s*fileName: FOLDER_INDEX_NAME,\s*fileMime: 'application\/json',\s*caption: FOLDER_INDEX_CAPTION,\s*\}\);/,
    );
    expect(source).toMatch(/const bytes = new TextEncoder\(\)\.encode\(text\);/);
    expect(source).toMatch(
      /const document = InputMedia\.document\(\{ \.\.\.uploaded, mime \}, \{ fileName: name \}\);/,
    );
    expect(source).toMatch(/const uploaded = await Promise\.race\(\[uploading, abort\.aborted, watch\.stalled\]\);/);
    expect(source).toMatch(/const uploading = client\.uploadFile\(\{/);
  });

  it('deletes only the message it has just sent when the upload was given up on, and an index it replaced', () => {
    expect(source.match(/\bclient\.deleteMessages\w*\([^)]*\)/g)).toEqual([
      "client.deleteMessagesById('me', [sent.id])",
      "client.deleteMessagesById('me', [replaces])",
    ]);
    // The index it replaced: only once read again from `'me'` and found to be My Cloud's index still.
    expect(source).toMatch(
      /const \[message\] = await client\.getMessages\('me', replaces\);\s*if \(folderIndexOf\(message\) === null\) return;\s*await client\.deleteMessagesById\('me', \[replaces\]\);/,
    );
    expect(source).toMatch(/void sending\.then\(\(sent\) => client\.deleteMessagesById\('me', \[sent\.id\]\)\)/);
    expect(source).toMatch(/const sending = client\.sendMedia\('me', document\);/);
  });

  it('catches calls that reach further', () => {
    expect(outsideAllowlist("client.sendMedia('me', document, { sendAs: '@channel' })")).toHaveLength(1);
    expect(outsideAllowlist("client.sendMedia('me', document, { replyTo: message })")).toHaveLength(1);
    expect(outsideAllowlist("client.sendMedia('me', document, { businessConnectionId })")).toHaveLength(1);
    expect(outsideAllowlist("client.sendMedia('me', InputMedia.story(peer, 1))")).toHaveLength(1);
    expect(outsideAllowlist("client.sendMedia('me', InputMedia.document(file))")).toEqual([]);
    expect(outsideAllowlist("// sendAs is never used\nclient.sendMedia('me', file)")).toEqual([]);
    expect(outsideAllowlist('client.deleteMessagesById(peer, [1])')).toHaveLength(1);
    expect(outsideAllowlist("client.deleteMessagesById('me', [sent.id])")).toEqual([]);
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
    expect(outsideAllowlist('client.downloadAsBuffer(media, { stallTimeout })')).toEqual([]);
    expect(outsideAllowlist('client.downloadAsBuffer(message.media)')).toHaveLength(1);
    expect(outsideAllowlist("client.getMessages('me', batch)")).toEqual([]);
  });

  it('catches searches beyond Saved Messages', () => {
    expect(outsideAllowlist("client.searchMessages({ chatId: 'me', query })")).toEqual([]);
    expect(outsideAllowlist("client.searchMessages({\n  chatId: 'me',\n  filter: SearchFilters.Document,\n})")).toEqual(
      [],
    );
    expect(outsideAllowlist("client.iterSearchMessages({ chatId: 'me' })")).toEqual([]);
    // No chat is every private chat.
    expect(outsideAllowlist('client.searchMessages({ query })')).toHaveLength(1);
    expect(outsideAllowlist('client.searchMessages()')).toHaveLength(1);
    expect(outsideAllowlist('client.searchMessages(params)')).toHaveLength(1);
    expect(outsideAllowlist('client.searchMessages({ chatId: peer, query })')).toHaveLength(1);
    expect(outsideAllowlist("client.searchMessages({ query, chatId: 'me' })")).toHaveLength(1);
    expect(outsideAllowlist("client.searchMessages({ chatId: 'me', ...params })")).toHaveLength(1);
    expect(outsideAllowlist("client.searchMessages({ chatId: 'me', chatId: peer })")).toHaveLength(1);
    expect(outsideAllowlist("client.searchMessages({ chatId: 'me', query: name(peer) })")).toHaveLength(1);
    expect(outsideAllowlist("client.searchMessages({ chatId: 'me', fromUser: '@someone' })")).toHaveLength(1);
    expect(outsideAllowlist('client.searchGlobal({ query })')).toHaveLength(1);
    expect(outsideAllowlist('client.searchHashtag(tag)')).toHaveLength(1);
  });
});

/**
 * Just enough of a client for mtcute's own methods: every Telegram call goes to `call`. The person is user `self`;
 * null for a client that doesn't know who they are yet.
 */
function mtcuteClient(
  call: (request: Record<string, unknown>, params: Record<string, unknown>) => Promise<unknown>,
  self: number | null = 1,
) {
  const client = {
    platform: {},
    storage: { self: { getCached: () => (self === null ? null : { isPremium: false, userId: self }) } },
    getPoolSize: () => Promise.resolve(1),
    log: { debug: () => undefined, warn: () => undefined },
    timers: { cancel: () => Promise.resolve() },
    call,
  };
  return client as unknown as ITelegramClient;
}

// What the adapter's upload counts on in mtcute 0.32.9, checked against mtcute's own code (no connection is made), so
// an update that changes it fails here: the file goes as a document with `force_file`, to `inputPeerSelf`; the parts
// are read from the stream as they go; the parts' floods are sat out; a cancel and a read error come out as they are.
describe('mtcute, as the upload uses it', () => {
  const KIB = 1024;

  /** `bytes` as a stream of `chunk`-byte pieces, counting the pieces read. */
  function streamOf(bytes: Uint8Array, chunk: number, fail?: { at: number; error: Error }) {
    const counter = { pulls: 0 };
    let offset = 0;
    const stream = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          if (fail?.at === counter.pulls) throw fail.error;
          if (offset >= bytes.length) {
            controller.close();
            return;
          }
          counter.pulls += 1;
          controller.enqueue(bytes.slice(offset, offset + chunk));
          offset += chunk;
        },
      },
      { highWaterMark: 0 },
    );
    return { stream, counter };
  }

  const uploaded: UploadedFile = {
    inputFile: { _: 'inputFile', id: Long.fromNumber(1), parts: 1, name: 'x.jpg', md5Checksum: '' },
    size: 3,
    mime: 'image/jpeg',
  };

  it('sends InputMedia.document as inputMediaUploadedDocument with force_file, the given type and the name', async () => {
    const media = await mtcuteMethods._normalizeInputMedia(
      mtcuteClient(() => Promise.reject(new Error('no call expected'))),
      InputMedia.document(uploaded, { fileName: 'Photo.jpg' }),
    );
    expect(media).toMatchObject({
      _: 'inputMediaUploadedDocument',
      forceFile: true,
      nosoundVideo: false,
      mimeType: 'image/jpeg',
      file: uploaded.inputFile,
      attributes: [{ _: 'documentAttributeFilename', fileName: 'Photo.jpg' }],
    });
  });

  it('sends a message to `me` as messages.sendMedia to inputPeerSelf, the file as a document', async () => {
    const requests: Record<string, unknown>[] = [];
    const sent = mtcuteMethods.sendMedia(
      mtcuteClient((request) => {
        requests.push(request);
        return Promise.reject(new Error('stop'));
      }),
      'me',
      InputMedia.document(uploaded, { fileName: 'Photo.jpg' }),
    );
    await expect(sent).rejects.toThrow('stop');
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      _: 'messages.sendMedia',
      peer: { _: 'inputPeerSelf' },
      media: { _: 'inputMediaUploadedDocument', forceFile: true },
    });
  });

  it('reads the stream as the parts go, sits out every flood of them, and counts the bytes taken', async () => {
    const size = 3 * 512 * KIB + 1000;
    const bytes = h.bytes(0, size);
    const { stream, counter } = streamOf(bytes, 512 * KIB);
    const calls: { method: unknown; part: unknown; bytes: Uint8Array; pulls: number; params: unknown }[] = [];
    const file = await mtcuteMethods.uploadFile(
      mtcuteClient((request, params) => {
        calls.push({
          method: request._,
          part: request.filePart,
          bytes: request.bytes as Uint8Array,
          pulls: counter.pulls,
          params,
        });
        return Promise.resolve(true);
      }),
      { file: stream, fileSize: size, fileName: 'given.bin', fileMime: 'application/x-given' },
    );
    // A small file goes in parts of 128 KiB, the last one shorter.
    expect(calls.map((call) => call.bytes.length)).toEqual([...Array<number>(12).fill(128 * KIB), 1000]);
    expect(new Set(calls.map((call) => call.method))).toEqual(new Set(['upload.saveFilePart']));
    // Read as they go: one piece of the stream before the first part, all four only by the end.
    expect(calls[0]?.pulls).toBe(1);
    expect(counter.pulls).toBe(4);
    for (const call of calls) {
      expect(call.params).toMatchObject({ floodSleepThreshold: Infinity, maxRetryCount: Infinity });
    }
    const sorted = [...calls].sort((a, b) => Number(a.part) - Number(b.part));
    const all = new Uint8Array(size);
    let at = 0;
    for (const call of sorted) {
      all.set(call.bytes, at);
      at += call.bytes.length;
    }
    expect(all).toEqual(bytes);
    expect(file).toMatchObject({ size, mime: 'application/x-given', inputFile: { name: 'given.bin', parts: 13 } });
  });

  it('calls progressCallback with the bytes taken so far, and the size', async () => {
    const size = 300 * KIB;
    const { stream } = streamOf(h.bytes(0, size), 512 * KIB);
    const progress: number[][] = [];
    await mtcuteMethods.uploadFile(
      mtcuteClient(() => Promise.resolve(true)),
      { file: stream, fileSize: size, progressCallback: (sent, total) => progress.push([sent, total]) },
    );
    expect(progress).toHaveLength(3);
    expect(progress.map(([, total]) => total)).toEqual([size, size, size]);
    const sent = progress.map(([bytes = 0]) => bytes);
    expect(sent).toEqual([...sent].sort((a, b) => a - b));
    expect(sent.at(-1)).toBe(size);
  });

  it('takes a File’s own name and type over those given, which is why the adapter gives it a stream', async () => {
    const own = new File([h.bytes(0, 10)], 'own.txt', { type: 'text/plain' });
    const file = await mtcuteMethods.uploadFile(
      mtcuteClient(() => Promise.resolve(true)),
      { file: own, fileName: 'given.pdf', fileMime: 'application/pdf' },
    );
    expect(file).toMatchObject({ mime: 'text/plain', inputFile: { name: 'own.txt' } });
  });

  it('rejects with the stream’s own error, and sends no part after it', async () => {
    const unreadable = new Error('the file is gone');
    const { stream } = streamOf(h.bytes(0, 4 * 512 * KIB), 512 * KIB, { at: 1, error: unreadable });
    let calls = 0;
    const uploading = mtcuteMethods.uploadFile(
      mtcuteClient(async () => {
        calls += 1;
        await new Promise((resolve) => setTimeout(resolve, 1));
        return true;
      }),
      { file: stream, fileSize: 4 * 512 * KIB },
    );
    await expect(uploading).rejects.toBe(unreadable);
    const after = calls;
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls).toBe(after);
  });

  it('rejects with the signal’s reason when cancelled, and sends no part after it', async () => {
    const controller = new AbortController();
    const { stream } = streamOf(h.bytes(0, 4 * 512 * KIB), 512 * KIB);
    let calls = 0;
    const uploading = mtcuteMethods.uploadFile(
      mtcuteClient(async () => {
        calls += 1;
        if (calls === 1) controller.abort();
        await new Promise((resolve) => setTimeout(resolve, 1));
        return true;
      }),
      { file: stream, fileSize: 4 * 512 * KIB, abortSignal: controller.signal },
    );
    await expect(uploading).rejects.toMatchObject({ name: 'AbortError' });
    const after = calls;
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls).toBe(after);
  });

  it('refuses a file over the account’s parts itself, before sending any, with MtArgumentError', async () => {
    const { stream, counter } = streamOf(h.bytes(0, 1), 1);
    const calls: unknown[] = [];
    const uploading = mtcuteMethods.uploadFile(
      mtcuteClient((request) => {
        calls.push(request);
        return Promise.resolve(true);
      }),
      { file: stream, fileSize: 2_097_152_001 },
    );
    await expect(uploading).rejects.toBeInstanceOf(MtArgumentError);
    await expect(uploading).rejects.toThrow('File is too large (max 4000 parts, got 4001)');
    expect(calls).toEqual([]);
    expect(counter.pulls).toBe(0);
  });

  it.each([
    ['FLOOD_WAIT_42', 'FLOOD_WAIT_%d'],
    ['FLOOD_PREMIUM_WAIT_42', 'FLOOD_PREMIUM_WAIT_%d'],
  ])('gives Telegram’s %s as %s with the seconds', (message, text) => {
    const error = tl.RpcError.fromTl({ errorCode: 420, errorMessage: message });
    expect(error).toMatchObject({ code: 420, text, seconds: 42 });
  });
});

// What the folders count on in mtcute 0.32.9, checked against mtcute's own code (no connection is made), so an update
// that changes it fails here: the search and the reads of messages name Saved Messages, a read answers null for a
// message of another chat, a delete names no chat at all, and the index goes as a document of its own type and name.
describe('mtcute, as the folders use it', () => {
  /** A raw message in user `chat`'s chat (user 1 is the person, so their own chat is Saved Messages), holding a file. */
  function rawDocument(id: number, chat: number, fileName: string) {
    return {
      _: 'message',
      id,
      peerId: { _: 'peerUser', userId: chat },
      date: 1_765_700_000,
      message: '',
      media: {
        _: 'messageMediaDocument',
        document: {
          _: 'document',
          id: Long.fromNumber(id),
          accessHash: Long.fromNumber(1),
          fileReference: new Uint8Array(),
          date: 1_765_700_000,
          mimeType: 'application/json',
          size: 52,
          dcId: 2,
          attributes: [{ _: 'documentAttributeFilename', fileName }],
        },
      },
    };
  }

  /** Telegram's answer holding `messages`, with the person (user 1, `self`) and someone else (user 2). */
  const answer = (messages: unknown[]) => ({
    _: 'messages.messages',
    messages,
    chats: [],
    users: [
      { _: 'user', id: 1, self: true, accessHash: Long.fromNumber(1) },
      { _: 'user', id: 2, accessHash: Long.fromNumber(2) },
    ],
    topics: [],
  });

  it('searches `me` as messages.search in inputPeerSelf, by name, for documents, paged by the last message', async () => {
    const requests: Record<string, unknown>[] = [];
    const page = await mtcuteMethods.searchMessages(
      mtcuteClient((request) => {
        requests.push(request);
        return Promise.resolve(
          answer([
            rawDocument(7, 1, FOLDER_INDEX_NAME),
            { _: 'messageEmpty', id: 6 },
            rawDocument(5, 2, FOLDER_INDEX_NAME),
          ]),
        );
      }),
      { chatId: 'me', query: FOLDER_INDEX_NAME, filter: SearchFilters.Document, offset: 0, limit: INDEX_SEARCH_LIMIT },
    );
    expect(requests).toEqual([
      expect.objectContaining({
        _: 'messages.search',
        peer: { _: 'inputPeerSelf' },
        q: FOLDER_INDEX_NAME,
        filter: { _: 'inputMessagesFilterDocument' },
        offsetId: 0,
        limit: INDEX_SEARCH_LIMIT,
      }),
    ]);
    expect(page.map((message) => message.id)).toEqual([7, 5]);
    expect(page.next).toBe(5);
    expect(page[0]?.media).toMatchObject({ type: 'document', fileName: FOLDER_INDEX_NAME });
    // A message of another chat in the answer is kept, not dropped: why the adapter checks the chat itself.
    expect(page[0]?.chat).toMatchObject({ type: 'user', isSelf: true });
    expect(page[1]?.chat).toMatchObject({ type: 'user', id: 2 });
    expect(page[1]?.chat).not.toMatchObject({ isSelf: true });
  });

  it('gives `offset` to Telegram as offsetId, which answers only messages older than it', async () => {
    const requests: Record<string, unknown>[] = [];
    await mtcuteMethods.searchMessages(
      mtcuteClient((request) => {
        requests.push(request);
        return Promise.resolve(answer([]));
      }),
      { chatId: 'me', query: FOLDER_INDEX_NAME, filter: SearchFilters.Document, offset: 30, limit: INDEX_SEARCH_LIMIT },
    );
    expect(requests).toEqual([
      expect.objectContaining({ _: 'messages.search', peer: { _: 'inputPeerSelf' }, offsetId: 30 }),
    ]);
  });

  it('searches every private chat when no chat is given: why the adapter always names `me`', async () => {
    const requests: Record<string, unknown>[] = [];
    await mtcuteMethods.searchMessages(
      mtcuteClient((request) => {
        requests.push(request);
        return Promise.resolve(answer([]));
      }),
      { query: FOLDER_INDEX_NAME },
    );
    expect(requests[0]).toMatchObject({ _: 'messages.search', peer: { _: 'inputPeerEmpty' } });
  });

  it('reads messages of `me` as messages.getMessages, and answers null for one gone or of another chat', async () => {
    const requests: Record<string, unknown>[] = [];
    const messages = await mtcuteMethods.getMessages(
      mtcuteClient((request) => {
        requests.push(request);
        return Promise.resolve(
          answer([rawDocument(7, 1, 'a.pdf'), rawDocument(8, 2, 'b.pdf'), { _: 'messageEmpty', id: 9 }]),
        );
      }),
      'me',
      [7, 8, 9],
    );
    expect(requests).toEqual([
      {
        _: 'messages.getMessages',
        id: [
          { _: 'inputMessageID', id: 7 },
          { _: 'inputMessageID', id: 8 },
          { _: 'inputMessageID', id: 9 },
        ],
      },
    ]);
    expect(messages.map((message) => message?.id ?? null)).toEqual([7, null, null]);
  });

  it('answers null for every message of `me` while it doesn’t know who the person is', async () => {
    const messages = await mtcuteMethods.getMessages(
      mtcuteClient(() => Promise.resolve(answer([rawDocument(7, 1, 'a.pdf')])), null),
      'me',
      [7],
    );
    expect(messages).toEqual([null]);
  });

  it('sends the index as inputMediaUploadedDocument with force_file, application/json, its name and the caption', async () => {
    const text = '{"app":"xomoni-my-cloud","version":1,"folders":[]}';
    const requests: Record<string, unknown>[] = [];
    const sent = mtcuteMethods.sendMedia(
      mtcuteClient((request) => {
        requests.push(request);
        return request._ === 'messages.sendMedia' ? Promise.reject(new Error('stop')) : Promise.resolve(true);
      }),
      'me',
      InputMedia.document(new TextEncoder().encode(text), {
        fileName: FOLDER_INDEX_NAME,
        fileMime: 'application/json',
        caption: FOLDER_INDEX_CAPTION,
      }),
    );
    await expect(sent).rejects.toThrow('stop');
    const parts = requests.filter((request) => request._ === 'upload.saveFilePart');
    expect(parts.map((part) => new TextDecoder().decode(part.bytes as Uint8Array)).join('')).toBe(text);
    expect(requests.at(-1)).toMatchObject({
      _: 'messages.sendMedia',
      peer: { _: 'inputPeerSelf' },
      message: FOLDER_INDEX_CAPTION,
      media: {
        _: 'inputMediaUploadedDocument',
        forceFile: true,
        mimeType: 'application/json',
        attributes: [{ _: 'documentAttributeFilename', fileName: FOLDER_INDEX_NAME }],
      },
    });
  });

  it('deletes by id alone, naming no chat (messages.deleteMessages): why the adapter reads the message from `me` first', async () => {
    const requests: Record<string, unknown>[] = [];
    const deleting = mtcuteMethods.deleteMessagesById(
      mtcuteClient((request) => {
        requests.push(request);
        return Promise.reject(new Error('stop'));
      }),
      'me',
      [10],
    );
    await expect(deleting).rejects.toThrow('stop');
    expect(requests).toEqual([{ _: 'messages.deleteMessages', id: [10], revoke: true }]);
  });
});
