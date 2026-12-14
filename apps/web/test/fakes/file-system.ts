// The File System Access API in memory (#700), for the `memori` folder's tests: folders and files by name, as
// Chromium keeps them. A file's new bytes appear only on `close` (Chromium writes to a swap file and puts it in place),
// an open writable keeps the file from being removed, and a test can make any step fail or set the folder's access.
import type {
  FolderPermission,
  MemoriDirectory,
  MemoriFileHandle,
  MemoriWritable,
} from '@/modules/my-cloud/infrastructure/memori-folder';

/** What a test can make the fake file system do; each fault applies until the test removes it. */
export interface FileSystemFaults {
  /** `write` fails with `error` once a writable has taken `bytes` bytes. */
  writeFails?: { bytes: number; error: Error };
  /** `close` fails with this error (the file keeps what it had). */
  closeFails?: Error;
  /** `getFileHandle` with `create` fails with this error, making nothing. */
  createFails?: Error;
  /** `createWritable` fails with this error. */
  writableFails?: Error;
  /** `getFileHandle` without `create` fails with this error. */
  lookupFails?: Error;
  /** `getDirectoryHandle` fails with this error. */
  directoryFails?: Error;
  /** `getFile` fails with this error. */
  readFails?: Error;
  /** `removeEntry` fails with this error. */
  removeFails?: Error;
}

/** Everything the fake file system shares: its faults and a log of what changed it. */
export interface FakeFileSystem {
  faults: FileSystemFaults;
  /** `created a/b`, `wrote a/b`, `removed a/b`, `aborted a/b`, in order (paths from the root, without its name). */
  log: string[];
}

function domError(name: string, message = name): DOMException {
  return new DOMException(message, name);
}

/** Chromium's check of a name: no separators, not `.` or `..`, nothing it refuses at the ends. */
function checkName(name: string): void {
  if (name === '' || name === '.' || name === '..' || /[/\\]/.test(name) || /[\s.]$/.test(name)) {
    throw new TypeError(`Name is not allowed: ${JSON.stringify(name)}`);
  }
}

/** A file in the fake: its bytes and how many writables are open on it. */
export class FakeFile implements MemoriFileHandle {
  readonly kind = 'file';
  bytes: Uint8Array<ArrayBuffer>;
  lastModified = 1_765_702_000_000;
  /** Writables open on this file. */
  openWritables = 0;
  /** Set once the file is removed from its folder. */
  removed = false;

  constructor(
    readonly name: string,
    readonly path: string,
    readonly fs: FakeFileSystem,
    bytes: Uint8Array<ArrayBuffer> = new Uint8Array(0),
  ) {
    this.bytes = bytes;
  }

  getFile(): Promise<File> {
    if (this.fs.faults.readFails) return Promise.reject(this.fs.faults.readFails);
    if (this.removed) return Promise.reject(domError('NotFoundError'));
    return Promise.resolve(new File([this.bytes], this.name, { lastModified: this.lastModified }));
  }

  createWritable(options: { keepExistingData?: boolean } = {}): Promise<MemoriWritable> {
    if (this.fs.faults.writableFails) return Promise.reject(this.fs.faults.writableFails);
    if (this.removed) return Promise.reject(domError('NotFoundError'));
    this.openWritables += 1;
    return Promise.resolve(new FakeWritable(this, options.keepExistingData ? [this.bytes] : []));
  }
}

/** A writable on a `FakeFile`: its bytes go in place on `close`, and are dropped on `abort`. */
export class FakeWritable implements MemoriWritable {
  written = 0;
  state: 'open' | 'closed' | 'aborted' = 'open';

  constructor(
    readonly file: FakeFile,
    readonly parts: Uint8Array<ArrayBuffer>[],
  ) {}

  write(data: BufferSource): Promise<void> {
    if (this.state !== 'open') return Promise.reject(new TypeError('The stream is closed.'));
    const bytes =
      data instanceof ArrayBuffer
        ? new Uint8Array(data)
        : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const fault = this.file.fs.faults.writeFails;
    if (fault && this.written + bytes.length > fault.bytes) return Promise.reject(fault.error);
    // A copy, as the browser takes the bytes when `write` is called.
    this.parts.push(new Uint8Array(bytes));
    this.written += bytes.length;
    return Promise.resolve();
  }

  close(): Promise<void> {
    if (this.state !== 'open') return Promise.reject(new TypeError('The stream is closed.'));
    this.state = 'closed';
    this.file.openWritables -= 1;
    if (this.file.fs.faults.closeFails) return Promise.reject(this.file.fs.faults.closeFails);
    const bytes = new Uint8Array(this.parts.reduce((sum, part) => sum + part.length, 0));
    let at = 0;
    for (const part of this.parts) {
      bytes.set(part, at);
      at += part.length;
    }
    this.file.bytes = bytes;
    this.file.fs.log.push(`wrote ${this.file.path}`);
    return Promise.resolve();
  }

  abort(): Promise<void> {
    if (this.state === 'open') {
      this.state = 'aborted';
      this.file.openWritables -= 1;
      this.file.fs.log.push(`aborted ${this.file.path}`);
    }
    return Promise.resolve();
  }
}

/** A folder in the fake, with the access a test sets: `permission` now, and the answer to a request for it. */
export class FakeDirectory implements MemoriDirectory {
  readonly kind = 'directory';
  readonly entries = new Map<string, FakeDirectory | FakeFile>();
  permission: FolderPermission = 'granted';
  /** What `requestPermission` answers; a `granted` answer makes `permission` granted too. */
  answer: FolderPermission = 'granted';
  requests = 0;

  constructor(
    readonly name: string,
    readonly path: string,
    readonly fs: FakeFileSystem,
  ) {}

  /** A folder of its own fake file system (`name` empty, like the origin private file system's root). */
  static root(name = '', faults: FileSystemFaults = {}): FakeDirectory {
    return new FakeDirectory(name, '', { faults, log: [] });
  }

  private childPath(name: string): string {
    return this.path ? `${this.path}/${name}` : name;
  }

  getDirectoryHandle(name: string, options: { create?: boolean } = {}): Promise<FakeDirectory> {
    try {
      if (this.fs.faults.directoryFails) throw this.fs.faults.directoryFails;
      checkName(name);
      const entry = this.entries.get(name);
      if (entry instanceof FakeDirectory) return Promise.resolve(entry);
      if (entry) throw domError('TypeMismatchError');
      if (!options.create) throw domError('NotFoundError');
      const made = new FakeDirectory(name, this.childPath(name), this.fs);
      made.permission = this.permission;
      this.entries.set(name, made);
      this.fs.log.push(`created ${made.path}/`);
      return Promise.resolve(made);
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }

  getFileHandle(name: string, options: { create?: boolean } = {}): Promise<FakeFile> {
    try {
      if (options.create && this.fs.faults.createFails) throw this.fs.faults.createFails;
      if (!options.create && this.fs.faults.lookupFails) throw this.fs.faults.lookupFails;
      checkName(name);
      const entry = this.entries.get(name);
      if (entry instanceof FakeFile) return Promise.resolve(entry);
      if (entry) throw domError('TypeMismatchError');
      if (!options.create) throw domError('NotFoundError');
      const made = new FakeFile(name, this.childPath(name), this.fs);
      this.entries.set(name, made);
      this.fs.log.push(`created ${made.path}`);
      return Promise.resolve(made);
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }

  removeEntry(name: string): Promise<void> {
    if (this.fs.faults.removeFails) return Promise.reject(this.fs.faults.removeFails);
    const entry = this.entries.get(name);
    if (!entry) return Promise.reject(domError('NotFoundError'));
    if (entry instanceof FakeDirectory && entry.entries.size > 0) {
      return Promise.reject(domError('InvalidModificationError'));
    }
    if (entry instanceof FakeFile) {
      if (entry.openWritables > 0) return Promise.reject(domError('NoModificationAllowedError'));
      entry.removed = true;
    }
    this.entries.delete(name);
    this.fs.log.push(`removed ${entry.path}`);
    return Promise.resolve();
  }

  queryPermission(): Promise<FolderPermission> {
    return Promise.resolve(this.permission);
  }

  requestPermission(): Promise<FolderPermission> {
    this.requests += 1;
    if (this.answer === 'granted') this.permission = 'granted';
    return Promise.resolve(this.answer);
  }

  /** Puts a file of `bytes` here, as if the person had saved it. */
  put(name: string, bytes: Uint8Array<ArrayBuffer>): FakeFile {
    const file = new FakeFile(name, this.childPath(name), this.fs, bytes);
    this.entries.set(name, file);
    return file;
  }

  /** The folder `name` here (made when missing), outside the log. */
  folder(name: string): FakeDirectory {
    const entry = this.entries.get(name);
    if (entry instanceof FakeDirectory) return entry;
    const made = new FakeDirectory(name, this.childPath(name), this.fs);
    this.entries.set(name, made);
    return made;
  }

  /** The bytes of file `name` here, or undefined. */
  bytesOf(name: string): Uint8Array | undefined {
    const entry = this.entries.get(name);
    return entry instanceof FakeFile ? entry.bytes : undefined;
  }

  /** The names here, sorted. */
  names(): string[] {
    return [...this.entries.keys()].sort();
  }
}
