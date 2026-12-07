import { describe, expect, it } from 'vitest';
import type { Answers, PlainItem } from './likert';
import {
  type CardSort,
  type LifestyleCard,
  type MeaningKey,
  type ValuesKey,
  type ValuesResult,
  lifestyleProfile,
  meaningBand,
  scoreMeaning,
  scoreValues,
  unlivedLife,
} from './values';

// A synthetic circle of ten values in four groups and one bridge (c); four items a value, the first basic.
const VALUES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
const GROUP: Record<string, string | null> = {
  a: 'g1',
  b: 'g1',
  c: null,
  d: 'g2',
  e: 'g2',
  f: 'g3',
  g: 'g3',
  h: 'g3',
  i: 'g4',
  j: 'g4',
};
const ITEMS: PlainItem[] = VALUES.flatMap((value) =>
  [1, 2, 3, 4].map((n) => ({ key: `${value}${n}`, dimension: value, basic: n === 1 })),
);
const KEY: ValuesKey = {
  scale: { min: 1, max: 6 },
  values: VALUES.map((key) => ({ key, group: GROUP[key] ?? null })),
  groups: ['g1', 'g2', 'g3', 'g4'],
  axes: [
    { key: 'x', positive: 'g1', negative: 'g3' },
    { key: 'y', positive: 'g4', negative: 'g2' },
  ],
  tensionPairs: [
    { a: 'a', b: 'd', strength: 'moderate' },
    { a: 'b', b: 'f', strength: 'strong' },
    { a: 'f', b: 'i', strength: 'strong' },
    { a: 'a', b: 'g', strength: 'strong' },
    { a: 'e', b: 'j', strength: 'moderate' },
  ],
  items: ITEMS,
};

/** Four whole answers whose mean is `x`, a multiple of 0.25. */
function spread(x: number): number[] {
  const base = Math.floor(x);
  const up = Math.round((x - base) * 4);
  return [0, 1, 2, 3].map((i) => (i < up ? base + 1 : base));
}

/** Answers giving each value the raw mean listed (4 if not listed); basic answers only the first item. */
function answers(raws: Record<string, number> = {}, level: 'basic' | 'advanced' = 'advanced'): Record<string, number> {
  const out: Record<string, number> = {};
  for (const value of VALUES) {
    spread(raws[value] ?? 4).forEach((answer, i) => {
      if (level === 'advanced' || i === 0) out[`${value}${i + 1}`] = answer;
    });
  }
  return out;
}

// Personal mean 3.075. Centred: a 2.425, b 1.675, f 1.175, d .675, i .175, j −.325, e −.825, h −1.325, c −1.575, g −2.075.
const PROFILE = { a: 5.5, b: 4.75, c: 1.5, d: 3.75, e: 2.25, f: 4.25, g: 1, h: 1.75, i: 3.25, j: 2.75 };

/** The scored result, failing the test when it is incomplete. */
function scored(given: Answers, cards?: CardSort, allowed: 'basic' | 'advanced' = 'advanced'): ValuesResult {
  const result = scoreValues(KEY, given, cards, allowed);
  if (result.status !== 'scored') throw new Error('expected a scored result');
  return result;
}

describe('scoreValues: centred scores', () => {
  it('centres every value on the personal mean and shows 50 as the person’s own average', () => {
    const result = scored(answers(PROFILE));
    expect(result.level).toBe('advanced');
    expect(result.personalMean).toBe(3.075);
    expect(result.values.find((v) => v.key === 'a')).toMatchObject({ raw: 5.5, centred: 2.425, display: 98.5 });
    expect(result.values.find((v) => v.key === 'g')).toMatchObject({ raw: 1, centred: -2.075, display: 8.5 });
    expect(result.ranking).toEqual(['a', 'b', 'f', 'd', 'i', 'j', 'e', 'c', 'h', 'g']);
    expect(result.basedOn[0]).toEqual({ source: 'personal-mean', key: 'all', value: 3.075 });
  });

  it('holds the display score within 0–100', () => {
    const result = scored(answers({ a: 6, b: 1, c: 1, d: 1, e: 1, f: 1, g: 1, h: 1, i: 1, j: 1 }));
    expect(result.values.find((v) => v.key === 'a')?.display).toBe(100);
  });

  it('reads all-neutral answers as 0 centred and 50 on display, with every value sharing one joint place', () => {
    const result = scored(answers());
    expect(result.values.every((v) => v.centred === 0 && v.display === 50)).toBe(true);
    expect(result.ranking).toEqual(VALUES); // circle order breaks the tie
    expect(result.values[0]?.jointWith).toHaveLength(9);
    expect(result.flags).toEqual(['flat-profile', 'straight-lining']);
  });

  it('chains values within 0.25 into a joint place, ordered by pile mean, then circle order', () => {
    const result = scored(answers(PROFILE));
    expect(result.values.find((v) => v.key === 'c')).toMatchObject({ place: 8, jointWith: ['h'] });
    expect(result.values.find((v) => v.key === 'h')).toMatchObject({ place: 9, jointWith: ['c'] });
    expect(result.values.find((v) => v.key === 'a')?.jointWith).toEqual([]);
    const cards: CardSort = {
      deck: [
        { key: 'c-1', value: 'c' },
        { key: 'h-1', value: 'h' },
      ],
      piles: { 'c-1': 'less', 'h-1': 'very' },
      ranked: [],
    };
    expect(scored(answers(PROFILE), cards).ranking.slice(7)).toEqual(['h', 'c', 'g']);
  });

  it('scores the groups without the bridge value, and each axis as one group minus the other', () => {
    const result = scored(answers(PROFILE));
    expect(result.groups).toEqual([
      { key: 'g1', score: 2.05 },
      { key: 'g2', score: -0.075 },
      { key: 'g3', score: -0.741666667 },
      { key: 'g4', score: -0.075 },
    ]);
    expect(result.axes).toEqual([
      { key: 'x', score: 2.791666667 },
      { key: 'y', score: 0 },
    ]);
  });
});

describe('scoreValues: completeness and level', () => {
  it('leaves a value with fewer than three of its four items out of the ranking (advanced)', () => {
    const given: Record<string, number | undefined> = answers(PROFILE);
    delete given.a2;
    delete given.a3;
    const result = scored(given);
    expect(result.values.find((v) => v.key === 'a')).toMatchObject({ raw: null, centred: null, place: null });
    expect(result.ranking).not.toContain('a');
    // The personal mean is now over 38 answers (112 / 38), and g1 is b's centred score alone.
    expect(result.personalMean).toBe(2.947368421);
    expect(result.groups[0]).toEqual({ key: 'g1', score: 1.802631579 });
  });

  it('scores basic answers on the basic items and needs all of them', () => {
    const basic = answers({ a: 6, b: 5 }, 'basic');
    const result = scored(basic);
    expect(result).toMatchObject({ level: 'basic', answered: 10, total: 10 });
    expect(result.ranking.slice(0, 2)).toEqual(['a', 'b']);
    const missing: Record<string, number | undefined> = { ...basic };
    delete missing.j1;
    expect(scoreValues(KEY, missing)).toEqual({ status: 'incomplete', level: 'basic', answered: 9, total: 10 });
  });

  it('is incomplete with nothing answered', () => {
    expect(scoreValues(KEY, {})).toMatchObject({ status: 'incomplete', answered: 0 });
  });

  it('scores at basic when only basic is allowed', () => {
    expect(scored(answers(PROFILE), undefined, 'basic')).toMatchObject({ level: 'basic', total: 10 });
  });
});

describe('scoreValues: quality flags', () => {
  it('flags a narrow range as flat, and a personal mean at 5.3 or more as all high', () => {
    const high = scored(answers({ a: 6, b: 6, c: 6, d: 6, e: 6, f: 5.5, g: 5.5, h: 5.5, i: 5.5, j: 5.5 }));
    expect(high.personalMean).toBe(5.75);
    expect(high.flags).toEqual(['flat-profile', 'all-high-or-low', 'straight-lining']); // 30 answers of 6
  });

  it('flags a personal mean at 1.7 or less as all low', () => {
    const low = scored(answers({ a: 1, b: 1, c: 1, d: 1, e: 1, f: 1, g: 1, h: 1, i: 3, j: 3 }));
    expect(low.flags).toContain('all-high-or-low');
    expect(low.flags).not.toContain('flat-profile');
  });

  it('flags 30 of 40 identical answers as straight-lining, only on advanced', () => {
    const lined = scored(answers({ a: 6, b: 1, c: 2.5 })); // 28 answers of 4, …
    expect(lined.flags).not.toContain('straight-lining');
    const more = scored(answers({ a: 6, b: 1 })); // 32 answers of 4
    expect(more.flags).toContain('straight-lining');
    expect(scored(answers({}, 'basic')).flags).toEqual(['flat-profile']);
  });

  it('raises no flag on a varied profile', () => {
    expect(scored(answers(PROFILE)).flags).toEqual([]);
  });
});

describe('scoreValues: tensions and settled trade-offs', () => {
  it('finds at most two tensions among the top five above the personal mean, strong first, then by sum', () => {
    const result = scored(answers(PROFILE));
    expect(result.tensions).toEqual([
      { a: 'b', b: 'f', strength: 'strong', centredA: 1.675, centredB: 1.175, source: 'questionnaire' },
      { a: 'f', b: 'i', strength: 'strong', centredA: 1.175, centredB: 0.175, source: 'questionnaire' },
    ]);
    expect(result.settled).toEqual([{ top: 'a', bottom: 'g' }]);
  });

  it('needs both centred scores above 0', () => {
    // i in the top five but below the personal mean: no tension for f–i.
    const result = scored(answers({ ...PROFILE, i: 3, j: 2.75, e: 2.25, c: 1.5 }));
    expect(result.ranking.slice(0, 5)).toContain('i');
    expect(result.values.find((v) => v.key === 'i')!.centred!).toBeLessThan(0.1);
  });

  it('finds a tension from the ranked cards too (advanced), marking which source found it', () => {
    const cards: CardSort = {
      deck: VALUES.map((value) => ({ key: `${value}-1`, value })),
      piles: {},
      ranked: ['a-1', 'g-1', 'b-1', 'f-1'],
    };
    const result = scoreValues(
      { ...KEY, tensionPairs: [KEY.tensionPairs[3]!, KEY.tensionPairs[1]!] },
      answers(PROFILE),
      cards,
    );
    expect(result.status === 'scored' && result.tensions.map((t) => [t.a, t.b, t.source])).toEqual([
      ['b', 'f', 'both'],
      ['a', 'g', 'cards'],
    ]);
  });
});

describe('scoreValues: the value cards', () => {
  const deck = VALUES.flatMap((value) => [
    { key: `${value}-c1`, value, basic: true },
    { key: `${value}-c2`, value },
  ]);

  it('ranks five cards on advanced, counts convergence and check-ins, and fills the top values from the ranking', () => {
    const cards: CardSort = {
      deck,
      piles: { 'a-c1': 'very', 'a-c2': 'important', 'g-c1': 'very', 'g-c2': 'less' },
      ranked: ['g-c1', 'a-c1', 'a-c2', 'unknown', 'b-c1', 'f-c2', 'd-c1'],
    };
    const result = scored(answers(PROFILE), cards);
    expect(result.cards).toEqual({
      ranked: [
        { card: 'g-c1', value: 'g', likertPlace: 10, converges: false, checkIn: true },
        { card: 'a-c1', value: 'a', likertPlace: 1, converges: true, checkIn: false },
        { card: 'a-c2', value: 'a', likertPlace: 1, converges: true, checkIn: false },
        { card: 'b-c1', value: 'b', likertPlace: 2, converges: true, checkIn: false },
        { card: 'f-c2', value: 'f', likertPlace: 3, converges: true, checkIn: false },
      ],
      convergence: 4,
    });
    expect(result.topValues).toEqual(['g', 'a', 'b', 'f', 'd']);
    expect(result.bottomValues).toEqual(['g', 'h', 'c']);
    expect(result.values.find((v) => v.key === 'a')?.pileMean).toBe(2.5);
    expect(result.values.find((v) => v.key === 'g')?.pileMean).toBe(2);
    expect(result.values.find((v) => v.key === 'b')?.pileMean).toBeNull();
  });

  it('uses the basic deck and three cards on basic, and fills from the ranking', () => {
    const cards: CardSort = {
      deck,
      piles: { 'a-c1': 'very', 'a-c2': 'less' },
      ranked: ['a-c2', 'a-c1', 'b-c1', 'c-c1'],
    };
    const result = scored(answers({ a: 6, b: 5, c: 1 }, 'basic'), cards);
    expect(result.cards?.ranked.map((card) => card.card)).toEqual(['a-c1', 'b-c1', 'c-c1']);
    expect(result.cards?.convergence).toBe(2);
    expect(result.topValues).toEqual(['a', 'b', 'c']);
    expect(result.values.find((v) => v.key === 'a')?.pileMean).toBe(3);
    const short = scored(answers({ a: 6, b: 5, c: 1 }, 'basic'), { deck, piles: {}, ranked: ['c-c1'] });
    expect(short.topValues).toEqual(['c', 'a', 'b']);
  });

  it('lists the top values from the questionnaire alone without cards', () => {
    expect(scored(answers(PROFILE)).topValues).toEqual(['a', 'b', 'f', 'd', 'i']);
    expect(scored(answers(PROFILE)).cards).toBeNull();
  });
});

describe('lifestyleProfile', () => {
  const cards: LifestyleCard[] = [
    { key: 'l1', left: { valueHint: 'a' }, right: { valueHint: 'g' } },
    { key: 'l2', left: {}, right: { valueHint: 'b' } },
    { key: 'l3' },
    { key: 'l4', left: { valueHint: 'h' } },
  ];

  it('lists starred cards first, then clear preferences strongest first, and the flexible ones apart', () => {
    const result = lifestyleProfile(
      cards,
      { l1: -3, l2: 2, l3: 0, l4: -1 },
      ['l4', 'l2'],
      ['a', 'b', 'f'],
      ['g', 'h', 'c'],
    );
    expect(result.profile.map((p) => [p.card, p.strength, p.end, p.starred])).toEqual([
      ['l4', 'lean', 'left', true],
      ['l2', 'clear', 'right', true],
      ['l1', 'clear', 'left', false],
    ]);
    expect(result.flexible).toEqual(['l3']);
    expect(result).toMatchObject({ set: 4, partial: false });
  });

  it('notes a clear end hinting at a top value as a match, and at a bottom value as a check-in', () => {
    const result = lifestyleProfile(cards, { l1: -2, l2: 3, l4: -2 }, [], ['a', 'b', 'f'], ['g', 'h', 'c']);
    expect(result.profile.map((p) => [p.card, p.match, p.checkIn])).toEqual([
      ['l2', 'b', null],
      ['l1', 'a', null],
      ['l4', null, 'h'],
    ]);
    // A lean never counts.
    expect(lifestyleProfile(cards, { l1: -1 }, ['l1'], ['a'], []).profile[0]).toMatchObject({ match: null });
  });

  it('skips untouched or invalid positions, keeps five stars at most, and is partial under three quarters set', () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ key: `m${i}` }));
    const positions = { m0: 3, m1: 3, m2: 3, m3: 3, m4: 3, m5: 3, m6: 4, m7: 1.5 };
    const result = lifestyleProfile(many, positions, ['m0', 'm1', 'm2', 'm3', 'm4', 'm5'], [], []);
    expect(result.set).toBe(6);
    expect(result.partial).toBe(false); // 6 of 8 = three quarters
    expect(result.profile.filter((p) => p.starred)).toHaveLength(5);
    expect(lifestyleProfile(many, { m0: 1 }, [], [], []).partial).toBe(true);
  });
});

describe('scoreMeaning', () => {
  const key: MeaningKey = {
    scale: { min: 1, max: 6 },
    presence: 'mp',
    search: 'ms',
    callingPresence: 'cp',
    callingSearch: 'cs',
    items: [
      ...[1, 2, 3, 4].flatMap((n) => [
        { key: `mp${n}`, dimension: 'mp' },
        { key: `ms${n}`, dimension: 'ms' },
      ]),
      ...[1, 2].flatMap((n) => [
        { key: `cp${n}`, dimension: 'cp' },
        { key: `cs${n}`, dimension: 'cs' },
      ]),
    ],
  };
  const fill = (mp: number, ms: number, cp: number, cs: number) => ({
    mp1: mp,
    mp2: mp,
    mp3: mp,
    mp4: mp,
    ms1: ms,
    ms2: ms,
    ms3: ms,
    ms4: ms,
    cp1: cp,
    cp2: cp,
    cs1: cs,
    cs2: cs,
  });

  it('bands absolute means at 4.5 and 3.0', () => {
    expect([2.99, 3, 4.49, 4.5].map(meaningBand)).toEqual(['low', 'middle', 'middle', 'high']);
  });

  it.each([
    [5, 2, 'anchored'],
    [5, 5, 'anchored-and-growing'],
    [2, 5, 'exploring'],
    [2, 2, 'present-focused'],
    [4, 5, 'in-between'],
    [5, 4, 'in-between'],
  ] as const)('reads presence %d and search %d as %s', (mp, ms, reading) => {
    expect(scoreMeaning(key, fill(mp, ms, 3, 3)).reading).toBe(reading);
  });

  it('notes when work and life carry meaning differently', () => {
    expect(scoreMeaning(key, fill(2, 3, 5, 3)).workAndLifeDiffer).toBe(true);
    expect(scoreMeaning(key, fill(5, 3, 2, 3)).workAndLifeDiffer).toBe(true);
    expect(scoreMeaning(key, fill(5, 3, 5, 3)).workAndLifeDiffer).toBe(false);
  });

  it('needs three of four meaning items and both calling items', () => {
    const given: Record<string, number | undefined> = fill(5, 5, 5, 5);
    delete given.mp1;
    delete given.cp1;
    let result = scoreMeaning(key, given);
    expect(result.presence.score).toBe(5);
    expect(result.callingPresence).toEqual({ key: 'cp', score: null, band: null });
    delete given.mp2;
    result = scoreMeaning(key, given);
    expect(result.presence.score).toBeNull();
    expect(result.reading).toBeNull();
  });
});

describe('unlivedLife', () => {
  const domains = ['work', 'craft', 'voice', 'play', 'service'];

  it('invites up to three domains with a gap of 3 and love of 6, by gap, then love, then domain order', () => {
    const result = unlivedLife(
      domains,
      {
        work: { now: 2, love: 6 },
        craft: { now: 3, love: 8 },
        voice: { now: 4, love: 9 },
        play: { now: 2, love: 5 },
        service: { now: 1, love: 7 },
      },
      ['x', 'y'],
      { voice: ['x', 'z'], craft: ['y'] },
    );
    expect(result.invitations).toEqual([
      { domain: 'service', now: 1, love: 7, gap: 6, values: [] },
      { domain: 'voice', now: 4, love: 9, gap: 5, values: ['x'] },
      { domain: 'craft', now: 3, love: 8, gap: 5, values: ['y'] },
    ]);
    expect(result.close).toBe(false);
  });

  it('names up to two bright spots and the domains with room to make, and says when life is close to the loved one', () => {
    const result = unlivedLife(domains, {
      work: { now: 9, love: 5 },
      craft: { now: 7, love: 8 },
      voice: { now: 8, love: 8 },
      play: { now: 10, love: 10 },
      service: { now: 5, love: 7 },
    });
    expect(result.invitations).toEqual([]);
    expect(result.brightSpots.map((s) => s.domain)).toEqual(['play', 'voice']);
    expect(result.roomToMake.map((s) => [s.domain, s.gap])).toEqual([['work', -4]]);
    expect(result.close).toBe(true);
  });

  it('counts a domain only with both ratings, whole numbers from 0 to 10', () => {
    const result = unlivedLife(domains, {
      work: { now: 0, love: 10 },
      craft: { now: 2 },
      voice: { now: 1, love: 11 },
      play: { now: null, love: 9 },
      service: { now: 1.5, love: 9 },
    });
    expect(result.invitations.map((d) => d.domain)).toEqual(['work']);
  });
});

describe('scoreValues: thin answers', () => {
  it('leaves an axis without a score when one of its groups has none, and no bottom three under four values', () => {
    const only = { a1: 6, a2: 6, a3: 6, a4: 6, f1: 2, f2: 2, f3: 2, f4: 2, i1: 4, i2: 4, i3: 4, i4: 4 };
    const result = scored(only);
    expect(result.ranking).toEqual(['a', 'i', 'f']);
    expect(result.groups.find((g) => g.key === 'g2')).toEqual({ key: 'g2', score: null });
    expect(result.axes).toEqual([
      { key: 'x', score: 4 },
      { key: 'y', score: null },
    ]);
    expect(result.bottomValues).toEqual([]);
    expect(result.settled).toEqual([]);
  });

  it('gives a ranked card of an unscored value no place, and a tension on cards a null score', () => {
    const only = { a1: 6, a2: 6, a3: 6, a4: 6, f1: 2, f2: 2, f3: 2, f4: 2 };
    const cards: CardSort = {
      deck: [
        { key: 'b-1', value: 'b' },
        { key: 'f-1', value: 'f' },
      ],
      piles: {},
      ranked: ['b-1', 'f-1'],
    };
    const result = scored(only, cards);
    expect(result.cards?.ranked[0]).toMatchObject({ card: 'b-1', likertPlace: null, converges: false });
    expect(result.tensions).toEqual([
      { a: 'b', b: 'f', strength: 'strong', centredA: null, centredB: -2, source: 'cards' },
    ]);
  });
});
