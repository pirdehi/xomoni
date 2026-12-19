import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeDirectory, FakeFile, FakeWritable } from '@test/fakes/file-system';
import { SaveError, copyName } from '../domain/saving';
import {
  COPIES_MAX,
  MEMORI_HANDLE_STORE,
  fileSystemMemoriFolder,
  indexedDbFolderStore,
  type FolderHandleStore,
  type MemoriDirectory,
} from './memori-folder';

const encoder = new TextEncoder();
const bytes = (text: string) => encoder.encode(text);
const text = async (file: File | null | undefined) =>
  file ? new TextDecoder().decode(await file.arrayBuffer()) : null;

/** A store in memory, holding `initial` at first; `value` is what it holds now. */
function memoryStore(initial?: unknown) {
  const memory: { value: unknown } = { value: initial };
  return Object.assign(memory, {
    get: vi.fn(() => Promise.resolve(memory.value)),
    set: vi.fn((directory: MemoriDirectory) => {
      memory.value = directory;
      return Promise.resolve();
    }),
    remove: vi.fn(() => {
      memory.value = undefined;
      return Promise.resolve();
    }),
  }) satisfies FolderHandleStore;
}

/** A folder whose picker hands over `picked`, and whose store holds `kept`; access answered by the handles. */
function setup({
  picked = FakeDirectory.root('Documents'),
  kept,
  supported = true,
}: { picked?: FakeDirectory; kept?: unknown; supported?: boolean } = {}) {
  const store = memoryStore(kept);
  const pickDirectory = vi.fn((): Promise<MemoriDirectory> => Promise.resolve(picked));
  const folder = fileSystemMemoriFolder({ supported: () => supported, pickDirectory, store });
  return { folder, store, pickDirectory, picked };
}

/** A folder already chosen and kept: `memori` inside `Documents`, with access. */
function chosen() {
  const documents = FakeDirectory.root('Documents');
  const memori = documents.folder('memori');
  return { ...setup({ picked: documents, kept: memori }), memori, documents };
}

/**
 * Chunks from `parts`, a step apart (waiting on `gate` before each after the first), then `end` thrown if given;
 * `seen` says how many were given and whether the download stopped.
 */
function source(parts: Uint8Array[], { end, gate }: { end?: Error; gate?: Promise<void> } = {}) {
  const seen = { given: 0, stopped: false };
  const chunks: AsyncIterable<Uint8Array> = {
    async *[Symbol.asyncIterator]() {
      try {
        for (const part of parts) {
          await (seen.given > 0 && gate ? gate : Promise.resolve());
          seen.given += 1;
          yield part;
        }
        if (end !== undefined) throw end;
      } finally {
        seen.stopped = true;
      }
    },
  };
  return { chunks, seen };
}

const signal = () => new AbortController().signal;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function failureOf(work: Promise<unknown>) {
  const error = await work.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(SaveError);
  return (error as SaveError).failure;
}

describe('fileSystemMemoriFolder: whether the browser keeps a folder', () => {
  it('says unsupported, asking nothing, where the browser has no folder picker', async () => {
    const { folder, store, pickDirectory } = setup({ supported: false });
    expect(folder.supported()).toBe(false);
    await expect(folder.current()).resolves.toEqual({ kind: 'unsupported' });
    await expect(folder.choose()).resolves.toEqual({ kind: 'unsupported' });
    await expect(folder.allow()).resolves.toEqual({ kind: 'unsupported' });
    expect(pickDirectory).not.toHaveBeenCalled();
    expect(store.get).not.toHaveBeenCalled();
  });

  it('takes the browser’s own picker by default: none in Node', () => {
    expect(fileSystemMemoriFolder({ store: memoryStore() }).supported()).toBe(false);
  });
});

describe('fileSystemMemoriFolder: the browser’s own picker and access', () => {
  it('opens Chromium’s picker for a folder to read and write, under Cloud’s own id', async () => {
    const showDirectoryPicker = vi.fn(() => Promise.resolve(FakeDirectory.root('Documents')));
    vi.stubGlobal('window', { showDirectoryPicker });
    const folder = fileSystemMemoriFolder({ store: memoryStore() });
    expect(folder.supported()).toBe(true);
    await expect(folder.choose()).resolves.toEqual({ kind: 'ready', name: 'memori' });
    expect(showDirectoryPicker).toHaveBeenCalledWith({ id: 'xomoni-memori', mode: 'readwrite' });
  });

  it('says folder-failed when the browser has no picker after all', async () => {
    vi.stubGlobal('window', {});
    const folder = fileSystemMemoriFolder({ supported: () => true, store: memoryStore() });
    expect(await failureOf(folder.choose())).toEqual({ kind: 'folder-failed' });
  });

  it('takes a folder whose handle can’t say or ask for access as always allowed', async () => {
    const memori = FakeDirectory.root('memori');
    const bare: MemoriDirectory = {
      kind: 'directory',
      name: memori.name,
      getDirectoryHandle: (name, options) => memori.getDirectoryHandle(name, options),
      getFileHandle: (name, options) => memori.getFileHandle(name, options),
      removeEntry: (name) => memori.removeEntry(name),
    };
    const { folder } = setup({ kept: bare });
    await expect(folder.current()).resolves.toEqual({ kind: 'ready', name: 'memori' });
    await expect(folder.allow()).resolves.toEqual({ kind: 'ready', name: 'memori' });
    await expect(folder.save('a.txt', source([bytes('a')]).chunks, signal())).resolves.toMatchObject({ name: 'a.txt' });
  });
});

describe('fileSystemMemoriFolder: current', () => {
  it('is none before a folder is chosen, and for anything else the store holds', async () => {
    for (const kept of [undefined, null, 'memori', { kind: 'directory', name: 'memori' }, { kind: 'file' }]) {
      await expect(setup({ kept }).folder.current()).resolves.toEqual({ kind: 'none' });
    }
  });

  it('is ready with the kept folder’s name while the page has access', async () => {
    const { folder } = chosen();
    await expect(folder.current()).resolves.toEqual({ kind: 'ready', name: 'memori' });
  });

  it.each(['prompt', 'denied'] as const)('needs permission when the browser says %s', async (permission) => {
    const { folder, memori } = chosen();
    memori.permission = permission;
    await expect(folder.current()).resolves.toEqual({ kind: 'needs-permission', name: 'memori' });
    expect(memori.requests).toBe(0);
  });

  it('rejects when the store can’t be read, and reads it again next time', async () => {
    const { folder, store } = chosen();
    store.get.mockRejectedValueOnce(new Error('IndexedDB is broken'));
    await expect(folder.current()).rejects.toThrow('IndexedDB is broken');
    await expect(folder.current()).resolves.toEqual({ kind: 'ready', name: 'memori' });
  });

  it('reads the store once, then keeps the folder in memory', async () => {
    const { folder, store } = chosen();
    await folder.current();
    await folder.current();
    expect(store.get).toHaveBeenCalledTimes(1);
  });
});

describe('fileSystemMemoriFolder: choose', () => {
  it('makes memori inside the folder chosen and keeps only memori’s handle', async () => {
    const { folder, store, picked } = setup();
    await expect(folder.choose()).resolves.toEqual({ kind: 'ready', name: 'memori' });
    expect(picked.names()).toEqual(['memori']);
    expect(store.set).toHaveBeenCalledTimes(1);
    expect(store.value).toBe(picked.entries.get('memori'));
    await expect(folder.current()).resolves.toEqual({ kind: 'ready', name: 'memori' });
  });

  it('uses the memori already inside the folder chosen, as it is', async () => {
    const picked = FakeDirectory.root('Documents');
    const memori = picked.folder('memori');
    memori.put('old.txt', bytes('kept'));
    const { folder, store } = setup({ picked });
    await folder.choose();
    expect(store.value).toBe(memori);
    expect(memori.bytesOf('old.txt')).toEqual(bytes('kept'));
    expect(picked.fs.log).toEqual([]);
  });

  it.each(['memori', 'Memori', 'MEMORI'])(
    'uses a chosen folder named %s itself, with no memori inside it',
    async (name) => {
      const picked = FakeDirectory.root(name);
      const { folder, store } = setup({ picked });
      await expect(folder.choose()).resolves.toEqual({ kind: 'ready', name });
      expect(store.value).toBe(picked);
      expect(picked.names()).toEqual([]);
    },
  );

  it('shows the picker before any await, as the browser allows it only right after a click', () => {
    const { folder, pickDirectory } = setup();
    void folder.choose();
    expect(pickDirectory).toHaveBeenCalledTimes(1);
  });

  it('passes on the AbortError of a picker closed without a choice, keeping nothing', async () => {
    const { folder, store, pickDirectory } = setup();
    pickDirectory.mockRejectedValueOnce(new DOMException('The user aborted a request.', 'AbortError'));
    await expect(folder.choose()).rejects.toMatchObject({ name: 'AbortError' });
    expect(store.set).not.toHaveBeenCalled();
    await expect(folder.current()).resolves.toEqual({ kind: 'none' });
  });

  it.each([
    ['refused', new DOMException('Not allowed', 'NotAllowedError'), 'folder-denied'],
    ['asked without a click', new DOMException('User activation is required', 'SecurityError'), 'folder-denied'],
    ['not supported', new DOMException('No picker', 'NotSupportedError'), 'folder-failed'],
    ['broken', new Error('picker crashed'), 'folder-failed'],
  ])('says %s as %s', async (_, error, kind) => {
    const { folder, store, pickDirectory } = setup();
    pickDirectory.mockRejectedValueOnce(error);
    expect(await failureOf(folder.choose())).toEqual({ kind });
    expect(store.set).not.toHaveBeenCalled();
  });

  it('says folder-failed when memori can’t be made: a file of that name, or a read-only folder', async () => {
    const withFile = FakeDirectory.root('Documents');
    withFile.put('memori', bytes('a file'));
    expect(await failureOf(setup({ picked: withFile }).folder.choose())).toEqual({ kind: 'folder-failed' });
    expect(withFile.bytesOf('memori')).toEqual(bytes('a file'));

    const readOnly = FakeDirectory.root('System', {
      directoryFails: new DOMException('ro', 'NoModificationAllowedError'),
    });
    expect(await failureOf(setup({ picked: readOnly }).folder.choose())).toEqual({ kind: 'folder-failed' });
  });

  it('still works until the page closes when the store can’t keep the folder', async () => {
    const { folder, store, picked } = setup();
    store.set.mockRejectedValueOnce(new Error('QuotaExceededError'));
    await expect(folder.choose()).resolves.toEqual({ kind: 'ready', name: 'memori' });
    const { name } = await folder.save('a.txt', source([bytes('a')]).chunks, signal());
    expect(name).toBe('a.txt');
    expect(picked.folder('memori').bytesOf('a.txt')).toEqual(bytes('a'));
  });

  it('changes the folder: the next file goes to the new memori, and nothing in the first changes', async () => {
    const { folder, store, memori, pickDirectory } = chosen();
    memori.put('a.txt', bytes('first'));
    const other = FakeDirectory.root('Desktop');
    pickDirectory.mockResolvedValueOnce(other);
    await expect(folder.choose()).resolves.toEqual({ kind: 'ready', name: 'memori' });
    expect(store.value).toBe(other.entries.get('memori'));
    await folder.save('a.txt', source([bytes('second')]).chunks, signal());
    expect(other.folder('memori').bytesOf('a.txt')).toEqual(bytes('second'));
    expect(memori.names()).toEqual(['a.txt']);
    expect(memori.bytesOf('a.txt')).toEqual(bytes('first'));
  });
});

describe('fileSystemMemoriFolder: allow', () => {
  it('asks for access to the kept folder at once, in the click, and is ready once given', async () => {
    const { folder, memori } = chosen();
    memori.permission = 'prompt';
    await expect(folder.current()).resolves.toMatchObject({ kind: 'needs-permission' });
    const allowing = folder.allow();
    expect(memori.requests).toBe(1);
    await expect(allowing).resolves.toEqual({ kind: 'ready', name: 'memori' });
    await expect(folder.current()).resolves.toEqual({ kind: 'ready', name: 'memori' });
  });

  it('reads the store first when the folder isn’t known yet', async () => {
    const { folder, memori } = chosen();
    memori.permission = 'prompt';
    await expect(folder.allow()).resolves.toEqual({ kind: 'ready', name: 'memori' });
    expect(memori.requests).toBe(1);
  });

  it.each(['denied', 'prompt'] as const)('says folder-denied when the person answers %s', async (answer) => {
    const { folder, memori } = chosen();
    memori.permission = 'prompt';
    memori.answer = answer;
    expect(await failureOf(folder.allow())).toEqual({ kind: 'folder-denied' });
    await expect(folder.current()).resolves.toMatchObject({ kind: 'needs-permission' });
  });

  it.each([
    [new DOMException('User activation is required', 'SecurityError'), 'folder-denied'],
    [new Error('broken'), 'folder-failed'],
  ])('says %s as %s', async (error, kind) => {
    const { folder, memori } = chosen();
    vi.spyOn(memori, 'requestPermission').mockRejectedValueOnce(error);
    expect(await failureOf(folder.allow())).toEqual({ kind });
  });

  it('is none, asking nothing, without a kept folder', async () => {
    const { folder, pickDirectory } = setup();
    await expect(folder.allow()).resolves.toEqual({ kind: 'none' });
    expect(pickDirectory).not.toHaveBeenCalled();
  });
});

describe('fileSystemMemoriFolder: find', () => {
  it('gives the saved file of exactly that name and size', async () => {
    const { folder, memori } = chosen();
    memori.put('report.pdf', bytes('12345'));
    const found = await folder.find('report.pdf', 5);
    expect(await text(found)).toBe('12345');
    expect(found?.name).toBe('report.pdf');
  });

  it('gives null for another size, no such file, or a folder of that name', async () => {
    const { folder, memori } = chosen();
    memori.put('report.pdf', bytes('12345'));
    memori.folder('photos');
    await expect(folder.find('report.pdf', 6)).resolves.toBeNull();
    await expect(folder.find('other.pdf', 5)).resolves.toBeNull();
    await expect(folder.find('photos', 0)).resolves.toBeNull();
  });

  it('finds an empty file', async () => {
    const { folder, memori } = chosen();
    memori.put('empty.txt', new Uint8Array(0));
    await expect(folder.find('empty.txt', 0)).resolves.toBeInstanceOf(File);
  });

  it('says folder-denied without a folder, or without access to it', async () => {
    expect(await failureOf(setup().folder.find('a.txt', 1))).toEqual({ kind: 'folder-denied' });
    const { folder, memori } = chosen();
    memori.permission = 'prompt';
    expect(await failureOf(folder.find('a.txt', 1))).toEqual({ kind: 'folder-denied' });
  });

  it.each([
    [new DOMException('gone', 'NotAllowedError'), 'folder-denied'],
    [new DOMException('broken', 'InvalidStateError'), 'folder-failed'],
  ])('says a failed read (%s) as %s', async (error, kind) => {
    const { folder, memori } = chosen();
    memori.put('a.txt', bytes('a'));
    memori.fs.faults.readFails = error;
    expect(await failureOf(folder.find('a.txt', 1))).toEqual({ kind });
  });

  it('says folder-failed when the browser can’t say what access it has', async () => {
    const { folder, memori } = chosen();
    vi.spyOn(memori, 'queryPermission').mockRejectedValueOnce(new Error('broken'));
    expect(await failureOf(folder.find('a.txt', 1))).toEqual({ kind: 'folder-failed' });
  });

  it('says name-refused when the browser won’t look up the name, as Chromium for .ini on Windows (#731)', async () => {
    const { folder, memori } = chosen();
    memori.fs.faults.lookupFails = new TypeError('Name is not allowed.');
    expect(await failureOf(folder.find('settings.ini', 4))).toEqual({ kind: 'name-refused' });
    expect(memori.fs.log).toEqual([]);
  });

  it('keeps a TypeError of reading the file found as folder-failed, not name-refused', async () => {
    const { folder, memori } = chosen();
    memori.put('a.txt', bytes('a'));
    memori.fs.faults.readFails = new TypeError('broken');
    expect(await failureOf(folder.find('a.txt', 1))).toEqual({ kind: 'folder-failed' });
  });
});

describe('fileSystemMemoriFolder: save', () => {
  it('writes each chunk to a new file as it comes, and gives the file read back', async () => {
    const { folder, memori } = chosen();
    const { chunks, seen } = source([bytes('Hello, '), bytes('memori'), bytes('!')]);
    const writable = vi.spyOn(FakeFile.prototype, 'createWritable');
    const saved = await folder.save('note.txt', chunks, signal());
    expect(saved.name).toBe('note.txt');
    expect(await text(saved.file)).toBe('Hello, memori!');
    expect(memori.bytesOf('note.txt')).toEqual(bytes('Hello, memori!'));
    expect(seen).toEqual({ given: 3, stopped: true });
    expect(writable).toHaveBeenCalledWith({ keepExistingData: false });
    expect(memori.fs.log).toEqual(['created memori/note.txt', 'wrote memori/note.txt']);
  });

  it('writes the bytes as they arrive, before the next chunk is asked for', async () => {
    const { folder, memori } = chosen();
    const writablesOpen: number[] = [];
    const chunks: AsyncIterable<Uint8Array> = {
      async *[Symbol.asyncIterator]() {
        for (const part of ['ab', 'cd', 'ef']) {
          const file = memori.entries.get('x.bin');
          writablesOpen.push(file instanceof FakeFile ? file.openWritables : -1);
          yield bytes(part);
          await Promise.resolve();
        }
      },
    };
    await folder.save('x.bin', chunks, signal());
    // The file and its writable exist from the first chunk on: nothing is gathered in memory first.
    expect(writablesOpen).toEqual([1, 1, 1]);
  });

  it('saves an empty file', async () => {
    const { folder, memori } = chosen();
    const saved = await folder.save('empty.txt', source([]).chunks, signal());
    expect(saved.file.size).toBe(0);
    expect(memori.bytesOf('empty.txt')).toEqual(new Uint8Array(0));
  });

  it('saves beside a taken name as name (2), then (3), leaving those files as they were', async () => {
    const { folder, memori } = chosen();
    memori.put('report.pdf', bytes('first'));
    const second = await folder.save('report.pdf', source([bytes('second')]).chunks, signal());
    expect(second.name).toBe('report (2).pdf');
    const third = await folder.save('report.pdf', source([bytes('third')]).chunks, signal());
    expect(third.name).toBe('report (3).pdf');
    expect(memori.bytesOf('report.pdf')).toEqual(bytes('first'));
    expect(memori.bytesOf('report (2).pdf')).toEqual(bytes('second'));
    expect(memori.bytesOf('report (3).pdf')).toEqual(bytes('third'));
  });

  it('takes a folder of that name for a taken name too', async () => {
    const { folder, memori } = chosen();
    memori.folder('notes');
    await expect(folder.save('notes', source([bytes('x')]).chunks, signal())).resolves.toMatchObject({
      name: 'notes (2)',
    });
  });

  it(`says folder-failed, writing nothing, when ${String(COPIES_MAX)} names are taken`, async () => {
    const { folder, memori } = chosen();
    memori.put('a.txt', bytes('0'));
    for (let n = 2; n <= COPIES_MAX; n += 1) memori.put(copyName('a.txt', n), bytes(String(n)));
    const { chunks, seen } = source([bytes('new')]);
    expect(await failureOf(folder.save('a.txt', chunks, signal()))).toEqual({ kind: 'folder-failed' });
    expect(seen.given).toBe(0);
    expect(memori.entries.size).toBe(COPIES_MAX);
  });

  it('passes on the download’s own failure unchanged and removes the partial file, and only it', async () => {
    const { folder, memori } = chosen();
    memori.put('keep.txt', bytes('keep'));
    const broke = new SaveError({ kind: 'network' });
    const { chunks } = source([bytes('half')], { end: broke });
    await expect(folder.save('file.txt', chunks, signal())).rejects.toBe(broke);
    expect(memori.names()).toEqual(['keep.txt']);
    expect(memori.fs.log).toEqual(['created memori/file.txt', 'aborted memori/file.txt', 'removed memori/file.txt']);
  });

  it('passes on the AbortError of a cancelled download and removes the partial file', async () => {
    const { folder, memori } = chosen();
    const { chunks } = source([bytes('half')], { end: new DOMException('cancelled', 'AbortError') });
    await expect(folder.save('file.txt', chunks, signal())).rejects.toMatchObject({ name: 'AbortError' });
    expect(memori.names()).toEqual([]);
  });

  it('stops at a cancel between chunks: AbortError, the download stopped, nothing left', async () => {
    const { folder, memori } = chosen();
    const controller = new AbortController();
    let open: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (open = resolve));
    const { chunks, seen } = source([bytes('a'), bytes('b'), bytes('c')], { gate });
    const saving = folder.save('file.txt', chunks, controller.signal);
    await vi.waitFor(() => expect(seen.given).toBe(1));
    controller.abort();
    open();
    await expect(saving).rejects.toMatchObject({ name: 'AbortError' });
    expect(seen).toEqual({ given: 2, stopped: true });
    expect(memori.names()).toEqual([]);
    expect(memori.fs.log).toEqual(['created memori/file.txt', 'aborted memori/file.txt', 'removed memori/file.txt']);
  });

  it('rejects with AbortError at once, making nothing, when already cancelled', async () => {
    const { folder, memori } = chosen();
    const controller = new AbortController();
    controller.abort();
    const { chunks, seen } = source([bytes('a')]);
    await expect(folder.save('file.txt', chunks, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(seen.given).toBe(0);
    expect(memori.fs.log).toEqual([]);
  });

  it('says AbortError, not a failure, when the person cancels as the file closes', async () => {
    const { folder, memori } = chosen();
    const controller = new AbortController();
    memori.fs.faults.closeFails = new DOMException('The operation was aborted.', 'AbortError');
    const close = FakeWritable.prototype.close;
    vi.spyOn(FakeWritable.prototype, 'close').mockImplementationOnce(function (this: FakeWritable) {
      controller.abort();
      return close.call(this);
    });
    const error = await folder
      .save('file.txt', source([bytes('a')]).chunks, controller.signal)
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ name: 'AbortError' });
    expect(error).not.toBeInstanceOf(SaveError);
    expect(memori.names()).toEqual([]);
  });

  it.each([
    ['the disk is full', { writeFails: { bytes: 2, error: new DOMException('full', 'QuotaExceededError') } }],
    ['the file can’t be closed', { closeFails: new DOMException('full', 'QuotaExceededError') }],
    ['Safe Browsing blocks it', { closeFails: new DOMException('blocked', 'AbortError') }],
    ['the folder was moved', { createFails: new DOMException('gone', 'NotFoundError') }],
    ['the folder is read-only', { writableFails: new DOMException('ro', 'NoModificationAllowedError') }],
  ])('says folder-failed when %s, leaving nothing', async (_, faults) => {
    const { folder, memori } = chosen();
    memori.put('keep.txt', bytes('keep'));
    Object.assign(memori.fs.faults, faults);
    const { chunks, seen } = source([bytes('ab'), bytes('cd'), bytes('ef')]);
    expect(await failureOf(folder.save('file.txt', chunks, signal()))).toEqual({ kind: 'folder-failed' });
    // The download never started, or it was stopped.
    expect(seen.given === 0 || seen.stopped).toBe(true);
    expect(memori.names()).toEqual(['keep.txt']);
    expect(memori.bytesOf('keep.txt')).toEqual(bytes('keep'));
  });

  it('says name-refused, reading, making and removing nothing, when the browser won’t create the name (#731)', async () => {
    const { folder, memori } = chosen();
    memori.put('keep.txt', bytes('keep'));
    memori.fs.faults.createFails = new TypeError('Name is not allowed.');
    const { chunks, seen } = source([bytes('[general]')]);
    expect(await failureOf(folder.save('settings.ini', chunks, signal()))).toEqual({ kind: 'name-refused' });
    expect(seen.given).toBe(0);
    expect(memori.names()).toEqual(['keep.txt']);
    expect(memori.fs.log).toEqual([]);
  });

  it('says name-refused, reading nothing, when the browser won’t look up the name for a free one (#731)', async () => {
    const { folder, memori } = chosen();
    memori.fs.faults.lookupFails = new TypeError('Name is not allowed.');
    const { chunks, seen } = source([bytes('[general]')]);
    expect(await failureOf(folder.save('settings.ini', chunks, signal()))).toEqual({ kind: 'name-refused' });
    expect(seen.given).toBe(0);
    expect(memori.fs.log).toEqual([]);
  });

  it('says AbortError, not name-refused, when the person cancelled as the browser refused the name', async () => {
    const { folder, memori } = chosen();
    const controller = new AbortController();
    vi.spyOn(memori, 'getFileHandle').mockImplementation((_name, options) => {
      if (!options?.create) return Promise.reject(new DOMException('none', 'NotFoundError'));
      controller.abort();
      return Promise.reject(new TypeError('Name is not allowed.'));
    });
    const error = await folder
      .save('settings.ini', source([bytes('a')]).chunks, controller.signal)
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ name: 'AbortError' });
  });

  it.each([
    ['writing to a closed stream', { writeFails: { bytes: 0, error: new TypeError('The stream is closed.') } }],
    ['opening the file to write', { writableFails: new TypeError('broken') }],
    ['closing the file', { closeFails: new TypeError('The stream is closed.') }],
  ])('keeps any other TypeError, %s, as folder-failed, removing the partial file', async (_, faults) => {
    const { folder, memori } = chosen();
    Object.assign(memori.fs.faults, faults);
    expect(await failureOf(folder.save('file.txt', source([bytes('a')]).chunks, signal()))).toEqual({
      kind: 'folder-failed',
    });
    expect(memori.names()).toEqual([]);
  });

  it('says folder-denied when the browser takes access back while writing', async () => {
    const { folder, memori } = chosen();
    memori.fs.faults.writeFails = { bytes: 0, error: new DOMException('revoked', 'NotAllowedError') };
    expect(await failureOf(folder.save('file.txt', source([bytes('a')]).chunks, signal()))).toEqual({
      kind: 'folder-denied',
    });
    expect(memori.names()).toEqual([]);
  });

  it('says folder-failed when the folder can’t be looked through for a free name', async () => {
    const { folder, memori } = chosen();
    memori.fs.faults.lookupFails = new DOMException('broken', 'InvalidStateError');
    const { chunks, seen } = source([bytes('a')]);
    expect(await failureOf(folder.save('file.txt', chunks, signal()))).toEqual({ kind: 'folder-failed' });
    expect(seen.given).toBe(0);
  });

  it('keeps a file saved whole even when reading it back fails', async () => {
    const { folder, memori } = chosen();
    vi.spyOn(FakeFile.prototype, 'getFile').mockRejectedValueOnce(new DOMException('busy', 'InvalidStateError'));
    expect(await failureOf(folder.save('file.txt', source([bytes('whole')]).chunks, signal()))).toEqual({
      kind: 'folder-failed',
    });
    expect(memori.bytesOf('file.txt')).toEqual(bytes('whole'));
  });

  it('says folder-denied, reading nothing, without a folder or access to it', async () => {
    const empty = source([bytes('a')]);
    expect(await failureOf(setup().folder.save('a.txt', empty.chunks, signal()))).toEqual({ kind: 'folder-denied' });
    expect(empty.seen.given).toBe(0);
    const { folder, memori } = chosen();
    memori.permission = 'denied';
    expect(await failureOf(folder.save('a.txt', source([bytes('a')]).chunks, signal()))).toEqual({
      kind: 'folder-denied',
    });
    expect(memori.names()).toEqual([]);
  });

  it('writes only a chunk’s own bytes, from a view into a larger buffer or shared memory', async () => {
    const { folder, memori } = chosen();
    const big = bytes('xxHELLOxx');
    const shared = new Uint8Array(new SharedArrayBuffer(3));
    shared.set(bytes('!!!'));
    await folder.save('v.txt', source([big.subarray(2, 7), shared]).chunks, signal());
    expect(memori.bytesOf('v.txt')).toEqual(bytes('HELLO!!!'));
  });
});

describe('fileSystemMemoriFolder: forget', () => {
  it('drops the kept folder, so the next save asks for one', async () => {
    const { folder, store, pickDirectory } = chosen();
    await folder.current();
    await folder.forget();
    expect(store.value).toBeUndefined();
    await expect(folder.current()).resolves.toEqual({ kind: 'none' });
    expect(await failureOf(folder.save('a.txt', source([]).chunks, signal()))).toEqual({ kind: 'folder-denied' });
    await folder.choose();
    expect(pickDirectory).toHaveBeenCalledTimes(1);
  });
});

describe('indexedDbFolderStore', () => {
  // fake-indexeddb clones values as a browser does; a plain object stands for the handle Chromium keeps as it is.
  const handle = { kind: 'directory', name: 'memori' } as unknown as MemoriDirectory;

  it('keeps one value under xomoni-my-cloud › memori › folder, across visits', async () => {
    const factory = new IDBFactory();
    await expect(indexedDbFolderStore(() => factory).get()).resolves.toBeUndefined();
    await indexedDbFolderStore(() => factory).set(handle);
    // A new store stands for the next visit.
    await expect(indexedDbFolderStore(() => factory).get()).resolves.toEqual({ kind: 'directory', name: 'memori' });
    const databases = await factory.databases();
    expect(databases.map((database) => database.name)).toEqual([MEMORI_HANDLE_STORE.database]);
    const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const opening = factory.open(MEMORI_HANDLE_STORE.database);
      opening.onerror = () => reject(new Error('open failed'));
      opening.onsuccess = () => {
        const database = opening.result;
        expect([...database.objectStoreNames]).toEqual([MEMORI_HANDLE_STORE.store]);
        const request = database
          .transaction(MEMORI_HANDLE_STORE.store)
          .objectStore(MEMORI_HANDLE_STORE.store)
          .getAllKeys();
        request.onsuccess = () => {
          database.close();
          resolve(request.result);
        };
      };
    });
    expect(keys).toEqual([MEMORI_HANDLE_STORE.key]);
  });

  it('replaces the kept value, and forgets it', async () => {
    const factory = new IDBFactory();
    const store = indexedDbFolderStore(() => factory);
    await store.set(handle);
    await store.set({ kind: 'directory', name: 'Memori' } as unknown as MemoriDirectory);
    await expect(store.get()).resolves.toEqual({ kind: 'directory', name: 'Memori' });
    await store.remove();
    await expect(store.get()).resolves.toBeUndefined();
  });

  it('rejects when IndexedDB can’t open or a value can’t be kept', async () => {
    const factory = new IDBFactory();
    const broken = {
      open: () => {
        throw new Error('no IndexedDB');
      },
    } as unknown as IDBFactory;
    await expect(indexedDbFolderStore(() => broken).get()).rejects.toThrow('no IndexedDB');
    // A function can't be cloned into IndexedDB.
    const unclonable = { kind: 'directory', name: 'x', fn: () => undefined } as unknown as MemoriDirectory;
    await expect(indexedDbFolderStore(() => factory).set(unclonable)).rejects.toMatchObject({ name: 'DataCloneError' });
  });

  it('uses the browser’s IndexedDB by default', async () => {
    const store = indexedDbFolderStore();
    await store.set(handle);
    await expect(store.get()).resolves.toEqual({ kind: 'directory', name: 'memori' });
    await store.remove();
  });
});
