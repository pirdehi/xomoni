import { describe, expect, it } from 'vitest';
import {
  type Career,
  type MatchProfile,
  type WorkStyle,
  INTEREST_GATE,
  fitBand,
  interestFit,
  matchCareers,
  matchReasons,
} from './careers';

// A synthetic person: code IAS, clearly differentiated (57.5 points), with a strength order s01 > s02 > … > s12.
const INTERESTS = { R: 30, I: 80, A: 72.5, S: 55, E: 47.5, C: 22.5 };
const STRENGTHS = Array.from({ length: 12 }, (_, i) => ({
  key: `s${String(i + 1).padStart(2, '0')}`,
  score: 95 - i * 5,
}));
const VALUES = Array.from({ length: 10 }, (_, i) => ({ key: `v${i + 1}`, score: 2 - i * 0.4 }));
const PROFILE: MatchProfile = { interests: INTERESTS, strengths: STRENGTHS };

/** A synthetic career. */
function career(key: string, code: string, extra: Partial<Career> = {}): Career {
  return {
    key,
    code,
    strengths: ['s01', 's02', 's03'],
    values: ['v1', 'v2'],
    level: 'mid',
    workStyles: [],
    cluster: key.split('-')[0] ?? key,
    ...extra,
  };
}

describe('interestFit', () => {
  it('matches the worked example: an ISA career fits an IAS person strongly', () => {
    const fit = interestFit(INTERESTS, 'ISA');
    expect(fit.r).toBeCloseTo(0.9, 1);
    expect(fit.congruence).toBe(0.925);
    expect(fit.fit).toBeCloseTo(0.94, 2);
  });

  it('gives an identical code full congruence, and an opposite one a fit under the gate', () => {
    expect(interestFit(INTERESTS, 'IAS').congruence).toBe(1);
    const opposite = interestFit(INTERESTS, 'CEI');
    expect(opposite.r).toBeCloseTo(-0.85, 1);
    expect(opposite.congruence).toBe(0.605);
    expect(opposite.fit).toBeLessThan(INTEREST_GATE);
  });

  it('falls back to the congruence alone for a flat profile, where r is undefined', () => {
    const flat = { R: 50, I: 50, A: 50, S: 50, E: 50, C: 50 };
    expect(interestFit(flat, 'RIA')).toEqual({ r: null, congruence: 1, fit: 1 });
  });
});

describe('fitBand', () => {
  it('is strong at 0.80 and 0.80, good at 0.70 and 0.65, else worth exploring', () => {
    expect(fitBand(0.8, 0.8)).toBe('strong');
    expect(fitBand(0.85, 0.79)).toBe('good');
    expect(fitBand(0.7, 0.65)).toBe('good');
    expect(fitBand(0.69, 0.9)).toBe('worth-exploring');
    expect(fitBand(0.75, 0.6)).toBe('worth-exploring');
  });
});

describe('matchCareers: the fit', () => {
  it('drops a career under the interest gate whatever its other parts', () => {
    const result = matchCareers([career('a-1', 'IAS'), career('b-1', 'CEI')], [], PROFILE, { level: 'basic' });
    expect(result.matches.map((m) => m.career)).toEqual(['a-1']);
    expect(result.passedGate).toBe(1);
  });

  it('weighs interests and strengths alone 2 : 1 when values and work style are missing', () => {
    const [match] = matchCareers([career('a-1', 'IAS')], [], PROFILE, { level: 'basic' }).matches;
    // The career's strengths are the person's top three: S = mean(11, 10, 9) / 11.
    const strength = (11 + 10 + 9) / 33;
    expect(match?.fit.strength).toBeCloseTo(strength, 9);
    expect(match?.fit.total).toBeCloseTo((0.5 * match!.fit.interest.fit + 0.25 * strength) / 0.75, 9);
    expect(match?.fit.values).toBeNull();
    expect(match?.fit.workStyle).toBeNull();
  });

  it('adds values (0.15) and the work-style hint (0.10) when present', () => {
    const styles: WorkStyle[] = [
      { key: 'focus', bigFive: { conscientiousness: 1, extraversion: -1 } },
      { key: 'outdoors', bigFive: {} },
    ];
    const profile: MatchProfile = {
      ...PROFILE,
      values: VALUES,
      bigFive: { conscientiousness: 80, extraversion: 40 },
    };
    const result = matchCareers(
      [career('a-1', 'IAS', { workStyles: ['focus', 'outdoors'], values: ['v1', 'v10'] })],
      styles,
      profile,
      {
        level: 'advanced',
      },
    );
    const match = result.matches[0]!;
    expect(match.fit.values).toBe(0.5); // ranks 0 and 9 of 10
    expect(match.fit.workStyle).toBe(0.7); // (0.8 + 0.6) / 2
    const { interest, strength } = match.fit;
    expect(match.fit.total).toBeCloseTo(0.5 * interest.fit + 0.25 * strength! + 0.15 * 0.5 + 0.1 * 0.7, 9);
    expect(result.used).toEqual({ values: true, workStyle: true });
  });

  it('ranks tied strengths by their mean rank, so a tie never favours the one listed first', () => {
    const tied = STRENGTHS.map((s) => ({ ...s, score: 50 }));
    const [match] = matchCareers(
      [career('a-1', 'IAS')],
      [],
      { ...PROFILE, strengths: tied },
      { level: 'basic' },
    ).matches;
    expect(match?.fit.strength).toBe(0.5);
  });
});

describe('matchCareers: the list', () => {
  it('sorts by fit, then interest fit, then a level matching the career stage, then key', () => {
    const careers = [
      career('b-2', 'IAS', { level: 'mid' }),
      career('b-1', 'IAS', { level: 'mid' }),
      career('c-1', 'IAS', { level: 'founder' }),
    ];
    const plain = matchCareers(careers, [], PROFILE, { level: 'advanced' });
    expect(plain.matches.map((m) => m.career)).toEqual(['b-1', 'b-2', 'c-1']);
    const founder = matchCareers(careers, [], { ...PROFILE, careerStage: 'founder' }, { level: 'advanced' });
    expect(founder.matches.map((m) => m.career)).toEqual(['c-1', 'b-1', 'b-2']);
  });

  it('applies the level filter the person chose', () => {
    const careers = [career('a-1', 'IAS', { level: 'entry' }), career('b-1', 'IAS', { level: 'senior' })];
    expect(
      matchCareers(careers, [], PROFILE, { level: 'basic', levelFilter: 'senior' }).matches.map((m) => m.career),
    ).toEqual(['b-1']);
  });

  it('lists five on basic with at most two from one cluster, filling from skipped careers when short', () => {
    const careers = [
      ...[1, 2, 3, 4].map((n) => career(`x-${n}`, 'IAS')),
      ...[1, 2].map((n) => career(`y-${n}`, 'AIS')),
      career('z-1', 'SAI'),
    ];
    const result = matchCareers(careers, [], PROFILE, { level: 'basic' });
    expect(result.matches).toHaveLength(5);
    // x-1 and x-2 fill the cluster; y-1, y-2 and z-1 come next; x-3 and x-4 wait, and aren't needed.
    expect(result.matches.map((m) => m.career)).toEqual(['x-1', 'x-2', 'y-1', 'y-2', 'z-1']);
    const short = matchCareers(careers.slice(0, 4), [], PROFILE, { level: 'basic' });
    expect(short.matches.map((m) => m.career)).toEqual(['x-1', 'x-2', 'x-3', 'x-4']);
  });

  it('holds one first letter to 60% of the list', () => {
    const careers = [...[1, 2, 3, 4].map((n) => career(`i${n}-1`, 'IAS')), career('a-1', 'ASI'), career('s-1', 'SAI')];
    const result = matchCareers(careers, [], PROFILE, { level: 'basic' });
    // Three of five may start with I: i4 waits for the others.
    expect(result.matches.map((m) => m.career)).toEqual(['i1-1', 'i2-1', 'i3-1', 'a-1', 's-1']);
  });

  it('lists 10 to 20 on advanced: every fit of 0.60 or more, at least 10', () => {
    const careers = Array.from({ length: 30 }, (_, i) =>
      career(`k${i}-1`, ['IAS', 'AIS', 'SAI', 'ISA', 'ASI'][i % 5]!),
    );
    const many = matchCareers(careers, [], PROFILE, { level: 'advanced' });
    expect(many.matches).toHaveLength(20);
    const weak = careers.map((c) => ({ ...c, strengths: ['s10', 's11', 's12'] }));
    const few = matchCareers(weak, [], PROFILE, { level: 'advanced' });
    expect(few.matches.length).toBeGreaterThanOrEqual(10);
    expect(few.matches.some((m) => m.band === 'worth-exploring')).toBe(true);
  });

  it('shows at least three first letters for a broad profile', () => {
    const broad = { R: 50, I: 60, A: 55, S: 52, E: 50, C: 48 };
    const careers = [
      ...[1, 2, 3, 4, 5].map((n) => career(`i${n}-1`, 'IAS')),
      career('a-1', 'ASI'),
      career('r-1', 'RIC'),
      career('s-1', 'SAI'),
    ];
    const result = matchCareers(careers, [], { ...PROFILE, interests: broad }, { level: 'basic' });
    expect(result.broad).toBe(true);
    expect(new Set(result.matches.map((m) => m.career.charAt(0))).size).toBeGreaterThanOrEqual(3);
  });

  it('says when the interests are flat', () => {
    const flat = { R: 50, I: 50, A: 50, S: 50, E: 50, C: 50 };
    const result = matchCareers([career('a-1', 'RIA')], [], { ...PROFILE, interests: flat }, { level: 'basic' });
    expect(result).toMatchObject({ flatInterests: true, broad: true, code: 'RIA' });
    expect(result.matches[0]?.fit.interest.r).toBeNull();
  });
});

describe('matchCareers: why it matched', () => {
  const profile: MatchProfile = { ...PROFILE, values: VALUES };

  it('names the shared letters, the top strengths, the top values and the stretch', () => {
    const [match] = matchCareers(
      [career('a-1', 'ISA', { strengths: ['s01', 's03', 's12'], values: ['v1', 'v5'] })],
      [],
      profile,
      { level: 'basic' },
    ).matches;
    expect(match?.reasons).toEqual({
      interest: { kind: 'shared', letters: ['I', 'A', 'S'], leadMatches: true },
      strengths: { kind: 'top-five', strengths: ['s01', 's03'] },
      values: ['v1'],
      stretch: ['s12'],
    });
  });

  const order = STRENGTHS.map((s) => s.key);

  it('falls back to the strengths in the top eight', () => {
    expect(
      matchReasons(career('a-1', 'IAS', { strengths: ['s06', 's07', 's09'] }), 'IAS', order, []).strengths,
    ).toEqual({
      kind: 'stronger',
      strengths: ['s06', 's07'],
    });
  });

  it('lists one shared letter that is not the lead, and a neighbour when no letter is shared', () => {
    expect(matchReasons(career('a-1', 'ESR'), 'IAS', order, []).interest).toEqual({
      kind: 'shared',
      letters: ['S'],
      leadMatches: false,
    });
    // A's neighbours are I and S; E's are S and C: the first person letter with a neighbour wins.
    expect(matchReasons(career('a-1', 'SRI'), 'AEC', order, []).interest).toEqual({
      kind: 'neighbour',
      careerLetter: 'S',
      personLetter: 'A',
    });
    expect(matchReasons(career('a-1', 'RRR'), 'AAA', order, []).interest).toBeNull();
  });

  it('omits the strengths clause when none is in the top eight, and has no values clause without values', () => {
    const [match] = matchCareers([career('a-1', 'IAS', { strengths: ['s09', 's10'] })], [], PROFILE, {
      level: 'basic',
    }).matches;
    expect(match?.reasons).toMatchObject({ strengths: null, values: [], stretch: ['s09', 's10'] });
  });
});

describe('matchCareers: thin data', () => {
  it('drops a part it can’t compute: one strength, unknown work-style tags, a domain not given', () => {
    const styles: WorkStyle[] = [{ key: 'team', bigFive: { agreeableness: 1 } }];
    const [match] = matchCareers(
      [career('a-1', 'IAS', { workStyles: ['team', 'unknown'] })],
      styles,
      { interests: INTERESTS, strengths: [{ key: 's01', score: 80 }], bigFive: { extraversion: 50 } },
      { level: 'basic' },
    ).matches;
    expect(match?.fit).toMatchObject({ strength: null, workStyle: null });
    expect(match?.fit.total).toBe(match?.fit.interest.fit);
  });

  it('lists every career that passes when fewer pass than the list holds', () => {
    const broad = { R: 50, I: 60, A: 55, S: 52, E: 50, C: 48 };
    const careers = [career('i1-1', 'IAS'), career('a1-1', 'ASI'), career('r1-1', 'RIA'), career('s1-1', 'SAI')];
    const result = matchCareers(careers, [], { ...PROFILE, interests: broad }, { level: 'basic' });
    expect(result.matches).toHaveLength(4);
  });
});
