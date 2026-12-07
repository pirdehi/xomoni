import { describe, expect, it } from 'vitest';
import type { Answers, PlainItem } from './likert';
import {
  type InterestsKey,
  type InterestsResult,
  type StrengthsKey,
  type StrengthsResult,
  hexagonDistance,
  interestCode,
  scoreInterests,
  scoreStrengths,
} from './strengths';

// Twelve synthetic strengths in three families; four items each, the first basic, the last reverse-keyed.
const STRENGTHS = Array.from({ length: 12 }, (_, i) => ({
  key: `s${String(i + 1).padStart(2, '0')}`,
  family: `f${Math.floor(i / 4) + 1}`,
}));
const S_KEY: StrengthsKey = {
  scale: { min: 1, max: 5 },
  strengths: STRENGTHS,
  families: ['f1', 'f2', 'f3'],
  items: STRENGTHS.flatMap((s) =>
    [1, 2, 3, 4].map((n): PlainItem => ({ key: `${s.key}-${n}`, dimension: s.key, basic: n === 1, reverse: n === 4 })),
  ),
};

/** Answers giving each strength the counted value listed on all four items (3 if not listed). */
function strengthAnswers(values: Record<string, number> = {}, basic = false): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of STRENGTHS) {
    const v = values[s.key] ?? 3;
    for (const n of basic ? [1] : [1, 2, 3, 4]) out[`${s.key}-${n}`] = n === 4 ? 6 - v : v;
  }
  return out;
}

/** The scored strengths, failing the test when incomplete. */
function strengths(given: Answers, allowed: 'basic' | 'advanced' = 'advanced'): StrengthsResult {
  const result = scoreStrengths(S_KEY, given, allowed);
  if (result.status !== 'scored') throw new Error('expected scored');
  return result;
}

describe('scoreStrengths', () => {
  it('scores all-neutral answers 50 everywhere, ranks in list order and reports the tie at both cuts once', () => {
    const result = strengths(strengthAnswers());
    expect(result.scores.every((s) => s.score === 50)).toBe(true);
    expect(result.ranking).toEqual(STRENGTHS.map((s) => s.key));
    expect(result.top).toEqual(['s01', 's02', 's03', 's04', 's05']);
    expect(result.lesser).toEqual(['s12', 's11', 's10', 's09', 's08']);
    expect(result.ties).toEqual([STRENGTHS.map((s) => s.key)]);
  });

  it('counts a reverse-keyed answer as min + max − v and scales the mean to 0–100', () => {
    const given = { ...strengthAnswers(), 's01-4': 1 }; // counts 5: (3 + 3 + 3 + 5) / 4 = 3.5 → 62.5
    expect(strengths(given).scores[0]).toMatchObject({ key: 's01', score: 62.5 });
  });

  it('ranks with ties in list order, lists the top five and the lesser five lowest first, and reports the ties a cut splits', () => {
    const result = strengths(
      strengthAnswers({ s05: 5, s09: 4, s10: 4, s11: 4, s12: 1, s03: 2, s04: 2, s07: 4, s02: 4 }),
    );
    expect(result.ranking.slice(0, 6)).toEqual(['s05', 's02', 's07', 's09', 's10', 's11']);
    expect(result.top).toEqual(['s05', 's02', 's07', 's09', 's10']);
    expect(result.ties).toEqual([
      ['s02', 's07', 's09', 's10', 's11'],
      ['s01', 's06', 's08'],
    ]);
    expect(result.lesser).toEqual(['s12', 's04', 's03', 's08', 's06']);
    expect(result.scores.find((s) => s.key === 's11')?.place).toBe(6);
    expect(result.families).toEqual([
      { key: 'f1', score: 43.75 }, // 50, 75, 25, 25
      { key: 'f2', score: 68.75 }, // 100, 50, 75, 50
      { key: 'f3', score: 56.25 }, // 75, 75, 75, 0
    ]);
    expect(result.topFamily).toBe('f2');
    expect(result.runsHot).toEqual(['s05', 's02', 's07']);
  });

  it('adds any other strength at 87.5 or more to what runs hot', () => {
    const result = strengths(strengthAnswers({ s01: 5, s02: 5, s03: 5, s04: 5 }));
    expect(result.runsHot).toEqual(['s01', 's02', 's03', 's04']);
  });

  it('lists three on basic, no lesser strengths and nothing running hot', () => {
    const result = strengths(strengthAnswers({ s06: 5, s07: 4 }, true));
    expect(result).toMatchObject({ level: 'basic', answered: 12, total: 12 });
    expect(result.top).toEqual(['s06', 's07', 's01']);
    expect(result.lesser).toEqual([]);
    expect(result.runsHot).toEqual([]);
    expect(result.ties).toEqual([['s01', 's02', 's03', 's04', 's05', 's08', 's09', 's10', 's11', 's12']]);
  });

  it('is incomplete when a strength has fewer than three of its four items', () => {
    const given: Record<string, number | undefined> = strengthAnswers();
    delete given['s03-1'];
    delete given['s03-2'];
    expect(scoreStrengths(S_KEY, given)).toMatchObject({
      status: 'incomplete',
      missing: ['s03'],
      answered: 46,
      total: 48,
    });
  });
});

// Six interest types, four items each, the first two basic.
const LETTERS = ['R', 'I', 'A', 'S', 'E', 'C'] as const;
const I_KEY: InterestsKey = {
  scale: { min: 1, max: 5 },
  types: LETTERS.map((letter) => ({ key: `t-${letter}`, letter })),
  items: LETTERS.flatMap((letter) =>
    [1, 2, 3, 4].map((n) => ({ key: `t-${letter}-${n}`, dimension: `t-${letter}`, basic: n <= 2 })),
  ),
};

/** Answers giving each letter's items the value listed (3 if not listed). */
function interestAnswers(values: Partial<Record<(typeof LETTERS)[number], number>> = {}): Record<string, number> {
  return Object.fromEntries(
    LETTERS.flatMap((letter) => [1, 2, 3, 4].map((n) => [`t-${letter}-${n}`, values[letter] ?? 3])),
  );
}

/** The scored interests, failing the test when incomplete. */
function interests(given: Answers): InterestsResult {
  const result = scoreInterests(I_KEY, given);
  if (result.status !== 'scored') throw new Error('expected scored');
  return result;
}

describe('hexagonDistance', () => {
  it('counts the short way round: neighbours 1, opposites 3', () => {
    expect(hexagonDistance('R', 'I')).toBe(1);
    expect(hexagonDistance('R', 'C')).toBe(1);
    expect(hexagonDistance('I', 'S')).toBe(2);
    expect(hexagonDistance('A', 'C')).toBe(3);
    expect(hexagonDistance('E', 'E')).toBe(0);
  });

  it('refuses a letter off the hexagon', () => {
    expect(() => hexagonDistance('X', 'R')).toThrow();
  });
});

describe('scoreInterests', () => {
  it('gives all-neutral answers 50 everywhere, the code RIA by hexagon order, a broad profile', () => {
    const result = interests(interestAnswers());
    expect(Object.values(result.scores)).toEqual([50, 50, 50, 50, 50, 50]);
    expect(result).toMatchObject({ code: 'RIA', differentiation: 0, differentiationBand: 'broad', lowInterest: false });
  });

  it('builds the code from the three highest, with differentiation and consistency', () => {
    const result = interests(interestAnswers({ I: 5, A: 4, S: 4, C: 1 }));
    expect(result.code).toBe('IAS');
    expect(result).toMatchObject({ differentiation: 100, differentiationBand: 'clear', consistency: 'high' });
    expect(interests(interestAnswers({ I: 5, S: 4 })).consistency).toBe('medium');
    expect(interests(interestAnswers({ A: 5, C: 4 })).consistency).toBe('low');
    expect(interests(interestAnswers({ A: 4, C: 2 })).differentiationBand).toBe('clear');
  });

  it('bands differentiation under 15 as broad and up to 30 as moderate', () => {
    const answers = interestAnswers({ R: 3 });
    answers['t-R-1'] = 4; // R = 3.25 → 56.25: 6.25 apart
    expect(interests(answers).differentiationBand).toBe('broad');
    answers['t-R-2'] = 4;
    answers['t-R-3'] = 4; // R = 3.75 → 68.75: 18.75 apart
    expect(interests(answers).differentiationBand).toBe('moderate');
  });

  it('notes when even the highest type is under 35', () => {
    expect(interests(interestAnswers({ R: 2, I: 2, A: 2, S: 2, E: 2, C: 1 })).lowInterest).toBe(true);
  });

  it('scores basic on the basic items and is incomplete when a type is short of answers', () => {
    const basic = Object.fromEntries(LETTERS.flatMap((l) => [1, 2].map((n) => [`t-${l}-${n}`, l === 'E' ? 5 : 3])));
    expect(interests(basic)).toMatchObject({ level: 'basic', total: 12, code: 'ERI' });
    delete basic['t-C-1'];
    expect(scoreInterests(I_KEY, basic)).toMatchObject({ status: 'incomplete', missing: ['t-C'] });
  });
});

describe('interestCode', () => {
  it('breaks ties by hexagon order', () => {
    expect(interestCode({ R: 10, I: 20, A: 20, S: 20, E: 5, C: 30 })).toBe('CIA');
  });
});

describe('hexagonDistance: either letter', () => {
  it('names the letter off the hexagon', () => {
    expect(() => hexagonDistance('R', 'Q')).toThrow('Q');
  });
});
