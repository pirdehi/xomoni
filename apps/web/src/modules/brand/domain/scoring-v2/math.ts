// Shared arithmetic for the tests v2 scoring (#618): means, spread, correlation, ranks with ties, and the evidence a
// result carries. Pure. Every score passes through `tidy`, so a threshold such as `d ≥ 0.60` or a tie between two
// means is decided on the number a person would compute by hand, not on a binary fraction's last bit.

/** How close two numbers must be to count as equal: far below any score step, far above floating-point noise. */
export const EPSILON = 1e-9;

/**
 * `x` rounded to nine decimals. Scores are means of small whole numbers, so nine decimals keep every real
 * difference while removing the noise of binary fractions (`(4.4 + 4.4 + 4.6) / 3` is 4.466…, not 4.466…7).
 */
export function tidy(x: number): number {
  return Math.round(x * 1e9) / 1e9;
}

/** `x` rounded to one decimal, a half going up: the precision a 0–100 score is shown and stored with. */
export function round1(x: number): number {
  return Math.round(tidy(x) * 10) / 10;
}

/** `x` held within `[low, high]`. */
export function clamp(x: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, x));
}

/** The mean of `values`, tidied; `null` for none, never `NaN`. */
export function mean(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  let sum = 0;
  for (const value of values) sum += value;
  return tidy(sum / values.length);
}

/** The population standard deviation of `values` (divided by n, not n − 1: a person's own profile, not a sample). */
export function standardDeviation(values: readonly number[]): number | null {
  const centre = mean(values);
  if (centre === null) return null;
  let squares = 0;
  for (const value of values) squares += (value - centre) ** 2;
  return tidy(Math.sqrt(squares / values.length));
}

/** Pearson's correlation of two equally long lists; `null` when either has no variance (the correlation is undefined). */
export function pearson(xs: readonly number[], ys: readonly number[]): number | null {
  const mx = mean(xs);
  const my = mean(ys);
  if (xs.length !== ys.length || xs.length < 2 || mx === null || my === null) return null;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  ys.forEach((y, i) => {
    const dx = (xs.at(i) as number) - mx;
    sxy += dx * (y - my);
    sxx += dx ** 2;
    syy += (y - my) ** 2;
  });
  if (sxx < EPSILON || syy < EPSILON) return null;
  return tidy(sxy / Math.sqrt(sxx * syy));
}

/** A raw mean on the scale `[min, max]` moved to 0–100, unrounded: `(mean − min) / (max − min) × 100`. */
export function toHundred(value: number, min: number, max: number): number {
  return tidy(((value - min) / (max - min)) * 100);
}

/** Whether `a ≥ b`, with two numbers within `EPSILON` counting as equal. */
export function atLeast(a: number, b: number): boolean {
  return a >= b - EPSILON;
}

/** Whether `a ≤ b`, with two numbers within `EPSILON` counting as equal. */
export function atMost(a: number, b: number): boolean {
  return a <= b + EPSILON;
}

/** A keyed score, as the ranking helpers take them. */
export interface KeyedScore {
  readonly key: string;
  readonly score: number;
}

/**
 * The keys from highest score to lowest, a tie keeping the order `scores` lists them in: the rule every test uses
 * when nothing else breaks a tie (a test's dimension order). Scores within `EPSILON` are ties.
 */
export function orderByScore(scores: readonly KeyedScore[]): string[] {
  return scores
    .map((entry, index) => ({ ...entry, index }))
    .sort((a, b) => (Math.abs(a.score - b.score) < EPSILON ? a.index - b.index : b.score - a.score))
    .map((entry) => entry.key);
}

/**
 * Each key's rank from the top, 0 for the highest, tied scores sharing the mean of the ranks they span (two keys
 * tied for first both get 0.5). Used where a rank feeds a formula, so a tie never favours the one listed first.
 */
export function averageRanks(scores: readonly KeyedScore[]): Map<string, number> {
  const sorted = [...scores].sort((a, b) => b.score - a.score);
  const same = (a: KeyedScore) => (b: KeyedScore) => Math.abs(a.score - b.score) < EPSILON;
  return new Map(
    sorted.map((entry) => [entry.key, (sorted.findIndex(same(entry)) + sorted.findLastIndex(same(entry))) / 2]),
  );
}

/**
 * Each key's place in a person's own profile, 1 for the highest, tied scores sharing the best place they span
 * (1, 2, 2, 4): the within-person position a report shows next to a percentile ("your 3rd highest of 30").
 */
export function placesInProfile(scores: readonly KeyedScore[]): Map<string, number> {
  const places = new Map<string, number>();
  for (const entry of scores) {
    places.set(entry.key, 1 + scores.filter((other) => other.score - entry.score > EPSILON).length);
  }
  return places;
}

/**
 * One score a result rests on, so a report can cite it ("Based on: imagination 4.25"): where it comes from
 * (`facet`, `domain`, `index`, `anchor`, `value`, `card`, `rater-count` …), its key and its value.
 */
export interface Evidence {
  readonly source: string;
  readonly key: string;
  readonly value: number;
}

/** An `Evidence` entry. */
export function cite(source: string, key: string, value: number): Evidence {
  return { source, key, value };
}
