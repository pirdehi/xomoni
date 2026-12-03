import { describe, expect, it } from 'vitest';
import { PALETTE, sampleBook, visualBook } from '@test/fakes/brand-book';
import { GLANCE_LINE_LENGTH, brandGlance, firstLine } from './glance';

describe('your brand at a glance (#566)', () => {
  it('takes each part from the book, the goal and the archetype’s name', () => {
    const glance = brandGlance({
      sections: visualBook(),
      goal: 'Be known for clear writing',
      primaryArchetype: 'The Fox',
    });
    expect(glance).toMatchObject({
      primaryArchetype: 'The Fox',
      personality: 'You explain hard things simply.',
      palette: PALETTE,
      fonts: { heading: 'Fraunces', body: 'Inter' },
      goal: 'Be known for clear writing',
      firstStep: 'Rewrite your headline around clear writing.',
    });
    expect(glance?.paletteCheck).toMatchObject({ text: PALETTE[0], background: PALETTE[1], passes: true });
  });

  it('leaves out what the book doesn’t hold, never making it up', () => {
    const glance = brandGlance({ sections: sampleBook(), goal: null, primaryArchetype: null });
    expect(glance).toEqual({
      primaryArchetype: null,
      personality: 'A made-up paragraph for personality.',
      palette: [],
      paletteCheck: null,
      fonts: null,
      goal: null,
      // A plan without a paragraph of its own has its first list item.
      firstStep: 'A first point',
    });
    expect(brandGlance({ sections: sampleBook(), goal: '   ', primaryArchetype: ' ' })).toMatchObject({
      goal: null,
      primaryArchetype: null,
    });
  });

  it('carries a failing palette’s check, for the card to say so', () => {
    const glance = brandGlance({
      sections: visualBook([
        { name: 'Stone', hex: '#9A8F80' },
        { name: 'Paper', hex: '#FAFAF7' },
      ]),
      goal: null,
      primaryArchetype: null,
    });
    expect(glance?.paletteCheck?.passes).toBe(false);
    expect(glance?.paletteCheck?.suggestion?.change).toBe('text');
  });

  it('is nothing for a book with nothing to read', () => {
    expect(brandGlance({ sections: null, goal: 'x', primaryArchetype: 'y' })).toBeNull();
    expect(brandGlance({ sections: [], goal: 'x', primaryArchetype: 'y' })).toBeNull();
    expect(brandGlance({ sections: { not: 'a book' }, goal: 'x', primaryArchetype: 'y' })).toBeNull();
  });

  it('skips a typography block with a font outside the list, as the book does', () => {
    const forged = visualBook().map((section) =>
      section.key === 'visual'
        ? { ...section, blocks: [{ type: 'typography', heading: { font: 'Comic Sans' }, body: { font: 'Inter' } }] }
        : section,
    );
    expect(brandGlance({ sections: forged, goal: null, primaryArchetype: null })?.fonts).toBeNull();
  });
});

describe('a line for the card', () => {
  it('is the first sentence, on one line', () => {
    expect(firstLine('You explain things.\nYou listen first.')).toBe('You explain things.');
    expect(firstLine('  Plain   words\nfirst ')).toBe('Plain words first');
    expect(firstLine('Version 2.0 ships soon. Then more.')).toBe('Version 2.0 ships soon.');
  });

  it('is cut on a word with an ellipsis when it is too long', () => {
    const long = `${'word '.repeat(60)}end.`;
    const line = firstLine(long);
    expect(Array.from(line).length).toBeLessThanOrEqual(GLANCE_LINE_LENGTH);
    expect(line.endsWith('word…')).toBe(true);
    expect(firstLine('x'.repeat(400)).length).toBe(GLANCE_LINE_LENGTH);
  });
});
