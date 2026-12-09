import { describe, expect, it } from 'vitest';
import personality from '@test/fixtures/brand-seed-v2/instruments/personality.json';
import { ResultInputError, parseResultInputV2 } from './results-v2';

const ROW = {
  session_id: '00000000-0000-4000-c000-000000000621',
  level: 'basic',
  completed_at: '2026-12-08T09:00:00Z',
  definition: personality,
  answers: { p01: 4, p02: 'unknown', why: { text: 'Mine.', private: true } },
};

describe('brand_result_input_v2’s JSON (#621)', () => {
  it('is the take, its level and its test checked again against the contract', () => {
    const input = parseResultInputV2(ROW);
    expect(input).toMatchObject({
      sessionId: ROW.session_id,
      level: 'basic',
      completedAt: ROW.completed_at,
      answers: ROW.answers,
    });
    expect(input?.instrument.key).toBe('personality');
    expect(input?.instrument.report?.stability).toBe('fixture-sea');
    expect(parseResultInputV2({ ...ROW, completed_at: null })?.completedAt).toBeNull();
  });

  it('is null when no level of the test is finished', () => {
    expect(parseResultInputV2(null)).toBeNull();
    expect(parseResultInputV2(undefined)).toBeNull();
  });

  it('refuses a row of another shape, and a definition the contract refuses', () => {
    expect(() => parseResultInputV2({ ...ROW, level: 'expert' })).toThrow(ResultInputError);
    expect(() => parseResultInputV2({ ...ROW, answers: [] })).toThrow(ResultInputError);
    expect(() => parseResultInputV2({ ...ROW, session_id: 7 })).toThrow(ResultInputError);
    expect(() => parseResultInputV2({ ...ROW, definition: { ...personality, parts: [] } })).toThrow(
      /brand_result_input_v2 is not in the expected shape/,
    );
    expect(() => parseResultInputV2('nope')).toThrow(ResultInputError);
  });
});
