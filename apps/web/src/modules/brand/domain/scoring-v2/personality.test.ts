import { describe, expect, it } from 'vitest';
import type { Answers, PlainItem } from './likert';
import { type FunctionCode, type PersonalityKey, bandOf, functionStack, scorePersonality } from './personality';

/** Removes every answer to the items of `dimension` (keys `dimension-n`) from `given`, in place. */
function dropDimension(given: Record<string, unknown>, dimension: string): void {
  for (const itemKey of Object.keys(given))
    if (itemKey.startsWith(`${dimension}-`)) Reflect.deleteProperty(given, itemKey);
}

// A synthetic instrument: five domains of three facets, four items a facet (the first basic, the last reverse-keyed).
const DOMAINS = ['ex', 'ag', 'co', 'es', 'op'];
const FACETS = DOMAINS.flatMap((domain) => [1, 2, 3].map((n) => ({ key: `${domain}${n}`, domain })));
const ITEMS: PlainItem[] = FACETS.flatMap((facet) =>
  [1, 2, 3, 4].map((n) => ({ key: `${facet.key}-${n}`, dimension: facet.key, basic: n === 1, reverse: n === 4 })),
);
const ANCHORS: Record<FunctionCode, { facet: string; reverse?: boolean }[]> = {
  Se: [{ facet: 'ex3' }],
  Si: [{ facet: 'co2' }, { facet: 'op3', reverse: true }],
  Ne: [{ facet: 'op3' }],
  Ni: [{ facet: 'op1' }, { facet: 'co3' }],
  Te: [{ facet: 'ex2' }],
  Ti: [{ facet: 'op2' }],
  Fe: [{ facet: 'ag3' }],
  Fi: [{ facet: 'ag1' }],
};
const KEY: PersonalityKey = {
  scale: { min: 1, max: 5 },
  domains: DOMAINS,
  facets: FACETS,
  items: ITEMS,
  stability: 'es',
  lens: {
    sources: {
      EI: { domain: 'ex' },
      NS: {
        facets: [
          { facet: 'op1', weight: 2 },
          { facet: 'op2', weight: 2 },
          { facet: 'op3', weight: 1 },
        ],
      },
      FT: {
        facets: [
          { facet: 'ag1', weight: 2 },
          { facet: 'ag2', weight: 1 },
          { facet: 'ag3', weight: 1 },
        ],
      },
      JP: {
        facets: [
          { facet: 'co1', weight: 2 },
          { facet: 'co2', weight: 2 },
          { facet: 'co3', weight: 1 },
        ],
      },
      AT: { domain: 'es' },
    },
    anchors: ANCHORS,
  },
  aspects: [
    { key: 'ex-a', domain: 'ex', facets: ['ex1', 'ex2'] },
    { key: 'op-a', domain: 'op', facets: ['op1', 'op3'] },
  ],
};

/**
 * Answers giving each facet the counted values listed (four items: a number sets all four to that counted value);
 * every facet not named counts 3. The reverse item is answered as `6 − counted`.
 */
function answers(
  facets: Record<string, number | readonly number[]> = {},
  level: 'advanced' | 'basic' = 'advanced',
): Answers {
  const out: Record<string, number> = {};
  for (const facet of FACETS) {
    const given = facets[facet.key] ?? 3;
    const values = typeof given === 'number' ? spread(given) : given;
    values.forEach((value, i) => {
      const n = i + 1;
      if (level === 'basic' && n !== 1) return;
      out[`${facet.key}-${n}`] = n === 4 ? 6 - value : value;
    });
  }
  return out;
}

/** Four whole answers whose mean is `x`, a multiple of 0.25 (3.25 → 4, 3, 3, 3). */
function spread(x: number): number[] {
  const base = Math.floor(x);
  const up = Math.round((x - base) * 4);
  return [0, 1, 2, 3].map((i) => (i < up ? base + 1 : base));
}

/** Every facet of `domain` at `value`. */
function domainAt(domain: string, value: number): Record<string, number> {
  return { [`${domain}1`]: value, [`${domain}2`]: value, [`${domain}3`]: value };
}

describe('scorePersonality: facets and domains', () => {
  it('scores all-neutral answers as the midpoint everywhere, 50 on 0–100, middle band', () => {
    const result = scorePersonality(KEY, answers());
    expect(result.level).toBe('advanced');
    expect(result.answered).toBe(60);
    expect(result.total).toBe(60);
    expect(result.facets.every((f) => f.score === 3 && f.percent === 50 && f.band === 'middle')).toBe(true);
    expect(result.domains.every((d) => d.score === 3 && d.facetsScored === 3)).toBe(true);
  });

  it('counts a reverse-keyed answer as min + max − v', () => {
    const given = { ...answers(), 'ex1-4': 1 }; // counts 5
    const ex1 = scorePersonality(KEY, given).facets.find((f) => f.key === 'ex1');
    expect(ex1?.score).toBe(3.5); // (3 + 3 + 3 + 5) / 4
  });

  it('needs three of four items for a facet and all but one facet for a domain', () => {
    const given: Record<string, number | null | undefined> = { ...answers({ ex1: 5 }) };
    delete given['ex1-2'];
    let result = scorePersonality(KEY, given);
    expect(result.facets.find((f) => f.key === 'ex1')).toMatchObject({ score: 5, answered: 3, total: 4 });
    delete given['ex1-3'];
    result = scorePersonality(KEY, given);
    expect(result.facets.find((f) => f.key === 'ex1')).toMatchObject({ score: null, band: null, percent: null });
    expect(result.domains.find((d) => d.key === 'ex')).toMatchObject({ score: 3, facetsScored: 2 });
    dropDimension(given, 'ex2');
    result = scorePersonality(KEY, given);
    expect(result.domains.find((d) => d.key === 'ex')).toMatchObject({ score: null, band: null, facetsScored: 1 });
    // The E/I letter rests on that domain: without it there is no lens.
    expect(result.lens).toBeNull();
  });

  it('treats a value off the scale, a fraction, text or null as unanswered', () => {
    const given = { ...answers(), 'ex1-1': 7, 'ex1-2': 2.5, 'ex1-3': null } as Answers;
    const loose = { ...given, 'ex1-4': '3' as unknown as number };
    expect(scorePersonality(KEY, loose).facets.find((f) => f.key === 'ex1')?.score).toBeNull();
  });

  it('bands raw scores at 2.625 and 3.375', () => {
    expect([2.5, 2.625, 3, 3.375, 3.5].map(bandOf)).toEqual(['lower', 'middle', 'middle', 'middle', 'higher']);
  });

  it('scores the aspects on advanced only, and only with every facet they average', () => {
    const result = scorePersonality(KEY, answers({ ex1: 4, ex2: 5 }));
    expect(result.aspects).toEqual([
      { key: 'ex-a', domain: 'ex', score: 4.5, band: 'higher' },
      { key: 'op-a', domain: 'op', score: 3, band: 'middle' },
    ]);
    const missing: Record<string, number | null | undefined> = { ...answers() };
    dropDimension(missing, 'op3');
    expect(scorePersonality(KEY, missing).aspects[1]).toMatchObject({ score: null, band: null });
    expect(scorePersonality(KEY, answers({}, 'basic')).aspects).toEqual([]);
  });
});

describe('scorePersonality: basic and advanced', () => {
  it('scores basic-only answers on the basic items, one per facet, as basic', () => {
    const result = scorePersonality(KEY, answers({ ex1: 5, ex2: 4 }, 'basic'));
    expect(result.level).toBe('basic');
    expect(result.answered).toBe(15);
    expect(result.total).toBe(15);
    expect(result.facets.find((f) => f.key === 'ex1')).toMatchObject({ score: 5, answered: 1, total: 1 });
    expect(result.overused).toBeNull();
    expect(result.blindSpots).toBeNull();
    expect(result.lens?.band).toBe(0.35);
    expect(result.lens?.stack).toBeNull();
    expect(result.lens?.shadow).toBeNull();
    expect(result.lens?.grip).toBeNull();
  });

  it('scores at basic when the caller allows only basic, ignoring advanced answers', () => {
    const result = scorePersonality(KEY, answers({ ex1: [5, 1, 1, 1] }), { allowed: 'basic' });
    expect(result.level).toBe('basic');
    expect(result.facets.find((f) => f.key === 'ex1')?.score).toBe(5);
  });
});

describe('scorePersonality: the type lens letters', () => {
  it('reads all-neutral answers as balanced everywhere, leaning I, N, F, P for computation only', () => {
    const lens = scorePersonality(KEY, answers()).lens!;
    expect(lens.code).toBe('xxxx');
    expect(lens.suffix).toBeNull();
    expect(lens.leaningCode).toBe('INFP');
    expect(lens.balanced).toEqual(['EI', 'NS', 'FT', 'JP']);
    expect(lens.letters.EI).toMatchObject({ index: 3, distance: 0, atMidpoint: true, balanced: true, leanPercent: 50 });
    expect(lens.dominant.shown).toBe(false);
    expect(lens.stack).toEqual({ kind: 'none', balanced: ['EI', 'NS', 'FT', 'JP'] });
    expect(lens.shadow).toEqual({ shown: false, balanced: ['EI', 'NS', 'FT', 'JP'] });
    expect(lens.grip).toBeNull();
  });

  it('sets each confidence level by the distance from the midpoint (advanced band 0.25)', () => {
    const cases: [number, string][] = [
      [3.25, 'slight'], // d = 0.25 is outside the band (d < b is balanced)
      [3.5, 'slight'],
      [3.75, 'clear'],
      [4, 'strong'],
      [2, 'strong'],
    ];
    for (const [value, confidence] of cases) {
      const letter = scorePersonality(KEY, answers(domainAt('op', value))).lens!.letters.NS;
      expect(letter.confidence).toBe(confidence);
      expect(letter.lean).toBe(value > 3 ? 'N' : 'S');
      expect(letter.leanPercent).toBe(Math.round(50 + 25 * Math.abs(value - 3)));
    }
    const balanced = scorePersonality(KEY, answers({ op1: [3, 3, 3, 4] })).lens!.letters.NS; // index 3.1
    expect(balanced).toMatchObject({ balanced: true, confidence: 'balanced', lean: 'N', atMidpoint: false });
  });

  it('gives F/T a band 0.10 wider and never shows it as strong', () => {
    expect(scorePersonality(KEY, answers(domainAt('ag', 3.25))).lens!.letters.FT.confidence).toBe('balanced');
    expect(scorePersonality(KEY, answers(domainAt('ag', 3.5))).lens!.letters.FT.confidence).toBe('slight');
    expect(scorePersonality(KEY, answers(domainAt('ag', 5))).lens!.letters.FT.confidence).toBe('clear');
    expect(scorePersonality(KEY, answers(domainAt('ag', 1))).lens!.letters.FT).toMatchObject({
      lean: 'T',
      confidence: 'clear',
    });
  });

  it('never shows a letter as strong on basic, and uses the wider basic band', () => {
    const strong = scorePersonality(KEY, answers(domainAt('op', 5), 'basic')).lens!.letters.NS;
    expect(strong).toMatchObject({ distance: 2, confidence: 'clear' });
    // F/T on basic: the band is 0.35 + 0.10 = 0.45, so an index of 3.5 is only just a slight lean.
    const ft = scorePersonality(KEY, answers({ ag1: 4, ag2: 3, ag3: 3 }, 'basic')).lens!.letters.FT; // (8 + 3 + 3) / 4 = 3.5
    expect(ft.confidence).toBe('slight');
  });

  it('drops a level when a weight-2 facet sits 0.50 or more on the other side (advanced only)', () => {
    // N/S index (2·2.5 + 2·5 + 5) / 5 = 4: strong, but op1 = 2.5 disagrees, so clear.
    const lens = scorePersonality(KEY, answers({ op1: [3, 3, 2, 2], op2: 5, op3: 5 })).lens!;
    expect(lens.letters.NS).toMatchObject({ index: 4, confidence: 'clear', disagreeing: ['op1'] });
    // A weight-1 facet never counts.
    const light = scorePersonality(KEY, answers({ op1: 5, op2: 5, op3: 1 })).lens!; // (10 + 10 + 1) / 5 = 4.2
    expect(light.letters.NS).toMatchObject({ confidence: 'strong', disagreeing: [] });
    // Slight stays slight.
    const slight = scorePersonality(KEY, answers({ op1: [3, 3, 2, 2], op2: 4, op3: 4 })).lens!; // (5 + 8 + 4) / 5 = 3.4
    expect(slight.letters.NS).toMatchObject({ confidence: 'slight', disagreeing: ['op1'] });
  });

  it('cites the index and the scores behind each letter', () => {
    const lens = scorePersonality(KEY, answers(domainAt('ex', 4))).lens!;
    expect(lens.letters.EI.basedOn).toEqual([
      { source: 'index', key: 'EI', value: 4 },
      { source: 'domain', key: 'ex', value: 4 },
    ]);
    expect(lens.letters.NS.basedOn.map((e) => e.key)).toEqual(['NS', 'op1', 'op2', 'op3']);
  });

  it('writes the code with balanced letters as x and the suffix only when stability is not balanced', () => {
    const clear = { ...domainAt('ex', 2), ...domainAt('op', 4), ...domainAt('ag', 2), ...domainAt('co', 4) };
    const lens = scorePersonality(KEY, answers({ ...clear, ...domainAt('es', 4) })).lens!;
    expect(lens.code).toBe('INTJ');
    expect(lens.suffix).toBe('A');
    expect(scorePersonality(KEY, answers({ ...clear, ...domainAt('es', 2) })).lens!.suffix).toBe('T');
    const balancedFt = scorePersonality(KEY, answers({ ...clear, ...domainAt('ag', 3.25) })).lens!;
    expect(balancedFt.code).toBe('INxJ');
    expect(balancedFt.leaningCode).toBe('INFJ');
  });

  it('names the neighbouring code by flipping the least confident letter, ties going F/T first', () => {
    const lens = scorePersonality(
      KEY,
      answers({ ...domainAt('ex', 2), ...domainAt('op', 4), ...domainAt('ag', 2), ...domainAt('co', 4) }),
    ).lens!;
    expect(lens.neighbourCode).toBe('INFJ'); // every letter at distance 1: F/T goes first
    const close = scorePersonality(
      KEY,
      answers({ ...domainAt('ex', 2), ...domainAt('op', 3.5), ...domainAt('ag', 2), ...domainAt('co', 4) }),
    ).lens!;
    expect(close.neighbourCode).toBe('ISTJ');
  });
});

describe('functionStack', () => {
  // The type-dynamics convention for every code: dominant, auxiliary, tertiary, inferior, then the four shadows.
  const STACKS: Record<string, string> = {
    ISTJ: 'Si Te Fi Ne Se Ti Fe Ni',
    ISFJ: 'Si Fe Ti Ne Se Fi Te Ni',
    INFJ: 'Ni Fe Ti Se Ne Fi Te Si',
    INTJ: 'Ni Te Fi Se Ne Ti Fe Si',
    ISTP: 'Ti Se Ni Fe Te Si Ne Fi',
    ISFP: 'Fi Se Ni Te Fe Si Ne Ti',
    INFP: 'Fi Ne Si Te Fe Ni Se Ti',
    INTP: 'Ti Ne Si Fe Te Ni Se Fi',
    ESTP: 'Se Ti Fe Ni Si Te Fi Ne',
    ESFP: 'Se Fi Te Ni Si Fe Ti Ne',
    ENFP: 'Ne Fi Te Si Ni Fe Ti Se',
    ENTP: 'Ne Ti Fe Si Ni Te Fi Se',
    ESTJ: 'Te Si Ne Fi Ti Se Ni Fe',
    ESFJ: 'Fe Si Ne Ti Fi Se Ni Te',
    ENFJ: 'Fe Ni Se Ti Fi Ne Si Te',
    ENTJ: 'Te Ni Se Fi Ti Ne Si Fe',
  };

  it.each(Object.entries(STACKS))('stacks %s', (code, expected) => {
    const s = functionStack(code);
    expect(
      [s.dominant, s.auxiliary, s.tertiary, s.inferior, s.opposing, s.criticalElder, s.trickster, s.transformer].join(
        ' ',
      ),
    ).toBe(expected);
  });

  it('refuses anything but a four-letter code', () => {
    expect(() => functionStack('INxJ')).toThrow();
    expect(() => functionStack('intj')).toThrow();
  });
});

describe('scorePersonality: the dominant, the stack and the shadow', () => {
  const INTJ = { ...domainAt('ex', 2), ...domainAt('op', 4), ...domainAt('ag', 2), ...domainAt('co', 4) };

  it('shows the dominant, the full stack and the four shadow positions when no letter is balanced', () => {
    const lens = scorePersonality(KEY, answers(INTJ)).lens!;
    expect(lens.dominant).toEqual({ shown: true, function: 'Ni', anchor: 4 }); // op1 4, co3 4
    expect(lens.stack).toEqual({ kind: 'one', stack: functionStack('INTJ') });
    expect(lens.shadow).toEqual({
      shown: true,
      positions: [
        { position: 'opposing', function: 'Ne', anchor: 4, anchorPercentile: null, softened: true },
        { position: 'critical-elder', function: 'Ti', anchor: 4, anchorPercentile: null, softened: true },
        { position: 'trickster', function: 'Fe', anchor: 2, anchorPercentile: null, softened: false },
        { position: 'transformer', function: 'Si', anchor: 3, anchorPercentile: null, softened: false }, // co2 4, op3 reversed 2
      ],
    });
  });

  it('shows the dominant when only the auxiliary pair is balanced, with two close stacks', () => {
    const lens = scorePersonality(KEY, answers({ ...INTJ, ...domainAt('ag', 3) })).lens!;
    expect(lens.code).toBe('INxJ');
    expect(lens.dominant).toMatchObject({ shown: true, function: 'Ni' });
    expect(lens.stack).toEqual({
      kind: 'two-close',
      balanced: 'FT',
      stacks: [functionStack('INFJ'), functionStack('INTJ')],
    });
    expect(lens.shadow).toEqual({ shown: false, balanced: ['FT'] });
    expect(lens.grip?.inferior).toBe('Se');
  });

  it('gates the dominant when E/I is balanced: it sits between the two neighbouring dominants', () => {
    const lens = scorePersonality(KEY, answers({ ...INTJ, ...domainAt('ex', 3.25) })).lens!;
    expect(lens.code).toBe('ENTJ'); // 3.25 is just outside the band: a slight E
    const gated = scorePersonality(KEY, answers({ ...INTJ, ...domainAt('ex', 3) })).lens!;
    expect(gated.code).toBe('xNTJ');
    expect(gated.dominant).toEqual({ shown: false, between: ['Ni', 'Te'] });
    expect(gated.grip).toBeNull();
    expect(gated.shadow).toEqual({ shown: false, balanced: ['EI'] });
  });

  it('gates the dominant when its own pair is balanced, and gives no stack with two letters balanced', () => {
    const lens = scorePersonality(KEY, answers({ ...INTJ, ...domainAt('op', 3), ...domainAt('ag', 3) })).lens!;
    expect(lens.code).toBe('IxxJ');
    expect(lens.dominant).toEqual({ shown: false, between: ['Ni', 'Si'] });
    expect(lens.stack).toEqual({ kind: 'none', balanced: ['NS', 'FT'] });
  });

  it('flips the least confident balanced gating letter when several are balanced', () => {
    // E/I at 3 (d 0), J/P at 3.1 (d 0.1): E/I is the least confident, so the other dominant is ENTJ's.
    const lens = scorePersonality(
      KEY,
      answers({ ...INTJ, ...domainAt('ex', 3), ...domainAt('co', 3), co1: [3, 3, 3, 4] }),
    ).lens!;
    expect(lens.leaningCode).toBe('INTJ');
    expect(lens.dominant).toEqual({ shown: false, between: ['Ni', 'Te'] });
  });
});

describe('scorePersonality: in the grip', () => {
  const INTJ = { ...domainAt('ex', 2), ...domainAt('op', 4), ...domainAt('ag', 2), ...domainAt('co', 4) };

  it('shades the grip with the two lowest stability facets at or below the midpoint minus b, ties in facet order', () => {
    const grip = scorePersonality(KEY, answers({ ...INTJ, es1: 2.75, es2: 2.5, es3: 2.5 })).lens!.grip!;
    expect(grip.shading).toEqual([
      { facet: 'es2', score: 2.5, percentile: null },
      { facet: 'es3', score: 2.5, percentile: null },
    ]);
    expect(grip.calm).toBe(false);
    expect(grip.basedOn.map((e) => e.key)).toEqual(['es2', 'es3', 'Se']);
  });

  it('reads no low stability facet as calm, and a high inferior anchor as developed', () => {
    const grip = scorePersonality(KEY, answers({ ...INTJ, ex3: 4, ex1: 1, ex2: 1 })).lens!.grip!; // Se anchor ex3 = 4
    expect(grip).toMatchObject({ inferior: 'Se', shading: [], calm: true, developed: true });
    expect(scorePersonality(KEY, answers(INTJ)).lens!.grip).toMatchObject({ developed: false });
  });
});

describe('scorePersonality: strengths and blind spots', () => {
  it('lists up to three top strengths of 4 or more, ties going to the higher domain, then facet order', () => {
    const result = scorePersonality(KEY, answers({ ag1: 4, ex1: 4, ex2: 5, ex3: 1, op1: 4, op2: 4, op3: 4 }));
    expect(result.topStrengths).toEqual([
      { facet: 'ex2', score: 5 },
      { facet: 'op1', score: 4 }, // op's domain (4) is higher than ex's or ag's (3.33)
      { facet: 'op2', score: 4 },
    ]);
    expect(scorePersonality(KEY, answers()).topStrengths).toEqual([]);
  });

  it('flags up to three overused strengths at 4.40 or more (4.50 in practice), highest first, ties in facet order', () => {
    const result = scorePersonality(KEY, answers({ co1: 4.5, ag2: 4.5, ex3: 5, op1: 4.5, es1: 4.25 }));
    expect(result.overused?.facets).toEqual([
      { facet: 'ex3', score: 5, percentile: null },
      { facet: 'ag2', score: 4.5, percentile: null },
      { facet: 'co1', score: 4.5, percentile: null },
    ]);
    expect(scorePersonality(KEY, answers()).overused).toEqual({ facets: [], dominantAlsoHigh: false });
  });

  it('adds that the dominant grows first under strain when its anchor is at 4.40 or more too', () => {
    const intj = { ...domainAt('ex', 2), ...domainAt('op', 5), ...domainAt('ag', 2), ...domainAt('co', 5) };
    const result = scorePersonality(KEY, answers(intj));
    expect(result.lens?.dominant).toMatchObject({ function: 'Ni', anchor: 5 });
    expect(result.overused?.dominantAlsoHigh).toBe(true);
  });

  it('lists blind spots at 2.50 or less, lowest first, and the less practised functions when the stack is one', () => {
    const intj = { ...domainAt('ex', 2), ...domainAt('op', 4), ...domainAt('ag', 2), ...domainAt('co', 4) };
    const result = scorePersonality(KEY, answers({ ...intj, ex1: 1, es2: 2.5 }));
    expect(result.blindSpots).toEqual({
      facets: [
        { facet: 'ex1', score: 1 },
        { facet: 'ex2', score: 2 },
        { facet: 'ex3', score: 2 },
      ],
      lessPractised: ['Fi', 'Se'],
    });
    expect(scorePersonality(KEY, answers()).blindSpots).toEqual({ facets: [], lessPractised: [] });
  });
});

describe('scorePersonality: within-person places', () => {
  it('places each facet and domain in the person’s own profile, ties sharing the best place', () => {
    const result = scorePersonality(KEY, answers({ ex1: 5, ex2: 4, ag1: 4 }));
    expect(result.normed).toBe(false);
    expect(result.facets.find((f) => f.key === 'ex1')).toMatchObject({ place: 1, percentile: null });
    expect(result.facets.filter((f) => f.place === 2).map((f) => f.key)).toEqual(['ex2', 'ag1']);
    expect(result.facets.find((f) => f.key === 'co1')?.place).toBe(4);
    expect(result.domains.map((d) => d.place)).toEqual([1, 2, 3, 3, 3]);
  });

  it('gives an unscored facet no place', () => {
    const given: Record<string, number | null | undefined> = { ...answers() };
    dropDimension(given, 'ex1');
    expect(scorePersonality(KEY, given).facets.find((f) => f.key === 'ex1')?.place).toBeNull();
  });
});

describe('scorePersonality: with norms', () => {
  // Synthetic norms: every facet and domain has mean 3 and sd 1 unless a test says otherwise.
  const flat = { mean: 3, sd: 1 };
  const facets = Object.fromEntries(FACETS.map((f) => [f.key, flat]));
  const domains = Object.fromEntries(DOMAINS.map((d) => [d, flat]));
  const INTJ = { ...domainAt('ex', 2), ...domainAt('op', 4), ...domainAt('ag', 2), ...domainAt('co', 4) };

  it('gives each facet and domain its percentile and a band from it', () => {
    const result = scorePersonality(KEY, answers({ ex1: 4 }), { norms: { advanced: { facets, domains } } });
    expect(result.normed).toBe(true);
    expect(result.facets.find((f) => f.key === 'ex1')).toMatchObject({ score: 4, percentile: 84.1, band: 'higher' });
    expect(result.facets.find((f) => f.key === 'ex2')).toMatchObject({ percentile: 50, band: 'middle' });
    expect(result.domains.find((d) => d.key === 'ex')?.percentile).toBe(63.1); // 3.333…: z = 0.333
  });

  it('reads a letter from its percentile: the band is the 40th to the 60th', () => {
    // ex at 3.25 is z = 0.25, the 59.9th: balanced, though raw it would be a slight lean.
    const raw = scorePersonality(KEY, answers(domainAt('ex', 3.25))).lens!.letters.EI;
    expect(raw.confidence).toBe('slight');
    const normed = scorePersonality(KEY, answers(domainAt('ex', 3.25)), { norms: { advanced: { domains } } }).lens!;
    expect(normed.letters.EI).toMatchObject({ percentile: 59.9, balanced: true, lean: 'E', leanPercent: 60 });
    expect(normed.letters.EI.basedOn[1]).toEqual({ source: 'index-percentile', key: 'EI', value: 59.9 });
  });

  it('leans with the norm group, not the scale midpoint', () => {
    // A raw 3 in a group whose mean is 2.5 (sd 0.5) is the 84.1th: a clear E, though raw it is the midpoint.
    const norms = { advanced: { domains: { ...domains, ex: { mean: 2.5, sd: 0.5 } } } };
    const letter = scorePersonality(KEY, answers(), { norms }).lens!.letters.EI;
    expect(letter).toMatchObject({ index: 3, distance: 0, percentile: 84.1, lean: 'E', confidence: 'clear' });
    expect(letter.atMidpoint).toBe(false);
  });

  it('sets slight, clear and strong at 20 and 35 points from the 50th, F/T balanced within 15', () => {
    const at = (p: number) => ({
      points: [
        { raw: 1, percentile: p },
        { raw: 5, percentile: p },
      ],
    });
    const confidence = (axis: 'EI' | 'FT', p: number) =>
      scorePersonality(KEY, answers(), { norms: { advanced: { indices: { [axis]: at(p) } } } }).lens!.letters[axis]
        .confidence;
    expect([60, 60.1, 70, 70.1, 85, 85.1].map((p) => confidence('EI', p))).toEqual([
      'balanced',
      'slight',
      'slight',
      'clear',
      'clear',
      'strong',
    ]);
    expect([65, 65.1, 99].map((p) => confidence('FT', p))).toEqual(['balanced', 'slight', 'clear']); // F/T capped
    expect(confidence('EI', 50)).toBe('balanced');
    const midpoint = scorePersonality(KEY, answers(), { norms: { advanced: { indices: { EI: at(50) } } } }).lens!;
    expect(midpoint.letters.EI).toMatchObject({ atMidpoint: true, lean: 'I', leanPercent: 50 });
    expect(
      scorePersonality(KEY, answers(), { norms: { advanced: { indices: { EI: at(10) } } } }).lens!.letters.EI,
    ).toMatchObject({ lean: 'I', leanPercent: 90, confidence: 'strong' });
  });

  it('keeps the raw rule for a letter with no table', () => {
    const lens = scorePersonality(KEY, answers(domainAt('op', 3.25)), { norms: { advanced: { domains } } }).lens!;
    expect(lens.letters.NS).toMatchObject({ percentile: null, confidence: 'slight' });
  });

  it('calls a facet overused at the 85th percentile, whatever its raw score', () => {
    const norms = { advanced: { facets: { ...facets, ag1: { mean: 3, sd: 0.5 }, ex1: { mean: 4.5, sd: 0.5 } } } };
    const result = scorePersonality(KEY, answers({ ag1: 4, ex1: 5 }), { norms });
    // ag1: raw 4 (below 4.40) but the 97.7th; ex1: raw 5 but only the 84.1th.
    expect(result.overused?.facets).toEqual([{ facet: 'ag1', score: 4, percentile: 97.7 }]);
  });

  it('reads anchors, the grip’s low facets and the shadow’s softening from percentiles', () => {
    const norms = { advanced: { facets, domains } };
    const lens = scorePersonality(KEY, answers({ ...INTJ, es1: 2.5, es2: 2.25, ex3: 3.25 }), { norms }).lens!;
    // Se's anchor is ex3 (3.25, the 59.9th): not developed; op3 (4, the 84.1th) anchors Ne: softened.
    expect(lens.anchorPercentiles.Se).toBe(59.9);
    expect(lens.grip).toMatchObject({ inferior: 'Se', developed: false });
    // es2 (2.25) is the 22.7th, low; es1 (2.5) is the 30.9th, just above the 30th: not low, though raw it would be.
    expect(lens.grip!.shading).toEqual([{ facet: 'es2', score: 2.25, percentile: 22.7 }]);
    expect(lens.shadow).toMatchObject({ shown: true });
    if (lens.shadow?.shown) {
      expect(lens.shadow.positions[0]).toMatchObject({ function: 'Ne', anchorPercentile: 84.1, softened: true });
      // Si: co2 (84.1) and op3 reversed (100 − 84.1): 50, not high.
      expect(lens.shadow.positions[3]).toMatchObject({ function: 'Si', anchorPercentile: 50, softened: false });
    }
  });

  it('marks the dominant as also high from its anchor percentile', () => {
    const norms = { advanced: { facets, domains } };
    const intj = { ...domainAt('ex', 2), ...domainAt('op', 5), ...domainAt('ag', 2), ...domainAt('co', 5) };
    const result = scorePersonality(KEY, answers(intj), { norms });
    expect(result.lens?.anchorPercentiles.Ni).toBe(97.7);
    expect(result.overused?.dominantAlsoHigh).toBe(true);
  });

  it('uses the short-form table on basic, and none when only the advanced one is given', () => {
    const shortForm = { facets: { ...facets, ex1: { mean: 4, sd: 1 } } };
    const basic = scorePersonality(KEY, answers({ ex1: 4 }, 'basic'), {
      norms: { basic: shortForm, advanced: { facets } },
    });
    expect(basic).toMatchObject({ level: 'basic', normed: true });
    expect(basic.facets.find((f) => f.key === 'ex1')?.percentile).toBe(50);
    const without = scorePersonality(KEY, answers({ ex1: 4 }, 'basic'), { norms: { advanced: { facets } } });
    expect(without.normed).toBe(false);
    expect(without.facets.every((f) => f.percentile === null)).toBe(true);
  });
});

describe('scorePersonality: edge cases', () => {
  it('drops a clear letter to slight when a weight-2 facet disagrees', () => {
    // N/S index (2·2.5 + 2·4.75 + 4.75) / 5 = 3.85: clear, but op1 = 2.5 disagrees.
    const lens = scorePersonality(KEY, answers({ op1: [3, 3, 2, 2], op2: 4.75, op3: 4.75 })).lens!;
    expect(lens.letters.NS).toMatchObject({ index: 3.85, confidence: 'slight' });
  });

  it('has no lens when a letter’s facets all weigh nothing, and no aspects when the key has none', () => {
    const weightless = {
      ...KEY,
      aspects: undefined,
      lens: { ...KEY.lens, sources: { ...KEY.lens.sources, NS: { facets: [{ facet: 'op1', weight: 0 }] } } },
    };
    const result = scorePersonality(weightless, answers());
    expect(result.lens).toBeNull();
    expect(result.aspects).toEqual([]);
  });

  it('gives an anchor no score when none of its facets is scored, and no percentile unless all are normed', () => {
    const given: Record<string, number | null | undefined> = { ...answers() };
    dropDimension(given, 'ex3');
    const norms = { advanced: { facets: { op1: { mean: 3, sd: 1 } } } };
    const lens = scorePersonality(KEY, given, { norms }).lens!;
    expect(lens.anchors.Se).toBeNull();
    expect(lens.anchorPercentiles.Ni).toBeNull(); // op1 normed, co3 not
  });
});
