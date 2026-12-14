import { crc32 } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { TelegramMediaType } from '../domain/files';
import { contentBytes, fromBase64, sampleBytes, toBase64, type FakeBytes, type SampleFile } from './fake-samples';

const DATE = '2026-12-14T09:05:00.000Z';
const ascii = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes);
const all = (bytes: FakeBytes) => bytes.read(0, bytes.size);
const file = (
  name: string | undefined,
  mime: string,
  size: number,
  media: TelegramMediaType = 'document',
): SampleFile => (name === undefined ? { media, mime, date: DATE, size } : { media, name, mime, date: DATE, size });

/** Big-endian 32-bit number at `at`. */
const u32 = (bytes: Uint8Array, at: number) => new DataView(bytes.buffer, bytes.byteOffset).getUint32(at);

describe('sampleBytes: every file is exactly its size, the same every time, readable from anywhere', () => {
  const kinds: [string | undefined, string, TelegramMediaType][] = [
    ['a.pdf', 'application/pdf', 'document'],
    ['a.png', 'image/png', 'document'],
    [undefined, 'image/jpeg', 'photo'],
    ['a.gif', 'image/gif', 'document'],
    ['a.svg', 'image/svg+xml', 'document'],
    ['a.mp3', 'audio/mpeg', 'audio'],
    ['a.mp4', 'video/mp4', 'video'],
    ['a.txt', 'text/plain', 'document'],
    ['a.zip', 'application/zip', 'document'],
    [undefined, 'audio/ogg', 'voice'],
  ];

  it.each(kinds)('%s (%s)', (name, mime, media) => {
    for (const size of [0, 1, 7, 43, 44, 100, 999, 1_500, 4_096, 65_536 + 13, 300_001]) {
      const bytes = sampleBytes(file(name, mime, size, media));
      expect(bytes.size).toBe(size);
      const whole = all(bytes);
      expect(whole.length).toBe(size);
      expect(all(sampleBytes(file(name, mime, size, media)))).toEqual(whole);
      // Any part read alone is that part of the whole: the download reads it in chunks.
      for (const [offset, length] of [
        [0, 10],
        [3, 5000],
        [size - 7, 7],
        [Math.floor(size / 2), 65_536],
      ] as const) {
        const from = Math.max(0, offset);
        expect(bytes.read(from, length)).toEqual(whole.subarray(from, Math.min(size, from + length)));
      }
    }
  });

  it('reads nothing past the end', () => {
    const bytes = sampleBytes(file('a.bin', 'application/octet-stream', 10));
    expect(bytes.read(10, 5)).toEqual(new Uint8Array(0));
    expect(bytes.read(8, 5)).toHaveLength(2);
    expect(bytes.read(50, 5)).toEqual(new Uint8Array(0));
  });

  it('makes different noise for different files', () => {
    const a = all(sampleBytes(file('a.bin', 'application/octet-stream', 64)));
    const b = all(sampleBytes(file('b.bin', 'application/octet-stream', 64)));
    expect(a).not.toEqual(b);
    // Noise, not a run of one byte.
    expect(new Set(a).size).toBeGreaterThan(20);
  });
});

describe('sampleBytes: real files of the kinds the page shows', () => {
  it('makes a PDF whose cross-reference table points at its objects, padded after its header', () => {
    for (const size of [700, 1_000, 9_999, 1_245_184]) {
      const pdf = ascii(all(sampleBytes(file('Brand book.pdf', 'application/pdf', size))));
      expect(pdf.startsWith('%PDF-1.4\n')).toBe(true);
      expect(pdf.endsWith('%%EOF\n')).toBe(true);
      const startxref = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(pdf)?.[1]);
      expect(pdf.slice(startxref, startxref + 5)).toBe('xref\n');
      const offsets = [...pdf.slice(startxref).matchAll(/(\d{10}) 00000 n \n/g)].map((match) => Number(match[1]));
      expect(offsets).toHaveLength(5);
      offsets.forEach((offset, index) => expect(pdf.startsWith(`${String(index + 1)} 0 obj\n`, offset)).toBe(true));
      // Every padding line is a comment.
      for (const line of pdf.slice(9, offsets[0]).split('\n').slice(0, -1)) expect(line).toMatch(/^(%-*)?$/);
    }
  });

  it('makes noise when a PDF can’t fit', () => {
    const tiny = all(sampleBytes(file('a.pdf', 'application/pdf', 100)));
    expect(ascii(tiny).startsWith('%PDF')).toBe(false);
  });

  it('makes a PNG whose chunks check out, padded after its end', () => {
    const png = all(sampleBytes(file('Logo.png', 'image/png', 18_432)));
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    let at = 8;
    const types: string[] = [];
    for (;;) {
      const length = u32(png, at);
      const type = ascii(png.subarray(at + 4, at + 8));
      types.push(type);
      expect(u32(png, at + 8 + length)).toBe(crc32(png.subarray(at + 4, at + 8 + length)));
      at += 12 + length;
      if (type === 'IEND') break;
    }
    expect(types).toEqual(['IHDR', 'IDAT', 'IEND']);
    expect(u32(png, 16)).toBe(32);
    expect(png.subarray(at).every((byte) => byte === 0)).toBe(true);
  });

  it('makes a JPEG for a photo, which Telegram has no name for', () => {
    const jpeg = all(sampleBytes(file(undefined, 'image/jpeg', 348_160, 'photo')));
    expect([...jpeg.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
    const end = jpeg.findIndex((byte, index) => byte === 0xff && jpeg[index + 1] === 0xd9);
    expect(end).toBeGreaterThan(100);
    expect(jpeg.subarray(end + 2).every((byte) => byte === 0)).toBe(true);
  });

  it('makes a GIF', () => {
    expect(ascii(all(sampleBytes(file('a.gif', 'image/gif', 100))).subarray(0, 6))).toBe('GIF89a');
  });

  it('makes an SVG with nothing but white space after it', () => {
    const svg = ascii(all(sampleBytes(file('a.svg', 'image/svg+xml', 2_000))));
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    const end = svg.indexOf('</svg>') + '</svg>'.length;
    expect(svg.slice(end).trim()).toBe('');
    expect(svg).not.toMatch(/<script/i);
  });

  it('makes an MP4 padded with a free box, or noise when no box fits', () => {
    const sample = fromBase64(
      'AAAAHGZ0eXBtcDQyAAAAAWlzb21tcDQxbXA0Mg==', // the first box, ftyp
    );
    const mp4 = all(sampleBytes(file('Launch teaser.mp4', 'video/mp4', 1_887_436, 'video')));
    expect(mp4.subarray(0, sample.length)).toEqual(sample);
    let at = 0;
    const boxes: string[] = [];
    while (at < mp4.length) {
      let size = u32(mp4, at);
      const type = ascii(mp4.subarray(at + 4, at + 8));
      if (size === 1) size = Number(new DataView(mp4.buffer).getBigUint64(at + 8));
      boxes.push(type);
      at += size;
    }
    expect(at).toBe(mp4.length);
    expect(boxes).toEqual(['ftyp', 'moov', 'mdat', 'free']);
    const short = all(sampleBytes(file('a.mp4', 'video/mp4', 1_422 + 5, 'video')));
    expect(ascii(short.subarray(4, 8))).not.toBe('ftyp');
  });

  it('makes a WAV for every sound the page plays', () => {
    for (const [name, mime] of [
      ['song.mp3', 'audio/mpeg'],
      ['memo.m4a', 'audio/mp4'],
      ['take.wav', 'audio/wav'],
    ] as const) {
      const wav = all(sampleBytes(file(name, mime, 8_044, 'audio')));
      const view = new DataView(wav.buffer);
      expect(ascii(wav.subarray(0, 4))).toBe('RIFF');
      expect(view.getUint32(4, true)).toBe(8_044 - 8);
      expect(ascii(wav.subarray(8, 16))).toBe('WAVEfmt ');
      expect(view.getUint16(20, true)).toBe(1);
      expect(view.getUint32(24, true)).toBe(8_000);
      expect(ascii(wav.subarray(36, 40))).toBe('data');
      expect(view.getUint32(40, true)).toBe(8_000);
    }
    expect(ascii(all(sampleBytes(file('a.mp3', 'audio/mpeg', 43, 'audio'))).subarray(0, 4))).not.toBe('RIFF');
  });

  it('makes text of numbered ASCII lines', () => {
    const text = ascii(all(sampleBytes(file('Notes.txt', 'text/plain', 200))));
    expect(text.startsWith("Line 000001 of My Cloud's test text.")).toBe(true);
    expect(text.slice(64, 75)).toBe('Line 000002');
    expect(text[63]).toBe('\n');
    expect(/^[\x20-\x7e\n]*$/.test(text)).toBe(true);
  });

  it('shows HTML as text, made of plain lines', () => {
    const html = ascii(all(sampleBytes(file('page.html', 'text/html', 128))));
    expect(html).not.toMatch(/</);
  });
});

describe('contentBytes', () => {
  it('gives UTF-8 content, or base64 content decoded, or nothing', () => {
    expect(all(contentBytes({ content: 'héllo ✓' }) ?? sampleBytes(file('x', 'x', 0)))).toEqual(
      new TextEncoder().encode('héllo ✓'),
    );
    expect(contentBytes({ content: '' })?.size).toBe(0);
    expect(all(contentBytes({ contentBase64: 'AAEC/w==' }) ?? sampleBytes(file('x', 'x', 0)))).toEqual(
      Uint8Array.of(0, 1, 2, 255),
    );
    expect(contentBytes({})).toBeNull();
  });
});

describe('toBase64', () => {
  it('writes base64 as btoa does, which fromBase64 reads back', () => {
    expect(toBase64(Uint8Array.of(0, 1, 2, 255))).toBe('AAEC/w==');
    expect(toBase64(new TextEncoder().encode('Xomoni'))).toBe(btoa('Xomoni'));
    expect(toBase64(new Uint8Array(0))).toBe('');
  });

  it('carries every byte value, and more bytes than a call takes arguments, there and back', () => {
    const every = Uint8Array.from({ length: 256 }, (_, i) => i);
    expect(fromBase64(toBase64(every))).toEqual(every);
    const big = Uint8Array.from({ length: 3 * 0x8000 + 7 }, (_, i) => (i * 31) % 256);
    expect(fromBase64(toBase64(big))).toEqual(big);
  });

  it('writes only the bytes of a view, not the whole buffer under it', () => {
    const buffer = Uint8Array.of(9, 1, 2, 3, 9);
    expect(toBase64(buffer.subarray(1, 4))).toBe(toBase64(Uint8Array.of(1, 2, 3)));
  });
});
