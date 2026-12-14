import { describe, expect, it } from 'vitest';
import { withoutHiddenCharacters } from './names';
import { diskName } from './saving';
import { uploadName } from './upload';

/** What the rule leaves no trace of, kept joiners aside: a format character, a line or paragraph separator. */
const HIDDEN = /[\p{Cf}\p{Zl}\p{Zp}]/gu;

/** A joiner the rule keeps: between two characters beyond ASCII, neither a space nor a joiner. */
const KEPT_JOINER = /(?<=[^\p{ASCII}\s\u200C\u200D])[\u200C\u200D](?=[^\p{ASCII}\s\u200C\u200D])/gu;

describe('withoutHiddenCharacters', () => {
  it.each(['report.pdf', 'گزارش سالانه.pdf', 'a/b:c?.txt', 'CON.txt', ' spaced ', '😀.png', ''])(
    'leaves %j, which hides nothing, as it is',
    (name) => {
      expect(withoutHiddenCharacters(name)).toBe(name);
    },
  );

  it('removes the right-to-left override that makes `photo` + U+202E + `gpj.exe` read as `photoexe.jpg`', () => {
    expect(withoutHiddenCharacters('photo\u202Egpj.exe')).toBe('photogpj.exe');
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
    expect(withoutHiddenCharacters(`photo${control}gpj.exe`)).toBe('photogpj.exe');
  });

  it.each([
    ['a zero-width space', '\u200B'],
    ['a word joiner', '\u2060'],
    ['an invisible times', '\u2062'],
    ['a soft hyphen', '\u00AD'],
    ['a byte order mark', '\uFEFF'],
    ['a Mongolian vowel separator', '\u180E'],
    ['an interlinear annotation anchor', '\uFFF9'],
    ['a tag', '\u{E0041}'],
    ['a line separator', '\u2028'],
    ['a paragraph separator', '\u2029'],
  ])('removes %s', (_, character) => {
    expect(withoutHiddenCharacters(`in${character}voice.pdf`)).toBe('invoice.pdf');
  });

  it.each([
    ['the Persian half-space', 'گزارش\u200Cها.pdf'],
    ['a Persian prefix', 'می\u200Cخواهم.txt'],
    ['an emoji family', '👨\u200D👩\u200D👧.png'],
    ['a rainbow flag, its variation selector before the joiner', '🏳\uFE0F\u200D🌈.png'],
    ['a Devanagari conjunct', 'क्\u200Dष.txt'],
  ])('keeps the joiner in %s: between two characters beyond ASCII, it is how the name is written', (_, name) => {
    expect(withoutHiddenCharacters(name)).toBe(name);
  });

  it.each([
    ['between Latin letters', 'in\u200Cvoice.pdf', 'invoice.pdf'],
    ['between Latin letters, a joiner', 'in\u200Dvoice.pdf', 'invoice.pdf'],
    ['between a Latin letter and a Persian one', 'a\u200Cب.txt', 'aب.txt'],
    ['between a digit and a Persian letter', '2\u200Cب.txt', '2ب.txt'],
    ['at the start', '\u200Cنامه.pdf', 'نامه.pdf'],
    ['at the end', 'نامه\u200C', 'نامه'],
    ['before the dot', 'نامه\u200C.pdf', 'نامه.pdf'],
    ['after a space', 'ن \u200Cه.txt', 'ن ه.txt'],
    ['before a space', 'ن\u200C ه.txt', 'ن ه.txt'],
    ['beside a no-break space', 'ن\u00A0\u200Cه.txt', 'ن\u00A0ه.txt'],
    ['in a run of joiners', 'نامه\u200C\u200Dها.pdf', 'نامهها.pdf'],
    ['alone', '\u200D', ''],
  ])('removes a joiner %s', (_, name, clean) => {
    expect(withoutHiddenCharacters(name)).toBe(clean);
  });

  it('judges a joiner once the rest is gone: kept between two letters, removed before a dot', () => {
    expect(withoutHiddenCharacters('ن\u202E\u200Cه.txt')).toBe('ن\u200Cه.txt');
    expect(withoutHiddenCharacters('ن\u200C\u202E.txt')).toBe('ن.txt');
  });

  it('leaves control characters, lone surrogates and noncharacters to the caller', () => {
    expect(withoutHiddenCharacters('a\u0000b\u0085c\uD800d\uFFFFe')).toBe('a\u0000b\u0085c\uD800d\uFFFFe');
  });

  it('leaves nothing hidden but kept joiners, touches nothing else, and changes nothing the second time', () => {
    // A thousand names from what the rule judges, as escapes: format characters (an override, an isolate, a mark, a
    // zero-width space, a byte order mark, a tag), separators, both joiners, spaces, ASCII, Persian letters and emoji.
    const alphabet = [
      ...Array.from('aZ0 .'),
      ...['\u202E', '\u2066', '\u200E', '\u200B', '\uFEFF', '\u{E0041}', '\u2028', '\u2029', '\u00A0'],
      ...['\u200C', '\u200D', '\u200C', '\u200D', 'ب', 'ی', 'ه', '😀', '👨'],
    ];
    let seed = 700;
    const random = () => {
      seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0;
      return seed / 2 ** 32;
    };
    for (let i = 0; i < 1000; i += 1) {
      const length = Math.floor(random() * 24);
      const name = Array.from({ length }, () => alphabet[Math.floor(random() * alphabet.length)] ?? '').join('');
      const clean = withoutHiddenCharacters(name);
      expect(clean.replace(KEPT_JOINER, ''), name).not.toMatch(HIDDEN);
      expect(clean.replace(HIDDEN, ''), name).toBe(name.replace(HIDDEN, ''));
      expect(withoutHiddenCharacters(clean), name).toBe(clean);
    }
  });
});

describe('one rule for both names', () => {
  it.each([
    ['photo\u202Egpj.exe', 'photogpj.exe'],
    ['in\u200Cvoice.pdf', 'invoice.pdf'],
    ['report\u2028.pdf', 'report.pdf'],
    ['\uFEFFnotes\u2060.txt', 'notes.txt'],
  ])('removes what hides in %j alike when it is sent and when it is saved', (name, clean) => {
    expect(uploadName(name)).toBe(clean);
    expect(diskName(name)).toBe(clean);
  });

  it('sends a Persian name with its half-space, and saves it with a space, as Chromium refuses the half-space', () => {
    const name = 'گزارش\u200Cها.pdf';
    expect(uploadName(name)).toBe(name);
    expect(diskName(name)).toBe('گزارش ها.pdf');
  });
});
