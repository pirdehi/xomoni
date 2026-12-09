import { describe, expect, it } from 'vitest';
import { scoreTestV2 } from '../application/score-v2';
import { TEST_KEYS } from './instrument-v2';
import { readingsOf, testsV2Input } from './results-ai-v2';
import { sampleResultInputV2 } from './sample-results-v2';

/** The readings of the sample's `key` at `level`. */
function readings(key: (typeof TEST_KEYS)[number], level: 'basic' | 'advanced' = 'advanced') {
  const input = sampleResultInputV2(key, level);
  return readingsOf(input, scoreTestV2(input));
}

describe('the five tests’ readings for the brand AI (#621)', () => {
  it('name each reading as the person sees it, with the level', () => {
    expect(readings('personality')).toMatchObject({
      level: 'advanced',
      domains: { 'Sample openness': { band: expect.any(String), percentile: expect.any(Number) } },
      lens_code: expect.any(String),
    });
    expect(readings('values-why')).toMatchObject({ top_values: expect.arrayContaining(['Sample care']) });
    expect(readings('strengths-career')).toMatchObject({
      interest_code: expect.stringMatching(/^[RIASEC]{3}$/),
      career_directions: expect.arrayContaining([expect.stringMatching(/^Sample career: /)]),
    });
    expect(readings('archetype-shadow')).toMatchObject({ primary: 'Sample sage', top_drive: 'Sample drive: freedom' });
    expect(readings('brand-perception')).toMatchObject({
      keep: ['Sample clear'],
      grow_into: ['Sample bold', 'Sample curious'],
    });
  });

  it('never carry an answer, a private word, the raters’ view or a fit number', () => {
    for (const key of TEST_KEYS) {
      const sent = JSON.stringify(readings(key));
      expect(sent).not.toContain('Sample private words');
      expect(sent).not.toMatch(/"(answers|raters|fit|total|sessionId)"/);
    }
    expect(JSON.stringify(readings('values-why'))).toContain('Sample words: helping small teams');
  });

  it('leave a test out until a level is finished, and say nothing when none is', () => {
    expect(testsV2Input([])).toBeUndefined();
    const input = sampleResultInputV2('archetype-shadow', 'basic');
    expect(Object.keys(testsV2Input([{ input, result: scoreTestV2(input) }]) ?? {})).toEqual(['archetype-shadow']);
  });

  it('say only the level for a result that couldn’t be scored', () => {
    const input = sampleResultInputV2('archetype-shadow', 'basic');
    const empty = { ...input, answers: {} };
    expect(readingsOf(empty, scoreTestV2(empty))).toEqual({ level: 'basic' });
    const values = { ...sampleResultInputV2('values-why', 'basic'), answers: {} };
    expect(readingsOf(values, scoreTestV2(values))).toEqual({ level: 'basic' });
    const strengths = { ...sampleResultInputV2('strengths-career', 'basic'), answers: {} };
    expect(readingsOf(strengths, scoreTestV2(strengths))).toEqual({ level: 'basic' });
  });
});
