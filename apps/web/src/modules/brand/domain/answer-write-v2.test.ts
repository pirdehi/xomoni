import { describe, expect, it } from 'vitest';
import { ANSWERS_V2_API_PATH, parseAnswerWriteV2 } from './answer-write-v2';

const ID = '00000000-0000-4000-8000-000000000001';

describe('parseAnswerWriteV2 (#617)', () => {
  it('takes a test, a take and answers of every kind, null clearing one', () => {
    const answers = {
      v01: 4,
      'l-work': { now: 3, later: 'unknown' },
      'w-now': ['bold'],
      fc1: { most: 'fc1-a', least: 'fc1-b' },
      'c-family': 'very',
      'value-cards': { order: ['c-family'], notes: { 'c-family': 'Because.' } },
      'sl-pace': { value: -2, importance: 3 },
      'why-1': { skipped: true },
      unlived: { optIn: true, adult: true, confirmed: ['ok-optional'] },
      'mood-before': null,
    };
    expect(parseAnswerWriteV2({ test: 'values-why', sessionId: ID, answers })).toEqual({
      test: 'values-why',
      sessionId: ID,
      answers,
    });
    expect(ANSWERS_V2_API_PATH).toBe('/api/brand/v2/answers');
  });

  it('refuses a write without a test or answers, with a field more, or with a score', () => {
    expect(parseAnswerWriteV2({ sessionId: ID, answers: { v01: 4 } })).toBeNull();
    expect(parseAnswerWriteV2({ test: 'values-why', sessionId: ID, answers: {} })).toBeNull();
    expect(
      parseAnswerWriteV2({ test: 'values-why', sessionId: ID, answers: { v01: 4 }, scores: { care: 100 } }),
    ).toBeNull();
    expect(parseAnswerWriteV2({ test: 'Values Why', sessionId: ID, answers: { v01: 4 } })).toBeNull();
    expect(parseAnswerWriteV2({ test: 'values-why', sessionId: 'nope', answers: { v01: 4 } })).toBeNull();
  });

  it('refuses answers too deep, too long, too many, or under keys the contract can’t have', () => {
    const write = (answers: unknown) => parseAnswerWriteV2({ test: 'values-why', sessionId: ID, answers });
    expect(write({ x: { a: { b: { c: 1 } } } })).toBeNull();
    expect(write({ 'why-1': { text: 'x'.repeat(4001) } })).toBeNull();
    expect(write({ 'w-now': Array.from({ length: 81 }, (_, i) => `o${String(i)}`) })).toBeNull();
    expect(write(Object.fromEntries(Array.from({ length: 101 }, (_, i) => [`k${String(i)}`, 1])))).toBeNull();
    expect(write({ 'Bad Key': 1 })).toBeNull();
    expect(write({ v01: { 'Bad Key': 1 } })).toBeNull();
    expect(write({ v01: { 'a.b': 1 } })).toBeNull();
  });
});
