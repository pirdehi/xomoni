import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  type ArchetypeKey,
  BRAND_FONTS,
  BRAND_FONT_NAMES,
  FONT_CATEGORIES,
  brandFont,
  fontsOf,
  isBrandFontName,
} from './fonts';

/** The repository's root, from this file. */
const ROOT = path.join(import.meta.dirname, '..', '..', '..', '..', '..', '..');

/** The fonts the latest migration that defines `brand_book_fonts()` lists, in order. */
function databaseFonts(): string[] {
  const dir = path.join(ROOT, 'supabase', 'migrations');
  const latest = readdirSync(dir)
    .filter((file) => file.endsWith('.sql'))
    .sort()
    .reverse()
    .map((file) => readFileSync(path.join(dir, file), 'utf8'))
    .find((sql) => sql.includes('function public.brand_book_fonts()'));
  const body = /function public\.brand_book_fonts\(\)[\s\S]*?select array\[([\s\S]*?)\]/.exec(latest ?? '')?.[1] ?? '';
  return [...body.matchAll(/'([^']*)'/g)].map((match) => match[1] ?? '');
}

const ARCHETYPES: readonly ArchetypeKey[] = [
  'innocent',
  'explorer',
  'sage',
  'hero',
  'outlaw',
  'magician',
  'everyperson',
  'lover',
  'jester',
  'caregiver',
  'creator',
  'ruler',
];

describe('the brand book’s fonts (#566)', () => {
  it('are fifteen families, each once, in the list’s order', () => {
    expect(BRAND_FONT_NAMES).toEqual([
      'Playfair Display',
      'EB Garamond',
      'Lora',
      'Merriweather',
      'Source Serif 4',
      'Inter',
      'Source Sans 3',
      'IBM Plex Sans',
      'Work Sans',
      'Manrope',
      'Montserrat',
      'Nunito',
      'Fraunces',
      'Space Grotesk',
      'Oswald',
    ]);
    expect(new Set(BRAND_FONT_NAMES).size).toBe(BRAND_FONT_NAMES.length);
  });

  it('are the database’s list too, so neither side takes a font the other refuses', () => {
    expect(databaseFonts()).toEqual([...BRAND_FONT_NAMES]);
  });

  it('cover serif, sans and distinctive faces, and only those kinds', () => {
    expect(FONT_CATEGORIES.map((category) => category.key)).toEqual(['serif', 'sans', 'distinctive']);
    expect(fontsOf('serif').length).toBeGreaterThanOrEqual(4);
    expect(fontsOf('sans').length).toBeGreaterThanOrEqual(4);
    expect(fontsOf('distinctive').length).toBeGreaterThanOrEqual(2);
    expect(FONT_CATEGORIES.flatMap((category) => fontsOf(category.key))).toHaveLength(BRAND_FONTS.length);
  });

  it('give every archetype at least two fonts that suit it', () => {
    for (const archetype of ARCHETYPES)
      expect(
        BRAND_FONTS.filter((font) => (font.suits as readonly ArchetypeKey[]).includes(archetype)).length,
        archetype,
      ).toBeGreaterThanOrEqual(2);
  });

  it('have a character to show for each, and say which are for headings only', () => {
    for (const font of BRAND_FONTS) expect(font.character.length, font.name).toBeGreaterThan(20);
    expect(BRAND_FONTS.filter((font) => !font.forBody).map((font) => font.name)).toEqual([
      'Playfair Display',
      'Oswald',
    ]);
    expect(brandFont('Fraunces')).toMatchObject({ category: 'distinctive', forBody: true });
  });

  it('know a name only as listed: case, spaces and anything else are not one', () => {
    expect(isBrandFontName('Source Serif 4')).toBe(true);
    expect(isBrandFontName('source serif 4')).toBe(false);
    expect(isBrandFontName('Source  Serif 4')).toBe(false);
    expect(isBrandFontName('Inter; background: url(x)')).toBe(false);
    expect(isBrandFontName('Comic Sans MS')).toBe(false);
    expect(isBrandFontName(undefined)).toBe(false);
    expect(isBrandFontName(['Inter'])).toBe(false);
  });

  it('are each under the SIL Open Font License, with its license file in the repository', () => {
    const licences = readdirSync(path.join(ROOT, 'licenses', 'fonts'));
    for (const font of BRAND_FONTS) {
      const file = `${font.name.replace(/\s+/g, '-')}-OFL.txt`;
      expect(licences, font.name).toContain(file);
      expect(readFileSync(path.join(ROOT, 'licenses', 'fonts', file), 'utf8')).toContain(
        'SIL OPEN FONT LICENSE Version 1.1',
      );
    }
  });
});
