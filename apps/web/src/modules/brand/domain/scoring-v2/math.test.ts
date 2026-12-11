import { describe, expect, it } from 'vitest';
import {
  atLeast,
  atMost,
  averageRanks,
  cite,
  clamp,
  mean,
  orderByScore,
  pearson,
  placesInProfile,
  round1,
  standardDeviation,
  tidy,
  toHundred,
} from './math';

describe('math', () => {
  it('tidies floating-point noise to nine decimals', () => {
    expect(tidy(0.1 + 0.2)).toBe(0.3);
    expect(atLeast(0.1 + 0.2, 0.3)).toBe(true);
    expect(atMost(0.3, 0.1 + 0.2)).toBe(true);
    expect(atLeast(0.29, 0.3)).toBe(false);
  });

  it('rounds to one decimal with a half going up, and clamps', () => {
    expect(round1(6.25)).toBe(6.3);
    expect(round1(58.333)).toBe(58.3);
    expect(clamp(120, 0, 100)).toBe(100);
    expect(clamp(-3, 0, 100)).toBe(0);
  });

  it('takes the mean and the population standard deviation, null for nothing', () => {
    expect(mean([1, 2, 3, 4])).toBe(2.5);
    expect(mean([])).toBeNull();
    expect(standardDeviation([2, 4, 4, 4, 5, 5, 7, 9])).toBe(2);
    expect(standardDeviation([])).toBeNull();
  });

  it('correlates two lists, null when either is flat, too short or the lengths differ', () => {
    expect(pearson([1, 2, 3], [2, 4, 6])).toBe(1);
    expect(pearson([1, 2, 3], [3, 2, 1])).toBe(-1);
    expect(pearson([1, 1, 1], [1, 2, 3])).toBeNull();
    expect(pearson([1], [1])).toBeNull();
    expect(pearson([1, 2], [1, 2, 3])).toBeNull();
  });

  it('moves a mean on its scale to 0–100', () => {
    expect(toHundred(3, 1, 5)).toBe(50);
    expect(toHundred(1, 1, 5)).toBe(0);
    expect(toHundred(6, 1, 6)).toBe(100);
  });

  it('orders by score with ties in list order', () => {
    expect(
      orderByScore([
        { key: 'a', score: 1 },
        { key: 'b', score: 3 },
        { key: 'c', score: 1 },
        { key: 'd', score: 3 },
      ]),
    ).toEqual(['b', 'd', 'a', 'c']);
  });

  it('gives tied scores their mean rank from the top', () => {
    const ranks = averageRanks([
      { key: 'a', score: 9 },
      { key: 'b', score: 9 },
      { key: 'c', score: 5 },
      { key: 'd', score: 1 },
      { key: 'e', score: 1 },
      { key: 'f', score: 1 },
    ]);
    expect(Object.fromEntries(ranks)).toEqual({ a: 0.5, b: 0.5, c: 2, d: 4, e: 4, f: 4 });
  });

  it('places tied scores in the best place they span', () => {
    const places = placesInProfile([
      { key: 'a', score: 2 },
      { key: 'b', score: 4 },
      { key: 'c', score: 4 },
      { key: 'd', score: 1 },
    ]);
    expect(Object.fromEntries(places)).toEqual({ a: 3, b: 1, c: 1, d: 4 });
  });

  it('cites a score', () => {
    expect(cite('facet', 'x', 3.5)).toEqual({ source: 'facet', key: 'x', value: 3.5 });
  });
});
