import { describe, expect, it } from 'vitest';
import { PALETTE, TYPOGRAPHY, sampleSection } from '@test/fakes/brand-book';
import type { Block, BookSection } from './blocks';
import { sectionBriefProblems, visualIdentityOf } from './visual';

/** The visual section with `blocks`. */
const visual = (blocks: Block[]): BookSection => ({ key: 'visual', title: 'Visual direction', blocks });

/** A palette of `n` colours. */
const palette = (n: number): Block => ({
  type: 'swatches',
  items: Array.from({ length: n }, (_, i) => ({ name: `Colour ${String(i + 1)}`, hex: '#336699' })),
});

describe('the visual identity in a section’s blocks (#566)', () => {
  it('is its first palette and its first font pair', () => {
    const blocks: Block[] = [
      { type: 'paragraph', text: 'Calm.' },
      { type: 'swatches', items: [...PALETTE] },
      TYPOGRAPHY,
      { type: 'swatches', items: [{ name: 'Later', hex: '#000000' }] },
    ];
    expect(visualIdentityOf(blocks)).toEqual({ palette: PALETTE, fonts: { heading: 'Fraunces', body: 'Inter' } });
  });

  it('is nothing for blocks without either', () => {
    expect(visualIdentityOf(sampleSection('visual').blocks)).toEqual({ palette: null, fonts: null });
  });
});

describe('the brand AI’s brief for a section (#566)', () => {
  it('asks the visual section for one palette of four to six colours and one font pair', () => {
    expect(sectionBriefProblems(visual([palette(4), TYPOGRAPHY]))).toEqual([]);
    expect(sectionBriefProblems(visual([palette(6), TYPOGRAPHY]))).toEqual([]);
  });

  it('names what the visual section misses', () => {
    expect(sectionBriefProblems(visual([]))).toEqual([
      'blocks: The visual section has exactly one swatches block.',
      'blocks: The visual section has exactly one typography block, a heading font and a body font.',
    ]);
    expect(sectionBriefProblems(visual([palette(3), TYPOGRAPHY]))).toEqual([
      'blocks: The palette has 4 to 6 colours, not 3.',
    ]);
    expect(sectionBriefProblems(visual([palette(7), TYPOGRAPHY]))).toEqual([
      'blocks: The palette has 4 to 6 colours, not 7.',
    ]);
    expect(sectionBriefProblems(visual([palette(5), palette(5), TYPOGRAPHY, TYPOGRAPHY]))).toHaveLength(2);
  });

  it('asks nothing more of any other section', () => {
    expect(sectionBriefProblems(sampleSection('voice'))).toEqual([]);
    expect(sectionBriefProblems(sampleSection('plan-90'))).toEqual([]);
  });
});
