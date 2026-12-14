import { afterEach, describe, expect, it, vi } from 'vitest';
import type { QrSignInHandlers, TelegramCloud } from '../application/ports';
import { FILE_KINDS, FILES_PER_PAGE, FOLDER_INDEX_NAME, ListFilesError, type CloudFile } from '../domain/files';
import { FOLDER_INDEX_MAX_BYTES, FolderError, readFolderIndex } from '../domain/folders';
import { SaveError } from '../domain/saving';
import { UPLOAD_PART_BYTES, UploadError, uploadMaxBytes } from '../domain/upload';
import {
  FAKE_CLOUD_PASSWORD,
  FAKE_DEFAULT_SAVED_MESSAGES,
  FAKE_DOWNLOAD_CHUNK,
  FAKE_PASSWORD_HINT,
  FAKE_SCAN_DELAY_MS,
  FAKE_TELEGRAM_CONTROL,
  FAKE_TELEGRAM_STORAGE_KEY,
  fakeFileBytes,
  fakeFiles,
  fakeTelegramConnector,
  type FakeFileMessage,
  type FakeMessage,
  type FakeTelegramControl,
  type FakeTelegramStorage,
} from './fake-telegram';
import { fromBase64 } from './fake-samples';

function store(): FakeTelegramStorage & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return { items, getItem: (key) => items.get(key) ?? null, setItem: (key, value) => void items.set(key, value) };
}

function setup(controls: FakeTelegramControl = {}, storage = store()) {
  const connector = fakeTelegramConnector({ control: () => controls, storage, scanDelayMs: 0 });
  const controller = new AbortController();
  const handlers = {
    onQr: vi.fn<QrSignInHandlers['onQr']>(),
    askPassword: vi.fn<QrSignInHandlers['askPassword']>(async () => FAKE_CLOUD_PASSWORD),
    signal: controller.signal,
  };
  return { connector, controller, handlers, controls, storage };
}

async function signedIn(cloud: Promise<TelegramCloud>) {
  return (await cloud).exportSession();
}

afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(globalThis, FAKE_TELEGRAM_CONTROL);
});

describe('fakeTelegramConnector: signInWithQr', () => {
  it('shows a deterministic QR link, then gives numbered sessions', async () => {
    const { connector, handlers } = setup();
    await expect(signedIn(connector.signInWithQr(handlers))).resolves.toBe('fake-session-1');
    await expect(signedIn(connector.signInWithQr(handlers))).resolves.toBe('fake-session-2');
    expect(handlers.onQr.mock.calls.map(([link]) => link)).toEqual([
      'tg://login?token=fake-qr-1',
      'tg://login?token=fake-qr-2',
    ]);
    expect(handlers.onQr.mock.calls[0]?.[1]).toBeInstanceOf(Date);
    expect(handlers.askPassword).not.toHaveBeenCalled();
  });

  it('is scanned FAKE_SCAN_DELAY_MS after the QR shows by default', async () => {
    vi.useFakeTimers();
    const connector = fakeTelegramConnector({ control: () => undefined, storage: store() });
    const done = vi.fn();
    const signal = new AbortController().signal;
    void connector.signInWithQr({ onQr: vi.fn(), askPassword: vi.fn(), signal }).then(done);
    await vi.advanceTimersByTimeAsync(FAKE_SCAN_DELAY_MS - 1);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalled();
  });

  it('waits for scanNow() with scan: manual, then removes it', async () => {
    const { connector, handlers, controls } = setup({ scan: 'manual' });
    const done = vi.fn();
    const signing = connector.signInWithQr(handlers).then(done);
    await vi.waitFor(() => expect(controls.scanNow).toBeTypeOf('function'));
    expect(done).not.toHaveBeenCalled();
    controls.scanNow?.();
    await signing;
    expect(done).toHaveBeenCalled();
    expect(controls.scanNow).toBeUndefined();
  });

  it('asks for the cloud password with its hint, and again after a wrong one', async () => {
    const { connector, handlers } = setup({ cloudPassword: true });
    const answers = ['nope', 'still wrong', FAKE_CLOUD_PASSWORD];
    handlers.askPassword.mockImplementation(async () => answers.shift() ?? '');
    await expect(signedIn(connector.signInWithQr(handlers))).resolves.toBe('fake-session-1');
    expect(handlers.askPassword.mock.calls).toEqual([
      [FAKE_PASSWORD_HINT, false],
      [FAKE_PASSWORD_HINT, true],
      [FAKE_PASSWORD_HINT, true],
    ]);
  });

  it('rejects with AbortError when cancelled while the QR waits, and issues nothing', async () => {
    const { connector, handlers, controller, controls, storage } = setup({ scan: 'manual' });
    const signing = connector.signInWithQr(handlers);
    await vi.waitFor(() => expect(controls.scanNow).toBeDefined());
    controller.abort();
    await expect(signing).rejects.toMatchObject({ name: 'AbortError' });
    expect(controls.scanNow).toBeUndefined();
    expect(storage.items.size).toBe(0);
  });

  it('rejects with AbortError when the person cancels at the password', async () => {
    const { connector, handlers, controller } = setup({ cloudPassword: true });
    handlers.askPassword.mockImplementation(async () => {
      controller.abort();
      throw new Error('closed');
    });
    await expect(connector.signInWithQr(handlers)).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('passes on a password prompt that fails without a cancel', async () => {
    const { connector, handlers } = setup({ cloudPassword: true });
    handlers.askPassword.mockRejectedValue(new Error('dialog broke'));
    await expect(connector.signInWithQr(handlers)).rejects.toThrow('dialog broke');
  });

  it('rejects at once when already cancelled', async () => {
    const { connector, handlers, controller } = setup();
    controller.abort();
    await expect(connector.signInWithQr(handlers)).rejects.toMatchObject({ name: 'AbortError' });
    expect(handlers.onQr).not.toHaveBeenCalled();
  });

  it('shows no QR while Telegram is unreachable, until cancelled', async () => {
    const { connector, handlers, controller } = setup({ unreachable: true });
    const signing = connector.signInWithQr(handlers);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(handlers.onQr).not.toHaveBeenCalled();
    controller.abort();
    await expect(signing).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('fakeTelegramConnector: resume and the cloud', () => {
  it('opens a session it issued, across connectors sharing the storage (a reload)', async () => {
    const storage = store();
    const first = setup({ premium: true }, storage);
    const session = await signedIn(first.connector.signInWithQr(first.handlers));
    const result = await setup({ premium: true }, storage).connector.resume(session);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    await expect(result.cloud.account()).resolves.toEqual({ premium: true });
    await expect(result.cloud.exportSession()).resolves.toBe(session);
  });

  it('says session-ended for a session it never issued', async () => {
    const { connector } = setup();
    for (const session of ['fake-session-1', 'fake-session-0', 'real-session', '']) {
      await expect(connector.resume(session), session).resolves.toEqual({ ok: false, failure: 'session-ended' });
    }
  });

  it('says session-ended after logOut, and the cloud is closed', async () => {
    const { connector, handlers, storage } = setup();
    const cloud = await connector.signInWithQr(handlers);
    const session = await cloud.exportSession();
    await cloud.logOut();
    await expect(cloud.account()).rejects.toThrow('closed');
    await expect(setup({}, storage).connector.resume(session)).resolves.toEqual({
      ok: false,
      failure: 'session-ended',
    });
    expect(JSON.parse(storage.items.get(FAKE_TELEGRAM_STORAGE_KEY) ?? '')).toEqual({ issued: 1, ended: [session] });
  });

  it('says session-ended when the sessions were ended from Telegram', async () => {
    const { connector, handlers, controls } = setup();
    const session = await signedIn(connector.signInWithQr(handlers));
    controls.sessionsEnded = true;
    await expect(connector.resume(session)).resolves.toEqual({ ok: false, failure: 'session-ended' });
  });

  it('says network, and a cloud rejects, while Telegram is unreachable', async () => {
    const { connector, handlers, controls } = setup();
    const cloud = await connector.signInWithQr(handlers);
    const session = await cloud.exportSession();
    controls.unreachable = true;
    await expect(connector.resume(session)).resolves.toEqual({ ok: false, failure: 'network' });
    await expect(cloud.account()).rejects.toThrow('reached');
    await expect(cloud.logOut()).rejects.toThrow('reached');
  });

  it('keeps the session valid after close()', async () => {
    const { connector, handlers } = setup();
    const cloud = await connector.signInWithQr(handlers);
    const session = await cloud.exportSession();
    await cloud.close();
    await expect(cloud.exportSession()).rejects.toThrow('closed');
    await expect(connector.resume(session)).resolves.toMatchObject({ ok: true });
  });

  it('starts afresh from a damaged storage entry', async () => {
    const storage = store();
    storage.setItem(FAKE_TELEGRAM_STORAGE_KEY, '{not json');
    const { connector, handlers } = setup({}, storage);
    await expect(signedIn(connector.signInWithQr(handlers))).resolves.toBe('fake-session-1');
    storage.setItem(FAKE_TELEGRAM_STORAGE_KEY, JSON.stringify({ issued: 'x', ended: [] }));
    await expect(connector.resume('fake-session-1')).resolves.toMatchObject({ failure: 'session-ended' });
  });
});

describe('fakeTelegramConnector: defaults', () => {
  it('reads its controls from globalThis.__xomoniFakeTelegram and keeps sessions in memory without localStorage', async () => {
    Reflect.set(globalThis, FAKE_TELEGRAM_CONTROL, { premium: true } satisfies FakeTelegramControl);
    const connector = fakeTelegramConnector({ scanDelayMs: 0 });
    const cloud = await connector.signInWithQr({
      onQr: vi.fn(),
      askPassword: vi.fn(),
      signal: new AbortController().signal,
    });
    await expect(cloud.account()).resolves.toEqual({ premium: true });
    await expect(connector.resume(await cloud.exportSession())).resolves.toMatchObject({ ok: true });
    await expect(fakeTelegramConnector().resume(await cloud.exportSession())).resolves.toMatchObject({ ok: false });
  });
});

describe('fakeTelegramConnector: listFiles', () => {
  async function cloudWith(controls: FakeTelegramControl) {
    const { connector, handlers } = setup(controls);
    return connector.signInWithQr(handlers);
  }

  async function everything(cloud: TelegramCloud) {
    const files: CloudFile[] = [];
    let cursor: number | null = null;
    const sizes: number[] = [];
    for (let call = 0; call < 100; call += 1) {
      const page = await cloud.listFiles(cursor);
      sizes.push(page.files.length);
      files.push(...page.files);
      if (page.next === null) return { files, sizes };
      cursor = page.next;
    }
    throw new Error('never ended');
  }

  it('shows a few files of different kinds by default, without the text, sticker or index', async () => {
    const page = await (await cloudWith({})).listFiles(null);
    expect(page.next).toBeNull();
    expect(page.files.map((file) => file.name)).toEqual([
      'Brand book.pdf',
      'Photo 2026-12-14 07.05',
      'Logo.png',
      'Notes.txt',
      'Launch teaser.mp4',
      'Content plan.xlsx',
      'Voice message 2026-12-11 08.05',
    ]);
    expect(page.files.map((file) => file.kind)).toEqual([
      'pdf',
      'picture',
      'picture',
      'text',
      'video',
      'spreadsheet',
      'audio',
    ]);
    expect(FAKE_DEFAULT_SAVED_MESSAGES.some((m) => m.kind === 'file' && m.name === FOLDER_INDEX_NAME)).toBe(true);
    // Small enough for a quick download in the end-to-end tests.
    expect(page.files.every((file) => file.size > 0 && file.size <= 2 * 1024 * 1024)).toBe(true);
  });

  it('keeps fileCount files at about 1 MB at most', () => {
    expect(fakeFiles(200).every((m) => m.kind === 'file' && (m.size ?? 0) <= 1_001_024)).toBe(true);
  });

  it('lists a file with content at the size of its bytes', async () => {
    const savedMessages: FakeMessage[] = [
      {
        kind: 'file',
        media: 'document',
        name: 'a.txt',
        mime: 'text/plain',
        date: '2026-12-14T09:05:00Z',
        content: 'héllo',
      },
      {
        kind: 'file',
        media: 'document',
        name: 'b.bin',
        size: 999,
        mime: 'application/octet-stream',
        date: '2026-12-14T09:04:00Z',
        contentBase64: 'AAEC',
      },
      {
        kind: 'file',
        media: 'document',
        name: 'c.bin',
        mime: 'application/octet-stream',
        date: '2026-12-14T09:03:00Z',
      },
    ];
    const page = await (await cloudWith({ savedMessages })).listFiles(null);
    expect(page.files.map((file) => file.size)).toEqual([6, 3, 0]);
  });

  it('no longer lists a deleted message, the others keeping their ids', async () => {
    const page = await (await cloudWith({ fileCount: 3, deletedIds: [2] })).listFiles(null);
    expect(page.files.map((file) => file.id)).toEqual([3, 1]);
  });

  it('numbers the messages newest first and lists only files', async () => {
    const savedMessages: FakeMessage[] = [
      {
        kind: 'file',
        media: 'document',
        name: 'a.pdf',
        size: 10,
        mime: 'application/pdf',
        date: '2026-12-14T10:00:00Z',
      },
      { kind: 'text' },
      { kind: 'sticker' },
      { kind: 'contact' },
      { kind: 'location' },
      { kind: 'poll' },
      {
        kind: 'file',
        media: 'document',
        name: FOLDER_INDEX_NAME,
        size: 1,
        mime: 'application/json',
        date: '2026-12-14T09:00:00Z',
      },
      { kind: 'file', media: 'voice', size: 20, mime: 'audio/ogg', date: '2026-12-14T09:05:00Z' },
    ];
    const page = await (await cloudWith({ savedMessages })).listFiles(null);
    expect(page).toEqual({
      files: [
        { id: 8, name: 'a.pdf', size: 10, mime: 'application/pdf', kind: 'pdf', date: '2026-12-14T10:00:00.000Z' },
        {
          id: 1,
          name: 'Voice message 2026-12-14 09.05',
          size: 20,
          mime: 'audio/ogg',
          kind: 'audio',
          date: '2026-12-14T09:05:00.000Z',
        },
      ],
      next: null,
    });
  });

  it('gives fileCount files as 50, 50 and 20, each once, newest first', async () => {
    const { files, sizes } = await everything(await cloudWith({ fileCount: 120 }));
    expect(sizes).toEqual([FILES_PER_PAGE, FILES_PER_PAGE, 20]);
    expect(files.map((file) => file.id)).toEqual(Array.from({ length: 120 }, (_, i) => 120 - i));
    expect(new Set(files.map((file) => file.name)).size).toBe(120);
  });

  it('makes deterministic files of every kind', () => {
    expect(fakeFiles(24)).toEqual(fakeFiles(24));
    expect(fakeFiles(0)).toEqual([]);
    expect(fakeFiles(-3)).toEqual([]);
  });

  it('covers every kind My Cloud draws within a dozen files', async () => {
    const page = await (await cloudWith({ fileCount: 12 })).listFiles(null);
    expect(new Set(page.files.map((file) => file.kind))).toEqual(new Set(FILE_KINDS));
  });

  it('prefers savedMessages over fileCount', async () => {
    const page = await (await cloudWith({ savedMessages: [{ kind: 'text' }], fileCount: 5 })).listFiles(null);
    expect(page).toEqual({ files: [], next: null });
  });

  it('fails once with listFails, then lists again', async () => {
    const controls: FakeTelegramControl = { listFails: 'network' };
    const cloud = await cloudWith(controls);
    await expect(cloud.listFiles(null)).rejects.toMatchObject({ failure: { kind: 'network' } });
    expect(controls.listFails).toBeUndefined();
    await expect(cloud.listFiles(null)).resolves.toMatchObject({ next: null });
  });

  it.each([
    ['session-ended', { kind: 'session-ended' }],
    [{ flood: 120 }, { kind: 'flood', waitSeconds: 120 }],
  ] as const)('fails as %j', async (failure, expected) => {
    const cloud = await cloudWith({ listFails: failure });
    const error = await cloud.listFiles(null).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ListFilesError);
    expect((error as ListFilesError).failure).toEqual(expected);
  });

  it('fails every time with listFailsAlways, until it is removed', async () => {
    const controls: FakeTelegramControl = { listFailsAlways: 'network', listFails: 'session-ended' };
    const cloud = await cloudWith(controls);
    for (let i = 0; i < 3; i += 1) {
      await expect(cloud.listFiles(null)).rejects.toMatchObject({ failure: { kind: 'network' } });
    }
    delete controls.listFailsAlways;
    await expect(cloud.listFiles(null)).rejects.toMatchObject({ failure: { kind: 'session-ended' } });
    await expect(cloud.listFiles(null)).resolves.toMatchObject({ next: null });
  });

  it('fails as session-ended once the sessions were ended from Telegram', async () => {
    const controls: FakeTelegramControl = {};
    const cloud = await cloudWith(controls);
    controls.sessionsEnded = true;
    await expect(cloud.listFiles(null)).rejects.toMatchObject({
      name: 'ListFilesError',
      failure: { kind: 'session-ended' },
    });
  });

  it('fails as network while Telegram is unreachable, and once closed', async () => {
    const controls: FakeTelegramControl = {};
    const cloud = await cloudWith(controls);
    controls.unreachable = true;
    await expect(cloud.listFiles(null)).rejects.toMatchObject({ failure: { kind: 'network' } });
    controls.unreachable = false;
    await cloud.close();
    await expect(cloud.listFiles(null)).rejects.toMatchObject({ failure: { kind: 'network' } });
  });

  it('waits listDelayMs before answering', async () => {
    const controls: FakeTelegramControl = {};
    const cloud = await cloudWith(controls);
    vi.useFakeTimers();
    controls.listDelayMs = 1000;
    const done = vi.fn();
    void cloud.listFiles(null).then(done);
    await vi.advanceTimersByTimeAsync(999);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalled();
  });
});

describe('fakeTelegramConnector: downloadFile', () => {
  const DATE = '2026-12-14T09:05:00Z';
  const pdf = (size: number): FakeFileMessage => ({
    kind: 'file',
    media: 'document',
    name: 'Brand book.pdf',
    size,
    mime: 'application/pdf',
    date: DATE,
  });

  async function cloudWith(controls: FakeTelegramControl) {
    const { connector, handlers } = setup(controls);
    return connector.signInWithQr(handlers);
  }

  /** Reads a download to its end: its chunks, progress, and what it rejected with (null when it finished). */
  async function drain(cloud: TelegramCloud, id: number, signal = new AbortController().signal) {
    const chunks: Uint8Array[] = [];
    const progress: number[] = [];
    try {
      for await (const chunk of cloud.downloadFile(id, { signal, onProgress: (bytes) => progress.push(bytes) })) {
        chunks.push(chunk);
      }
      return { chunks, progress, error: null };
    } catch (error) {
      return { chunks, progress, error };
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

  function failureOf(error: unknown) {
    expect(error).toBeInstanceOf(SaveError);
    return (error as SaveError).failure;
  }

  it('sends a file’s bytes in 64 KB chunks, saying the bytes so far, and counts the download', async () => {
    const message = pdf(150_000);
    const controls: FakeTelegramControl = { savedMessages: [message] };
    const { chunks, progress, error } = await drain(await cloudWith(controls), 1);
    expect(error).toBeNull();
    expect(chunks.map((chunk) => chunk.length)).toEqual([
      FAKE_DOWNLOAD_CHUNK,
      FAKE_DOWNLOAD_CHUNK,
      150_000 - 2 * FAKE_DOWNLOAD_CHUNK,
    ]);
    expect(progress).toEqual([FAKE_DOWNLOAD_CHUNK, 2 * FAKE_DOWNLOAD_CHUNK, 150_000]);
    const bytes = fakeFileBytes(message);
    expect(joined(chunks)).toEqual(bytes.read(0, bytes.size));
    expect(new TextDecoder().decode(joined(chunks).subarray(0, 8))).toBe('%PDF-1.4');
    expect(controls.downloads).toBe(1);
  });

  it('sends the content a test wrote, as UTF-8 or from base64', async () => {
    const savedMessages: FakeMessage[] = [
      { kind: 'file', media: 'document', name: 'x.svg', mime: 'image/svg+xml', date: DATE, content: '<svg>✓</svg>' },
      {
        kind: 'file',
        media: 'document',
        name: 'y.bin',
        mime: 'application/octet-stream',
        date: DATE,
        contentBase64: '/wA=',
      },
    ];
    const cloud = await cloudWith({ savedMessages });
    expect(new TextDecoder().decode(joined((await drain(cloud, 2)).chunks))).toBe('<svg>✓</svg>');
    expect(joined((await drain(cloud, 1)).chunks)).toEqual(Uint8Array.of(255, 0));
  });

  it('sends nothing for an empty file', async () => {
    const cloud = await cloudWith({ savedMessages: [pdf(0)] });
    await expect(drain(cloud, 1)).resolves.toEqual({ chunks: [], progress: [], error: null });
  });

  it('sends every default file whole', async () => {
    const cloud = await cloudWith({});
    const page = await cloud.listFiles(null);
    for (const file of page.files) {
      const { chunks, error } = await drain(cloud, file.id);
      expect(error).toBeNull();
      expect(joined(chunks).length).toBe(file.size);
    }
  });

  it.each([
    ['a message deleted after it was listed', { fileCount: 3, deletedIds: [2] }, 2],
    ['an id it never had', { fileCount: 3 }, 9],
    ['a text message', { savedMessages: [{ kind: 'text' }] }, 1],
  ] as [string, FakeTelegramControl, number][])('says not-found for %s', async (_, controls, id) => {
    const { error, chunks } = await drain(await cloudWith(controls), id);
    expect(failureOf(error)).toEqual({ kind: 'not-found' });
    expect(chunks).toEqual([]);
  });

  it.each([
    ['network', { kind: 'network' }],
    ['session-ended', { kind: 'session-ended' }],
    ['not-found', { kind: 'not-found' }],
    [{ flood: 120 }, { kind: 'flood', waitSeconds: 120 }],
  ] as const)('fails once as %j with downloadFails, then downloads', async (failure, expected) => {
    const controls: FakeTelegramControl = { savedMessages: [pdf(1_000)], downloadFails: failure };
    const cloud = await cloudWith(controls);
    expect(failureOf((await drain(cloud, 1)).error)).toEqual(expected);
    expect(controls.downloadFails).toBeUndefined();
    expect((await drain(cloud, 1)).error).toBeNull();
    expect(controls.downloads).toBe(2);
  });

  it('fails every time with downloadFailsAlways, until it is removed', async () => {
    const controls: FakeTelegramControl = { savedMessages: [pdf(1_000)], downloadFailsAlways: { flood: 3600 } };
    const cloud = await cloudWith(controls);
    for (let i = 0; i < 3; i += 1) {
      expect(failureOf((await drain(cloud, 1)).error)).toEqual({ kind: 'flood', waitSeconds: 3600 });
    }
    delete controls.downloadFailsAlways;
    expect((await drain(cloud, 1)).error).toBeNull();
  });

  it('breaks off as network once after downloadBreaksAfterBytes, then sends the file whole', async () => {
    const controls: FakeTelegramControl = { savedMessages: [pdf(200_000)], downloadBreaksAfterBytes: 100_000 };
    const cloud = await cloudWith(controls);
    const broken = await drain(cloud, 1);
    expect(failureOf(broken.error)).toEqual({ kind: 'network' });
    expect(joined(broken.chunks).length).toBe(100_000);
    expect(broken.progress.at(-1)).toBe(100_000);
    expect(controls.downloadBreaksAfterBytes).toBeUndefined();
    const whole = await drain(cloud, 1);
    expect(whole.error).toBeNull();
    expect(joined(whole.chunks).length).toBe(200_000);
  });

  it('fails as network while Telegram is unreachable, also from the next chunk of a download under way', async () => {
    const controls: FakeTelegramControl = { savedMessages: [pdf(200_000)] };
    const cloud = await cloudWith(controls);
    controls.unreachable = true;
    expect(failureOf((await drain(cloud, 1)).error)).toEqual({ kind: 'network' });
    controls.unreachable = false;
    const chunks: Uint8Array[] = [];
    let error: unknown = null;
    try {
      for await (const chunk of cloud.downloadFile(1, { signal: new AbortController().signal })) {
        chunks.push(chunk);
        controls.unreachable = true;
      }
    } catch (e) {
      error = e;
    }
    expect(chunks).toHaveLength(1);
    expect(failureOf(error)).toEqual({ kind: 'network' });
  });

  it('fails as network once the cloud is closed', async () => {
    const cloud = await cloudWith({ savedMessages: [pdf(10)] });
    await cloud.close();
    expect(failureOf((await drain(cloud, 1)).error)).toEqual({ kind: 'network' });
  });

  it('fails as session-ended once the sessions were ended, also from the next chunk of a download under way', async () => {
    const controls: FakeTelegramControl = { savedMessages: [pdf(200_000)] };
    const cloud = await cloudWith(controls);
    controls.sessionsEnded = true;
    expect(failureOf((await drain(cloud, 1)).error)).toEqual({ kind: 'session-ended' });
    controls.sessionsEnded = false;
    const chunks: Uint8Array[] = [];
    let error: unknown = null;
    try {
      for await (const chunk of cloud.downloadFile(1, { signal: new AbortController().signal })) {
        chunks.push(chunk);
        controls.sessionsEnded = true;
      }
    } catch (e) {
      error = e;
    }
    expect(chunks).toHaveLength(1);
    expect(failureOf(error)).toEqual({ kind: 'session-ended' });
  });

  it('waits downloadDelayMs before each chunk, and a cancel during the wait rejects with AbortError', async () => {
    const controls: FakeTelegramControl = { savedMessages: [pdf(100_000)], downloadDelayMs: 1_000 };
    const cloud = await cloudWith(controls);
    vi.useFakeTimers();
    const controller = new AbortController();
    const progress: number[] = [];
    const reader = cloud.downloadFile(1, { signal: controller.signal, onProgress: (bytes) => progress.push(bytes) });
    const iterator = reader[Symbol.asyncIterator]();
    const first = iterator.next();
    await vi.advanceTimersByTimeAsync(999);
    expect(progress).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    await expect(first).resolves.toMatchObject({ done: false });
    expect(progress).toEqual([FAKE_DOWNLOAD_CHUNK]);
    const second = iterator.next();
    controller.abort();
    await expect(second).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('rejects with AbortError at once when cancelled before it waits for the next chunk', async () => {
    const cloud = await cloudWith({ savedMessages: [pdf(100_000)], downloadDelayMs: 60_000 });
    vi.useFakeTimers();
    const controller = new AbortController();
    const iterator = cloud.downloadFile(1, { signal: controller.signal })[Symbol.asyncIterator]();
    const first = iterator.next();
    await vi.advanceTimersByTimeAsync(60_000);
    await expect(first).resolves.toMatchObject({ done: false });
    controller.abort();
    await expect(iterator.next()).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('rejects with AbortError when already cancelled, counting nothing', async () => {
    const controls: FakeTelegramControl = { savedMessages: [pdf(10)] };
    const controller = new AbortController();
    controller.abort();
    const { error } = await drain(await cloudWith(controls), 1, controller.signal);
    expect(error).toMatchObject({ name: 'AbortError' });
    expect(controls.downloads).toBeUndefined();
  });

  it('rejects with AbortError when cancelled between chunks', async () => {
    const cloud = await cloudWith({ savedMessages: [pdf(200_000)] });
    const controller = new AbortController();
    const chunks: Uint8Array[] = [];
    let error: unknown = null;
    try {
      for await (const chunk of cloud.downloadFile(1, { signal: controller.signal })) {
        chunks.push(chunk);
        controller.abort();
      }
    } catch (e) {
      error = e;
    }
    expect(chunks).toHaveLength(1);
    expect(error).toMatchObject({ name: 'AbortError' });
  });
});

describe('fakeTelegramConnector: uploadFile', () => {
  const PART = UPLOAD_PART_BYTES;
  const DATE = '2026-12-14T09:05:00Z';
  const SAVED: FakeMessage[] = [
    { kind: 'file', media: 'document', name: 'Old.pdf', size: 100, mime: 'application/pdf', date: DATE },
    { kind: 'text' },
    { kind: 'file', media: 'photo', size: 50, mime: 'image/jpeg', date: DATE },
  ];

  async function cloudWith(controls: FakeTelegramControl, storage = store()) {
    const { connector, handlers } = setup(controls, storage);
    return connector.signInWithQr(handlers);
  }

  /** `size` bytes, the same for the same size: byte `i` is `i mod 251`. */
  const bytesOf = (size: number) => Uint8Array.from({ length: size }, (_, i) => i % 251);
  const blob = (size: number, type = '') => new Blob([bytesOf(size)], { type });

  /** A file on the disk that fails to read part `part` (0 first): deleted, changed, or read back short. */
  class DiskFile extends Blob {
    reads = 0;

    constructor(
      size: number,
      readonly trouble: { part: number; error?: Error; short?: boolean },
    ) {
      super([bytesOf(size)]);
    }

    override slice(start?: number, end?: number, type?: string): Blob {
      const part = this.reads;
      this.reads += 1;
      if (part !== this.trouble.part) return super.slice(start, end, type);
      if (this.trouble.short) return super.slice(start, (end ?? this.size) - 1, type);
      const error = this.trouble.error ?? new Error('unreadable');
      return new (class extends Blob {
        override arrayBuffer(): Promise<ArrayBuffer> {
          return Promise.reject(error);
        }
      })();
    }
  }

  /** A file that says it is `size` bytes, holding one. */
  const claiming = (size: number) => Object.defineProperty(new Blob(['x']), 'size', { value: size });

  function failureOf(error: unknown) {
    expect(error).toBeInstanceOf(UploadError);
    return (error as UploadError).failure;
  }

  /** Uploads `file`: what it resolved or rejected with, and the progress it reported. */
  async function upload(cloud: TelegramCloud, file: Blob, name = 'a.bin', signal = new AbortController().signal) {
    const progress: number[] = [];
    try {
      const sent = await cloud.uploadFile(file, name, { signal, onProgress: (bytes) => progress.push(bytes) });
      return { sent, progress, error: null };
    } catch (error) {
      return { sent: null, progress, error };
    }
  }

  async function downloaded(cloud: TelegramCloud, id: number): Promise<Uint8Array> {
    const chunks: Uint8Array[] = [];
    for await (const chunk of cloud.downloadFile(id, { signal: new AbortController().signal })) chunks.push(chunk);
    const all = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
    let at = 0;
    for (const chunk of chunks) {
      all.set(chunk, at);
      at += chunk.length;
    }
    return all;
  }

  it('reads the file in parts of 512 KB, saying the bytes so far, and makes it Saved Messages’ newest message', async () => {
    const controls: FakeTelegramControl = { savedMessages: SAVED };
    const cloud = await cloudWith(controls);
    const before = Date.now();
    const { sent, progress, error } = await upload(cloud, blob(2 * PART + 10, 'application/pdf'), 'Plan.pdf');
    expect(error).toBeNull();
    expect(progress).toEqual([PART, 2 * PART, 2 * PART + 10]);
    expect(sent).toMatchObject({ id: 4, name: 'Plan.pdf', size: 2 * PART + 10, mime: 'application/pdf', kind: 'pdf' });
    expect(Date.parse(sent?.date ?? '')).toBeGreaterThanOrEqual(before);
    const page = await cloud.listFiles(null);
    expect(page.files[0]).toEqual(sent);
    expect(page.files.map((file) => file.id)).toEqual([4, 3, 1]);
    expect(controls.uploads).toBe(1);
  });

  it('keeps what Telegram received in `uploaded`: name, type, size, date and bytes', async () => {
    const controls: FakeTelegramControl = { savedMessages: SAVED };
    const cloud = await cloudWith(controls);
    const { sent } = await upload(cloud, blob(PART + 3, 'image/png'), 'Logo.png');
    expect(controls.uploaded).toEqual([
      {
        kind: 'file',
        media: 'document',
        name: 'Logo.png',
        size: PART + 3,
        mime: 'image/png',
        date: sent?.date,
        contentBase64: expect.any(String) as string,
        id: 4,
      },
    ]);
    expect(fromBase64(controls.uploaded?.[0]?.contentBase64 ?? '')).toEqual(bytesOf(PART + 3));
  });

  it('gives the uploaded bytes back to a download', async () => {
    const cloud = await cloudWith({ savedMessages: SAVED });
    const { sent } = await upload(cloud, blob(PART + 3, 'image/png'), 'Logo.png');
    expect(await downloaded(cloud, sent?.id ?? 0)).toEqual(bytesOf(PART + 3));
  });

  it('puts each upload above the last, its id one more than the largest, deleted ones counted', async () => {
    const controls: FakeTelegramControl = { savedMessages: SAVED, deletedIds: [3] };
    const cloud = await cloudWith(controls);
    const first = await upload(cloud, blob(1), 'first.txt');
    const second = await upload(cloud, blob(2), 'second.txt');
    expect([first.sent?.id, second.sent?.id]).toEqual([4, 5]);
    expect(controls.uploaded?.map((message) => message.name)).toEqual(['second.txt', 'first.txt']);
    const listed = (await cloud.listFiles(null)).files;
    expect(listed.map((file) => file.id)).toEqual([5, 4, 1]);
    expect(listed.slice(0, 2).map((file) => file.name)).toEqual(['second.txt', 'first.txt']);
  });

  it('sends a file under uploadName’s name, with application/octet-stream when it has no type', async () => {
    const controls: FakeTelegramControl = { savedMessages: [] };
    const cloud = await cloudWith(controls);
    const hidden = await upload(cloud, blob(3), 'photo\u202E\u200Bgpj.exe');
    expect(hidden.sent).toMatchObject({ name: 'photogpj.exe', mime: 'application/octet-stream', kind: 'other' });
    const index = await upload(cloud, blob(3, 'application/json'), FOLDER_INDEX_NAME);
    expect(index.sent?.name).toBe('xomoni-my-cloud (2).json');
    expect((await cloud.listFiles(null)).files.map((file) => file.name)).toEqual([
      'xomoni-my-cloud (2).json',
      'photogpj.exe',
    ]);
  });

  it('keeps its uploads over a reload once a test puts them at the top of savedMessages', async () => {
    const controls: FakeTelegramControl = { savedMessages: SAVED };
    const storage = store();
    const cloud = await cloudWith(controls, storage);
    await upload(cloud, blob(PART + 3, 'image/png'), 'Logo.png');
    const listed = await cloud.listFiles(null);
    const after: FakeTelegramControl = { savedMessages: [...(controls.uploaded ?? []), ...SAVED] };
    const reloaded = await fakeTelegramConnector({ control: () => after, storage }).resume(await cloud.exportSession());
    if (!reloaded.ok) throw new Error('resume failed');
    expect(await reloaded.cloud.listFiles(null)).toEqual(listed);
    expect(await downloaded(reloaded.cloud, 4)).toEqual(bytesOf(PART + 3));
  });

  it('keeps an upload in controls of its own when it is given none, and still lists it', async () => {
    const connector = fakeTelegramConnector({ control: () => undefined, storage: store(), scanDelayMs: 0 });
    const cloud = await connector.signInWithQr({
      onQr: vi.fn(),
      askPassword: vi.fn(),
      signal: new AbortController().signal,
    });
    const { sent } = await upload(cloud, blob(5, 'text/plain'), 'note.txt');
    expect((await cloud.listFiles(null)).files[0]).toEqual(sent);
    expect(await downloaded(cloud, sent?.id ?? 0)).toEqual(bytesOf(5));
  });

  it('keeps nothing of an upload in the browser’s storage', async () => {
    const storage = store();
    const cloud = await cloudWith({ savedMessages: SAVED }, storage);
    const sessions = [...storage.items.entries()];
    await upload(cloud, blob(10), 'a.bin');
    expect([...storage.items.entries()]).toEqual(sessions);
  });

  it('refuses an empty file before reading any, counting the upload', async () => {
    const controls: FakeTelegramControl = {};
    const cloud = await cloudWith(controls);
    const file = new DiskFile(0, { part: 0 });
    expect(failureOf((await upload(cloud, file)).error)).toEqual({ kind: 'refused' });
    expect(file.reads).toBe(0);
    expect(controls.uploads).toBe(1);
    expect(controls.uploaded).toBeUndefined();
  });

  it.each([
    ['without Premium', false, uploadMaxBytes(false)],
    ['with Premium', true, uploadMaxBytes(true)],
  ])('refuses a file over the limit %s before reading any', async (_, premium, max) => {
    const cloud = await cloudWith({ premium });
    expect(failureOf((await upload(cloud, claiming(max + 1))).error)).toEqual({ kind: 'refused' });
  });

  it('takes a file over the free limit with Premium (here read back short, so unreadable)', async () => {
    const cloud = await cloudWith({ premium: true });
    expect(failureOf((await upload(cloud, claiming(uploadMaxBytes(false) + 1))).error)).toEqual({
      kind: 'unreadable',
    });
  });

  it.each([
    ['network', { kind: 'network' }],
    ['session-ended', { kind: 'session-ended' }],
    ['refused', { kind: 'refused' }],
    [{ flood: 120 }, { kind: 'flood', waitSeconds: 120 }],
  ] as const)('fails once as %j with uploadFails, before sending anything, then uploads', async (failure, expected) => {
    const controls: FakeTelegramControl = { savedMessages: SAVED, uploadFails: failure };
    const cloud = await cloudWith(controls);
    const failed = await upload(cloud, blob(PART + 1));
    expect(failureOf(failed.error)).toEqual(expected);
    expect(failed.progress).toEqual([]);
    expect(controls.uploadFails).toBeUndefined();
    expect(controls.uploaded).toBeUndefined();
    expect((await upload(cloud, blob(PART + 1))).error).toBeNull();
    expect(controls.uploads).toBe(2);
  });

  it('fails at the next part when uploadFails is set while it goes, keeping nothing', async () => {
    const controls: FakeTelegramControl = { savedMessages: SAVED };
    const cloud = await cloudWith(controls);
    const progress: number[] = [];
    const error = await cloud
      .uploadFile(blob(3 * PART), 'a.bin', {
        signal: new AbortController().signal,
        onProgress: (bytes) => {
          progress.push(bytes);
          controls.uploadFails = 'refused';
        },
      })
      .catch((e: unknown) => e);
    expect(failureOf(error)).toEqual({ kind: 'refused' });
    expect(progress).toEqual([PART]);
    expect(controls.uploaded).toBeUndefined();
    expect((await cloud.listFiles(null)).files.map((file) => file.id)).toEqual([3, 1]);
  });

  it('fails before sending a file whose every part went, when uploadFails is set at the last', async () => {
    const controls: FakeTelegramControl = { savedMessages: SAVED };
    const cloud = await cloudWith(controls);
    const error = await cloud
      .uploadFile(blob(PART), 'a.bin', {
        signal: new AbortController().signal,
        onProgress: () => {
          controls.uploadFails = { flood: 30 };
        },
      })
      .catch((e: unknown) => e);
    expect(failureOf(error)).toEqual({ kind: 'flood', waitSeconds: 30 });
    expect(controls.uploaded).toBeUndefined();
  });

  it('fails every time with uploadFailsAlways, until it is removed', async () => {
    const controls: FakeTelegramControl = { uploadFailsAlways: 'network', uploadFails: 'refused' };
    const cloud = await cloudWith(controls);
    for (let i = 0; i < 3; i += 1) {
      expect(failureOf((await upload(cloud, blob(1))).error)).toEqual({ kind: 'network' });
    }
    delete controls.uploadFailsAlways;
    expect(failureOf((await upload(cloud, blob(1))).error)).toEqual({ kind: 'refused' });
    expect((await upload(cloud, blob(1))).error).toBeNull();
  });

  it.each([
    ['before its first part', 0, []],
    ['once it has sent that many, at the next part', PART + 1, [PART, 2 * PART]],
    ['after its last part, before the file is sent', 3 * PART, [PART, 2 * PART, 3 * PART]],
  ])('breaks off as network %s with uploadBreaksAfterBytes, once', async (_, breakAt, progress) => {
    const controls: FakeTelegramControl = { savedMessages: SAVED, uploadBreaksAfterBytes: breakAt };
    const cloud = await cloudWith(controls);
    const broken = await upload(cloud, blob(3 * PART));
    expect(failureOf(broken.error)).toEqual({ kind: 'network' });
    expect(broken.progress).toEqual(progress);
    expect(controls.uploadBreaksAfterBytes).toBeUndefined();
    expect(controls.uploaded).toBeUndefined();
    const whole = await upload(cloud, blob(3 * PART));
    expect(whole.error).toBeNull();
    expect(whole.progress).toEqual([PART, 2 * PART, 3 * PART]);
  });

  it('sends a file smaller than uploadBreaksAfterBytes whole', async () => {
    const cloud = await cloudWith({ uploadBreaksAfterBytes: 2 * PART });
    expect((await upload(cloud, blob(PART))).error).toBeNull();
  });

  it.each([
    ['network while Telegram is unreachable', 'unreachable', { kind: 'network' }],
    ['session-ended once the sessions were ended', 'sessionsEnded', { kind: 'session-ended' }],
  ] as const)('fails as %s, also from the next part of an upload under way', async (_, control, expected) => {
    const controls: FakeTelegramControl = { savedMessages: SAVED };
    const cloud = await cloudWith(controls);
    controls[control] = true;
    expect(failureOf((await upload(cloud, blob(PART))).error)).toEqual(expected);
    controls[control] = false;
    const error = await cloud
      .uploadFile(blob(3 * PART), 'a.bin', {
        signal: new AbortController().signal,
        onProgress: () => {
          controls[control] = true;
        },
      })
      .catch((e: unknown) => e);
    expect(failureOf(error)).toEqual(expected);
    expect(controls.uploaded).toBeUndefined();
  });

  it('fails as network once the cloud is closed', async () => {
    const cloud = await cloudWith({});
    await cloud.close();
    expect(failureOf((await upload(cloud, blob(1))).error)).toEqual({ kind: 'network' });
  });

  it.each([
    [
      'deleted from the computer on the way (NotFoundError)',
      { part: 1, error: new DOMException('x', 'NotFoundError') },
    ],
    ['changed on the way (NotReadableError)', { part: 0, error: new DOMException('x', 'NotReadableError') }],
    ['read back short', { part: 2, short: true }],
  ])('says unreadable for a file %s, keeping nothing', async (_, trouble) => {
    const controls: FakeTelegramControl = { savedMessages: SAVED };
    const cloud = await cloudWith(controls);
    const failed = await upload(cloud, new DiskFile(3 * PART, trouble));
    expect(failureOf(failed.error)).toEqual({ kind: 'unreadable' });
    expect(failed.progress).toHaveLength(trouble.part);
    expect(controls.uploaded).toBeUndefined();
  });

  it('waits uploadDelayMs before reading each part, so the file can go from the disk on the way', async () => {
    const cloud = await cloudWith({ uploadDelayMs: 1_000 });
    vi.useFakeTimers();
    const file = new DiskFile(2 * PART, { part: 1, error: new DOMException('x', 'NotFoundError') });
    const progress: number[] = [];
    const uploading = cloud
      .uploadFile(file, 'a.bin', { signal: new AbortController().signal, onProgress: (bytes) => progress.push(bytes) })
      .catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(999);
    expect(file.reads).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(progress).toEqual([PART]);
    await vi.advanceTimersByTimeAsync(999);
    expect(file.reads).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(failureOf(await uploading)).toEqual({ kind: 'unreadable' });
  });

  it('rejects with AbortError when cancelled during the wait before a part, keeping nothing', async () => {
    const controls: FakeTelegramControl = { uploadDelayMs: 60_000 };
    const cloud = await cloudWith(controls);
    vi.useFakeTimers();
    const controller = new AbortController();
    const uploading = cloud.uploadFile(blob(2 * PART), 'a.bin', { signal: controller.signal });
    await vi.advanceTimersByTimeAsync(1_000);
    controller.abort();
    await expect(uploading).rejects.toMatchObject({ name: 'AbortError', message: 'The upload was cancelled.' });
    expect(controls.uploaded).toBeUndefined();
  });

  it('rejects with AbortError when cancelled between parts, keeping nothing', async () => {
    const controls: FakeTelegramControl = { savedMessages: SAVED };
    const cloud = await cloudWith(controls);
    const controller = new AbortController();
    expect((await upload(cloud, blob(3 * PART), 'a.bin', controller.signal)).error).toBeNull();
    const cancelled = await cloud
      .uploadFile(blob(3 * PART), 'b.bin', { signal: controller.signal, onProgress: () => controller.abort() })
      .catch((e: unknown) => e);
    expect(cancelled).toMatchObject({ name: 'AbortError' });
    expect(controls.uploaded?.map((message) => message.name)).toEqual(['a.bin']);
  });

  it('rejects with AbortError as its last part is read, sending nothing', async () => {
    const controls: FakeTelegramControl = {};
    const cloud = await cloudWith(controls);
    const controller = new AbortController();
    const file = new (class extends Blob {
      override slice(start?: number, end?: number, type?: string): Blob {
        controller.abort();
        return super.slice(start, end, type);
      }
    })([bytesOf(10)]);
    const error = await cloud.uploadFile(file, 'a.bin', { signal: controller.signal }).catch((e: unknown) => e);
    expect(error).toMatchObject({ name: 'AbortError' });
    expect(controls.uploaded).toBeUndefined();
  });

  it('rejects with AbortError when already cancelled, counting nothing', async () => {
    const controls: FakeTelegramControl = {};
    const cloud = await cloudWith(controls);
    const error = await cloud.uploadFile(blob(1), 'a.bin', { signal: AbortSignal.abort() }).catch((e: unknown) => e);
    expect(error).toMatchObject({ name: 'AbortError' });
    expect(controls.uploads).toBeUndefined();
  });
});

describe('fakeTelegramConnector: message ids and savedNow (#702)', () => {
  const DATE = '2026-12-14T09:05:00Z';
  const file = (name: string, extra: Partial<FakeFileMessage> = {}): FakeFileMessage => ({
    kind: 'file',
    media: 'document',
    name,
    mime: 'application/pdf',
    date: DATE,
    content: name,
    ...extra,
  });

  async function cloudWith(controls: FakeTelegramControl, storage = store()) {
    const { connector, handlers } = setup(controls, storage);
    return connector.signInWithQr(handlers);
  }

  const upload = (cloud: TelegramCloud, name: string) =>
    cloud.uploadFile(new Blob([name], { type: 'text/plain' }), name, { signal: new AbortController().signal });

  it('numbers messages from the last, each one more than the largest after it, unless it has its own id', async () => {
    const savedMessages: FakeMessage[] = [
      file('a.pdf', { id: 50 }),
      file('b.pdf'),
      file('c.pdf', { id: 10 }),
      file('d.pdf'),
    ];
    const page = await (await cloudWith({ savedMessages })).listFiles(null);
    expect(page.files.map((each) => [each.id, each.name])).toEqual([
      [50, 'a.pdf'],
      [11, 'b.pdf'],
      [10, 'c.pdf'],
      [1, 'd.pdf'],
    ]);
  });

  it('lists messages by id, newest first, whatever their order', async () => {
    const savedMessages: FakeMessage[] = [file('old.pdf', { id: 2 }), file('new.pdf', { id: 7 })];
    const page = await (await cloudWith({ savedMessages })).listFiles(null);
    expect(page.files.map((each) => each.name)).toEqual(['new.pdf', 'old.pdf']);
  });

  it('sets savedNow once a cloud connects: Saved Messages as they are, newest first, each with its id', async () => {
    const controls: FakeTelegramControl = {
      savedMessages: [file('a.pdf'), { kind: 'text' }, file('c.pdf', { size: 9, content: undefined })],
      deletedIds: [2],
    };
    await cloudWith(controls);
    expect(controls.savedNow).toEqual([
      { ...file('a.pdf'), id: 3 },
      { ...file('c.pdf', { size: 9, content: undefined }), id: 1 },
    ]);
  });

  it('sets savedNow after each change, which a fake given it as savedMessages takes up as it was, ids and all', async () => {
    const controls: FakeTelegramControl = { savedMessages: [file('a.pdf'), file('b.pdf')] };
    const storage = store();
    const cloud = await cloudWith(controls, storage);
    const uploaded = await upload(cloud, 'note.txt');
    expect(controls.savedNow?.map((message) => message.id)).toEqual([3, 2, 1]);
    const first = await cloud.saveFolderIndex('{"first":1}', null);
    const second = await cloud.saveFolderIndex('{"second":2}', first);
    expect([uploaded.id, first, second]).toEqual([3, 4, 5]);
    expect(controls.savedNow?.map((message) => message.id)).toEqual([5, 3, 2, 1]);

    const later: FakeTelegramControl = { savedMessages: controls.savedNow ?? [] };
    const reloaded = await fakeTelegramConnector({ control: () => later, storage }).resume(await cloud.exportSession());
    if (!reloaded.ok) throw new Error('resume failed');
    expect(await reloaded.cloud.listFiles(null)).toEqual(await cloud.listFiles(null));
    expect(await reloaded.cloud.loadFolderIndex()).toEqual({ id: 5, text: '{"second":2}' });
    expect(await reloaded.cloud.filesById([3])).toEqual([uploaded]);
    // A new message goes above them all.
    await expect(reloaded.cloud.saveFolderIndex('{"third":3}', 5)).resolves.toBe(6);
  });

  it('keeps an index sent in controls of its own when it is given none, and reads it back', async () => {
    const connector = fakeTelegramConnector({ control: () => undefined, storage: store(), scanDelayMs: 0 });
    const cloud = await connector.signInWithQr({
      onQr: vi.fn(),
      askPassword: vi.fn(),
      signal: new AbortController().signal,
    });
    const id = await cloud.saveFolderIndex('{"folders":[]}', null);
    await expect(cloud.loadFolderIndex()).resolves.toEqual({ id, text: '{"folders":[]}' });
  });
});

describe('fakeTelegramConnector: the folder index (#702)', () => {
  const DATE = '2026-12-14T09:05:00Z';
  const INDEX =
    '{"app":"xomoni-my-cloud","version":1,"folders":[{"id":"f00000000001","name":"گزارش\u200Cها","files":[1]}]}';
  const OLDER = '{"app":"xomoni-my-cloud","version":1,"folders":[]}';
  const MAX = FOLDER_INDEX_MAX_BYTES;
  const pdf: FakeFileMessage = {
    kind: 'file',
    media: 'document',
    name: 'a.pdf',
    size: 10,
    mime: 'application/pdf',
    date: DATE,
  };
  const index = (content: string, extra: Partial<FakeFileMessage> = {}): FakeFileMessage => ({
    kind: 'file',
    media: 'document',
    name: FOLDER_INDEX_NAME,
    mime: 'application/json',
    date: DATE,
    content,
    ...extra,
  });

  async function cloudWith(controls: FakeTelegramControl) {
    const { connector, handlers } = setup(controls);
    return connector.signInWithQr(handlers);
  }

  function failureOf(error: unknown) {
    expect(error).toBeInstanceOf(FolderError);
    return (error as FolderError).failure;
  }

  async function downloaded(cloud: TelegramCloud, id: number): Promise<string> {
    const chunks: Uint8Array[] = [];
    for await (const chunk of cloud.downloadFile(id, { signal: new AbortController().signal })) chunks.push(chunk);
    return chunks.map((chunk) => new TextDecoder().decode(chunk)).join('');
  }

  describe('loadFolderIndex', () => {
    it('answers null when Saved Messages hold no index', async () => {
      await expect((await cloudWith({ savedMessages: [pdf, { kind: 'text' }] })).loadFolderIndex()).resolves.toBeNull();
    });

    it('reads the newest index left in Saved Messages, as text', async () => {
      const controls: FakeTelegramControl = { savedMessages: [index(INDEX), pdf, index(OLDER)] };
      const cloud = await cloudWith(controls);
      await expect(cloud.loadFolderIndex()).resolves.toEqual({ id: 3, text: INDEX });
      controls.deletedIds = [3];
      await expect(cloud.loadFolderIndex()).resolves.toEqual({ id: 1, text: OLDER });
    });

    it.each([
      ['that name in another case', index(INDEX, { name: 'XOMONI-MY-CLOUD.json' })],
      ['a longer name', index(INDEX, { name: `${FOLDER_INDEX_NAME}.bak` })],
      ['a video of that name', index(INDEX, { media: 'video' })],
    ])('takes no file of %s for the index', async (_, message) => {
      await expect((await cloudWith({ savedMessages: [message] })).loadFolderIndex()).resolves.toBeNull();
    });

    it(`gives an index over ${String(MAX)} bytes, or not UTF-8, no text`, async () => {
      const controls: FakeTelegramControl = { savedMessages: [index('', { content: undefined, size: MAX + 1 })] };
      const cloud = await cloudWith(controls);
      await expect(cloud.loadFolderIndex()).resolves.toEqual({ id: 1, text: null });
      controls.savedMessages = [index('', { content: undefined, contentBase64: '/w==' })];
      await expect(cloud.loadFolderIndex()).resolves.toEqual({ id: 1, text: null });
      controls.savedMessages = [index(' '.repeat(MAX))];
      await expect(cloud.loadFolderIndex()).resolves.toEqual({ id: 1, text: ' '.repeat(MAX) });
    });

    it('reads the newest index below message `before`, stepping back past a newer file of that name', async () => {
      const foreign = '{"app":"another-app"}';
      const cloud = await cloudWith({ savedMessages: [index(foreign), pdf, index(INDEX), index(OLDER)] });
      await expect(cloud.loadFolderIndex()).resolves.toEqual({ id: 4, text: foreign });
      await expect(cloud.loadFolderIndex(4)).resolves.toEqual({ id: 2, text: INDEX });
      await expect(cloud.loadFolderIndex(2)).resolves.toEqual({ id: 1, text: OLDER });
      await expect(cloud.loadFolderIndex(1)).resolves.toBeNull();
      await expect(cloud.loadFolderIndex(1000)).resolves.toEqual({ id: 4, text: foreign });
    });

    it.each([0, -5, 1.5, 2 ** 31, Number.NaN, Number.POSITIVE_INFINITY])(
      'finds none below %s, which is no message id, before Telegram is asked anything',
      async (before) => {
        const controls: FakeTelegramControl = { savedMessages: [index(INDEX)] };
        const cloud = await cloudWith(controls);
        await expect(cloud.loadFolderIndex(before)).resolves.toBeNull();
        controls.unreachable = true;
        await expect(cloud.loadFolderIndex(before)).resolves.toBeNull();
        expect(failureOf(await cloud.loadFolderIndex(2).catch((e: unknown) => e))).toEqual({ kind: 'network' });
      },
    );

    it('gives the default file of that name as its text, another app’s file and not My Cloud’s index', async () => {
      const cloud = await cloudWith({});
      const at = FAKE_DEFAULT_SAVED_MESSAGES.findIndex((m) => m.kind === 'file' && m.name === FOLDER_INDEX_NAME);
      const stored = await cloud.loadFolderIndex();
      expect(stored).toEqual({ id: FAKE_DEFAULT_SAVED_MESSAGES.length - at, text: expect.any(String) as string });
      expect(readFolderIndex(stored?.text ?? '')).toEqual({ kind: 'foreign' });
    });
  });

  describe('saveFolderIndex', () => {
    it('makes the index Saved Messages’ newest message, kept in foldersSent, which the list never shows', async () => {
      const controls: FakeTelegramControl = { savedMessages: [pdf] };
      const cloud = await cloudWith(controls);
      const before = Date.now();
      await expect(cloud.saveFolderIndex(INDEX, null)).resolves.toBe(2);
      expect(controls.foldersSent).toEqual([{ ...index(INDEX), date: expect.any(String) as string, id: 2 }]);
      expect(Date.parse(controls.foldersSent?.[0]?.date ?? '')).toBeGreaterThanOrEqual(before);
      await expect(cloud.loadFolderIndex()).resolves.toEqual({ id: 2, text: INDEX });
      expect((await cloud.listFiles(null)).files.map((file) => file.id)).toEqual([1]);
      // Telegram gives a file's bytes, the index's too.
      await expect(downloaded(cloud, 2)).resolves.toBe(INDEX);
    });

    it('deletes the index it replaces', async () => {
      const controls: FakeTelegramControl = { savedMessages: [index(OLDER), pdf] };
      const cloud = await cloudWith(controls);
      await expect(cloud.saveFolderIndex(INDEX, 2)).resolves.toBe(3);
      expect(controls.deletedIds).toEqual([2]);
      expect(controls.savedNow?.map((message) => message.id)).toEqual([3, 1]);
    });

    it('never deletes a message that isn’t an index, one already gone, or the one it has just sent', async () => {
      const controls: FakeTelegramControl = { savedMessages: [index(OLDER), pdf], deletedIds: [2] };
      const cloud = await cloudWith(controls);
      await cloud.saveFolderIndex(INDEX, 1);
      await cloud.saveFolderIndex(INDEX, 2);
      await cloud.saveFolderIndex(INDEX, 99);
      await cloud.saveFolderIndex(INDEX, 6);
      expect(controls.deletedIds).toEqual([2]);
      expect(controls.savedNow?.map((message) => message.id)).toEqual([6, 5, 4, 3, 1]);
    });

    it('puts the indexes and the uploads in the order they were sent', async () => {
      const controls: FakeTelegramControl = { savedMessages: [pdf] };
      const cloud = await cloudWith(controls);
      const signal = new AbortController().signal;
      await cloud.uploadFile(new Blob(['x']), 'x.txt', { signal });
      await cloud.saveFolderIndex(INDEX, null);
      await cloud.uploadFile(new Blob(['y']), 'y.txt', { signal });
      expect(controls.savedNow?.map((message) => (message.kind === 'file' ? message.name : null))).toEqual([
        'y.txt',
        FOLDER_INDEX_NAME,
        'x.txt',
        'a.pdf',
      ]);
      expect((await cloud.listFiles(null)).files.map((file) => file.id)).toEqual([4, 2, 1]);
    });

    it(`refuses an index that is empty or over ${String(MAX)} bytes in UTF-8, before asking Telegram`, async () => {
      const controls: FakeTelegramControl = { savedMessages: [index(OLDER)] };
      const cloud = await cloudWith(controls);
      // Refused even while Telegram can't be reached: the real adapter sends nothing for it.
      controls.unreachable = true;
      // Persian letters take two bytes each: fewer characters than the limit, more bytes.
      for (const text of ['', 'x'.repeat(MAX + 1), 'ن'.repeat(MAX / 2 + 1)]) {
        expect(failureOf(await cloud.saveFolderIndex(text, 1).catch((e: unknown) => e))).toEqual({ kind: 'refused' });
      }
      expect(controls.foldersSent).toBeUndefined();
      expect(controls.deletedIds).toBeUndefined();
    });
  });

  describe('what a test can make it do', () => {
    it.each([
      ['network', { kind: 'network' }],
      ['session-ended', { kind: 'session-ended' }],
      [{ flood: 90 }, { kind: 'flood', waitSeconds: 90 }],
    ] as const)('fails a load once as %j with folderLoadFails, then reads', async (failure, expected) => {
      const controls: FakeTelegramControl = { savedMessages: [index(INDEX)], folderLoadFails: failure };
      const cloud = await cloudWith(controls);
      expect(failureOf(await cloud.loadFolderIndex().catch((e: unknown) => e))).toEqual(expected);
      expect(controls.folderLoadFails).toBeUndefined();
      await expect(cloud.loadFolderIndex()).resolves.toEqual({ id: 1, text: INDEX });
    });

    it('fails every load with folderLoadFailsAlways, until it is removed', async () => {
      const controls: FakeTelegramControl = {
        savedMessages: [index(INDEX)],
        folderLoadFailsAlways: 'network',
        folderLoadFails: 'session-ended',
      };
      const cloud = await cloudWith(controls);
      for (let i = 0; i < 3; i += 1) {
        expect(failureOf(await cloud.loadFolderIndex().catch((e: unknown) => e))).toEqual({ kind: 'network' });
      }
      delete controls.folderLoadFailsAlways;
      expect(failureOf(await cloud.loadFolderIndex().catch((e: unknown) => e))).toEqual({ kind: 'session-ended' });
      await expect(cloud.loadFolderIndex()).resolves.toEqual({ id: 1, text: INDEX });
    });

    it.each([
      ['network', { kind: 'network' }],
      ['session-ended', { kind: 'session-ended' }],
      ['refused', { kind: 'refused' }],
      [{ flood: 30 }, { kind: 'flood', waitSeconds: 30 }],
    ] as const)(
      'fails a save once as %j with folderSaveFails, sending and deleting nothing',
      async (failure, expected) => {
        const controls: FakeTelegramControl = { savedMessages: [index(OLDER)], folderSaveFails: failure };
        const cloud = await cloudWith(controls);
        expect(failureOf(await cloud.saveFolderIndex(INDEX, 1).catch((e: unknown) => e))).toEqual(expected);
        expect(controls.folderSaveFails).toBeUndefined();
        expect(controls.foldersSent).toBeUndefined();
        expect(controls.deletedIds).toBeUndefined();
        await expect(cloud.saveFolderIndex(INDEX, 1)).resolves.toBe(2);
      },
    );

    it('fails every save with folderSaveFailsAlways, until it is removed', async () => {
      const controls: FakeTelegramControl = { folderSaveFailsAlways: 'refused', folderSaveFails: { flood: 5 } };
      const cloud = await cloudWith(controls);
      for (let i = 0; i < 3; i += 1) {
        expect(failureOf(await cloud.saveFolderIndex(INDEX, null).catch((e: unknown) => e))).toEqual({
          kind: 'refused',
        });
      }
      delete controls.folderSaveFailsAlways;
      expect(failureOf(await cloud.saveFolderIndex(INDEX, null).catch((e: unknown) => e))).toEqual({
        kind: 'flood',
        waitSeconds: 5,
      });
      await expect(cloud.saveFolderIndex(INDEX, null)).resolves.toBeGreaterThan(0);
    });

    it.each([
      ['while Telegram is unreachable', 'unreachable', { kind: 'network' }],
      ['once the sessions were ended from Telegram', 'sessionsEnded', { kind: 'session-ended' }],
      ['once the cloud is closed', 'closed', { kind: 'network' }],
    ] as const)('fails a load and a save %s', async (_, what, expected) => {
      const controls: FakeTelegramControl = { savedMessages: [index(INDEX)] };
      const cloud = await cloudWith(controls);
      if (what === 'closed') await cloud.close();
      else controls[what] = true;
      expect(failureOf(await cloud.loadFolderIndex().catch((e: unknown) => e))).toEqual(expected);
      expect(failureOf(await cloud.saveFolderIndex(OLDER, 1).catch((e: unknown) => e))).toEqual(expected);
      expect(controls.foldersSent).toBeUndefined();
    });

    it('waits folderDelayMs before a load and a save answer', async () => {
      const controls: FakeTelegramControl = { savedMessages: [index(INDEX)] };
      const cloud = await cloudWith(controls);
      vi.useFakeTimers();
      controls.folderDelayMs = 1000;
      const loaded = vi.fn();
      const saved = vi.fn();
      void cloud.loadFolderIndex().then(loaded);
      void cloud.saveFolderIndex(OLDER, 1).then(saved);
      await vi.advanceTimersByTimeAsync(999);
      expect(loaded).not.toHaveBeenCalled();
      expect(saved).not.toHaveBeenCalled();
      expect(controls.foldersSent).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      expect(loaded).toHaveBeenCalledWith({ id: 1, text: INDEX });
      expect(saved).toHaveBeenCalledWith(2);
    });
  });
});

describe('fakeTelegramConnector: filesById (#702)', () => {
  const DATE = '2026-12-14T09:05:00Z';

  async function cloudWith(controls: FakeTelegramControl) {
    const { connector, handlers } = setup(controls);
    return connector.signInWithQr(handlers);
  }

  it('gives the files among the ids, once each, newest first, as listFiles shows them', async () => {
    const cloud = await cloudWith({ fileCount: 10 });
    const listed = (await cloud.listFiles(null)).files;
    const files = await cloud.filesById([2, 9, 5, 9]);
    expect(files.map((file) => file.id)).toEqual([9, 5, 2]);
    expect(files).toEqual(listed.filter((file) => [2, 5, 9].includes(file.id)));
  });

  it('leaves out a message that is gone, deleted, not a file, or the folder index', async () => {
    const savedMessages: FakeMessage[] = [
      { kind: 'file', media: 'document', name: FOLDER_INDEX_NAME, mime: 'application/json', date: DATE, content: '{}' },
      { kind: 'text' },
      { kind: 'file', media: 'document', name: 'kept.pdf', size: 3, mime: 'application/pdf', date: DATE },
      { kind: 'sticker' },
      { kind: 'file', media: 'document', name: 'deleted.pdf', size: 3, mime: 'application/pdf', date: DATE },
    ];
    const cloud = await cloudWith({ savedMessages, deletedIds: [1] });
    const files = await cloud.filesById([1, 2, 3, 4, 5, 6]);
    expect(files.map((file) => file.name)).toEqual(['kept.pdf']);
  });

  it('answers no file for no id', async () => {
    await expect((await cloudWith({ fileCount: 3 })).filesById([])).resolves.toEqual([]);
  });

  it.each([
    ['listFails, once', { listFails: 'session-ended' }, { kind: 'session-ended' }, true],
    ['listFailsAlways', { listFailsAlways: { flood: 40 } }, { kind: 'flood', waitSeconds: 40 }, false],
    ['unreachable', { unreachable: true }, { kind: 'network' }, false],
    ['sessionsEnded', { sessionsEnded: true }, { kind: 'session-ended' }, false],
  ] as const)('fails as listFiles does with %s', async (_, set, expected, once) => {
    const controls: FakeTelegramControl = { fileCount: 3 };
    const cloud = await cloudWith(controls);
    Object.assign(controls, set);
    const error = await cloud.filesById([1]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ListFilesError);
    expect((error as ListFilesError).failure).toEqual(expected);
    if (once) await expect(cloud.filesById([1])).resolves.toHaveLength(1);
  });

  it('fails as network once the cloud is closed', async () => {
    const cloud = await cloudWith({ fileCount: 3 });
    await cloud.close();
    await expect(cloud.filesById([1])).rejects.toMatchObject({ failure: { kind: 'network' } });
  });

  it('waits listDelayMs before answering', async () => {
    const controls: FakeTelegramControl = { fileCount: 3 };
    const cloud = await cloudWith(controls);
    vi.useFakeTimers();
    controls.listDelayMs = 500;
    const done = vi.fn();
    void cloud.filesById([1]).then(done);
    await vi.advanceTimersByTimeAsync(499);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalled();
  });
});
