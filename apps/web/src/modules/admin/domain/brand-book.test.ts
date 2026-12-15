import { SKY_DANGER, SKY_GROUND, SKY_HOURS, SKY_NIGHT, SKY_SUN, SKY_TEXT } from '@xomoni/sky-material';
import { describe, expect, it } from 'vitest';
import {
  BOOK_SECTIONS,
  BRAND_KIT_PATH,
  GROUNDS,
  GROUND_COLOURS,
  GROUND_LABELS,
  INTERFACE_COLOURS,
  LOGO_COLOURS,
  LOGO_FILES,
  LOGO_PACK_URL,
  LOGO_RULES,
  LOGO_VERSIONS,
  LOGOTYPE_ASPECT,
  MARK_ASPECT,
  MARK_FILE,
  MARK_SIZES,
  OPEN_DECISIONS,
  SHAPE_CONTRAST,
  TEXT_CONTRAST,
  TYPEFACES,
  UPCOMING_PARTS,
  brandBookPath,
  contrastNote,
  contrastRatio,
  logoSrc,
  parseGround,
  rgbOf,
  rgbText,
} from './brand-book';

describe('the brand book’s ground (#599)', () => {
  it('reads exactly dark as the dark ground, and anything else as the light one', () => {
    expect(parseGround('dark')).toBe('dark');
    for (const other of ['light', 'DARK', ' dark', 'dark ', 'purple', '', null, undefined, '<script>']) {
      expect(parseGround(other)).toBe('light');
    }
  });

  it('keeps the light ground out of the address, and round-trips the dark one', () => {
    expect(brandBookPath('light')).toBe('/product/brand-book');
    expect(brandBookPath('dark')).toBe('/product/brand-book?ground=dark');
    for (const ground of GROUNDS) {
      expect(parseGround(new URL(brandBookPath(ground), 'https://xomoni.com').searchParams.get('ground'))).toBe(ground);
    }
  });

  it('names each ground, white and the logo’s ink', () => {
    expect(GROUNDS).toEqual(['light', 'dark']);
    expect(GROUND_LABELS).toEqual({ light: 'Light ground', dark: 'Dark ground' });
    expect(GROUND_COLOURS).toEqual({ light: '#FFFFFF', dark: '#121514' });
    expect(GROUND_COLOURS.dark).toBe(LOGO_COLOURS.find((colour) => colour.name === 'Ink')?.hex);
  });
});

describe('the logo’s versions (#599)', () => {
  it('shows the mark and the logotype in colour first, then in one colour, on each ground', () => {
    expect(LOGO_VERSIONS.light.map((version) => version.file)).toEqual([
      'xomoni-mark-colour.svg',
      'xomoni-logotype-colour.svg',
      'xomoni-mark-black.svg',
      'xomoni-logotype-black.svg',
    ]);
    expect(LOGO_VERSIONS.dark.map((version) => version.file)).toEqual([
      'xomoni-mark-colour.svg',
      'xomoni-logotype-colour-on-dark.svg',
      'xomoni-mark-white.svg',
      'xomoni-logotype-white.svg',
    ]);
  });

  it('never puts black on the dark ground or white on the light one', () => {
    expect(LOGO_VERSIONS.dark.some((version) => /black|logotype-colour\.svg/.test(version.file))).toBe(false);
    expect(LOGO_VERSIONS.light.some((version) => /white|on-dark/.test(version.file))).toBe(false);
  });

  it('gives each version words, a file of the kit and the shape’s proportions', () => {
    for (const version of [...LOGO_VERSIONS.light, ...LOGO_VERSIONS.dark]) {
      expect(version.file).toMatch(/^xomoni-(mark|logotype)-[a-z-]+\.svg$/);
      expect(version.label.length).toBeGreaterThan(3);
      expect(version.use.endsWith('.')).toBe(true);
      expect(version.aspect).toBe(version.file.includes('logotype') ? LOGOTYPE_ASPECT : MARK_ASPECT);
    }
    expect(MARK_ASPECT).toBeLessThan(1);
    expect(LOGOTYPE_ASPECT).toBeGreaterThan(3);
  });

  it('lists each file once, served from the kit’s folder, never a path outside it', () => {
    expect(LOGO_FILES).toHaveLength(7);
    expect(new Set(LOGO_FILES).size).toBe(7);
    expect(LOGO_FILES).toContain(MARK_FILE);
    expect(BRAND_KIT_PATH).toBe('/brand-kit');
    expect(logoSrc(MARK_FILE)).toBe('/brand-kit/xomoni-mark-colour.svg');
    for (const file of LOGO_FILES) expect(file).not.toMatch(/[/\\]|\.\./);
  });

  it('links the whole pack in the public repository, and shows the mark down to the toolbar’s 16 pixels', () => {
    expect(LOGO_PACK_URL).toBe('https://github.com/pirdehi/xomoni/tree/main/docs/brand/logo');
    expect(MARK_SIZES).toEqual([128, 48, 32, 16]);
  });
});

describe('the colours (#599)', () => {
  it('holds the logo’s four colours and its ink (ADR-0054)', () => {
    expect(LOGO_COLOURS.map((colour) => [colour.name, colour.hex])).toEqual([
      ['Red', '#F04438'],
      ['Yellow', '#FDB022'],
      ['Green', '#12B76A'],
      ['Blue', '#2E90FA'],
      ['Ink', '#121514'],
    ]);
  });

  it('keeps the interface’s colours equal to Sky material’s (ADR-0064)', () => {
    expect(INTERFACE_COLOURS.map((colour) => [colour.name, colour.hex])).toEqual([
      ['Night', SKY_NIGHT.base],
      ['Mist', SKY_GROUND.mist],
      ['Paper', SKY_GROUND.paper],
      ['Text ink', SKY_TEXT.ink],
      ['Soft ink', SKY_TEXT.inkSoft],
      ['Link', SKY_TEXT.link],
      ['Sun', SKY_SUN],
      ['Danger', SKY_DANGER],
      ['Morning', SKY_HOURS.morning.wash],
      ['Noon', SKY_HOURS.noon.wash],
      ['Dusk', SKY_HOURS.dusk.wash],
      ['Meadow', SKY_HOURS.meadow.wash],
    ]);
  });

  it('writes every colour as #RRGGBB in capitals, each once in its list, with where it is used', () => {
    for (const list of [LOGO_COLOURS, INTERFACE_COLOURS]) {
      for (const colour of list) {
        expect(colour.hex).toMatch(/^#[0-9A-F]{6}$/);
        expect(colour.role.endsWith('.')).toBe(true);
      }
      expect(new Set(list.map((colour) => colour.hex)).size).toBe(list.length);
      expect(new Set(list.map((colour) => colour.name)).size).toBe(list.length);
    }
    // Sky material takes two of the logo's colours as they are: its ink, and its yellow arm as the sun.
    const logo = (name: string) => LOGO_COLOURS.find((colour) => colour.name === name)?.hex;
    const ui = (name: string) => INTERFACE_COLOURS.find((colour) => colour.name === name)?.hex;
    expect(ui('Text ink')).toBe(logo('Ink'));
    expect(ui('Sun')).toBe(logo('Yellow'));
  });

  it('reads a colour’s red, green and blue, and nothing from what isn’t a colour', () => {
    expect(rgbOf('#F04438')).toEqual([240, 68, 56]);
    expect(rgbOf('#ffffff')).toEqual([255, 255, 255]);
    expect(rgbText('#2E90FA')).toBe('rgb(46, 144, 250)');
    for (const odd of ['', '#FFF', 'F04438', '#F0443', '#F04438FF', '#GG0000', 'red', 'url(javascript:1)']) {
      expect(rgbOf(odd)).toBeNull();
      expect(rgbText(odd)).toBe('');
    }
  });

  it('measures contrast as WCAG does, in either order', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#777777')).toBe(1);
    // WCAG's own example: #767676 is the lightest grey that carries text on white.
    expect(contrastRatio('#767676', '#FFFFFF')).toBeGreaterThanOrEqual(TEXT_CONTRAST);
    expect(contrastRatio('#777777', '#FFFFFF')).toBeLessThan(TEXT_CONTRAST);
    expect(contrastRatio('red', '#FFFFFF')).toBeNull();
    expect(contrastRatio('#FFFFFF', '')).toBeNull();
  });

  it('says how a colour reads on a ground, never rounding a miss up to a pass', () => {
    expect(contrastNote('#121514', '#FFFFFF')).toBe('18.3:1, carries text');
    expect(contrastNote('#F04438', '#FFFFFF')).toBe('3.7:1, large text and shapes only');
    expect(contrastNote('#FDB022', '#FFFFFF')).toBe('1.8:1, too close for text or shapes');
    expect(contrastNote('#FDB022', '#121514')).toBe('9.9:1, carries text');
    expect(contrastNote('#121514', '#121514')).toBe('1.0:1, too close for text or shapes');
    // 4.48:1 is shown as 4.4, not 4.5.
    expect(contrastNote('#777777', '#FFFFFF')).toBe('4.4:1, large text and shapes only');
    expect(contrastNote('#767676', '#FFFFFF')).toBe('4.5:1, carries text');
    expect(SHAPE_CONTRAST).toBe(3);
    expect(contrastNote('nope', '#FFFFFF')).toBe('');
  });
});

describe('the rest of the book (#599)', () => {
  it('lists the typefaces in use, the logotype’s first, each once with a line to draw', () => {
    expect(TYPEFACES.map((typeface) => typeface.id)).toEqual(['outfit', 'gloock', 'onest', 'vazirmatn']);
    // Sky material's banned defaults are no longer in use (ADR-0064).
    for (const banned of ['Geist', 'Fraunces', 'Inter']) expect(TYPEFACES.map((t) => t.name)).not.toContain(banned);
    expect(TYPEFACES.find((typeface) => typeface.id === 'vazirmatn')?.lang).toBe('fa');
    for (const typeface of TYPEFACES) {
      expect(typeface.name.length).toBeGreaterThan(3);
      expect(typeface.sample.length).toBeGreaterThan(3);
      expect(typeface.use.endsWith('.')).toBe(true);
      expect(typeface.license).toBe('SIL Open Font License 1.1');
      expect(typeface.weight).toBe(typeface.id === 'outfit' ? 500 : 400);
    }
  });

  it('keeps the rule that the mark never reads as X Corp’s (ADR-0054, decision 6)', () => {
    expect(LOGO_RULES.length).toBeGreaterThanOrEqual(5);
    expect(LOGO_RULES.some((rule) => rule.includes('X Corp’s mark'))).toBe(true);
    expect(LOGO_RULES.some((rule) => rule.includes('clear space'))).toBe(true);
    expect(LOGO_RULES.some((rule) => rule.includes('16 pixels'))).toBe(true);
  });

  it('says that a title or a main heading writes the name as the logotype, and where the word stays (#613, #623)', () => {
    const rule = LOGO_RULES.find((r) => r.startsWith('In a title or a page’s main heading'));
    expect(rule).toContain('the mark stands for the X, then omoni');
    expect(rule).toContain('never under 16 pixels');
    expect(rule).toContain('Never slant or underline it');
    expect(rule).toContain('Keep Xomoni in words');
    expect(rule).toContain('beside X’s name');
  });

  it('names what is open and what isn’t written yet, so the page never hides a gap', () => {
    expect(OPEN_DECISIONS.length).toBeGreaterThan(0);
    // The blue and the type system were decided by Sky material (ADR-0064); the extension's look is still open.
    expect(OPEN_DECISIONS.some((decision) => decision.includes('#2A78D6') || decision.includes('Geist'))).toBe(false);
    expect(OPEN_DECISIONS[0]).toContain('extension takes Sky material');
    expect(UPCOMING_PARTS.map((part) => part.title)).toEqual([
      'Voice and tone',
      'Imagery and illustration',
      'Layout and spacing',
      'Templates',
      'Motion',
    ]);
    for (const part of UPCOMING_PARTS) expect(part.note.endsWith('.')).toBe(true);
  });

  it('orders the sections, each with an anchor of its own', () => {
    expect(BOOK_SECTIONS.map((section) => section.id)).toEqual([
      'logo',
      'colours',
      'typography',
      'rules',
      'to-decide',
      'not-written-yet',
    ]);
    for (const section of BOOK_SECTIONS) expect(section.id).toMatch(/^[a-z-]+$/);
  });
});
