// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEVICE_DOWNLOAD_MAX, SaveError } from '../domain/saving';
import { DOWNLOAD_URL_LIFETIME_MS, browserDeviceDownload } from './device-download';

const encoder = new TextEncoder();
const bytes = (text: string) => encoder.encode(text);

/** Chunks from `parts`, then `end` thrown if given; `seen` says how many were given and whether it stopped. */
function source(parts: Uint8Array[], end?: Error) {
  const seen = { given: 0, stopped: false };
  const chunks: AsyncIterable<Uint8Array> = {
    async *[Symbol.asyncIterator]() {
      try {
        for (const part of parts) {
          await Promise.resolve();
          seen.given += 1;
          yield part;
        }
        if (end) throw end;
      } finally {
        seen.stopped = true;
      }
    },
  };
  return { chunks, seen };
}

/** A chunk of one byte that says it is `length` bytes long, so the limit is tested without that much memory. */
function claiming(length: number): Uint8Array {
  return Object.defineProperty(new Uint8Array(1), 'byteLength', { value: length });
}

/** The download with its browser parts recorded: each link as it was when clicked, the URLs made and released. */
function setup() {
  const clicks: { href: string; download: string; inPage: boolean; hidden: boolean }[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicks.push({ href: this.href, download: this.download, inPage: this.isConnected, hidden: this.hidden === true });
  });
  const files: File[] = [];
  const createObjectURL = vi.fn((file: File) => {
    files.push(file);
    return `blob:http://localhost:3000/${String(files.length)}`;
  });
  const revokeObjectURL = vi.fn<(url: string) => void>();
  const releases: { release: () => void; ms: number }[] = [];
  const later = vi.fn((release: () => void, ms: number) => void releases.push({ release, ms }));
  const device = browserDeviceDownload({ createObjectURL, revokeObjectURL, later });
  return { device, clicks, files, createObjectURL, revokeObjectURL, releases };
}

const signal = () => new AbortController().signal;

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('browserDeviceDownload', () => {
  it('gathers the chunks into a file of that name with no type, and hands it to the browser as a download', async () => {
    const { device, clicks, files, revokeObjectURL, releases } = setup();
    const file = await device.download('Brand book.pdf', source([bytes('%PDF-'), bytes('1.7')]).chunks, signal());
    expect(file.name).toBe('Brand book.pdf');
    expect(file.type).toBe('');
    expect(await file.text()).toBe('%PDF-1.7');
    expect(files).toEqual([file]);
    expect(clicks).toEqual([
      { href: 'blob:http://localhost:3000/1', download: 'Brand book.pdf', inPage: true, hidden: true },
    ]);
    // The link goes at once; the URL after the browser has had time to read it.
    expect(document.querySelectorAll('a')).toHaveLength(0);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    expect(releases.map((entry) => entry.ms)).toEqual([DOWNLOAD_URL_LIFETIME_MS]);
    releases[0]?.release();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost:3000/1');
  });

  it('keeps a name that looks like markup as a name: nothing is added to the page', async () => {
    const { device, clicks } = setup();
    const name = '<img src=x onerror=alert(1)>.txt';
    await device.download(name, source([bytes('x')]).chunks, signal());
    expect(clicks[0]?.download).toBe(name);
    expect(document.body.innerHTML).toBe('');
    expect(document.querySelector('img')).toBeNull();
  });

  it('downloads an empty file', async () => {
    const { device, clicks } = setup();
    const file = await device.download('empty.txt', source([]).chunks, signal());
    expect(file.size).toBe(0);
    expect(clicks).toHaveLength(1);
  });

  it('copies each chunk, so a sender reusing its memory changes nothing', async () => {
    const { device } = setup();
    const reused = bytes('aaaa');
    const chunks: AsyncIterable<Uint8Array> = {
      async *[Symbol.asyncIterator]() {
        yield reused;
        await Promise.resolve();
        reused.set(bytes('bbbb'));
        yield reused;
      },
    };
    const file = await device.download('r.txt', chunks, signal());
    expect(await file.text()).toBe('aaaabbbb');
  });

  it('gathers a file larger than a fold in order', async () => {
    const { device } = setup();
    const big = new Uint8Array(5 * 1024 * 1024).fill(7);
    const file = await device.download('big.bin', source([big, bytes('end'), big, bytes('!')]).chunks, signal());
    expect(file.size).toBe(2 * big.length + 4);
    const all = new Uint8Array(await file.arrayBuffer());
    expect(all.subarray(big.length, big.length + 3)).toEqual(bytes('end'));
    expect(all.at(-1)).toBe('!'.charCodeAt(0));
    expect(all.at(-2)).toBe(7);
  });

  it(`takes exactly ${String(DEVICE_DOWNLOAD_MAX)} bytes, and says too-large past it, stopping and downloading nothing`, async () => {
    const { device, clicks } = setup();
    await expect(
      device.download('max.bin', source([claiming(DEVICE_DOWNLOAD_MAX)]).chunks, signal()),
    ).resolves.toBeInstanceOf(File);
    const { chunks, seen } = source([claiming(DEVICE_DOWNLOAD_MAX), bytes('x'), bytes('y')]);
    const error = await device.download('over.bin', chunks, signal()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SaveError);
    expect((error as SaveError).failure).toEqual({ kind: 'too-large', maxBytes: DEVICE_DOWNLOAD_MAX });
    expect(seen).toEqual({ given: 2, stopped: true });
    expect(clicks).toHaveLength(1);
  });

  it('passes on the download’s own failure unchanged, downloading nothing', async () => {
    const { device, clicks, createObjectURL } = setup();
    const broke = new SaveError({ kind: 'network' });
    await expect(device.download('a.txt', source([bytes('half')], broke).chunks, signal())).rejects.toBe(broke);
    expect(clicks).toHaveLength(0);
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('rejects with AbortError at once, reading nothing, when already cancelled', async () => {
    const { device, clicks } = setup();
    const controller = new AbortController();
    controller.abort();
    const { chunks, seen } = source([bytes('a')]);
    await expect(device.download('a.txt', chunks, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(seen.given).toBe(0);
    expect(clicks).toHaveLength(0);
  });

  it('stops at a cancel between chunks, downloading nothing', async () => {
    const { device, clicks } = setup();
    const controller = new AbortController();
    const parts = [bytes('a'), bytes('b'), bytes('c')];
    const chunks: AsyncIterable<Uint8Array> = {
      async *[Symbol.asyncIterator]() {
        for (const part of parts) {
          yield part;
          controller.abort();
          await Promise.resolve();
        }
      },
    };
    await expect(device.download('a.txt', chunks, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(clicks).toHaveLength(0);
  });

  it('rejects with AbortError, downloading nothing, when cancelled after the last chunk', async () => {
    const { device, clicks } = setup();
    const controller = new AbortController();
    const chunks: AsyncIterable<Uint8Array> = {
      async *[Symbol.asyncIterator]() {
        yield bytes('a');
        controller.abort();
      },
    };
    await expect(device.download('a.txt', chunks, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(clicks).toHaveLength(0);
  });

  it('uses the page and the browser’s object URLs by default', async () => {
    const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:http://localhost:3000/default');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.useFakeTimers();
    try {
      const file = await browserDeviceDownload().download('d.txt', source([bytes('d')]).chunks, signal());
      expect(create).toHaveBeenCalledWith(file);
      expect(clicked).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(DOWNLOAD_URL_LIFETIME_MS);
      expect(revoke).toHaveBeenCalledWith('blob:http://localhost:3000/default');
    } finally {
      vi.useRealTimers();
    }
  });
});
