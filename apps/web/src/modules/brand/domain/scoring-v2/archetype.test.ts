import { describe, expect, it } from 'vitest';
import { type ArchetypeExtras, type ArchetypeKey, type ArchetypeResult, scoreArchetypes } from './archetype';
import type { Answers } from './likert';

/** Removes every answer to the items of `dimension` (keys `dimension-n`) from `given`, in place. */
function dropDimension(given: Record<string, unknown>, dimension: string): void {
  for (const itemKey of Object.keys(given))
    if (itemKey.startsWith(`${dimension}-`)) Reflect.deleteProperty(given, itemKey);
}

// Eight synthetic archetypes in four drives of two; six items each, the first three basic, the third and sixth reversed.
const ARCHETYPES = ['k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7', 'k8'];
const KEY: ArchetypeKey = {
  scale: { min: 1, max: 5 },
  archetypes: ARCHETYPES,
  drives: [
    { key: 'st', archetypes: ['k1', 'k2'], opposite: 'in' },
    { key: 'be', archetypes: ['k3', 'k4'], opposite: 'ma' },
    { key: 'ma', archetypes: ['k5', 'k6'], opposite: 'be' },
    { key: 'in', archetypes: ['k7', 'k8'], opposite: 'st' },
  ],
  items: ARCHETYPES.flatMap((a) =>
    [1, 2, 3, 4, 5, 6].map((n) => ({ key: `${a}-${n}`, dimension: a, basic: n <= 3, reverse: n === 3 || n === 6 })),
  ),
};

/**
 * Answers giving each archetype the counted values listed (a number sets all its items; a list sets them in order);
 * 3 when not listed. Basic answers only the first three items.
 */
function answers(values: Record<string, number | readonly number[]> = {}, basic = false): Record<string, number> {
  const out: Record<string, number> = {};
  for (const a of ARCHETYPES) {
    const given = values[a] ?? 3;
    const list = typeof given === 'number' ? [given, given, given, given, given, given] : given;
    list.forEach((v, i) => {
      const n = i + 1;
      if (basic && n > 3) return;
      out[`${a}-${n}`] = n === 3 || n === 6 ? 6 - v : v;
    });
  }
  return out;
}

/** The scored result, failing the test when incomplete. */
function scored(
  given: Answers,
  extras: ArchetypeExtras = {},
  allowed: 'basic' | 'advanced' = 'advanced',
): ArchetypeResult {
  const result = scoreArchetypes(KEY, given, extras, allowed);
  if (result.status !== 'scored') throw new Error('expected scored');
  return result;
}

describe('scoreArchetypes: scores', () => {
  it('scores all-neutral answers 50 everywhere, ties in dimension order, as a close call', () => {
    const result = scored(answers());
    expect(result.scores.every((s) => s.score === 50)).toBe(true);
    expect(result.ranking).toEqual(ARCHETYPES);
    expect(result.lead).toMatchObject({ primary: 'k1', second: 'k2', gap: 0, confidence: 'close', sameDrive: true });
    expect(result.lead.third).toBe('k3');
  });

  it('counts a reverse-keyed answer as min + max − v', () => {
    const given = { ...answers(), 'k1-3': 1 }; // counts 5: (3·5 + 5) / 6 = 3.333… → 58.3…
    expect(scored(given).scores[0]?.score).toBeCloseTo(58.333, 3);
  });

  it('needs four of six items (advanced) or two of three (basic)', () => {
    const given: Record<string, number | undefined> = answers({ k2: 5 });
    delete given['k2-1'];
    delete given['k2-2'];
    expect(scored(given).scores[1]).toMatchObject({ key: 'k2', score: 100 });
    delete given['k2-4'];
    expect(scored(given).scores[1]?.score).toBeNull();
    expect(scored(given).ranking).not.toContain('k2');
    const basic: Record<string, number | undefined> = answers({}, true);
    delete basic['k5-1'];
    expect(scored(basic).scores[4]?.score).toBe(50);
    delete basic['k5-2'];
    expect(scored(basic).scores[4]?.score).toBeNull();
  });

  it('is incomplete with nothing answered', () => {
    expect(scoreArchetypes(KEY, {})).toEqual({ status: 'incomplete', level: 'basic', answered: 0, total: 24 });
  });
});

describe('scoreArchetypes: basic', () => {
  it('breaks a tie by scenario votes, then dimension order, and calls one step a close call', () => {
    const result = scored(answers({ k4: 5, k6: 5 }, true), { scenarios: ['k6', 'k6', 'k1', 'k2'] });
    expect(result.level).toBe('basic');
    expect(result.lead).toMatchObject({ primary: 'k6', second: 'k4', gap: 0, confidence: 'close', sameDrive: false });
    expect(result.scores[5]?.tieBreak).toBe(2);
  });

  it('reads a gap over one step as a snapshot, and notes how the scenario picks agreed', () => {
    const result = scored(answers({ k4: 5, k6: [4, 4, 4] }, true), { scenarios: ['k4', 'k6', 'k6', 'k2'] });
    expect(result.lead).toMatchObject({ primary: 'k4', second: 'k6', gap: 25, confidence: 'snapshot', third: null });
    expect(result.scenarios).toEqual({ onTopTwo: 3, agreement: 'agreed', elsewhere: 'k2' });
    // A runner-up of its own (k1), so the votes for k7 don't lift k7 into second place.
    const partly = scored(answers({ k4: 5, k1: 4 }, true), { scenarios: ['k4', 'k7', 'k7', 'k8'] });
    expect(partly.scenarios).toEqual({ onTopTwo: 1, agreement: 'partly', elsewhere: 'k7' });
    const none = scored(answers({ k4: 5, k1: 4 }, true), { scenarios: ['k7', 'k8', 'k8', 'k5'] });
    expect(none.scenarios).toMatchObject({ onTopTwo: 0, agreement: 'elsewhere', elsewhere: 'k8' });
    expect(scored(answers({}, true)).scenarios).toBeNull();
  });

  it('ignores the forced choice and the reflection on basic', () => {
    const result = scored(answers({}, true), {
      forcedChoice: [{ most: 'k8', least: 'k1' }],
      shadow: { traps: { k1: 5 }, admiration: {} },
    });
    expect(result).toMatchObject({ forcedPick: null, mostRejected: null, reflection: null });
    expect(result.lead.primary).toBe('k1');
  });
});

describe('scoreArchetypes: advanced', () => {
  it('breaks a tie by forced-choice net, then dimension order', () => {
    const result = scored(answers({ k2: 5, k3: 5 }), {
      forcedChoice: [
        { most: 'k3', least: 'k8' },
        { most: 'k3', least: 'k2' },
      ],
    });
    expect(result.ranking.slice(0, 2)).toEqual(['k3', 'k2']);
    expect(result.scores[2]?.tieBreak).toBe(2);
    expect(result.scores[1]?.tieBreak).toBe(-1);
  });

  it('is clear at 12.5 points ahead with a net of +1, moderate otherwise, close under 8.33', () => {
    const lead = (k1: number[], fc: ArchetypeExtras['forcedChoice'] = []) =>
      scored(answers({ k1, k2: [4, 4, 4, 4, 4, 4] }), { forcedChoice: fc }).lead;
    const ahead = [5, 5, 5, 4, 4, 4]; // 87.5 vs 75
    expect(lead(ahead, [{ most: 'k1', least: 'k8' }])).toMatchObject({ gap: 12.5, confidence: 'clear' });
    expect(lead(ahead)).toMatchObject({ confidence: 'moderate' });
    expect(lead([5, 5, 4, 4, 4, 4], [{ most: 'k1', least: 'k8' }])).toMatchObject({ confidence: 'moderate' }); // 8.33
    expect(lead([5, 4, 4, 4, 4, 4])).toMatchObject({ confidence: 'close' }); // 4.17
  });

  it('names the forced pick when the primary’s net is 0 or less, and a third within one step', () => {
    const result = scored(answers({ k1: 5, k2: [5, 5, 5, 5, 5, 4], k3: [5, 5, 5, 5, 4, 4] }), {
      forcedChoice: [
        { most: 'k7', least: 'k1' },
        { most: 'k7', least: 'k2' },
      ],
    });
    expect(result.forcedPick).toBe('k7');
    expect(result.lead.third).toBe('k3');
  });

  it('finds the most-rejected archetype at two "least" picks, ties to the lower net, then the lower score', () => {
    const fc = [
      { most: 'k1', least: 'k5' },
      { most: 'k2', least: 'k5' },
      { most: 'k6', least: 'k4' },
      { most: 'k3', least: 'k4' },
      { most: 'k4', least: 'k4' }, // invalid: most and least must differ
      { most: 'k1', least: 'zz' }, // invalid: unknown archetype
    ];
    // k5 and k4 both rejected twice with net −2: the lower Likert score (k5 at 25) wins.
    const result = scored(answers({ k5: 2 }), { forcedChoice: fc });
    expect(result.mostRejected).toEqual({ archetype: 'k5', count: 2 });
    expect(scored(answers(), { forcedChoice: fc.slice(0, 1) }).mostRejected).toBeNull();
  });

  it('scores the drives, names the top and the lowest, and notes opposite drives for primary and second', () => {
    const result = scored(answers({ k1: 5, k7: [5, 5, 5, 5, 5, 4], k4: 1 }));
    expect(result.drives).toEqual([
      { key: 'st', score: 75 },
      { key: 'be', score: 25 },
      { key: 'ma', score: 50 },
      { key: 'in', score: expect.closeTo(72.917, 3) as number },
    ]);
    expect(result).toMatchObject({ topDrive: 'st', lowestDrive: 'be', oppositeDrives: true });
    expect(scored(answers()).oppositeDrives).toBe(false);
  });
});

describe('scoreArchetypes: the reflection', () => {
  const profile = answers({ k1: 5, k2: 4, k3: 2, k4: 1 }); // gifts: k1 100, k2 75, k3 25, k4 0, others 50

  it('is scored only on advanced with the person’s opt-in', () => {
    expect(scored(profile).reflection).toBeNull();
  });

  it('finds the shadow: the highest trap − gift among traps at Often or more', () => {
    const reflection = scored(profile, {
      shadow: { traps: { k1: 5, k2: 4, k3: 4, k5: 3 }, admiration: {} },
    }).reflection!;
    // k3: 75 − 25 = 50; k2: 75 − 75 = 0; k1: 100 − 100 = 0.
    expect(reflection.shadow).toEqual({ archetype: 'k3', trapAnswer: 4, trap: 75, gift: 25, lowGift: true });
    expect(reflection.lightPattern).toBeNull();
    expect(reflection.primaryTrap).toBe(5);
  });

  it('breaks a shadow tie by the higher trap, then the lower gift, then dimension order', () => {
    // k4: 75 − 0 = 75; k3 at 5: 100 − 25 = 75: the higher trap (k3) wins.
    const tie = scored(profile, { shadow: { traps: { k3: 5, k4: 4 }, admiration: {} } }).reflection!;
    expect(tie.shadow?.archetype).toBe('k3');
    const same = scored(profile, { shadow: { traps: { k5: 4, k6: 4 }, admiration: {} } }).reflection!;
    expect(same.shadow?.archetype).toBe('k5');
  });

  it('mentions a trap at Sometimes lightly when none reaches Often, and skips what was skipped', () => {
    const reflection = scored(profile, {
      shadow: { traps: { k2: 3, k4: 3, k1: null, k5: 9 }, admiration: {} },
    }).reflection!;
    expect(reflection).toMatchObject({ shadow: null, lightPattern: 'k4', primaryTrap: null });
  });

  it('finds the golden shadow: admired at Agree or more with a gift of 50 or less, the highest admiration − gift', () => {
    const reflection = scored(profile, {
      shadow: { traps: {}, admiration: { k1: 5, k3: 4, k4: 4, k5: 5, k6: 3 } },
    }).reflection!;
    // k1's gift is 100 (over 50); k4: 75 − 0 = 75; k3: 75 − 25 = 50; k5: 100 − 50 = 50.
    expect(reflection.goldenShadow).toEqual({ archetype: 'k4', admiration: 75, gift: 0 });
    const none = scored(profile, { shadow: { traps: {}, admiration: { k1: 5, k2: 5 } } }).reflection!;
    expect(none.goldenShadow).toBeNull();
  });
});

describe('scoreArchetypes: thin answers', () => {
  it('scores a single archetype with no partner, and a drive with nothing scored as null', () => {
    const only = { 'k1-1': 5, 'k1-2': 5, 'k1-3': 1, 'k1-4': 5, 'k1-5': 5, 'k1-6': 1 };
    const result = scored(only);
    expect(result.lead).toEqual({
      primary: 'k1',
      second: null,
      gap: null,
      confidence: 'close',
      sameDrive: null,
      third: null,
    });
    expect(result.drives[1]).toEqual({ key: 'be', score: null });
    expect(result).toMatchObject({ topDrive: 'st', lowestDrive: null, oppositeDrives: false });
  });

  it('leaves an unscored archetype out of the reflection', () => {
    const given: Record<string, number | undefined> = answers({ k2: 1 });
    dropDimension(given, 'k2');
    const reflection = scored(given, { shadow: { traps: { k2: 5 }, admiration: { k2: 5 } } }).reflection!;
    expect(reflection).toMatchObject({ shadow: null, goldenShadow: null });
  });

  it('breaks a golden-shadow tie by the higher admiration, then the lower gift, then dimension order', () => {
    const profile = answers({ k3: 2, k4: 1 }); // k3 25, k4 0
    // k3 at 5: 100 − 25 = 75; k4 at 4: 75 − 0 = 75: the higher admiration (k3) wins.
    const tie = scored(profile, { shadow: { traps: {}, admiration: { k3: 5, k4: 4 } } }).reflection!;
    expect(tie.goldenShadow?.archetype).toBe('k3');
    const same = scored(profile, { shadow: { traps: {}, admiration: { k5: 4, k6: 4 } } }).reflection!;
    expect(same.goldenShadow?.archetype).toBe('k5');
  });

  it('breaks a most-rejected tie by the lower net', () => {
    const fc = [
      { most: 'k1', least: 'k5' },
      { most: 'k2', least: 'k5' },
      { most: 'k6', least: 'k4' },
      { most: 'k4', least: 'k3' },
      { most: 'k3', least: 'k4' },
    ];
    // k5: twice, net −2; k4: twice, net −1.
    expect(scored(answers(), { forcedChoice: fc }).mostRejected).toEqual({ archetype: 'k5', count: 2 });
  });

  it('ignores scenario picks of unknown archetypes', () => {
    const result = scored(answers({}, true), { scenarios: ['zz', 'k2', 'k2'] });
    expect(result.lead.primary).toBe('k2');
    expect(result.scenarios?.onTopTwo).toBe(2);
  });
});
