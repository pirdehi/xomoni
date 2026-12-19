import { describe, expect, it } from 'vitest';
import { fallbackName, type FileKind } from './files';
import {
  DEVICE_DOWNLOAD_MAX,
  DISK_NAME_MAX_BYTES,
  MEMORI_FOLDER,
  SaveError,
  TEXT_PREVIEW_MAX,
  copyName,
  diskName,
  previewOf,
  type Preview,
} from './saving';

const bytes = (text: string) => new TextEncoder().encode(text).length;

/**
 * No character a saved name may not hold: forbidden, `~`, control, format (the joiners included), a line or paragraph
 * separator, a lone surrogate or a noncharacter.
 */
const UNSAFE = /[<>:"/\\|?*~\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}\p{Noncharacter_Code_Point}]/u;

describe('constants', () => {
  it('names the folder and the limits of ADR-0069 §7', () => {
    expect(MEMORI_FOLDER).toBe('memori');
    expect(DEVICE_DOWNLOAD_MAX).toBe(536_870_912);
    expect(TEXT_PREVIEW_MAX).toBe(1_048_576);
    expect(DISK_NAME_MAX_BYTES).toBe(200);
  });
});

describe('diskName', () => {
  it.each([
    ['a/b:c?.txt', 'a_b_c_.txt'],
    ['<x>|"y"*.txt', '_x___y__.txt'],
    ['back\\slash.txt', 'back_slash.txt'],
    ['backup~1.zip', 'backup_1.zip'],
    ['report 2026.pdf', 'report 2026.pdf'],
    ['گزارش سالانه.pdf', 'گزارش سالانه.pdf'],
  ])('%j → %j', (name, safe) => {
    expect(diskName(name)).toBe(safe);
  });

  it('replaces control characters, C0 and C1, with `_`', () => {
    expect(diskName('a\u0000b\u001fc\u007fd\u0085e\u009f.txt')).toBe('a_b_c_d_e_.txt');
    expect(diskName('line\nbreak\ttab.txt')).toBe('line_break_tab.txt');
  });

  it('replaces lone surrogates and noncharacters with `_`', () => {
    expect(diskName('a\uD800b.txt')).toBe('a_b.txt');
    expect(diskName('a\ufdd0b\ufffec\u{10FFFF}.txt')).toBe('a_b_c_.txt');
  });

  it('removes a right-to-left override, so `photo\u202egpj.exe` reads as the .exe it is', () => {
    expect(diskName('photo\u202egpj.exe')).toBe('photogpj.exe');
  });

  it.each([
    ['zero-width space', 'a\u200bb'],
    ['zero-width non-joiner', 'a\u200cb'],
    ['zero-width joiner', 'a\u200db'],
    ['left-to-right mark', 'a\u200eb'],
    ['right-to-left mark', 'a\u200fb'],
    ['embedding', 'a\u202ab\u202c'],
    ['isolates', 'a\u2066b\u2069'],
    ['Arabic letter mark', 'a\u061cb'],
    ['word joiner', 'a\u2060b'],
    ['soft hyphen', 'a\u00adb'],
    ['byte order mark', '\ufeffab'],
    ['tag characters', 'a\u{E0067}\u{E007F}b'],
  ])('removes the %s', (_, name) => {
    expect(diskName(`${name}.txt`)).toBe('ab.txt');
  });

  it('saves a Persian half-space as an ordinary space, as Chromium refuses the half-space in a file’s name', () => {
    expect(diskName('گزارش\u200Cها.pdf')).toBe('گزارش ها.pdf');
    expect(diskName('می\u200Cخواهم.pdf')).toBe('می خواهم.pdf');
    expect(diskName('نامه\u200Cهای من.txt')).toBe('نامه های من.txt');
  });

  it('turns only a half-space between two letters into a space, never one at an end, beside a space or in a run', () => {
    expect(diskName('\u200Cگزارش.pdf')).toBe('گزارش.pdf');
    expect(diskName('گزارش\u200C.pdf')).toBe('گزارش.pdf');
    expect(diskName('گزارش \u200Cها.pdf')).toBe('گزارش ها.pdf');
    expect(diskName('گزارش\u200C\u200Cها.pdf')).toBe('گزارشها.pdf');
    expect(diskName('in\u200Cvoice.pdf')).toBe('invoice.pdf');
  });

  it('removes a zero-width joiner, kept or not: an emoji family is saved as its emoji side by side', () => {
    expect(diskName('👨\u200D👩\u200D👧.png')).toBe('👨👩👧.png');
    expect(diskName('क्\u200Dष.txt')).toBe('क्ष.txt');
    expect(diskName('in\u200Dvoice.pdf')).toBe('invoice.pdf');
  });

  it('removes line and paragraph separators, which could put the end of a name on a line of its own', () => {
    expect(diskName('invoice.pdf\u2028.exe')).toBe('invoice.pdf.exe');
    expect(diskName('a\u2029b.txt')).toBe('ab.txt');
  });

  it('trims leading spaces and trailing spaces and dots', () => {
    expect(diskName('   x.txt')).toBe('x.txt');
    expect(diskName('\u00a0\u3000x.txt')).toBe('x.txt');
    expect(diskName('report.pdf. . ')).toBe('report.pdf');
    expect(diskName('a.')).toBe('a');
    expect(diskName('name   ')).toBe('name');
    expect(diskName('a b.txt')).toBe('a b.txt');
  });

  it('keeps one leading dot, as in `.bashrc`, and folds a run of them', () => {
    expect(diskName('.bashrc')).toBe('.bashrc');
    expect(diskName('.env.local')).toBe('.env.local');
    expect(diskName('..x')).toBe('.x');
    expect(diskName('. x')).toBe('.x');
    expect(diskName(' .. hidden')).toBe('.hidden');
  });

  it.each([
    ['CON', '_CON'],
    ['CON.txt', '_CON.txt'],
    ['con.txt', '_con.txt'],
    ['nul.txt', '_nul.txt'],
    ['NUL.tar.gz', '_NUL.tar.gz'],
    ['COM1.tar.gz', '_COM1.tar.gz'],
    ['com0', '_com0'],
    ['Lpt9.log', '_Lpt9.log'],
    ['COM¹.txt', '_COM¹.txt'],
    ['lpt³', '_lpt³'],
    ['PRN.', '_PRN'],
    ['aux .txt', '_aux .txt'],
    ['CONIN$', '_CONIN$'],
    ['conout$.txt', '_conout$.txt'],
  ])('gives the Windows device name %j a leading `_`', (name, safe) => {
    expect(diskName(name)).toBe(safe);
  });

  it.each(['CONSOLE.txt', 'com10', 'nullify.txt', '.con', 'my con.txt', 'lpt.txt', 'auxiliary'])(
    'leaves %j, which is no device name, as it is',
    (name) => {
      expect(diskName(name)).toBe(name);
    },
  );

  it('gives a shell-integrated extension, which Chromium refuses to write on every platform, a trailing `_`', () => {
    expect(diskName('shortcut.lnk')).toBe('shortcut.lnk_');
    expect(diskName('SHORTCUT.LNK')).toBe('SHORTCUT.LNK_');
    expect(diskName('x.{20D04FE0-3AEA-1069-A2D8-08002B30309D}')).toBe('x.{20D04FE0-3AEA-1069-A2D8-08002B30309D}_');
    expect(diskName('.lnk')).toBe('.lnk_');
    expect(diskName('.{x}')).toBe('.{x}_');
    expect(diskName('x.lnkx')).toBe('x.lnkx');
    expect(diskName('lnk')).toBe('lnk');
    expect(diskName('{x}')).toBe('{x}');
    expect(diskName('shell.scf')).toBe('shell.scf_');
    expect(diskName('Shell.SCF')).toBe('Shell.SCF_');
    expect(diskName('site.url')).toBe('site.url_');
    expect(diskName('Site.URL')).toBe('Site.URL_');
    expect(diskName('.url')).toBe('.url_');
    expect(diskName('x.urls')).toBe('x.urls');
    expect(diskName('x.scf.txt')).toBe('x.scf.txt');
    expect(diskName('url')).toBe('url');
  });

  it.each(['', '...', '   ', '. .', '\u202e', '\u200b\u200c'])('is `file` when nothing of %j is left', (name) => {
    expect(diskName(name)).toBe('file');
  });

  it('keeps a name of exactly DISK_NAME_MAX_BYTES bytes whole', () => {
    const name = `${'a'.repeat(DISK_NAME_MAX_BYTES - 4)}.pdf`;
    expect(diskName(name)).toBe(name);
  });

  it('cuts a long name in its stem, keeping the extension and its case', () => {
    const safe = diskName(`${'A'.repeat(300)}.PDF`);
    expect(bytes(safe)).toBe(DISK_NAME_MAX_BYTES);
    expect(safe).toBe(`${'A'.repeat(DISK_NAME_MAX_BYTES - 4)}.PDF`);
  });

  it('cuts a long Persian name at a whole letter, under the byte limit', () => {
    const safe = diskName(`${'ب'.repeat(150)}.pdf`);
    expect(bytes(safe)).toBeLessThanOrEqual(DISK_NAME_MAX_BYTES);
    expect(safe).toBe(`${'ب'.repeat(98)}.pdf`);
  });

  it('cuts a long name of emoji at a whole emoji, under the byte limit', () => {
    const safe = diskName(`${'😀'.repeat(60)}.jpg`);
    expect(bytes(safe)).toBeLessThanOrEqual(DISK_NAME_MAX_BYTES);
    expect(safe).toBe(`${'😀'.repeat(49)}.jpg`);
    expect(safe).not.toMatch(/\p{Cs}/u);
  });

  it('cuts an extension longer than 16 bytes when the name is too long', () => {
    const safe = diskName(`${'a'.repeat(250)}.${'e'.repeat(30)}`);
    expect(safe.endsWith(`.${'e'.repeat(16)}`)).toBe(true);
    expect(bytes(safe)).toBe(DISK_NAME_MAX_BYTES);
  });

  it('keeps the `_` after a refused extension when it cuts a long name', () => {
    const safe = diskName(`${'a'.repeat(300)}.url`);
    expect(safe).toBe(`${'a'.repeat(DISK_NAME_MAX_BYTES - 5)}.url_`);
    expect(bytes(safe)).toBe(DISK_NAME_MAX_BYTES);
  });

  it('keeps a long extension whole when the name fits', () => {
    const name = `a.${'e'.repeat(40)}`;
    expect(diskName(name)).toBe(name);
  });

  it('trims spaces and dots left at the end of a cut stem', () => {
    const name = `${'a'.repeat(195)}      ${'z'.repeat(10)}.txt`;
    expect(diskName(name)).toBe(`${'a'.repeat(195)}.txt`);
  });

  it('gives a safe, stable name for anything (a thousand names from awkward characters)', () => {
    // Every kind of awkward character, as escapes: separators and marks no system allows, controls, format characters
    // (an override, joiners, a byte order mark), a no-break space, a lone surrogate, a noncharacter, line and paragraph
    // separators, letters of other scripts, emoji (a family joined by ZWJ), device names and refused extensions.
    const alphabet = [
      ...Array.from('aZ0 ../\\:*?"<>|~'),
      ...['\u0000', '\u001f', '\u0085', '\u202e', '\u200c', '\u200d', '\ufeff', '\u00a0', '\ud800', '\uffff'],
      ...['\u2028', '\u2029'],
      ...['ب', 'ی', '😀', '👨\u200d👩\u200d👧', 'CON', 'nul', '.lnk', '.scf', '.url', '.{x}', 'e'],
    ];
    let seed = 42;
    const random = () => {
      seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0;
      return seed / 2 ** 32;
    };
    for (let i = 0; i < 1000; i += 1) {
      const length = Math.floor(random() * (i % 10 === 0 ? 220 : 24));
      const name = Array.from({ length }, () => alphabet[Math.floor(random() * alphabet.length)] ?? '').join('');
      const safe = diskName(name);
      expect(safe.length, name).toBeGreaterThan(0);
      expect(bytes(safe), name).toBeLessThanOrEqual(DISK_NAME_MAX_BYTES);
      expect(safe, name).not.toMatch(UNSAFE);
      expect(safe, name).not.toMatch(/^\s|^\.[\s.]|[\s.]$/);
      expect(safe.split('.')[0]?.trimEnd(), name).not.toMatch(/^(con|prn|aux|nul|com\d|lpt\d)$/i);
      expect(safe, name).not.toMatch(/\.(lnk|scf|url|\{.*\})$/i);
      expect(diskName(safe), name).toBe(safe);
    }
  });
});

describe('copyName', () => {
  it.each([
    ['report.pdf', 2, 'report (2).pdf'],
    ['report.pdf', 3, 'report (3).pdf'],
    ['notes', 2, 'notes (2)'],
    ['Photo.JPG', 2, 'Photo (2).JPG'],
    ['archive.tar.gz', 2, 'archive.tar (2).gz'],
    ['.bashrc', 2, '.bashrc (2)'],
    ['a.b', 999, 'a (999).b'],
    ['', 2, 'file (2)'],
  ])('%j, copy %i → %j', (name, n, copy) => {
    expect(copyName(name, n)).toBe(copy);
  });

  it('stays within the byte limit by cutting the stem', () => {
    const name = `${'a'.repeat(DISK_NAME_MAX_BYTES - 4)}.pdf`;
    const copy = copyName(name, 999);
    expect(bytes(copy)).toBe(DISK_NAME_MAX_BYTES);
    expect(copy.endsWith(' (999).pdf')).toBe(true);
  });

  it('cuts a Persian or emoji stem at a whole character', () => {
    for (const char of ['ب', '😀']) {
      const copy = copyName(`${char.repeat(120)}.pdf`, 2);
      expect(bytes(copy)).toBeLessThanOrEqual(DISK_NAME_MAX_BYTES);
      expect(copy).toMatch(new RegExp(`^(${char})+ \\(2\\)\\.pdf$`, 'u'));
    }
  });

  it('cuts an extension that alone would leave no room', () => {
    const copy = copyName(`a.${'e'.repeat(197)}`, 2);
    expect(copy).toBe(`a (2).${'e'.repeat(16)}`);
    expect(bytes(copy)).toBeLessThanOrEqual(DISK_NAME_MAX_BYTES);
  });

  it('keeps a long extension whole when there is room', () => {
    expect(copyName(`a.${'e'.repeat(100)}`, 2)).toBe(`a (2).${'e'.repeat(100)}`);
  });

  it('never repeats a name already taken by another copy', () => {
    const copies = new Set(Array.from({ length: 998 }, (_, i) => copyName('report.pdf', i + 2)));
    expect(copies.size).toBe(998);
    expect(copies.has('report.pdf')).toBe(false);
  });
});

describe('previewOf', () => {
  it.each<[string, Preview]>([
    ['a.jpg', { kind: 'image', type: 'image/jpeg' }],
    ['a.jpeg', { kind: 'image', type: 'image/jpeg' }],
    ['a.png', { kind: 'image', type: 'image/png' }],
    ['a.gif', { kind: 'image', type: 'image/gif' }],
    ['a.webp', { kind: 'image', type: 'image/webp' }],
    ['a.avif', { kind: 'image', type: 'image/avif' }],
    ['a.bmp', { kind: 'image', type: 'image/bmp' }],
    ['a.svg', { kind: 'image', type: 'image/svg+xml' }],
    ['a.pdf', { kind: 'pdf', type: 'application/pdf' }],
    ['a.mp4', { kind: 'video', type: 'video/mp4' }],
    ['a.m4v', { kind: 'video', type: 'video/mp4' }],
    ['a.webm', { kind: 'video', type: 'video/webm' }],
    ['a.ogv', { kind: 'video', type: 'video/ogg' }],
    ['a.mp3', { kind: 'audio', type: 'audio/mpeg' }],
    ['a.m4a', { kind: 'audio', type: 'audio/mp4' }],
    ['a.aac', { kind: 'audio', type: 'audio/aac' }],
    ['a.ogg', { kind: 'audio', type: 'audio/ogg' }],
    ['a.oga', { kind: 'audio', type: 'audio/ogg' }],
    ['a.opus', { kind: 'audio', type: 'audio/ogg' }],
    ['a.wav', { kind: 'audio', type: 'audio/wav' }],
    ['a.flac', { kind: 'audio', type: 'audio/flac' }],
  ])('shows %s as %j, whatever its kind', (name, preview) => {
    for (const kind of ['other', 'document', 'picture', 'text'] as const)
      expect(previewOf(kind, name)).toEqual(preview);
  });

  it('reads the extension in any case', () => {
    expect(previewOf('picture', 'PHOTO.PNG')).toEqual({ kind: 'image', type: 'image/png' });
  });

  it('shows text and code as plain text', () => {
    const text = { kind: 'text', type: 'text/plain;charset=utf-8' };
    expect(previewOf('text', 'notes.txt')).toEqual(text);
    expect(previewOf('text', 'README.md')).toEqual(text);
    expect(previewOf('code', 'data.json')).toEqual(text);
    expect(previewOf('code', 'main.ts')).toEqual(text);
  });

  it('shows HTML and XML only as text, never as a page or a PDF', () => {
    const text = { kind: 'text', type: 'text/plain;charset=utf-8' };
    expect(previewOf('code', 'page.html')).toEqual(text);
    expect(previewOf('code', 'feed.xml')).toEqual(text);
    // `.htm` has no kind of its own: Telegram's `text/html` makes it text.
    expect(previewOf('text', 'page.htm')).toEqual(text);
    expect(previewOf('other', 'page.xhtml')).toBeNull();
    expect(previewOf('other', 'page.mhtml')).toBeNull();
  });

  it('never gives a page’s or an XML type, but for SVG, which is shown only as a picture', () => {
    const kinds: FileKind[] = ['picture', 'video', 'audio', 'pdf', 'document', 'code', 'text', 'other'];
    for (const name of ['a.html', 'a.htm', 'a.xhtml', 'a.xml', 'a.svg', 'a.svgz', 'a.xsl', 'a.mhtml', 'a.shtml']) {
      for (const kind of kinds) {
        const preview = previewOf(kind, name);
        expect(preview?.type ?? '', `${kind} ${name}`).not.toMatch(/html/);
        if (preview?.type.includes('xml'))
          expect(preview, `${kind} ${name}`).toEqual({ kind: 'image', type: 'image/svg+xml' });
        if (preview?.kind === 'pdf') expect.fail(`${kind} ${name} shown as a PDF`);
      }
    }
  });

  it('shows a photo Telegram names nothing as a JPEG, under the name Cloud gives it', () => {
    const jpeg = { kind: 'image', type: 'image/jpeg' };
    expect(previewOf('picture', fallbackName('photo', new Date('2026-12-14T09:05:00Z')))).toEqual(jpeg);
    expect(previewOf('picture', '')).toEqual(jpeg);
    expect(previewOf('picture', 'IMG_1234')).toEqual(jpeg);
  });

  it('shows no picture the browser can’t draw', () => {
    expect(previewOf('picture', 'photo.heic')).toBeNull();
    expect(previewOf('picture', 'photo.HEIF')).toBeNull();
    expect(previewOf('picture', 'scan.tiff')).toBeNull();
  });

  it.each<[FileKind, string]>([
    ['document', 'letter.docx'],
    ['archive', 'backup.zip'],
    ['spreadsheet', 'budget.xlsx'],
    ['presentation', 'pitch.pptx'],
    ['other', 'data.bin'],
    ['other', 'no-extension'],
    ['pdf', 'scan'],
    ['video', 'Video 2026-12-14 09.05'],
  ])('shows no %s %j, which is only saved', (kind, name) => {
    expect(previewOf(kind, name)).toBeNull();
  });
});

describe('SaveError', () => {
  it('carries its failure and names itself', () => {
    const error = new SaveError({ kind: 'too-large', maxBytes: DEVICE_DOWNLOAD_MAX });
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('SaveError');
    expect(error.message).toBe('save: too-large');
    expect(error.failure).toEqual({ kind: 'too-large', maxBytes: DEVICE_DOWNLOAD_MAX });
  });

  it('says nothing of the file in its message', () => {
    for (const kind of [
      'not-found',
      'network',
      'folder-denied',
      'folder-failed',
      'name-refused',
      'session-ended',
    ] as const) {
      expect(new SaveError({ kind }).message).toBe(`save: ${kind}`);
    }
    expect(new SaveError({ kind: 'flood', waitSeconds: 90 }).failure).toEqual({ kind: 'flood', waitSeconds: 90 });
  });
});
