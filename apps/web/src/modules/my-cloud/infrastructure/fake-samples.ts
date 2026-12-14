// The bytes of the fake Telegram's files (#700, ADR-0069 §12), the same on every run, so the end-to-end tests can
// compare what was saved byte for byte and the page has real files to show. A file of a kind the page shows
// (`previewOf`) is a real file of that kind padded to its exact size: a PDF, a PNG, a JPEG (as is every photo), a GIF, an
// SVG, a WAV for every sound, an MP4 for MP4 video (H.264: Chrome and Edge play it, Playwright's own Chromium can't),
// and text. Any other file is noise seeded by its name. The bytes are made as they are read, so a file of any size
// costs nothing until it is downloaded. Only the fake uses this.
import { fallbackName, fileKind, type TelegramMediaType } from '../domain/files';
import { previewOf } from '../domain/saving';

/** What a fake file's bytes are made from. `date` (ISO 8601) names a nameless one, as the list does. */
export interface SampleFile {
  media: TelegramMediaType;
  name?: string;
  mime: string;
  date: string;
  size: number;
}

/** A file's bytes, made as they are read: `read` gives the `length` bytes from `offset` (fewer at the end). */
export interface FakeBytes {
  readonly size: number;
  read(offset: number, length: number): Uint8Array<ArrayBuffer>;
}

/** A 32 × 32 PNG of four squares. */
const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAOklEQVR42mN4FuNGEvq6z4YkxDBqwagFoxaMWjBqwZCwwG1VBUnIpuIOSWjUglELRi0YtWDUgiFhAQByGW9bC0yeSwAAAABJRU5ErkJggg==';

/** The same picture as a JPEG, with no metadata. */
const JPEG_BASE64 =
  '/9j/4AAQSkZJRgABAQAASABIAAD/wAARCAAgACADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9sAQwACAgICAgIEAgIEBgQEBAYIBgYGBggKCAgICAgKDAoKCgoKCgwMDAwMDAwMDg4ODg4OEBAQEBASEhISEhISEhIS/9sAQwEDAwMFBAUIBAQIEw0LDRMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMT/90ABAAC/9oADAMBAAIRAxEAPwC5RRRX5If16felFFFfip+Tn//Q2KKKK8o/BDyuiiiv61PWP//Z';

/** A 1 × 1 GIF. */
const GIF_BASE64 = 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/** Two seconds of a 64 × 64 H.264 video of a moving band, made with AVFoundation for these tests. */
const MP4_BASE64 =
  'AAAAHGZ0eXBtcDQyAAAAAWlzb21tcDQxbXA0MgAAAzptb292AAAAbG12aGQAAAAA50TYg+dE2IMAAAJYAAAEsAABAAABAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAACxnRyYWsAAABcdGtoZAAAAAHnRNiD50TYgwAAAAEAAAAAAAAEsAAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAQAAAAEAAAAAAACRlZHRzAAAAHGVsc3QAAAAAAAAAAQAABLAAAAEsAAEAAAAAAj5tZGlhAAAAIG1kaGQAAAAA50TYg+dE2IMAAAJYAAAEsFXEAAAAAAAxaGRscgAAAAAAAAAAdmlkZQAAAAAAAAAAAAAAAENvcmUgTWVkaWEgVmlkZW8AAAAB5W1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAaVzdGJsAAAAoXN0c2QAAAAAAAAAAQAAAJFhdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAEAAQABIAAAASAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGP//AAAAJ2F2Y0MBZAAL/+EADCdkAAusVlDDeBBhFAEABCjuPLD9+PgAAAAACmZpZWwBAAAAAApjaHJtAAAAAAAYc3R0cwAAAAAAAAABAAAACAAAAJYAAABQY3R0cwAAAAAAAAAIAAAAAQAAASwAAAABAAAC7gAAAAEAAAEsAAAAAQAAAAAAAAABAAAAlgAAAAEAAAEsAAAAAQAAAcIAAAABAAAAlgAAABhzdHNzAAAAAAAAAAIAAAABAAAABgAAABRzZHRwAAAAACAQEBgYIBAYAAAAHHN0c2MAAAAAAAAAAQAAAAEAAAAEAAAAAQAAADRzdHN6AAAAAAAAAAAAAAAIAAAAjQAAAC0AAAAwAAAALgAAAC0AAAB5AAAAPwAAACsAAAAYc3RjbwAAAAAAAAACAAADZgAABH4AAAABbWRhdAAAAAAAAAI4AAAAOgYFMkdWStxcTEM/lO/FETzRQ6gBAAADAAEDAAADAAECAABOIAsAAAMAAAMAAOEoDAOJKAEN/////4AAAABLJbggAQ8luoj/khdM5qlF0APi5hEgCGTNo5r5/nq2R/1O71xSVLrqZvvhMPltCqgwSQAVp+FJlax1gO5bYmhDVOYV0D1uuJcaNV6yAAAAKSHhEEd/3SkrIqRBhj9I/nh1FhU98g9jtymVa4AQfhu4MGjl5QAq4pcDAAAALCGogoRn7rz1EVuuNNegH4PSq+NXscHD+//AGi46gMCsbcJy0p0PaAFbk25EAAAAKgGowYhD//ED9f3bU1lH6FLPDsSBDaiLl4PGED1/0H+CqL0JvxSAIKxmbgAAACkBqMOI7+t6+yRH7Pj8Qqy9YLvH/dXxqmGhAgLQH5iIdmTtnTADVANCQAAAABoGBRVHVkrcXExDP5TvxRE80UOoAwAAAwABgAAAAFcluBABP9KHpux/9+Wi1id7Kac8MVcVkmpwu2kpPaynNbMWQAU0Sl+bypdAFFAqqgGdDmqHtOplsF9w0NJ03NPYgbDJAq8BSQJrw0SYAqdWPYt2ulBV/v8AAAA7IeEIV8VaNYT9SBGU3rRxJaLGU6RqKLOqZd+y/I9Up8TGTmdRSDrX52RQ68w7vpHbXhV4N+AAuXeENGAAAAAnAaiBiK/2S5Hc4nT4C9LQeaI5CTBbmKCv0HtUwuRYwn4ZxAAl0Je+';

const encoder = new TextEncoder();

/** Decodes base64 (standard alphabet), as `atob` reads it. */
export function fromBase64(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Encodes bytes as base64 (standard alphabet), as `btoa` writes it; `fromBase64` reads it back. */
export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  // In slices, as a call takes only so many arguments.
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(binary);
}

/** Part of a file: `length` bytes, of which `fill` writes `count` from `from` into `out` at `at`. */
interface Segment {
  length: number;
  fill(out: Uint8Array, at: number, from: number, count: number): void;
}

function fixed(bytes: Uint8Array): Segment {
  return { length: bytes.length, fill: (out, at, from, count) => out.set(bytes.subarray(from, from + count), at) };
}

function generated(length: number, byteAt: (index: number) => number): Segment {
  return {
    length,
    fill: (out, at, from, count) => {
      for (let i = 0; i < count; i += 1) out[at + i] = byteAt(from + i);
    },
  };
}

/** `segments` one after another, as one file. */
function joined(segments: Segment[]): FakeBytes {
  const size = segments.reduce((sum, segment) => sum + segment.length, 0);
  return {
    size,
    read(offset, length) {
      const start = Math.max(0, Math.min(offset, size));
      const out = new Uint8Array(Math.max(0, Math.min(length, size - start)));
      let base = 0;
      for (const segment of segments) {
        const from = Math.max(start - base, 0);
        const to = Math.min(start + out.length - base, segment.length);
        if (to > from) segment.fill(out, base + from - start, from, to - from);
        base += segment.length;
      }
      return out;
    },
  };
}

/** A 32-bit FNV-1a hash of `text`. */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (const byte of encoder.encode(text)) value = Math.imul(value ^ byte, 0x01000193);
  return value >>> 0;
}

/** Noise: byte `index` of a stream seeded by `seed`, the same however it is read. */
function noiseAt(seed: number, index: number): number {
  let x = (seed ^ Math.imul(Math.floor(index / 4) + 1, 0x9e3779b1)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> ((index % 4) * 8)) & 0xff;
}

/** Filler lines of `width` bytes, each ending in a newline and starting with `first` (a comment mark, or a space). */
function lines(length: number, first: number, fill: number, width = 80): Segment {
  const full = Math.floor(length / width);
  const rest = length % width;
  return generated(length, (index) => {
    const line = Math.floor(index / width);
    const column = index % width;
    const lineLength = line < full ? width : rest;
    if (column === lineLength - 1) return 0x0a;
    return column === 0 ? first : fill;
  });
}

/** The text of a fake text file: numbered lines of 64 ASCII bytes. */
function text(length: number): Segment {
  let cached = -1;
  let line = new Uint8Array(0);
  return generated(length, (index) => {
    const number = Math.floor(index / 64);
    if (number !== cached) {
      cached = number;
      line = encoder.encode(
        `Line ${String(number + 1).padStart(6, '0')} of My Cloud's test text.`.padEnd(63, ' ') + '\n',
      );
    }
    return line[index % 64] ?? 0x20;
  });
}

/** A one-page PDF saying it is the fake's, padded with comment lines after its header to exactly `size` bytes. */
function pdf(size: number): FakeBytes | null {
  const header = '%PDF-1.4\n';
  const text = 'BT /F1 18 Tf 24 72 Td (My Cloud test PDF) Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${String(text.length)} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  /** The objects, cross-reference table and trailer, for a body starting at byte `start`. */
  const body = (start: number) => {
    let out = '';
    const offsets: number[] = [];
    objects.forEach((object, index) => {
      offsets.push(start + out.length);
      out += `${String(index + 1)} 0 obj\n${object}\nendobj\n`;
    });
    const xref = start + out.length;
    out += `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n`;
    for (const offset of offsets) out += `${String(offset).padStart(10, '0')} 00000 n \n`;
    out += `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(xref)}\n%%EOF\n`;
    return out;
  };
  // The body's length grows with the digits of `startxref`: settle the padding in a few steps.
  let padding = size - header.length - body(header.length).length;
  for (let step = 0; step < 3 && padding >= 0; step += 1) {
    const next = size - header.length - body(header.length + padding).length;
    if (next === padding) break;
    padding = next;
  }
  if (padding < 0) return null;
  const tail = body(header.length + padding);
  if (header.length + padding + tail.length !== size) return null;
  return joined([fixed(encoder.encode(header)), lines(padding, 0x25, 0x2d), fixed(encoder.encode(tail))]);
}

/** `sample` followed by `pad` to exactly `size` bytes, or null when the sample alone is larger. */
function padded(sample: Uint8Array, size: number, pad: (length: number) => Segment): FakeBytes | null {
  return size < sample.length ? null : joined([fixed(sample), pad(size - sample.length)]);
}

const zeros = (length: number) => generated(length, () => 0);

/** An MP4's padding (0, or 8 bytes or more): a top-level `free` box, which players skip. */
function mp4Padding(length: number): Segment {
  const header = new Uint8Array(8);
  new DataView(header.buffer).setUint32(0, length);
  header.set(encoder.encode('free'), 4);
  return generated(length, (index) => header[index] ?? 0);
}

/** A WAV of `size` bytes: 8-bit mono at 8 kHz, a soft tone. */
function wav(size: number): FakeBytes | null {
  if (size < 44) return null;
  const header = new Uint8Array(44);
  const view = new DataView(header.buffer);
  header.set(encoder.encode('RIFF'), 0);
  view.setUint32(4, size - 8, true);
  header.set(encoder.encode('WAVEfmt '), 8);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true);
  view.setUint32(28, 8000, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  header.set(encoder.encode('data'), 36);
  view.setUint32(40, size - 44, true);
  // A triangle wave of 18 samples (about 444 Hz), quiet.
  return joined([fixed(header), generated(size - 44, (index) => 128 + (Math.abs((index % 18) - 9) - 4) * 6)]);
}

function svg(size: number): FakeBytes | null {
  const image = encoder.encode(
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">' +
      '<rect width="64" height="64" fill="#3d8bd9"/><circle cx="32" cy="32" r="16" fill="#f5be3c"/></svg>\n',
  );
  return padded(image, size, (length) => lines(length, 0x20, 0x20));
}

/**
 * The bytes the fake sends for `file`: a real file of its kind padded to `file.size` where the page can show that kind
 * and the size leaves room, else noise seeded by its name, kind and date. Always exactly `file.size` bytes.
 */
export function sampleBytes(file: SampleFile): FakeBytes {
  const size = Math.max(0, Math.floor(file.size));
  const name = file.name || fallbackName(file.media, new Date(file.date));
  const preview = previewOf(fileKind(file.media, file.name ?? '', file.mime), name);
  let made: FakeBytes | null = null;
  switch (preview?.type) {
    case 'application/pdf':
      made = pdf(size);
      break;
    case 'image/png':
      made = padded(fromBase64(PNG_BASE64), size, zeros);
      break;
    case 'image/jpeg':
      made = padded(fromBase64(JPEG_BASE64), size, zeros);
      break;
    case 'image/gif':
      made = padded(fromBase64(GIF_BASE64), size, zeros);
      break;
    case 'image/svg+xml':
      made = svg(size);
      break;
    case 'video/mp4': {
      const sample = fromBase64(MP4_BASE64);
      // A `free` box needs 8 bytes; fewer can't pad an MP4.
      const rest = size - sample.length;
      made = rest === 0 || rest >= 8 ? padded(sample, size, mp4Padding) : null;
      break;
    }
    case 'text/plain;charset=utf-8':
      made = joined([text(size)]);
      break;
    default:
      if (preview?.kind === 'audio') made = wav(size);
  }
  if (made) return made;
  const seed = hash(`${file.media}|${name}|${file.mime}|${file.date}`);
  return joined([generated(size, (index) => noiseAt(seed, index))]);
}

/** The bytes of a file the test wrote out: `content` as UTF-8, or `contentBase64` decoded. */
export function contentBytes(content: { content?: string; contentBase64?: string }): FakeBytes | null {
  if (content.content !== undefined) return joined([fixed(encoder.encode(content.content))]);
  if (content.contentBase64 !== undefined) return joined([fixed(fromBase64(content.contentBase64))]);
  return null;
}
