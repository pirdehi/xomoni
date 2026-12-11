import { describe, expect, it } from 'vitest';
import { normalCdf, percentileOf } from './norms';

describe('normalCdf', () => {
  it('is 0.5 at 0 and about 0.975 at 1.96, symmetric', () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 7);
    expect(normalCdf(1.96)).toBeCloseTo(0.975, 4);
    expect(normalCdf(-1.96)).toBeCloseTo(0.025, 4);
  });
});

describe('percentileOf', () => {
  it('reads a normal table: the mean is the 50th, one sd above the 84.1th, one below the 15.9th', () => {
    const table = { mean: 3.4, sd: 0.6 };
    expect(percentileOf(3.4, table)).toBe(50);
    expect(percentileOf(4, table)).toBe(84.1);
    expect(percentileOf(2.8, table)).toBe(15.9);
  });

  it('holds a normal table within the 0.1th and the 99.9th', () => {
    expect(percentileOf(5, { mean: 1, sd: 0.1 })).toBe(99.9);
    expect(percentileOf(1, { mean: 5, sd: 0.1 })).toBe(0.1);
  });

  it('refuses a normal table without spread', () => {
    expect(percentileOf(3, { mean: 3, sd: 0 })).toBeNull();
    expect(percentileOf(3, { mean: 3, sd: -1 })).toBeNull();
  });

  it('interpolates a table of points, sorted or not, and holds at its ends', () => {
    const table = {
      points: [
        { raw: 4, percentile: 90 },
        { raw: 2, percentile: 10 },
        { raw: 3, percentile: 50 },
      ],
    };
    expect(percentileOf(2.5, table)).toBe(30);
    expect(percentileOf(3.75, table)).toBe(80);
    expect(percentileOf(3, table)).toBe(50);
    expect(percentileOf(1, table)).toBe(10);
    expect(percentileOf(5, table)).toBe(90);
  });

  it('refuses a table without points', () => {
    expect(percentileOf(3, { points: [] })).toBeNull();
  });
});

describe('percentileOf: repeated points', () => {
  it('takes the later point when two share a raw score', () => {
    const table = {
      points: [
        { raw: 1, percentile: 0 },
        { raw: 3, percentile: 40 },
        { raw: 3, percentile: 60 },
        { raw: 5, percentile: 100 },
      ],
    };
    expect(percentileOf(3, table)).toBe(40);
    expect(percentileOf(4, table)).toBe(80);
  });
});
