import { describe, expect, it } from 'vitest';
import {
  AA_TEXT_CONTRAST,
  checkPalette,
  contrastNote,
  contrastRatio,
  formatRatio,
  hexToRgb,
  relativeLuminance,
  rgbToHex,
} from './contrast';

const INK = { name: 'Ink', hex: '#1F2937' };
const PAPER = { name: 'Paper', hex: '#FAFAF7' };
const ACCENT = { name: 'Accent', hex: '#2563EB' };

describe('colours as numbers (#566)', () => {
  it('reads #RRGGBB in either case, and nothing else', () => {
    expect(hexToRgb('#1F2937')).toEqual([31, 41, 55]);
    expect(hexToRgb('#1f2937')).toEqual([31, 41, 55]);
    for (const bad of ['1F2937', '#1F293', '#1F29377', '#GGGGGG', 'red', 'url(x)', '#1F2937; color: red', ''])
      expect(hexToRgb(bad), bad).toBeNull();
  });

  it('writes channels back as upper-case #RRGGBB, rounded and clamped', () => {
    expect(rgbToHex([31, 41, 55])).toBe('#1F2937');
    expect(rgbToHex([-4, 300, 127.6])).toBe('#00FF80');
  });

  it('gives WCAG 2’s relative luminance: black 0, white 1', () => {
    expect(relativeLuminance('#000000')).toBe(0);
    expect(relativeLuminance('#FFFFFF')).toBeCloseTo(1, 10);
    expect(relativeLuminance('#808080')).toBeCloseTo(0.2158605, 6);
    expect(relativeLuminance('not a colour')).toBeNull();
  });

  it('gives the contrast ratio, the same either way round', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 10);
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 10);
    expect(contrastRatio('#777777', '#777777')).toBe(1);
    // WCAG's own example: #767676 on white is the lightest grey that passes AA.
    expect(contrastRatio('#767676', '#FFFFFF')).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST);
    expect(contrastRatio('#777777', '#FFFFFF')).toBeLessThan(AA_TEXT_CONTRAST);
    expect(contrastRatio('#FFFFFF', 'white')).toBeNull();
  });

  it('shows a ratio cut to one decimal, so a failing one never reads as 4.5:1', () => {
    expect(formatRatio(21)).toBe('21.0:1');
    expect(formatRatio(4.4999)).toBe('4.4:1');
    expect(formatRatio(4.5)).toBe('4.5:1');
    expect(formatRatio(14.02)).toBe('14.0:1');
  });
});

describe('a palette’s check (#566)', () => {
  it('takes the darkest colour as the text and the lightest as the background, and passes a readable pair', () => {
    const check = checkPalette([ACCENT, INK, PAPER]);
    expect(check).toMatchObject({ text: INK, background: PAPER, passes: true, suggestion: null });
    expect(check?.ratio).toBeCloseTo(contrastRatio(INK.hex, PAPER.hex)!, 10);
  });

  it('needs two readable colours, leaving out any that isn’t #RRGGBB', () => {
    expect(checkPalette([])).toBeNull();
    expect(checkPalette([INK])).toBeNull();
    expect(checkPalette([INK, { name: 'Broken', hex: 'blue' }])).toBeNull();
    expect(checkPalette([INK, { name: 'Broken', hex: 'blue' }, PAPER])?.passes).toBe(true);
  });

  it('says a pair under 4.5:1 fails, and suggests the nearest darker text that passes', () => {
    const sand = { name: 'Sand', hex: '#E9DFC9' };
    const stone = { name: 'Stone', hex: '#9A8F80' };
    const check = checkPalette([stone, sand])!;
    expect(check.passes).toBe(false);
    expect(check.ratio).toBeLessThan(AA_TEXT_CONTRAST);
    expect(check.suggestion).toMatchObject({ change: 'text', direction: 'darker', from: stone });
    const fix = check.suggestion!;
    expect(fix.ratio).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST);
    expect(contrastRatio(fix.hex, sand.hex)).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST);
    // The nearest: a little lighter would fail again.
    const [r, g, b] = hexToRgb(fix.hex)!;
    expect(contrastRatio(rgbToHex([r + 3, g + 3, b + 3]), sand.hex)).toBeLessThan(AA_TEXT_CONTRAST + 0.2);
    expect(fix.hex).toMatch(/^#[0-9A-F]{6}$/);
  });

  it('suggests a lighter background when no text colour could reach 4.5:1 on it', () => {
    const navy = { name: 'Navy', hex: '#1E3A5F' };
    const slate = { name: 'Slate', hex: '#5A6B7D' };
    const check = checkPalette([navy, slate])!;
    // Even the lightest is dark (a dark theme): the text is the lighter one, made lighter.
    expect(check).toMatchObject({ text: slate, background: navy, passes: false });
    expect(check.suggestion).toMatchObject({ change: 'text', direction: 'lighter', from: slate });
    expect(contrastRatio(check.suggestion!.hex, navy.hex)).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST);

    // A mid-grey background no text can clear: the background goes lighter instead.
    const mid = { name: 'Mid', hex: '#6E6E6E' };
    const dark = { name: 'Dark', hex: '#5A5A5A' };
    const both = checkPalette([dark, mid])!;
    expect(both.passes).toBe(false);
    expect(both.suggestion?.ratio).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST);
  });

  it('takes the second colour as the background when every colour is the same', () => {
    const one = { name: 'One', hex: '#336699' };
    const two = { name: 'Two', hex: '#336699' };
    const check = checkPalette([one, two])!;
    expect(check.ratio).toBe(1);
    expect(check.passes).toBe(false);
    expect(check.suggestion?.ratio).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST);
  });

  it('passes exactly at 4.5:1 and fails just under it', () => {
    expect(
      checkPalette([
        { name: 'Grey', hex: '#767676' },
        { name: 'White', hex: '#FFFFFF' },
      ])?.passes,
    ).toBe(true);
    expect(
      checkPalette([
        { name: 'Grey', hex: '#777777' },
        { name: 'White', hex: '#FFFFFF' },
      ])?.passes,
    ).toBe(false);
  });
});

describe('what the check says (#566)', () => {
  it('names the pair and its ratio quietly when it reads well', () => {
    expect(contrastNote(checkPalette([INK, PAPER])!)).toEqual({
      title: 'Text and background read well',
      text: 'Ink (#1F2937) on Paper (#FAFAF7): 14.0:1, above the 4.5:1 that WCAG AA asks for body text.',
      suggestion: null,
    });
  });

  it('says calmly when it doesn’t, with the nearest colour that would', () => {
    // Without a light colour the palette is a dark one: its lightest colour is the text, on its darkest.
    const note = contrastNote(checkPalette([INK, ACCENT])!);
    expect(note.title).toBe('Contrast to check');
    expect(note.text).toBe(
      'Accent (#2563EB) on Ink (#1F2937) is 2.8:1. Body text reads best at 4.5:1 or more (WCAG AA).',
    );
    expect(note.suggestion).toMatch(/^A lighter Accent, #[0-9A-F]{6}, gives 4\.\d:1\.$/);

    const light = contrastNote(checkPalette([{ name: 'Stone', hex: '#9A8F80' }, PAPER])!);
    expect(light.text).toBe(
      'Stone (#9A8F80) on Paper (#FAFAF7) is 3.0:1. Body text reads best at 4.5:1 or more (WCAG AA).',
    );
    expect(light.suggestion).toMatch(/^A darker Stone, #[0-9A-F]{6}, gives 4\.\d:1\.$/);
  });
});
