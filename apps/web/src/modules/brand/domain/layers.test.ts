import { describe, expect, it } from 'vitest';
import { BOOK_SECTION_KEYS, sectionNumber } from './book';
import { BRAND_LAYERS, OPENING_SECTIONS } from './layers';

describe('the brand framework’s four layers (#548)', () => {
  it('are Self, Substance, Position and Expression, in that order, each with its question', () => {
    expect(BRAND_LAYERS.map((layer) => [layer.name, layer.question])).toEqual([
      ['Self', 'Who you are'],
      ['Substance', 'What you offer'],
      ['Position', 'How you want to be seen'],
      ['Expression', 'How you show up'],
    ]);
  });

  it('hold every section of the book but its opening, each exactly once', () => {
    const placed = [...OPENING_SECTIONS, ...BRAND_LAYERS.flatMap((layer) => layer.sections)];
    expect(placed).toHaveLength(BOOK_SECTION_KEYS.length);
    expect(new Set(placed)).toEqual(new Set(BOOK_SECTION_KEYS));
  });

  it('open the book with its cover and the brand at a glance, its first two sections', () => {
    expect(OPENING_SECTIONS).toEqual(BOOK_SECTION_KEYS.slice(0, 2));
  });

  it('keep each layer’s sections in the book’s own order', () => {
    for (const layer of BRAND_LAYERS) {
      const numbers = layer.sections.map(sectionNumber);
      expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
    }
  });

  it('give no layer an empty list', () => {
    for (const layer of BRAND_LAYERS) expect(layer.sections.length).toBeGreaterThan(0);
  });
});
