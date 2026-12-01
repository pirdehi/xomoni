import { describe, expect, it } from 'vitest';
import {
  SCORE_BAND_LABELS,
  type TestRecord,
  allTestsDone,
  anyTestBegun,
  changeLabel,
  dimensionResults,
  displayScore,
  formatDay,
  previousTake,
  scoreBand,
  testCards,
} from './history';
import type { PublicLikert } from './instrument';
import type { ActiveInstrument } from './session';

const instrument = (key: string, kind: 'likert' | 'questionnaire' = 'likert'): ActiveInstrument => ({
  key,
  version: 1,
  kind,
  title: key,
  intro: 'Intro.',
  items: 4,
});

const ACTIVE = [instrument('archetypes'), instrument('big-five'), instrument('values'), instrument('professional')];

const record = (over: Partial<TestRecord> & Pick<TestRecord, 'id' | 'key'>): TestRecord => ({
  version: 1,
  status: 'completed',
  startedAt: '2026-12-01T10:00:00Z',
  completedAt: '2026-12-01T10:10:00Z',
  scores: { dimensions: {} },
  progress: null,
  ...over,
});

describe('testCards (#541)', () => {
  it('lists every active test in order, not started, before anything is taken', () => {
    const cards = testCards(ACTIVE, []);
    expect(cards.map((card) => [card.instrument.key, card.state])).toEqual([
      ['archetypes', 'not_started'],
      ['big-five', 'not_started'],
      ['values', 'not_started'],
      ['professional', 'not_started'],
    ]);
    expect(anyTestBegun(cards)).toBe(false);
    expect(allTestsDone(cards)).toBe(false);
  });

  it('keeps every finished take, newest first, and the take in progress of a retake', () => {
    const records = [
      record({ id: 's1', key: 'archetypes', completedAt: '2026-11-01T10:00:00Z' }),
      record({
        id: 's3',
        key: 'archetypes',
        status: 'in_progress',
        completedAt: null,
        startedAt: '2026-12-02T09:00:00Z',
      }),
      record({ id: 's2', key: 'archetypes', completedAt: '2026-11-20T10:00:00Z' }),
      record({ id: 'b1', key: 'big-five' }),
      record({ id: 'x1', key: 'retired-test' }),
    ];
    const [archetypes, bigFive, values] = testCards(ACTIVE, records);
    expect(archetypes?.state).toBe('in_progress');
    expect(archetypes?.open?.id).toBe('s3');
    expect(archetypes?.latest?.id).toBe('s2');
    expect(archetypes?.history.map((take) => take.id)).toEqual(['s2', 's1']);
    expect(bigFive?.state).toBe('completed');
    expect(values?.state).toBe('not_started');
  });

  it('is all done once each test has a finished take, even during a retake', () => {
    const records = ACTIVE.map((test) => record({ id: test.key, key: test.key }));
    expect(allTestsDone(testCards(ACTIVE, records))).toBe(true);
    const retaking = [...records, record({ id: 'r', key: 'values', status: 'in_progress', completedAt: null })];
    expect(allTestsDone(testCards(ACTIVE, retaking))).toBe(true);
    expect(allTestsDone(testCards([], []))).toBe(false);
  });
});

describe('previousTake', () => {
  const records = [
    record({ id: 'a1', key: 'archetypes', completedAt: '2026-11-01T10:00:00Z' }),
    record({ id: 'a2', key: 'archetypes', completedAt: '2026-11-15T10:00:00Z' }),
    record({ id: 'a3', key: 'archetypes', completedAt: '2026-12-01T10:00:00Z' }),
    record({ id: 'a4', key: 'archetypes', status: 'in_progress', completedAt: null }),
    record({ id: 'v1', key: 'values', completedAt: '2026-11-30T10:00:00Z' }),
  ];

  it('is the same test’s finished take just before this one', () => {
    expect(previousTake(records, { id: 'a3', key: 'archetypes', completedAt: '2026-12-01T10:00:00Z' })?.id).toBe('a2');
    expect(previousTake(records, { id: 'a2', key: 'archetypes', completedAt: '2026-11-15T10:00:00Z' })?.id).toBe('a1');
  });

  it('is null for a first take or another test', () => {
    expect(previousTake(records, { id: 'a1', key: 'archetypes', completedAt: '2026-11-01T10:00:00Z' })).toBeNull();
    expect(previousTake(records, { id: 'b1', key: 'big-five', completedAt: '2026-12-01T10:00:00Z' })).toBeNull();
  });

  it('is the newest finished take for a take not yet finished', () => {
    expect(previousTake(records, { id: 'a4', key: 'archetypes', completedAt: null })?.id).toBe('a3');
  });
});

describe('scores as shown', () => {
  it('are whole numbers from 0 to 100, a half rounding up', () => {
    expect(displayScore(87.5)).toBe(88);
    expect(displayScore(58.3)).toBe(58);
    expect(displayScore(0)).toBe(0);
    expect(displayScore(100)).toBe(100);
    expect(displayScore(-2)).toBe(0);
    expect(displayScore(104)).toBe(100);
  });

  it('fall in a plain band, never a clinical word', () => {
    expect([0, 33, 34, 66, 67, 100].map(scoreBand)).toEqual(['lower', 'lower', 'middle', 'middle', 'higher', 'higher']);
    for (const label of Object.values(SCORE_BAND_LABELS)) expect(label).not.toMatch(/disorder|normal|clinical/i);
  });

  it('tell a change with its sign, and no change in words', () => {
    expect(changeLabel(5)).toBe('+5');
    expect(changeLabel(-3)).toBe('−3');
    expect(changeLabel(0)).toBe('No change');
  });

  it('show a day in words, the same on the server and in the browser', () => {
    expect(formatDay('2026-12-01T23:30:00Z')).toBe('1 December 2026');
  });
});

describe('dimensionResults', () => {
  const archetypes: PublicLikert = {
    key: 'archetypes',
    version: 1,
    kind: 'likert',
    title: 'Archetypes',
    intro: 'I',
    scale: { min: 1, max: 5, labels: ['1', '2', '3', '4', '5'] },
    dimensions: [
      { key: 'sage', name: 'The Sage', description: 'Seeks truth.' },
      { key: 'hero', name: 'The Hero', description: 'Proves worth.' },
      { key: 'outlaw', name: 'The Outlaw', description: 'Breaks rules.' },
      { key: 'creator', name: 'The Creator', description: 'Makes things.' },
    ],
    items: [],
  };

  it('lists each dimension highest first, ties in the listed order, with primary and secondary marked', () => {
    const rows = dimensionResults(archetypes, {
      dimensions: { sage: 87.5, hero: 87.5, outlaw: 58.3, creator: 6.3 },
      primary: 'sage',
      secondary: 'hero',
    });
    expect(rows.map((row) => [row.key, row.score, row.band, row.rank, row.change])).toEqual([
      ['sage', 88, 'higher', 'primary', null],
      ['hero', 88, 'higher', 'secondary', null],
      ['outlaw', 58, 'middle', null, null],
      ['creator', 6, 'lower', null, null],
    ]);
    expect(rows[0]).toMatchObject({ name: 'The Sage', description: 'Seeks truth.' });
  });

  it('gives each change in shown points from the take before, and none for a dimension it lacked', () => {
    const rows = dimensionResults(
      archetypes,
      { dimensions: { sage: 75, hero: 50, outlaw: 50.4 } },
      { dimensions: { sage: 49.6, hero: 50, creator: 10 } },
    );
    expect(Object.fromEntries(rows.map((row) => [row.key, row.change]))).toEqual({ sage: 25, hero: 0, outlaw: null });
  });

  it('ignores a previous result that isn’t a Likert one', () => {
    const rows = dimensionResults(archetypes, { dimensions: { sage: 60 } }, {});
    expect(rows).toEqual([expect.objectContaining({ key: 'sage', change: null, rank: null })]);
  });
});
