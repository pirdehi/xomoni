import { afterEach, describe, expect, it, vi } from 'vitest';
import type { QrSignInHandlers, TelegramCloud } from '../application/ports';
import { FILE_KINDS, FILES_PER_PAGE, FOLDER_INDEX_NAME, ListFilesError, type CloudFile } from '../domain/files';
import { SaveError } from '../domain/saving';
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
    [
      'the folder index',
      {
        savedMessages: [
          { kind: 'file', media: 'document', name: FOLDER_INDEX_NAME, size: 5, mime: 'application/json', date: DATE },
        ],
      },
      1,
    ],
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
