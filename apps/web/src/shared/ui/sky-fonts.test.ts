import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { HERO_FONT_CLASSES } from '@/modules/landing/ui/hero-fonts';
import { SKY_DISPLAY_FONT, SKY_FONT_CLASSES, SKY_UI_FONT } from './sky-fonts';

const BANNED = /\b(inter|geist|roboto|fraunces|instrument (serif|sans)|space grotesk)\b/i;

describe('Sky material’s fonts on xomoni.com (ADR-0064)', () => {
  it('declares Gloock, Onest and Vazirmatn as the variables sky.css reads', () => {
    // The fake loader names each class after its family (test/fakes/next-font.ts).
    expect(SKY_FONT_CLASSES.split(' ')).toEqual([
      'font-gloock-variable',
      'font-onest-variable',
      'font-vazirmatn-variable',
    ]);
    expect(SKY_UI_FONT).toMatch(/^var\(--font-sky-ui\), var\(--font-sky-fa\)/);
    expect(SKY_DISPLAY_FONT).toMatch(/^var\(--font-sky-display\)/);
  });

  it('gives the painted pages the site’s own fonts, never Fraunces or Inter again', () => {
    expect(HERO_FONT_CLASSES).toBe(SKY_FONT_CLASSES);
    expect(`${SKY_UI_FONT} ${SKY_DISPLAY_FONT}`).not.toMatch(BANNED);
  });

  it('loads only Sky material’s families, self-hosted, with Vazirmatn not preloaded', () => {
    const source = readFileSync(path.join(import.meta.dirname, 'sky-fonts.ts'), 'utf8');
    expect(source).toMatch(/import \{ Gloock, Onest, Vazirmatn \} from 'next\/font\/google';/);
    expect(source.replace(/^\/\/.*$/gm, '')).not.toMatch(BANNED);
    expect(source).toMatch(/Vazirmatn\(\{[^}]*preload: false/);
    expect(source).toMatch(/variable: '--font-sky-display'/);
  });

  it('names no system font inside Onest’s or Vazirmatn’s variable, so Persian reaches Vazirmatn first', () => {
    // A fallback there would sit before Vazirmatn in the interface's stack; on Windows and Linux it has Arabic glyphs.
    const source = readFileSync(path.join(import.meta.dirname, 'sky-fonts.ts'), 'utf8').replace(/^\/\/.*$/gm, '');
    for (const family of ['Onest', 'Vazirmatn']) {
      const call = new RegExp(`${family}\\(\\{([^}]*)\\}\\)`).exec(source)?.[1] ?? '';
      expect(call, family).toMatch(/adjustFontFallback: false/);
      expect(call, family).not.toMatch(/fallback:/);
    }
    expect(SKY_UI_FONT.indexOf('var(--font-sky-fa)')).toBeLessThan(SKY_UI_FONT.indexOf('system-ui'));
  });
});
