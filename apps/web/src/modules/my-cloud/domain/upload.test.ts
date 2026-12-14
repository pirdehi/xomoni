import { describe, expect, it } from 'vitest';
import { FOLDER_INDEX_NAME } from './files';
import {
  UPLOAD_NAME_MAX,
  UPLOAD_PARTS_MAX,
  UPLOAD_PART_BYTES,
  UploadError,
  uploadMaxBytes,
  uploadName,
  uploadProblem,
  type UploadFailure,
} from './upload';

/** Code points, as `uploadName` counts them: an emoji outside the BMP is one. */
const codePoints = (text: string) => Array.from(text).length;

/** What a sent name never holds: control, line separator, lone surrogate, noncharacter, or a format character. */
const UNSENDABLE = /[\p{Cc}\p{Zl}\p{Zp}\p{Cs}\p{Noncharacter_Code_Point}\p{Cf}]/gu;

/** The format characters a sent name may hold: a joiner between two characters beyond ASCII. */
const KEPT_JOINER = /(?<=[^\p{ASCII}\s])[\u200C\u200D](?=[^\p{ASCII}\s])/gu;

describe('limits', () => {
  it('are Telegram’s: parts of 512 KiB, 4,000 of them, or 8,000 with Premium', () => {
    expect(UPLOAD_PART_BYTES).toBe(524_288);
    expect(UPLOAD_PARTS_MAX).toEqual({ free: 4000, premium: 8000 });
    expect(UPLOAD_NAME_MAX).toBe(255);
  });

  it('make Telegram’s “2 GB” and “4 GB” exact: 2,097,152,000 and 4,194,304,000 bytes', () => {
    expect(uploadMaxBytes(false)).toBe(2_097_152_000);
    expect(uploadMaxBytes(true)).toBe(4_194_304_000);
    expect(uploadMaxBytes(false)).toBe(UPLOAD_PARTS_MAX.free * UPLOAD_PART_BYTES);
    expect(uploadMaxBytes(true)).toBe(UPLOAD_PARTS_MAX.premium * UPLOAD_PART_BYTES);
  });
});

describe('uploadProblem', () => {
  describe.each([
    ['without Premium', false, 2_097_152_000],
    ['with Premium', true, 4_194_304_000],
  ])('%s', (_, premium, max) => {
    it.each([
      [0, 'empty'],
      [-1, 'empty'],
      [1, null],
      [UPLOAD_PART_BYTES, null],
      [max - 1, null],
      [max, null],
      [max + 1, 'too-large'],
      [Number.MAX_SAFE_INTEGER, 'too-large'],
    ])('a file of %i bytes: %s', (size, problem) => {
      expect(uploadProblem(size, premium)).toBe(problem);
    });
  });

  it('refuses 2.1 GB without Premium and takes it with Premium (S701-05)', () => {
    expect(uploadProblem(2_100_000_000, false)).toBe('too-large');
    expect(uploadProblem(2_100_000_000, true)).toBeNull();
  });

  it('refuses 4.3 GB even with Premium (S701-06)', () => {
    expect(uploadProblem(4_300_000_000, true)).toBe('too-large');
  });

  it('draws the line at Premium’s limit plus one byte', () => {
    expect(uploadProblem(uploadMaxBytes(false) + 1, true)).toBeNull();
    expect(uploadProblem(uploadMaxBytes(true) + 1, true)).toBe('too-large');
  });
});

describe('uploadName', () => {
  it.each([
    'Report 2026.pdf',
    'گزارش سالانه.pdf',
    'résumé.docx',
    'notes',
    '.bashrc',
    'a  b.pdf',
    'archive.tar.gz',
    'CON.txt',
    'backup~1.zip',
  ])('keeps %j as it is', (name) => {
    expect(uploadName(name)).toBe(name);
  });

  it.each(['a/b:c?.txt', '<x>|"y"*.txt', 'back\\slash.txt'])(
    'keeps %j: what a file system refuses is fine in Telegram',
    (name) => {
      expect(uploadName(name)).toBe(name);
    },
  );

  it('removes a hidden right-to-left override and a zero-width space (S701-13)', () => {
    // `photo` + U+202E + `gpj.exe` reads as `photoexe.jpg`, with or without a zero-width space after the override.
    expect(uploadName('photo\u202Egpj.exe')).toBe('photogpj.exe');
    expect(uploadName('photo\u202E\u200Bgpj.exe')).toBe('photogpj.exe');
  });

  it.each([
    ['LRE', '\u202A'],
    ['RLE', '\u202B'],
    ['PDF', '\u202C'],
    ['LRO', '\u202D'],
    ['RLO', '\u202E'],
    ['LRI', '\u2066'],
    ['RLI', '\u2067'],
    ['FSI', '\u2068'],
    ['PDI', '\u2069'],
    ['LRM', '\u200E'],
    ['RLM', '\u200F'],
    ['ALM', '\u061C'],
  ])('removes the bidirectional control %s', (_, control) => {
    expect(uploadName(`photo${control}gpj.exe`)).toBe('photogpj.exe');
  });

  it.each([
    ['a zero-width space', '\u200B'],
    ['a word joiner', '\u2060'],
    ['a soft hyphen', '\u00AD'],
    ['a byte order mark', '\uFEFF'],
    ['a Mongolian vowel separator', '\u180E'],
    ['a tag', '\u{e0041}'],
  ])('removes %s', (_, character) => {
    expect(uploadName(`in${character}voice.pdf`)).toBe('invoice.pdf');
  });

  it.each([
    ['NUL', '\u0000'],
    ['a tab', '\t'],
    ['a line feed', '\n'],
    ['a carriage return', '\r'],
    ['U+001F', '\u001f'],
    ['DEL', '\u007f'],
    ['NEL (C1)', '\u0085'],
    ['CSI (C1)', '\u009b'],
    ['a line separator', '\u2028'],
    ['a paragraph separator', '\u2029'],
  ])('removes %s, so no part of a name sits on a line of its own', (_, character) => {
    expect(uploadName(`invoice.pdf${character}.exe`)).toBe('invoice.pdf.exe');
  });

  it.each([
    ['a lone high surrogate', '\ud800'],
    ['a lone low surrogate', '\udfff'],
    ['U+FFFE', '\uFFFE'],
    ['U+FFFF', '\uFFFF'],
    ['U+FDD0', '\uFDD0'],
    ['U+1FFFE', '\u{1fffe}'],
  ])('removes %s', (_, character) => {
    expect(uploadName(`a${character}b.txt`)).toBe('ab.txt');
  });

  it.each([
    ['the Persian half-space', 'گزارش\u200Cها.pdf'],
    ['a Persian word with a zero-width non-joiner', 'نامه\u200Cها.pdf'],
    ['an emoji family joined by zero-width joiners', '👨\u200D👩\u200D👧.png'],
    ['a rainbow flag (variation selector, then a joiner)', '🏳\uFE0F\u200D🌈.png'],
    ['a Devanagari conjunct with a zero-width joiner', 'क्\u200Dष.txt'],
  ])('keeps %s: the joiner is part of how it is written', (_, name) => {
    expect(uploadName(name)).toBe(name);
  });

  it.each([
    ['between ASCII letters', 'in\u200Cvoice.pdf', 'invoice.pdf'],
    ['between an ASCII letter and a Persian one', 'a\u200Dب.txt', 'aب.txt'],
    ['at the start', '\u200Cنامه.pdf', 'نامه.pdf'],
    ['at the end', 'نامه\u200C', 'نامه'],
    ['before the dot', 'نامه\u200C.pdf', 'نامه.pdf'],
    ['after a space', 'ن \u200Cه.txt', 'ن ه.txt'],
    ['before a space', 'ن\u200C ه.txt', 'ن ه.txt'],
    ['in a run', 'نامه\u200C\u200Dها.pdf', 'نامهها.pdf'],
    ['next to a removed control', 'ن\u202E\u200C.pdf', 'ن.pdf'],
  ])('removes a joiner %s', (_, name, sent) => {
    expect(uploadName(name)).toBe(sent);
  });

  it.each([
    ['  report.pdf  ', 'report.pdf'],
    ['\u00A0report.pdf\u3000', 'report.pdf'],
    ['\treport.pdf\n', 'report.pdf'],
    ['\u200B report.pdf \u202E', 'report.pdf'],
  ])('trims %j to %j', (name, sent) => {
    expect(uploadName(name)).toBe(sent);
  });

  it.each(['', '   ', '\u202E', '\u200B\u200C', '\u200D', '\u0000\t\n', '\u2028', '\ud800', '\uFEFF \u00A0'])(
    'is `file` when nothing of %j is left',
    (name) => {
      expect(uploadName(name)).toBe('file');
    },
  );

  it('sends a file named as the folder index as its second copy, so it can’t take the index’s place (S701-14)', () => {
    expect(FOLDER_INDEX_NAME).toBe('xomoni-my-cloud.json');
    expect(uploadName('xomoni-my-cloud.json')).toBe('xomoni-my-cloud (2).json');
  });

  it.each([
    ' xomoni-my-cloud.json ',
    'xomoni-my-\u200Bcloud.json',
    'xomoni-my-cloud\u200D.json',
    '\u202Exomoni-my-cloud.json',
  ])('renames %j too, once cleaned it is the index’s name', (name) => {
    expect(uploadName(name)).toBe('xomoni-my-cloud (2).json');
  });

  it.each(['XOMONI-MY-CLOUD.JSON', 'Xomoni-my-cloud.json', 'xomoni-my-cloud (2).json', 'xomoni-my-cloud.json.txt'])(
    'keeps %j: the list hides only the exact name',
    (name) => {
      expect(uploadName(name)).toBe(name);
    },
  );

  it('keeps a name of exactly 255 characters whole', () => {
    const name = `${'a'.repeat(251)}.pdf`;
    expect(uploadName(name)).toBe(name);
  });

  it('cuts a name of 256 characters to 255, keeping the extension', () => {
    expect(uploadName(`${'a'.repeat(252)}.pdf`)).toBe(`${'a'.repeat(251)}.pdf`);
  });

  it('counts a character outside the BMP once, and never cuts one in half', () => {
    const whole = `${'😀'.repeat(251)}.pdf`;
    expect(whole.length).toBe(506);
    expect(uploadName(whole)).toBe(whole);
    const sent = uploadName(`${'😀'.repeat(300)}.pdf`);
    expect(sent).toBe(`${'😀'.repeat(251)}.pdf`);
    expect(sent).not.toMatch(/\p{Cs}/u);
  });

  it('keeps an extension of up to 16 characters after its dot when it cuts', () => {
    const extension = `.${'e'.repeat(16)}`;
    const sent = uploadName(`${'x'.repeat(300)}${extension}`);
    expect(sent).toBe(`${'x'.repeat(238)}${extension}`);
    expect(codePoints(sent)).toBe(UPLOAD_NAME_MAX);
  });

  it('cuts plainly a name whose extension is longer than 16 characters', () => {
    expect(uploadName(`${'x'.repeat(300)}.${'e'.repeat(17)}`)).toBe('x'.repeat(255));
  });

  it('counts the extension in code points too', () => {
    const extension = `.${'😀'.repeat(16)}`;
    expect(uploadName(`${'x'.repeat(300)}${extension}`)).toBe(`${'x'.repeat(238)}${extension}`);
  });

  it.each([
    ['no extension', 'x'.repeat(300), 'x'.repeat(255)],
    ['a hidden-file dot alone', `.${'x'.repeat(300)}`, `.${'x'.repeat(254)}`],
  ])('cuts plainly a name with %s', (_, name, sent) => {
    expect(uploadName(name)).toBe(sent);
  });

  it('leaves no space at the end of a cut stem', () => {
    expect(uploadName(`${'x'.repeat(250)}${' '.repeat(10)}${'y'.repeat(10)}.pdf`)).toBe(`${'x'.repeat(250)}.pdf`);
    expect(uploadName(`${'x'.repeat(254)} ${'y'.repeat(10)}`)).toBe('x'.repeat(254));
  });

  it('leaves no joiner at the end of a cut stem', () => {
    expect(uploadName(`${'ن'.repeat(250)}\u200C${'ه'.repeat(50)}.pdf`)).toBe(`${'ن'.repeat(250)}.pdf`);
    expect(uploadName(`${'ن'.repeat(254)}\u200C${'ه'.repeat(10)}`)).toBe('ن'.repeat(254));
    // The cut falls just after the family's first joiner.
    expect(uploadName(`${'x'.repeat(249)}👨\u200D👩\u200D👧.png`)).toBe(`${'x'.repeat(249)}👨.png`);
  });

  it('sends a safe, stable name for anything (a thousand names from awkward characters)', () => {
    // Every kind of awkward character, as escapes: controls (C0, C1), separators, format characters (overrides,
    // joiners, a byte order mark, a tag), a no-break space, a lone surrogate, a noncharacter, letters of other scripts,
    // emoji (a family joined by ZWJ), the index's name and long runs.
    const alphabet = [
      ...Array.from('aZ0 ./\\:*?"<>|~'),
      ...['\u0000', '\u001f', '\u0085', '\u2028', '\u202E', '\u200B', '\u200C', '\u200D', '\uFEFF', '\u{e0041}'],
      ...['\u00A0', '\ud800', '\uFFFF', 'ب', 'ی', '😀', '👨\u200D👩\u200D👧', FOLDER_INDEX_NAME, 'e'.repeat(20)],
    ];
    let seed = 701;
    const random = () => {
      seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0;
      return seed / 2 ** 32;
    };
    for (let i = 0; i < 1000; i += 1) {
      const length = Math.floor(random() * (i % 10 === 0 ? 300 : 24));
      const name = Array.from({ length }, () => alphabet[Math.floor(random() * alphabet.length)] ?? '').join('');
      const sent = uploadName(name);
      expect(sent.length, name).toBeGreaterThan(0);
      expect(codePoints(sent), name).toBeLessThanOrEqual(UPLOAD_NAME_MAX);
      expect(sent.replace(KEPT_JOINER, ''), name).not.toMatch(UNSENDABLE);
      expect(sent, name).not.toMatch(/^\s|\s$/);
      expect(sent, name).not.toBe(FOLDER_INDEX_NAME);
      expect(uploadName(sent), name).toBe(sent);
    }
  });
});

describe('UploadError', () => {
  it.each<UploadFailure>([
    { kind: 'flood', waitSeconds: 90 },
    { kind: 'session-ended' },
    { kind: 'network' },
    { kind: 'refused' },
    { kind: 'unreadable' },
  ])('carries $kind and names itself, saying nothing of the file', (failure) => {
    const error = new UploadError(failure);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('UploadError');
    expect(error.message).toBe(`upload: ${failure.kind}`);
    expect(error.failure).toEqual(failure);
  });
});
