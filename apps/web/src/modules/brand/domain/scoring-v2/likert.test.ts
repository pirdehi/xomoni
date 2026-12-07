import { describe, expect, it } from 'vitest';
import { THREE_QUARTERS, TWO_THIRDS, answerOf, answeredCount, counted, itemsAt, levelOf, tally } from './likert';

const SCALE = { min: 1, max: 5 };
const ITEMS = [
  { key: 'a1', dimension: 'a', basic: true },
  { key: 'a2', dimension: 'a', reverse: true },
  { key: 'a3', dimension: 'a' },
  { key: 'a4', dimension: 'a' },
  { key: 'b1', dimension: 'b', basic: true },
];

describe('likert', () => {
  it('reads only whole numbers on the scale as answers', () => {
    const answers = { a1: 3, a2: 0, a3: 6, a4: 2.5, b1: null, c: '4' as unknown as number };
    expect(['a1', 'a2', 'a3', 'a4', 'b1', 'c', 'missing'].map((k) => answerOf(answers, k, SCALE))).toEqual([
      3,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('never reads an inherited property as an answer', () => {
    expect(answerOf({}, 'toString', SCALE)).toBeUndefined();
  });

  it('counts a reverse-keyed answer as min + max − v', () => {
    expect(counted(1, true, SCALE)).toBe(5);
    expect(counted(1, false, SCALE)).toBe(1);
    expect(counted(2, true, { min: 1, max: 6 })).toBe(5);
  });

  it('asks basic only the basic items', () => {
    expect(itemsAt(ITEMS, 'basic').map((i) => i.key)).toEqual(['a1', 'b1']);
    expect(itemsAt(ITEMS, 'advanced')).toHaveLength(5);
  });

  it('is advanced once an advanced-only item is answered, unless only basic is allowed', () => {
    expect(levelOf(ITEMS, { a1: 3, b1: 3 }, SCALE, 'advanced')).toBe('basic');
    expect(levelOf(ITEMS, { a1: 3, a3: 4 }, SCALE, 'advanced')).toBe('advanced');
    expect(levelOf(ITEMS, { a1: 3, a3: 4 }, SCALE, 'basic')).toBe('basic');
    expect(levelOf(ITEMS, { a3: 9 }, SCALE, 'advanced')).toBe('basic'); // off the scale: unanswered
  });

  it('tallies each dimension against its minimum', () => {
    const answers = { a1: 5, a2: 1, a3: 5, b1: 2 };
    expect(tally(['a', 'b', 'z'], ITEMS, answers, SCALE, 'advanced', THREE_QUARTERS)).toEqual([
      { key: 'a', mean: 5, answered: 3, total: 4, needed: 3 },
      { key: 'b', mean: 2, answered: 1, total: 1, needed: 1 },
      { key: 'z', mean: null, answered: 0, total: 0, needed: 1 },
    ]);
    expect(tally(['a'], ITEMS, { a1: 5, a2: 1 }, SCALE, 'advanced', THREE_QUARTERS)[0]?.mean).toBeNull();
    expect(answeredCount(ITEMS, answers, SCALE, 'basic')).toBe(2);
  });

  it('rounds the minimums up', () => {
    expect([1, 2, 4].map(THREE_QUARTERS)).toEqual([1, 2, 3]);
    expect([3, 6].map(TWO_THIRDS)).toEqual([2, 4]);
  });
});
