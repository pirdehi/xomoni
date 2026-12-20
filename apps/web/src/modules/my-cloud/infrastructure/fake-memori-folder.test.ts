import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeDirectory } from '@test/fakes/file-system';
import { SaveError } from '../domain/saving';
import { FAKE_TELEGRAM_CONTROL, fakeTelegramControl, type FakeTelegramControl } from './fake-control';
import { fakeMemoriFolder } from './fake-memori-folder';
import type { FolderHandleStore, MemoriDirectory } from './memori-folder';

/** A store in memory, shared by the "pages" of one test, as IndexedDB is across reloads. */
function memoryStore() {
  const memory: { value: unknown } = { value: undefined };
  return Object.assign(memory, {
    get: () => Promise.resolve(memory.value),
    set: (directory: MemoriDirectory) => {
      memory.value = directory;
      return Promise.resolve();
    },
    remove: () => {
      memory.value = undefined;
      return Promise.resolve();
    },
  }) satisfies FolderHandleStore;
}

/** The browser's private folder, a store, and a way to open the page (again) with `controls`. */
function browser(controls: FakeTelegramControl = {}) {
  const top = FakeDirectory.root('');
  const store = memoryStore();
  const page = () => fakeMemoriFolder(() => controls, { root: () => Promise.resolve(top), store });
  return { top, store, page, controls };
}

const chunks = (text: string): AsyncIterable<Uint8Array> => ({
  async *[Symbol.asyncIterator]() {
    await Promise.resolve();
    yield new TextEncoder().encode(text);
  },
});
const signal = () => new AbortController().signal;

afterEach(() => {
  Reflect.deleteProperty(globalThis, FAKE_TELEGRAM_CONTROL);
  vi.unstubAllGlobals();
});

describe('fakeMemoriFolder: the picker', () => {
  it('hands over the top of the private folder by default, so memori is made there', async () => {
    const { top, store, page } = browser();
    const folder = page();
    expect(folder.supported()).toBe(true);
    await expect(folder.current()).resolves.toEqual({ kind: 'none' });
    await expect(folder.choose()).resolves.toEqual({ kind: 'ready', name: 'memori' });
    expect(top.names()).toEqual(['memori']);
    expect(store.value).toBe(top.entries.get('memori'));
    const saved = await folder.save('a.txt', chunks('hello'), signal());
    expect(saved.name).toBe('a.txt');
    expect(top.folder('memori').bytesOf('a.txt')).toEqual(new TextEncoder().encode('hello'));
  });

  it('hands over a folder named memori, used as it is (opfs-memori)', async () => {
    const { top, page } = browser({ memoriPick: 'opfs-memori' });
    await page().choose();
    expect(top.names()).toEqual(['memori']);
    expect(top.folder('memori').names()).toEqual([]);
  });

  it('hands over a folder of a given name, with memori made inside it', async () => {
    const { top, store, page } = browser({ memoriPick: { folder: 'Documents' } });
    await expect(page().choose()).resolves.toEqual({ kind: 'ready', name: 'memori' });
    expect(top.folder('Documents').names()).toEqual(['memori']);
    expect(store.value).toBe(top.folder('Documents').entries.get('memori'));
  });

  it('closes without a choice (cancel), keeping nothing', async () => {
    const { store, page } = browser({ memoriPick: 'cancel' });
    await expect(page().choose()).rejects.toMatchObject({ name: 'AbortError' });
    expect(store.value).toBeUndefined();
  });

  it('refuses access (deny) as folder-denied', async () => {
    const { page } = browser({ memoriPick: 'deny' });
    const error = await page()
      .choose()
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SaveError);
    expect((error as SaveError).failure).toEqual({ kind: 'folder-denied' });
  });

  it('reads the controls at each step', async () => {
    const { top, page, controls } = browser({ memoriPick: 'cancel' });
    const folder = page();
    await expect(folder.choose()).rejects.toMatchObject({ name: 'AbortError' });
    controls.memoriPick = { folder: 'Desktop' };
    await expect(folder.choose()).resolves.toMatchObject({ kind: 'ready' });
    expect(top.names()).toEqual(['Desktop']);
  });
});

describe('fakeMemoriFolder: access', () => {
  it('with prompt, asks again after a reload until the person allows it, then keeps it for the page', async () => {
    const { page, controls } = browser();
    const first = page();
    await first.choose();
    controls.memoriPermission = 'prompt';
    // The page that chose the folder keeps the access it was given; a reload (a new page) has to ask again.
    await expect(first.current()).resolves.toEqual({ kind: 'ready', name: 'memori' });
    const reloaded = page();
    await expect(reloaded.current()).resolves.toEqual({ kind: 'needs-permission', name: 'memori' });
    await expect(reloaded.find('a.txt', 1)).rejects.toMatchObject({ failure: { kind: 'folder-denied' } });
    await expect(reloaded.allow()).resolves.toEqual({ kind: 'ready', name: 'memori' });
    await expect(reloaded.current()).resolves.toEqual({ kind: 'ready', name: 'memori' });
    await expect(reloaded.save('a.txt', chunks('a'), signal())).resolves.toMatchObject({ name: 'a.txt' });
    await expect(page().current()).resolves.toEqual({ kind: 'needs-permission', name: 'memori' });
  });

  it('with denied, refuses to allow the kept folder, but a folder chosen afresh works', async () => {
    const { page, controls } = browser();
    await page().choose();
    controls.memoriPermission = 'denied';
    const reloaded = page();
    await expect(reloaded.current()).resolves.toEqual({ kind: 'needs-permission', name: 'memori' });
    await expect(reloaded.allow()).rejects.toMatchObject({ failure: { kind: 'folder-denied' } });
    await expect(reloaded.choose()).resolves.toEqual({ kind: 'ready', name: 'memori' });
    await expect(reloaded.save('a.txt', chunks('a'), signal())).resolves.toMatchObject({ name: 'a.txt' });
  });

  it('keeps the folder across reloads with access granted by default', async () => {
    const { page } = browser();
    await page().choose();
    await expect(page().current()).resolves.toEqual({ kind: 'ready', name: 'memori' });
  });
});

describe('fakeMemoriFolder: a browser without a folder', () => {
  it('says unsupported with memoriUnsupported', async () => {
    const { page } = browser({ memoriUnsupported: true });
    const folder = page();
    expect(folder.supported()).toBe(false);
    await expect(folder.current()).resolves.toEqual({ kind: 'unsupported' });
  });
});

describe('fakeMemoriFolder: kinds of file the browser refuses (#731)', () => {
  it('refuses a name with an extension of memoriRefusedExtensions, in any case, as Chromium does: name-refused', async () => {
    const { top, page } = browser({ memoriRefusedExtensions: ['ini', '.DLL'] });
    const folder = page();
    await folder.choose();
    await expect(folder.find('settings.ini', 4)).rejects.toMatchObject({ failure: { kind: 'name-refused' } });
    await expect(folder.save('Settings.INI', chunks('[a]'), signal())).rejects.toMatchObject({
      failure: { kind: 'name-refused' },
    });
    await expect(folder.save('a.dll', chunks('MZ'), signal())).rejects.toMatchObject({
      failure: { kind: 'name-refused' },
    });
    expect(top.folder('memori').names()).toEqual([]);
    await expect(folder.save('ini', chunks('no extension'), signal())).resolves.toMatchObject({ name: 'ini' });
    await expect(folder.save('notes.ini.txt', chunks('t'), signal())).resolves.toMatchObject({ name: 'notes.ini.txt' });
  });

  it('throws Chromium’s TypeError from getFileHandle, with create or without, in a folder made inside', async () => {
    const { top, store, page } = browser({ memoriPick: { folder: 'Documents' }, memoriRefusedExtensions: ['ini'] });
    await page().choose();
    // The kept handle is the private folder's own, as IndexedDB can only keep that.
    expect(store.value).toBe(top.folder('Documents').entries.get('memori'));
    const kept = await page().current();
    expect(kept).toEqual({ kind: 'ready', name: 'memori' });
    const reloaded = page();
    await expect(reloaded.find('a.ini', 1)).rejects.toMatchObject({ failure: { kind: 'name-refused' } });
    await expect(reloaded.save('a.txt', chunks('a'), signal())).resolves.toMatchObject({ name: 'a.txt' });
    expect(top.folder('Documents').folder('memori').names()).toEqual(['a.txt']);
  });

  it('reads the control at each call, and refuses nothing without it', async () => {
    const { top, page, controls } = browser();
    const folder = page();
    await folder.choose();
    await expect(folder.save('a.ini', chunks('a'), signal())).resolves.toMatchObject({ name: 'a.ini' });
    controls.memoriRefusedExtensions = ['ini'];
    await expect(folder.find('a.ini', 1)).rejects.toMatchObject({ failure: { kind: 'name-refused' } });
    controls.memoriRefusedExtensions = [];
    await expect(folder.find('a.ini', 1)).resolves.toBeInstanceOf(File);
    expect(top.folder('memori').names()).toEqual(['a.ini']);
  });

  it('keeps a value that is no folder as it is', async () => {
    const { store, page } = browser();
    store.value = 'old';
    await expect(page().current()).resolves.toEqual({ kind: 'none' });
    expect(store.value).toBe('old');
  });
});

describe('fakeMemoriFolder: defaults', () => {
  it('reads window.__xomoniFakeTelegram and the browser’s private folder', async () => {
    const top = FakeDirectory.root('');
    vi.stubGlobal('navigator', { storage: { getDirectory: () => Promise.resolve(top) } });
    Reflect.set(globalThis, FAKE_TELEGRAM_CONTROL, { memoriPick: { folder: 'Pictures' } });
    expect(fakeTelegramControl()).toEqual({ memoriPick: { folder: 'Pictures' } });
    const store = memoryStore();
    await expect(fakeMemoriFolder(undefined, { store }).choose()).resolves.toMatchObject({ kind: 'ready' });
    expect(top.names()).toEqual(['Pictures']);
  });

  it('has no controls when the page set none', () => {
    expect(fakeTelegramControl()).toBeUndefined();
  });
});
