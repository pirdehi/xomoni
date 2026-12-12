import { describe, expect, it } from 'vitest';
import {
  type EquityKey,
  type PerceptionKey,
  type PooledRaters,
  type RaterAnswer,
  type SelfView,
  brandEquity,
  ratersFromPool,
  ratersView,
  selfView,
  storyThemes,
  wordThreshold,
} from './perception';

const KEY: PerceptionKey = {
  attributes: [
    { key: 'vis', type: 'observable' },
    { key: 'bold', type: 'observable' },
    { key: 'exp', type: 'evaluative' },
    { key: 'orig', type: 'evaluative' },
    { key: 'purp', type: 'inner' },
  ],
  adjectives: [
    { key: 'w1' },
    { key: 'w2' },
    { key: 'w3' },
    { key: 'w4' },
    { key: 'w5', type: 'evaluative' },
    { key: 'w6', type: 'evaluative' },
    { key: 'w7' },
    { key: 'w8' },
  ],
  scale: { min: 1, max: 7 },
};

const SELF: SelfView = {
  seenNow: ['w3', 'w1', 'w2', 'unknown'],
  want: ['w1', 'w4', 'w7'],
  ratings: {
    vis: { now: 3, want: 6 },
    bold: { now: 2, want: 4 },
    exp: { now: 4, want: 6 },
    orig: { now: 5, want: 5 },
    purp: { now: 6, want: 6 },
  },
  predicted: ['w1', 'w2', 'w5', 'w7', 'w8'],
};

/** A rater with these words and ratings. */
function rater(
  adjectives: string[],
  ratings: RaterAnswer['ratings'],
  relationship = 'work',
  acquaintance = 4,
): RaterAnswer {
  return { relationship, acquaintance, adjectives, ratings };
}

describe('selfView', () => {
  it('splits the words into keep, grow into and let go, in the list’s order, ignoring words off the list', () => {
    const result = selfView(KEY, SELF);
    expect(result).toMatchObject({ keep: ['w1'], growInto: ['w4', 'w7'], letGo: ['w2', 'w3'] });
  });

  it('lists the three largest gaps of 2 or more, ties going evaluative, then observable, then inner', () => {
    const result = selfView(KEY, SELF);
    expect(result.gaps.map((g) => [g.attribute, g.gap])).toEqual([
      ['vis', 3],
      ['exp', 2],
      ['bold', 2],
    ]);
  });

  it('falls back to the largest gap of 1, or none', () => {
    const one = selfView(KEY, {
      ...SELF,
      ratings: { vis: { now: 3, want: 4 }, purp: { now: 2, want: 3 }, exp: { now: 5, want: 4 } },
    });
    expect(one.gaps.map((g) => g.attribute)).toEqual(['vis']);
    expect(selfView(KEY, { ...SELF, ratings: { vis: { now: 4, want: 4 } } }).gaps).toEqual([]);
  });

  it('names the three hypotheses and the highest attribute now', () => {
    const result = selfView(KEY, SELF);
    expect(result.hypotheses).toEqual({ keepWord: 'w1', evaluativeGap: 'exp', growWord: 'w4' });
    expect(result.topNow).toBe('purp');
  });

  it('skips ratings off the scale and leaves out what nothing feeds', () => {
    const result = selfView(KEY, { seenNow: [], want: [], ratings: { vis: { now: 0, want: 8 }, exp: { now: 3 } } });
    expect(result).toMatchObject({
      gaps: [],
      hypotheses: { keepWord: null, evaluativeGap: null, growWord: null },
      topNow: null,
    });
  });
});

describe('wordThreshold', () => {
  it('needs 2 raters for 3 to 8, and 3 for 9 or 10', () => {
    expect([3, 4, 8, 9, 10].map(wordThreshold)).toEqual([2, 2, 2, 3, 3]);
  });
});

describe('ratersView', () => {
  const three = [
    rater(['w1', 'w2', 'w5', 'w5'], { vis: 5, bold: 3, exp: 6, orig: 1, purp: 4 }),
    rater(['w1', 'w5', 'w8'], { vis: 5, bold: 3, exp: 6, orig: 5, purp: 4 }),
    rater(['w1', 'w3', 'w6'], { vis: 5, bold: null, exp: 6, orig: 6, purp: 5 }),
  ];

  it('releases nothing from raters under three', () => {
    expect(ratersView(KEY, SELF, three.slice(0, 2))).toEqual({ released: false, raters: 2, needed: 3 });
  });

  it('builds the Johari panes with the counting rule', () => {
    const result = ratersView(KEY, SELF, three);
    if (!result.released) throw new Error('expected released');
    expect(result.wordThreshold).toBe(2);
    expect(result.johari).toEqual({
      open: [{ word: 'w1', count: 3 }],
      blind: [{ word: 'w5', count: 2 }],
      hidden: [
        { word: 'w2', count: 1 },
        { word: 'w3', count: 1 },
      ],
      desiredNotVisible: [
        { word: 'w4', count: 0 },
        { word: 'w7', count: 0 },
      ],
      desiredVisible: [{ word: 'w1', count: 3 }],
    });
    expect(result.topWords).toEqual([
      { word: 'w1', count: 3 },
      { word: 'w5', count: 2 },
    ]);
    expect(result.evaluativeBlind).toEqual(['w5']);
  });

  it('reads the prediction: hits among the predicted words that count', () => {
    const result = ratersView(KEY, SELF, three);
    expect(result.released && result.prediction).toEqual({ hits: 2, of: 5, reading: 'part' });
    const none = ratersView(KEY, { ...SELF, predicted: ['w8'] }, three);
    expect(none.released && none.prediction).toEqual({ hits: 0, of: 1, reading: 'differently' });
    const twice = ['w1', 'w2', 'w3', 'w5'];
    const well = ratersView(KEY, { ...SELF, predicted: ['w1', 'w2', 'w3', 'w5', 'w8'] }, [
      ...three,
      rater(twice, {}),
      rater(twice, {}),
    ]);
    expect(well.released && well.prediction).toEqual({ hits: 4, of: 5, reading: 'well' });
    const repeated = ratersView(KEY, { ...SELF, predicted: ['w1', 'w1'] }, three);
    expect(repeated.released && repeated.prediction).toMatchObject({ hits: 1, of: 1 }); // a word counts once
    expect(ratersView(KEY, { ...SELF, predicted: undefined }, three)).toMatchObject({ prediction: null });
  });

  it('flags each gap row with three ratings or more, and orders growth gaps first, largest first', () => {
    const result = ratersView(KEY, SELF, three);
    if (!result.released) throw new Error('expected released');
    const rows = Object.fromEntries(result.gapTable.map((row) => [row.attribute, row]));
    expect(rows.vis).toMatchObject({ others: 5, n: 3, enough: true, flags: ['seen-more', 'growth'], trust: 'others' });
    expect(rows.bold).toMatchObject({ others: 3, n: 2, enough: false, flags: [] }); // "Can't say" doesn't count
    expect(rows.exp).toMatchObject({ others: 6, flags: ['seen-more'] });
    expect(rows.orig).toMatchObject({ others: 4, spread: { min: 1, max: 6 }, flags: ['seen-less', 'growth', 'split'] });
    expect(rows.purp).toMatchObject({ others: 4.333333333, trust: 'self', flags: ['feel-more-than-show', 'growth'] });
    // Growth: purp 1.67, vis 1, orig 1 (evaluative first); then the other flagged (exp); then the rest (bold).
    expect(result.gapTable.map((row) => row.attribute)).toEqual(['purp', 'orig', 'vis', 'exp', 'bold']);
    expect(result.highestOthers).toBe('exp');
  });

  it('shows a relationship group only with three raters, merging the rest unlabelled', () => {
    const raters = [...three, rater(['w1'], { vis: 1 }, 'client'), rater(['w1'], { vis: 3 }, 'client')];
    const result = ratersView(KEY, SELF, raters);
    if (!result.released) throw new Error('expected released');
    expect(result.groups).toEqual([{ relationship: 'work', raters: 3 }]);
    expect(result.merged).toBe(2);
    expect(result.gapTable.find((r) => r.attribute === 'vis')?.groups).toEqual([{ relationship: 'work', mean: 5 }]);
  });

  it('labels confidence by the number of raters, one lower when most know the work barely or a little', () => {
    const many = (count: number, acquaintance = 4) =>
      Array.from({ length: count }, () => rater(['w1'], {}, 'work', acquaintance));
    const label = (raters: RaterAnswer[]) => {
      const result = ratersView(KEY, SELF, raters);
      return result.released ? result.confidence : null;
    };
    expect([3, 4, 5, 7, 8, 10].map((n) => label(many(n)))).toEqual([
      'early',
      'early',
      'moderate',
      'moderate',
      'firmer',
      'firmer',
    ]);
    expect(label(many(8, 2))).toBe('moderate');
    expect(label(many(5, 1))).toBe('early');
    expect(label(many(3, 2))).toBe('early');
    const half = [...many(2, 2), ...many(2, 5), rater(['w1'], {}, 'work', 3)];
    expect(label(half)).toBe('moderate'); // two of five is not more than half
  });

  it('uses three raters per word from nine raters on', () => {
    const nine = Array.from({ length: 9 }, (_, i) => rater(i < 2 ? ['w8', 'w1'] : ['w1'], {}));
    const result = ratersView(KEY, SELF, nine);
    expect(result.released && result.johari.blind).toEqual([]);
  });
});

describe('ratersFromPool (#637)', () => {
  /** The database's pooled view of `three` (ratersView's), as `brand_rater_aggregate` would give it. */
  const POOL: PooledRaters = {
    raters: 3,
    groups: [{ relationship: 'work', raters: 3 }],
    words: { w1: 3, w5: 2, w2: 1, w3: 1, w6: 1, w8: 1 },
    ratings: {
      vis: { rated: 3, mean: 5, lowest: 5, highest: 5, groups: [{ relationship: 'work', mean: 5 }] },
      bold: { rated: 2, groups: [] },
      exp: { rated: 3, mean: 6, lowest: 6, highest: 6, groups: [{ relationship: 'work', mean: 6 }] },
      orig: { rated: 3, mean: 4, lowest: 1, highest: 6, groups: [{ relationship: 'work', mean: 4 }] },
      purp: { rated: 3, mean: 4.3, lowest: 4, highest: 5, groups: [{ relationship: 'work', mean: 4.3 }] },
    },
    meanAcquaintance: 4,
  };
  const three = [
    rater(['w1', 'w2', 'w5'], { vis: 5, bold: 3, exp: 6, orig: 1, purp: 4 }),
    rater(['w1', 'w5', 'w8'], { vis: 5, bold: 3, exp: 6, orig: 5, purp: 4 }),
    rater(['w1', 'w3', 'w6'], { vis: 5, bold: null, exp: 6, orig: 6, purp: 5 }),
  ];

  it('releases nothing under three, whatever the pool holds', () => {
    expect(ratersFromPool(KEY, SELF, { ...POOL, raters: 2 })).toEqual({ released: false, raters: 2, needed: 3 });
    expect(ratersFromPool(KEY, SELF, { ...POOL, raters: -1 })).toEqual({ released: false, raters: 0, needed: 3 });
  });

  it('reads the same panes, prediction, flags and order as each rater’s answers would give', () => {
    const pooled = ratersFromPool(KEY, SELF, POOL);
    const each = ratersView(KEY, SELF, three);
    if (!pooled.released || !each.released) throw new Error('expected released');
    expect(pooled.johari).toEqual(each.johari);
    expect(pooled.topWords).toEqual(each.topWords);
    expect(pooled.evaluativeBlind).toEqual(each.evaluativeBlind);
    expect(pooled.prediction).toEqual(each.prediction);
    expect(pooled.gapTable.map((r) => [r.attribute, r.flags])).toEqual(
      each.gapTable.map((r) => [r.attribute, r.flags]),
    );
    expect(pooled.highestOthers).toBe(each.highestOthers);
    expect(pooled.groups).toEqual(each.groups);
    expect(pooled.merged).toBe(0);
    expect(pooled.confidence).toBe('early');
    expect(pooled.meanAcquaintance).toBe(4);
  });

  it('never shows or flags an attribute fewer than three rated, even if the pool brought a mean', () => {
    const pooled = ratersFromPool(KEY, SELF, {
      ...POOL,
      ratings: { ...POOL.ratings, bold: { rated: 2, mean: 7, lowest: 7, highest: 7, groups: [] } },
    });
    const bold = pooled.released ? pooled.gapTable.find((r) => r.attribute === 'bold') : undefined;
    expect(bold).toMatchObject({ others: null, spread: null, n: 2, enough: false, flags: [] });
    expect(bold?.groups).toEqual([{ relationship: 'work', mean: null }]);
  });

  it('flags a split view from the pooled range, and leaves out an attribute nobody rated', () => {
    const pooled = ratersFromPool(KEY, SELF, { ...POOL, ratings: { orig: POOL.ratings.orig } });
    if (!pooled.released) throw new Error('expected released');
    expect(pooled.gapTable.find((r) => r.attribute === 'orig')).toMatchObject({
      others: 4,
      spread: { min: 1, max: 6 },
      flags: ['seen-less', 'growth', 'split'],
    });
    expect(pooled.gapTable.find((r) => r.attribute === 'vis')).toMatchObject({ others: null, n: 0, flags: [] });
  });

  it('ignores words off the list, broken counts, means off the scale and groups under three', () => {
    const pooled = ratersFromPool(KEY, SELF, {
      ...POOL,
      raters: 5,
      words: { w1: 3, nowhere: 5, w2: 2.5, w4: -1 },
      groups: [
        { relationship: 'work', raters: 3 },
        { relationship: 'client', raters: 2 },
      ],
      ratings: { vis: { rated: 3, mean: 9, lowest: 0, highest: 9, groups: [] } },
    });
    if (!pooled.released) throw new Error('expected released');
    expect(pooled.topWords).toEqual([{ word: 'w1', count: 3 }]);
    expect(pooled.groups).toEqual([{ relationship: 'work', raters: 3 }]);
    expect(pooled.merged).toBe(2);
    expect(pooled.gapTable.find((r) => r.attribute === 'vis')).toMatchObject({ others: null, spread: null, flags: [] });
  });

  it('lowers the confidence when the raters’ mean knowledge of the work is at most “a little”', () => {
    const label = (meanAcquaintance: number | null, raters = 8) => {
      const result = ratersFromPool(KEY, SELF, { ...POOL, raters, meanAcquaintance });
      return result.released ? [result.confidence, result.lowAcquaintance] : null;
    };
    expect(label(4)).toEqual(['firmer', false]);
    expect(label(2)).toEqual(['moderate', true]);
    expect(label(2.1)).toEqual(['firmer', false]);
    expect(label(null)).toEqual(['firmer', false]);
    expect(label(1.5, 5)).toEqual(['early', true]);
  });
});

describe('storyThemes', () => {
  it('shows a theme carried by stories from two raters or more, most stories first', () => {
    const result = storyThemes([
      { rater: 'r1', themes: ['clarity', 'warmth'] },
      { rater: 'r2', themes: ['warmth', 'warmth'] },
      { rater: 'r3', themes: ['clarity', 'warmth'] },
      { rater: 'r1', themes: ['drive'] },
      { rater: 'r1', themes: ['drive', 'voice'] },
    ]);
    expect(result.shown).toEqual([
      { theme: 'warmth', stories: 3, raters: 3 },
      { theme: 'clarity', stories: 2, raters: 2 },
    ]);
    expect(result.alsoMentioned).toEqual(['drive', 'voice']);
  });
});

describe('brandEquity', () => {
  const key: EquityKey = {
    scale: { min: 1, max: 5 },
    dimensions: ['appeal', 'difference'],
    items: [
      { key: 'e1', dimension: 'appeal' },
      { key: 'e2', dimension: 'appeal' },
      { key: 'e3', dimension: 'appeal', reverse: true },
      { key: 'e4', dimension: 'difference' },
      { key: 'e5', dimension: 'difference' },
      { key: 'e6', dimension: 'difference' },
    ],
  };

  it('scores each dimension on 0–100 with two thirds of its items, reverse keys counted', () => {
    expect(brandEquity(key, { e1: 5, e2: 5, e3: 1, e4: 3, e5: 3 })).toEqual([
      { key: 'appeal', self: 100, raters: null, gapToCheck: false },
      { key: 'difference', self: 50, raters: null, gapToCheck: false },
    ]);
    expect(brandEquity(key, { e1: 5 })[0]?.self).toBeNull();
  });

  it('sets each bar beside the raters’ view of its linked attributes, a gap of more than 25 points to check', () => {
    const raters = ratersView(KEY, SELF, [
      rater([], { vis: 4, exp: 4, orig: 1 }),
      rater([], { vis: 4, exp: 4, orig: 1 }),
      rater([], { vis: 4, exp: 4 }),
    ]);
    const result = brandEquity(key, { e1: 5, e2: 5, e3: 1, e4: 4, e5: 4, e6: 4 }, raters, {
      appeal: ['vis', 'exp'],
      difference: ['orig'],
    });
    expect(result).toEqual([
      { key: 'appeal', self: 100, raters: 50, gapToCheck: true },
      { key: 'difference', self: 75, raters: null, gapToCheck: false }, // orig has only two ratings
    ]);
  });
});

describe('ratersView and selfView: ties', () => {
  it('orders tied words by the list, and tied gaps by type, then attribute order', () => {
    const raters = [rater(['w4', 'w2'], {}), rater(['w2', 'w4'], {}), rater([], {})];
    const result = ratersView(KEY, { ...SELF, seenNow: [] }, raters);
    expect(result.released && result.johari.blind.map((w) => w.word)).toEqual(['w2', 'w4']);
    const gaps = selfView(KEY, {
      ...SELF,
      ratings: { vis: { now: 1, want: 3 }, purp: { now: 1, want: 3 }, orig: { now: 1, want: 3 } },
    });
    expect(gaps.gaps.map((g) => g.attribute)).toEqual(['orig', 'vis', 'purp']);
  });

  it('orders tied growth gaps evaluative first, and names the first of tied highest attributes', () => {
    const raters = Array.from({ length: 3 }, () => rater([], { vis: 4, exp: 4 }));
    const result = ratersView(
      KEY,
      { ...SELF, ratings: { vis: { now: 4, want: 6 }, exp: { now: 4, want: 6 } } },
      raters,
    );
    if (!result.released) throw new Error('expected released');
    expect(result.gapTable.slice(0, 2).map((r) => r.attribute)).toEqual(['exp', 'vis']);
    expect(result.highestOthers).toBe('vis');
  });
});

describe('storyThemes: ties', () => {
  it('keeps the first-met theme first among equal counts', () => {
    const result = storyThemes([
      { rater: 'r1', themes: ['b', 'a'] },
      { rater: 'r2', themes: ['a', 'b'] },
    ]);
    expect(result.shown.map((t) => t.theme)).toEqual(['b', 'a']);
  });
});
