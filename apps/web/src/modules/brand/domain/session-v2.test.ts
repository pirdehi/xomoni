import { describe, expect, it } from 'vitest';
import { SAMPLE_PUBLIC_TEST } from './sample-test-v2';
import { parseMyTestV2, parsePublicInstrumentV2, parseTestsV2, takeProgress } from './session-v2';
import { ShapeError } from './session';

/** What `brand_my_test_v2` returns, as JSON. */
const json = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

const TAKE = {
  id: '00000000-0000-4000-8000-000000000001',
  status: 'in_progress',
  level: 'basic',
  started_at: '2026-12-07T09:00:00Z',
  completed_at: null,
  answers: { v01: 4, 'l-work': { now: 3 }, 'why-1': { text: 'Mine.', private: true } },
};

describe('parsePublicInstrumentV2 (#617)', () => {
  it('reads a test as the database shows it, the same as the contract’s public view', () => {
    expect(parsePublicInstrumentV2(json(SAMPLE_PUBLIC_TEST))).toEqual(SAMPLE_PUBLIC_TEST);
  });

  it('refuses a shape the pages can’t draw', () => {
    expect(() => parsePublicInstrumentV2({ ...(json(SAMPLE_PUBLIC_TEST) as object), schema: 1 })).toThrow(ShapeError);
    expect(() =>
      parsePublicInstrumentV2({ ...(json(SAMPLE_PUBLIC_TEST) as object), parts: [{ kind: 'mystery' }] }),
    ).toThrow(ShapeError);
  });
});

describe('parseMyTestV2', () => {
  it('reads a test with the person’s take: its level, state and answers', () => {
    const found = parseMyTestV2({ instrument: json(SAMPLE_PUBLIC_TEST), session: TAKE });
    expect(found?.take).toEqual({
      id: TAKE.id,
      status: 'in_progress',
      level: 'basic',
      startedAt: TAKE.started_at,
      completedAt: null,
      answers: TAKE.answers,
    });
    expect(found && takeProgress(found).basic.done).toBe(4);
  });

  it('reads a test with no take yet, and no test as null', () => {
    expect(parseMyTestV2({ instrument: json(SAMPLE_PUBLIC_TEST), session: null })?.take).toBeNull();
    expect(parseMyTestV2(null)).toBeNull();
  });

  it('refuses a take at a level that doesn’t exist', () => {
    expect(() =>
      parseMyTestV2({ instrument: json(SAMPLE_PUBLIC_TEST), session: { ...TAKE, level: 'expert' } }),
    ).toThrow(ShapeError);
  });
});

describe('parseTestsV2', () => {
  it('reads the active tests with each level’s questions', () => {
    const listing = { key: 'personality', version: 1, title: 'T', intro: 'I', questions: { basic: 4, advanced: 8 } };
    expect(parseTestsV2([listing])).toEqual([listing]);
    expect(parseTestsV2(null)).toEqual([]);
    expect(() => parseTestsV2([{ key: 'personality' }])).toThrow(ShapeError);
  });
});
