import { describe, expect, it } from 'vitest';
import { scoreTestV2 } from '../application/score-v2';
import { fivePrimaryArchetype, shownPrimaryArchetype } from './primary-archetype';
import { sampleResultInputV2 } from './sample-results-v2';

/** The sample's archetype and shadow test, finished at `level` and scored. */
function finished(level: 'basic' | 'advanced' = 'basic', answers?: object) {
  const base = sampleResultInputV2('archetype-shadow', level);
  const input = answers ? { ...base, answers: answers as typeof base.answers } : base;
  return { input, result: scoreTestV2(input) };
}

const FOUR = { name: 'The Fox', description: 'Quick and curious.' };

describe('the primary archetype of the five tests (#680)', () => {
  it('names the lead of a finished level as the version taken names it, with its description', () => {
    expect(fivePrimaryArchetype(finished('basic'))).toEqual({
      name: 'Sample sage',
      description: 'What the sample sage archetype stands for.',
    });
    expect(fivePrimaryArchetype(finished('advanced'))?.name).toBe('Sample sage');
  });

  it('is nothing before a level is finished, for another test, or for a result that couldn’t be scored', () => {
    expect(fivePrimaryArchetype(null)).toBeNull();
    const personality = sampleResultInputV2('personality', 'basic');
    expect(fivePrimaryArchetype({ input: personality, result: scoreTestV2(personality) })).toBeNull();
    expect(fivePrimaryArchetype(finished('basic', {}))).toBeNull();
  });

  it('is nothing for a lead the version taken doesn’t name', () => {
    const one = finished('basic');
    const renamed = {
      ...one,
      input: { ...one.input, instrument: { ...one.input.instrument, dimensions: [] } },
    };
    expect(fivePrimaryArchetype(renamed)).toBeNull();
  });
});

describe('the primary archetype to show (#680)', () => {
  const five = { name: 'Sample sage', description: 'Wise.' };

  it('is the five tests’ for a person with both, and for one with only the five', () => {
    expect(shownPrimaryArchetype(five, FOUR)).toBe(five);
    expect(shownPrimaryArchetype(five, null)).toBe(five);
  });

  it('keeps the four first tests’ for a person who took only those, and is nothing with neither', () => {
    expect(shownPrimaryArchetype(null, FOUR)).toBe(FOUR);
    expect(shownPrimaryArchetype(null, null)).toBeNull();
  });
});
