import { describe, expect, it } from 'vitest';
import archetypeFixture from '@test/fixtures/brand-seed-v2/instruments/archetype-shadow.json';
import personalityFixture from '@test/fixtures/brand-seed-v2/instruments/personality.json';
import strengthsFixture from '@test/fixtures/brand-seed-v2/instruments/strengths-career.json';
import { type InstrumentV2, parseInstrumentV2 } from '../domain/instrument-v2';
import type { ResultInputV2, TestResultV2 } from '../domain/results-v2';
import { sampleResultInputV2 } from '../domain/sample-results-v2';
import { scoreTestV2 } from './score-v2';

/** A fixture test, checked. */
function test(json: unknown): InstrumentV2 {
  const checked = parseInstrumentV2(json);
  if (!checked.ok) throw new Error(checked.problems.join('\n'));
  return checked.instrument;
}

const take = (instrument: InstrumentV2, answers: ResultInputV2['answers'], level: 'basic' | 'advanced' = 'basic') => ({
  sessionId: '00000000-0000-4000-c000-000000000621',
  level,
  completedAt: '2026-12-08T09:00:00Z',
  instrument,
  answers,
});

/** The outcome of a result, for a test that expects `kind`. */
function outcome<K extends TestResultV2['outcome']['test']>(result: TestResultV2, kind: K) {
  if (result.outcome.test !== kind) throw new Error(`not ${kind}`);
  return result.outcome as Extract<TestResultV2['outcome'], { test: K }>;
}

describe('scoreTestV2: the take (#621)', () => {
  it('keeps the take’s id, level and date, and refuses a test that isn’t one of the five', () => {
    const result = scoreTestV2(sampleResultInputV2('values-why', 'basic'));
    expect(result).toMatchObject({ test: 'values-why', level: 'basic', completedAt: '2026-12-08T09:00:00Z' });
    const other = { ...sampleResultInputV2('values-why', 'basic') };
    expect(() => scoreTestV2({ ...other, instrument: { ...other.instrument, key: 'tarot' } })).toThrow(RangeError);
  });

  it('scores at the level finished: basic reads only basic items, though advanced answers are there', () => {
    const basic = outcome(scoreTestV2(sampleResultInputV2('personality', 'basic')), 'personality');
    const advanced = outcome(scoreTestV2(sampleResultInputV2('personality', 'advanced')), 'personality');
    expect(basic.result.level).toBe('basic');
    expect(basic.result.total).toBe(10);
    expect(advanced.result.level).toBe('advanced');
    expect(advanced.result.total).toBe(20);
  });
});

describe('scoreTestV2: personality', () => {
  const fixture = test(personalityFixture);
  const answers = { p01: 4, p02: 2, p03: 3, p04: 5 };

  it('compares with the person’s group when they picked one of the test’s, else with everyone', () => {
    const everyone = outcome(scoreTestV2(take(fixture, answers)), 'personality');
    const group = outcome(scoreTestV2(take(fixture, answers), { group: 'f-18-34' }), 'personality');
    const unknown = outcome(scoreTestV2(take(fixture, answers), { group: 'nobody' }), 'personality');
    const sky = (o: typeof everyone) => o.result.domains.find((d) => d.key === 'fixture-sky')?.percentile;
    expect(everyone.norms).toMatchObject({ sampleSize: 1000, group: null });
    expect(group.norms?.group?.key).toBe('f-18-34');
    expect(sky(group)).not.toBe(sky(everyone));
    expect(unknown.norms?.group).toBeNull();
    expect(sky(unknown)).toBe(sky(everyone));
    expect(everyone.norms?.groups.map((g) => g.key)).toEqual(['f-18-34', 'm-18-34']);
  });

  it('compares only the domains at basic, one item a facet being too short to compare', () => {
    const basic = outcome(scoreTestV2(take(fixture, answers)), 'personality');
    expect(basic.result.normed).toBe(true);
    expect(basic.result.facets.every((f) => f.percentile === null)).toBe(true);
    const advanced = outcome(
      scoreTestV2(take(fixture, { ...answers, p05: 2, p06: 4, p07: 2, p08: 4 }, 'advanced')),
      'personality',
    );
    expect(advanced.result.facets.find((f) => f.key === 'fixture-cloud')?.percentile).not.toBeNull();
  });

  it('reads the type lens from the report key, and none without it', () => {
    const lens = outcome(scoreTestV2(take(fixture, answers)), 'personality').result.lens;
    expect(lens?.code).toMatch(/^[EIx][NSx][FTx][JPx]$/);
    const { report: _report, ...bare } = fixture;
    const none = outcome(scoreTestV2(take(bare, answers)), 'personality');
    expect(none.result.lens).toBeNull();
    expect(none.result.domains.some((d) => d.score !== null)).toBe(true);
  });

  it('counts an answer that isn’t a number on the scale as unanswered', () => {
    const odd = outcome(scoreTestV2(take(fixture, { p01: 'unknown', p02: 9, p03: 3.5, p04: 5 })), 'personality');
    expect(odd.result.facets.find((f) => f.key === 'fixture-tide')?.score).toBe(5);
    expect(odd.result.facets.filter((f) => f.score === null)).toHaveLength(3);
  });

  it('has no norms to show for a test without them', () => {
    const { norms: _norms, ...bare } = fixture;
    expect(outcome(scoreTestV2(take(bare, answers)), 'personality').norms).toBeNull();
  });
});

describe('scoreTestV2: values', () => {
  it('maps the cards’ piles by their points, and reads the ranking', () => {
    const values = outcome(scoreTestV2(sampleResultInputV2('values-why', 'basic')), 'values-why');
    expect(values.values.status).toBe('scored');
    if (values.values.status !== 'scored') return;
    expect(values.values.cards?.ranked.map((c) => c.card)).toEqual(['c-care', 'c-freedom', 'c-drive']);
    expect(values.values.values.find((v) => v.key === 'care')?.pileMean).toBe(3);
    expect(values.meaning).toBeNull();
    expect(values.lifestyle).toBeNull();
    expect(values.unlived).toBeNull();
  });

  it('keeps every written answer the person kept private out, whatever it says of itself', () => {
    const input = sampleResultInputV2('values-why', 'basic');
    const sneaky = { ...input, answers: { ...input.answers, 'why-private': { text: 'Mine alone.', private: false } } };
    const words = outcome(scoreTestV2(sneaky), 'values-why').words;
    expect(words.map((w) => w.key)).toEqual(['why-shared']);
    const flagged = { ...input, answers: { ...input.answers, 'why-shared': { text: 'Kept.', private: true } } };
    expect(outcome(scoreTestV2(flagged), 'values-why').words).toEqual([]);
  });

  it('reads meaning, the lifestyle and, when opted in, the unlived life at advanced', () => {
    const values = outcome(scoreTestV2(sampleResultInputV2('values-why', 'advanced')), 'values-why');
    expect(values.meaning?.reading).toBe('anchored-and-growing');
    expect(values.lifestyle?.profile.map((p) => p.card)).toEqual(['l-pace', 'l-place']);
    expect(values.lifestyle?.profile[0]?.starred).toBe(true);
    expect(values.unlived?.invitations.map((g) => g.domain)).toEqual(['life-work']);
    const input = sampleResultInputV2('values-why', 'advanced');
    const declined = { ...input, answers: { ...input.answers, unlived: { optIn: false } } };
    expect(outcome(scoreTestV2(declined), 'values-why').unlived).toBeNull();
  });
});

describe('scoreTestV2: strengths and careers', () => {
  it('scores strengths and interests apart, and matches careers by title', () => {
    const o = outcome(scoreTestV2(sampleResultInputV2('strengths-career', 'basic')), 'strengths-career');
    expect(o.strengths.status).toBe('scored');
    expect(o.interests?.status).toBe('scored');
    expect(o.careers?.matches.length).toBeGreaterThan(0);
    expect(o.careerTitles.maker).toBe('Sample career: maker');
  });

  it('scores no interests without the report key’s letters, and matches no career', () => {
    const fixture = test(strengthsFixture);
    // Every basic statement answered, from 5 down: the strengths are scored, the interests have no letters.
    const answers = Object.fromEntries(
      fixture.parts.flatMap((p) =>
        p.kind === 'likert' ? p.items.filter((i) => i.level === 'basic').map((i, n) => [i.key, 5 - (n % 4)]) : [],
      ),
    );
    const o = outcome(scoreTestV2(take(fixture, answers)), 'strengths-career');
    expect(o.interests).toBeNull();
    expect(o.careers).toBeNull();
    expect(o.strengths.status).toBe('scored');
  });
});

describe('scoreTestV2: archetypes', () => {
  const fixture = test(archetypeFixture);

  it('reads the scenario picks by their archetype, and the forced choice at advanced', () => {
    const basic = outcome(
      scoreTestV2(take(fixture, { a01: 5, a02: 3, a03: 2, a04: 4, sc1: ['sc1a'] })),
      'archetype-shadow',
    );
    expect(basic.archetypes.status === 'scored' && basic.archetypes.lead.primary).toBe('fixture-owl');
    expect(basic.archetypes.status === 'scored' && basic.archetypes.scenarios?.onTopTwo).toBe(1);
    expect(basic.reflected).toBe(false);
  });

  it('reads the reflection only when the person opted in, and only at advanced', () => {
    const answers = {
      a01: 5,
      a02: 3,
      a03: 2,
      a04: 4,
      a05: 5,
      a06: 4,
      fc01: { most: 'fc01a', least: 'fc01d' },
      t01: 5,
      t02: 2,
    };
    const closed = outcome(scoreTestV2(take(fixture, answers, 'advanced')), 'archetype-shadow');
    expect(closed.reflected).toBe(false);
    expect(closed.archetypes.status === 'scored' && closed.archetypes.reflection).toBeNull();
    const opened = outcome(
      scoreTestV2(take(fixture, { ...answers, shadow: { optIn: true, adult: true, confirmed: ['ok'] } }, 'advanced')),
      'archetype-shadow',
    );
    expect(opened.reflected).toBe(true);
    expect(opened.archetypes.status === 'scored' && opened.archetypes.reflection?.shadow?.archetype).toBe(
      'fixture-owl',
    );
    const basic = outcome(
      scoreTestV2(take(fixture, { ...answers, shadow: { optIn: true, adult: true, confirmed: ['ok'] } })),
      'archetype-shadow',
    );
    expect(basic.reflected).toBe(false);
  });

  it('leaves a forced choice out when its most or least is missing', () => {
    const o = outcome(
      scoreTestV2(
        take(fixture, { a01: 5, a02: 3, a03: 2, a04: 4, a05: 5, a06: 4, fc01: { most: 'fc01a' } }, 'advanced'),
      ),
      'archetype-shadow',
    );
    expect(o.archetypes.status === 'scored' && o.archetypes.forcedPick).toBeNull();
  });
});

describe('scoreTestV2: perception', () => {
  it('reads the person’s own words and ratings, and holds the raters’ view without a closed round', () => {
    const o = outcome(scoreTestV2(sampleResultInputV2('brand-perception', 'advanced')), 'brand-perception');
    expect(o.self.keep).toEqual(['clear']);
    expect(o.self.growInto).toEqual(['bold', 'curious']);
    expect(o.equity?.map((e) => e.key)).toEqual(['pull', 'edge']);
    expect(o.raters).toEqual({ shown: false, reason: 'no-round', answered: 0, needed: 3 });
    expect(o.words.map((w) => w.key)).toEqual(['audience']);
    const open = outcome(
      scoreTestV2(sampleResultInputV2('brand-perception', 'advanced'), { raters: { status: 'open', answered: 7 } }),
      'brand-perception',
    );
    expect(open.raters).toMatchObject({ shown: false, reason: 'open', answered: 7 });
  });

  it('reads no equity on basic', () => {
    const o = outcome(scoreTestV2(sampleResultInputV2('brand-perception', 'basic')), 'brand-perception');
    expect(o.equity).toBeNull();
  });
});
