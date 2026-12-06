import { describe, expect, it } from 'vitest';
import type { Answers } from './answers';
import { type LikertInstrument, type Questionnaire, instrumentSchema, publicInstrument } from './instrument';
import { progress, rankDimensions, scoreTest } from './scoring';

/**
 * The case `supabase/tests/database/brand_tests.test.sql` scores in the database: the same inventory, the same
 * answers, the same numbers. Change both together.
 */
const archetypes = instrumentSchema.parse({
  key: 'archetypes',
  version: 1,
  kind: 'likert',
  title: 'Archetypes',
  intro: 'Answer as you are.',
  scale: { min: 1, max: 5, labels: ['1', '2', '3', '4', '5'] },
  dimensions: [
    { key: 'sage', name: 'Sage', description: 'S.' },
    { key: 'hero', name: 'Hero', description: 'H.' },
    { key: 'outlaw', name: 'Outlaw', description: 'O.' },
    { key: 'creator', name: 'Creator', description: 'C.' },
  ],
  items: [
    { key: 'a01', text: '1', dimension: 'sage' },
    { key: 'a02', text: '2', dimension: 'sage', reverse: true },
    { key: 'a03', text: '3', dimension: 'hero' },
    { key: 'a04', text: '4', dimension: 'hero' },
    { key: 'a05', text: '5', dimension: 'outlaw' },
    { key: 'a06', text: '6', dimension: 'outlaw', reverse: true },
    { key: 'a07', text: '7', dimension: 'outlaw' },
    { key: 'c1', text: 'c1', dimension: 'creator' },
    { key: 'c2', text: 'c2', dimension: 'creator', reverse: true },
    { key: 'c3', text: 'c3', dimension: 'creator' },
    { key: 'c4', text: 'c4', dimension: 'creator' },
  ],
}) as LikertInstrument;

const parityAnswers: Answers = { a01: 5, a02: 2, a03: 4, a04: 5, a05: 3, a06: 1, a07: 2, c1: 2, c2: 5, c3: 1, c4: 1 };

/** A copy of `instrument` under another key, so its archetypes rule doesn't apply. */
function rekeyed(instrument: LikertInstrument, key: string): LikertInstrument {
  return { ...instrument, key };
}

describe('scoreTest: a Likert inventory', () => {
  it('scores the shared case as the database does', () => {
    // sage: 5 + (1 + 5 − 2) = 9 over 2 → 4.5 → 87.5. hero: 4 + 5 = 9 over 2 → 87.5. outlaw: 3 + (6 − 1) + 2 = 10 over 3 → 58.333… → 58.3.
    // creator: 2 + (6 − 5) + 1 + 1 = 5 over 4 → 1.25 → 6.25 → 6.3 (a half rounds up, as in Postgres).
    expect(scoreTest(archetypes, parityAnswers)).toEqual({
      status: 'complete',
      scores: {
        dimensions: { sage: 87.5, hero: 87.5, outlaw: 58.3, creator: 6.3 },
        primary: 'sage',
        secondary: 'hero',
      },
    });
  });

  it('counts a reverse-keyed answer as min + max − v', () => {
    const reversedLow = { ...parityAnswers, a02: 1 };
    const reversedHigh = { ...parityAnswers, a02: 5 };
    const low = scoreTest(archetypes, reversedLow);
    const high = scoreTest(archetypes, reversedHigh);
    // a02 = 1 counts 5: sage 10 over 2 → 100. a02 = 5 counts 1: sage 6 over 2 → 50.
    expect(low.status === 'complete' && low.scores).toMatchObject({ dimensions: { sage: 100 } });
    expect(high.status === 'complete' && high.scores).toMatchObject({ dimensions: { sage: 50 } });
  });

  it('scales the lowest answers to 0 and the highest to 100', () => {
    const lowest: Record<string, number> = {};
    const highest: Record<string, number> = {};
    for (const item of archetypes.items) {
      lowest[item.key] = item.reverse ? 5 : 1;
      highest[item.key] = item.reverse ? 1 : 5;
    }
    expect(scoreTest(archetypes, lowest)).toMatchObject({
      scores: { dimensions: { sage: 0, hero: 0, outlaw: 0, creator: 0 } },
    });
    expect(scoreTest(archetypes, highest)).toMatchObject({
      scores: { dimensions: { sage: 100, hero: 100, outlaw: 100, creator: 100 } },
    });
  });

  it('gives a tie to the dimension listed first, for the primary and for the secondary', () => {
    // Everything neutral: every dimension at 50, so the first two listed win.
    const neutral = Object.fromEntries(archetypes.items.map((item) => [item.key, 3]));
    expect(scoreTest(archetypes, neutral)).toMatchObject({ scores: { primary: 'sage', secondary: 'hero' } });
    // outlaw: 5 + 3 + 5 = 13 over 3 → 4.33; creator: 4 + (6 − 2) + 4 + 4 = 16 over 4 → 4.0; hero: 7 over 2 → 3.5.
    const outlawFirst = { ...neutral, a05: 5, a07: 5, a03: 4, c1: 4, c3: 4, c4: 4, c2: 2 };
    expect(scoreTest(archetypes, outlawFirst)).toMatchObject({ scores: { primary: 'outlaw', secondary: 'creator' } });
  });

  it('compares exact means, so equal rounded scores don’t make a tie', () => {
    // hero: 9 over 2 and creator: 5 + 5 + 4 + 4 = 18 over 4 are both exactly 4.5, a tie the listed order breaks.
    const answers = { ...parityAnswers, a01: 1, a02: 5, c1: 5, c2: 1, c3: 4, c4: 4 };
    expect(scoreTest(archetypes, answers)).toMatchObject({
      scores: { dimensions: { hero: 87.5, creator: 87.5, sage: 0 }, primary: 'hero', secondary: 'creator' },
    });
    // creator: 17 over 4 = 4.25 (81.25 → 81.3) against outlaw: 13 over 3 = 4.33 (83.3): outlaw is second.
    const close = { ...answers, c3: 3, a05: 5, a06: 1, a07: 3 };
    expect(scoreTest(archetypes, close)).toMatchObject({
      scores: { dimensions: { creator: 81.3, outlaw: 83.3 }, primary: 'hero', secondary: 'outlaw' },
    });
  });

  it('names a primary and a secondary only for the archetypes', () => {
    const traits = rekeyed(archetypes, 'big-five');
    const result = scoreTest(traits, parityAnswers);
    expect(result).toEqual({
      status: 'complete',
      scores: { dimensions: { sage: 87.5, hero: 87.5, outlaw: 58.3, creator: 6.3 } },
    });
  });

  it('names no secondary when the archetypes have one dimension', () => {
    const single = instrumentSchema.parse({
      ...archetypes,
      dimensions: [{ key: 'sage', name: 'Sage', description: 'S.' }],
      items: [{ key: 'a01', text: '1', dimension: 'sage' }],
    });
    expect(scoreTest(single, { a01: 4 })).toEqual({
      status: 'complete',
      scores: { dimensions: { sage: 75 }, primary: 'sage' },
    });
  });

  it('scales a scale that starts at 0', () => {
    const values = instrumentSchema.parse({
      key: 'values',
      version: 1,
      kind: 'likert',
      title: 'Values',
      intro: 'Rate each.',
      scale: { min: 0, max: 4, labels: ['0', '1', '2', '3', '4'] },
      dimensions: [{ key: 'calm', name: 'Calm', description: 'C.' }],
      items: [
        { key: 'v1', text: '1', dimension: 'calm' },
        { key: 'v2', text: '2', dimension: 'calm', reverse: true },
        { key: 'v3', text: '3', dimension: 'calm' },
      ],
    });
    // 3 + (4 − 0) + 1 = 8 over 3 → 2.666… of 4 → 66.7.
    expect(scoreTest(values, { v1: 3, v2: 0, v3: 1 })).toEqual({
      status: 'complete',
      scores: { dimensions: { calm: 66.7 } },
    });
  });

  it('isn’t complete until every item is answered', () => {
    const { c4: _, ...missingOne } = parityAnswers;
    expect(scoreTest(archetypes, missingOne)).toEqual({
      status: 'incomplete',
      progress: { answered: 10, total: 11, completeness: 90, complete: false },
    });
    expect(scoreTest(archetypes, {})).toEqual({
      status: 'incomplete',
      progress: { answered: 0, total: 11, completeness: 0, complete: false },
    });
  });

  it('reports the first answer that doesn’t fit, before anything else', () => {
    expect(scoreTest(archetypes, { ...parityAnswers, a03: 6 })).toEqual({
      status: 'invalid',
      itemKey: 'a03',
      problem: 'not_on_scale',
    });
    expect(scoreTest(archetypes, { a01: 3, zz: 3 })).toEqual({
      status: 'invalid',
      itemKey: 'zz',
      problem: 'unknown_item',
    });
  });
});

describe('scoreTest: a questionnaire', () => {
  const questionnaire = instrumentSchema.parse({
    key: 'professional',
    version: 1,
    kind: 'questionnaire',
    title: 'Work',
    intro: 'About your work.',
    items: [
      { key: 'role', text: 'Role?', type: 'text' },
      { key: 'story', text: 'Story?', type: 'longtext', required: false },
      { key: 'years', text: 'Years?', type: 'number' },
    ],
  }) as Questionnaire;

  it('is complete once every required item is answered, and has no scores', () => {
    expect(scoreTest(questionnaire, { role: 'Chef', years: 12 })).toEqual({ status: 'complete', scores: {} });
    expect(scoreTest(questionnaire, { role: 'Chef', years: 12, story: 'Long.' })).toEqual({
      status: 'complete',
      scores: {},
    });
  });

  it('counts only required items toward its progress', () => {
    expect(progress(questionnaire, { story: 'Long.' })).toEqual({
      answered: 0,
      total: 2,
      completeness: 0,
      complete: false,
    });
    expect(progress(questionnaire, { role: 'Chef' })).toEqual({
      answered: 1,
      total: 2,
      completeness: 50,
      complete: false,
    });
  });

  it('is complete at once when nothing is required', () => {
    const optional = instrumentSchema.parse({
      ...questionnaire,
      items: [{ key: 'story', text: 'Story?', type: 'longtext', required: false }],
    });
    expect(progress(optional, {})).toEqual({ answered: 0, total: 0, completeness: 100, complete: true });
    expect(scoreTest(optional, {})).toEqual({ status: 'complete', scores: {} });
  });

  it('refuses an answer that doesn’t fit', () => {
    expect(scoreTest(questionnaire, { role: '', years: 1 })).toEqual({
      status: 'invalid',
      itemKey: 'role',
      problem: 'blank',
    });
  });
});

describe('progress', () => {
  it('rounds down, so it reads 100 only when complete', () => {
    const many = instrumentSchema.parse({
      ...archetypes,
      dimensions: [{ key: 'sage', name: 'Sage', description: 'S.' }],
      items: Array.from({ length: 300 }, (_, i) => ({ key: `i${i}`, text: `${i}`, dimension: 'sage' })),
    });
    const answers = Object.fromEntries(Array.from({ length: 299 }, (_, i) => [`i${i}`, 3]));
    expect(progress(many, answers)).toEqual({ answered: 299, total: 300, completeness: 99, complete: false });
  });

  it('ignores answers to items the test doesn’t have', () => {
    expect(progress(archetypes, { zz: 3 })).toMatchObject({ answered: 0 });
  });

  it('reads the same from the test as a person sees it, without its scoring key (#541)', () => {
    const answers = { a01: 3, a03: 2 };
    expect(progress(publicInstrument(archetypes), answers)).toEqual(progress(archetypes, answers));
  });
});

describe('rankDimensions', () => {
  it('orders the dimensions from highest to lowest, ties in listed order', () => {
    expect(rankDimensions(archetypes, parityAnswers)).toEqual(['sage', 'hero', 'outlaw', 'creator']);
    const neutral = Object.fromEntries(archetypes.items.map((item) => [item.key, 3]));
    expect(rankDimensions(archetypes, { ...neutral, c1: 5 })).toEqual(['creator', 'sage', 'hero', 'outlaw']);
  });
});
