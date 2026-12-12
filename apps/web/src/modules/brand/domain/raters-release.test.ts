import { describe, expect, it, vi } from 'vitest';
import { type RaterPool, parseRaterResults, pooledRaters, releaseRaters } from './raters-release';
import type { RatersResult } from './scoring-v2/perception';

/** A pooled result from `raters` people, as the scorer would make it. */
function scored(raters: number): RatersResult {
  return {
    released: true,
    raters,
    confidence: 'early',
    lowAcquaintance: false,
    meanAcquaintance: null,
    groups: [],
    merged: raters,
    wordThreshold: 2,
    johari: { open: [], blind: [], hidden: [], desiredNotVisible: [], desiredVisible: [] },
    topWords: [],
    evaluativeBlind: [],
    prediction: null,
    gapTable: [],
    highestOthers: null,
    basedOn: [],
  };
}

/** A closed round's pool of `responses` answers, as `brand_rater_results` gives it once read. */
function pool(responses: number): RaterPool {
  return { responses, groupKey: null, groups: [], questions: [] };
}

/** What `brand_rater_results` returns for a closed round of four answers with the synthetic form's questions. */
const RELEASED = {
  round: 'closed',
  released: true,
  responses: 4,
  minimum: 3,
  form: { key: 'perception-rater', version: 1 },
  group_key: 'circle',
  groups: ['desk'],
  questions: [
    { key: 'circle', kind: 'choice', answered: 4, options: [{ key: 'desk', count: 3 }], pooled: 1 },
    { key: 'years', kind: 'choice', answered: 4, options: [{ key: 'long', count: 4 }], pooled: 0 },
    { key: 'closeness', kind: 'scale', answered: 4, mean: 3.5 },
    {
      key: 'words',
      kind: 'pick',
      answered: 4,
      options: [
        { key: 'amber', count: 3 },
        { key: 'birch', count: 1 },
      ],
    },
    {
      key: 'marks',
      kind: 'rate',
      items: [
        {
          key: 'glow',
          rated: 4,
          unknown: 0,
          mean: 4.3,
          lowest: 2,
          highest: 6,
          groups: [{ group: 'desk', rated: 3, mean: 5 }],
        },
        { key: 'hum', rated: 2, unknown: 2, groups: [] },
      ],
    },
    { key: 'moment', kind: 'text', comments: ['Calm', 'Kind', 'Late', 'Bold'] },
  ],
};

describe('the round as the report reads it (#637)', () => {
  it('reads no round, an open one and a closed one under three as a count only', () => {
    expect(parseRaterResults({ round: 'none', released: false, responses: 0, minimum: 3 })).toEqual({
      status: 'none',
      answered: 0,
    });
    expect(parseRaterResults({ round: 'open', released: false, responses: 7, minimum: 3 })).toEqual({
      status: 'open',
      answered: 7,
    });
    expect(parseRaterResults({ round: 'closed', released: false, responses: 2, minimum: 3 })).toEqual({
      status: 'closed',
      answered: 2,
    });
  });

  it('reads a closed round of three or more with its pooled view', () => {
    const round = parseRaterResults(RELEASED);
    expect(round).toMatchObject({ status: 'closed', answered: 4, pool: { responses: 4, groupKey: 'circle' } });
    expect(round?.pool?.questions).toHaveLength(6);
  });

  it('refuses what isn’t a round: a released view of an open round, a broken count, or another shape', () => {
    expect(parseRaterResults({ ...RELEASED, round: 'open' })).toBeNull();
    expect(parseRaterResults({ round: 'open', released: false, responses: -1, minimum: 3 })).toBeNull();
    expect(parseRaterResults({ round: 'later', released: false, responses: 0, minimum: 3 })).toBeNull();
    expect(parseRaterResults({ ...RELEASED, questions: [{ key: 'x', kind: 'essay' }] })).toBeNull();
    expect(parseRaterResults(null)).toBeNull();
    expect(parseRaterResults('closed')).toBeNull();
  });

  it('turns a pooled view into what the perception scorer reads', () => {
    const round = parseRaterResults(RELEASED);
    expect(round?.pool && pooledRaters(round.pool)).toEqual({
      raters: 4,
      groups: [{ relationship: 'desk', raters: 3 }],
      words: { amber: 3, birch: 1 },
      ratings: {
        glow: { rated: 4, mean: 4.3, lowest: 2, highest: 6, groups: [{ relationship: 'desk', mean: 5 }] },
        hum: { rated: 2, groups: [] },
      },
      meanAcquaintance: 3.5,
    });
  });

  it('reads no groups, words or acquaintance from a form without those questions', () => {
    expect(pooledRaters(pool(3))).toEqual({ raters: 3, groups: [], words: {}, ratings: {}, meanAcquaintance: null });
  });
});

describe('the raters’ view (#621, #637)', () => {
  const read = () => vi.fn((pooled: { raters: number }) => scored(pooled.raters));

  it('is held with no round, or while the round is open, however many answered', () => {
    const scorer = read();
    expect(releaseRaters({ status: 'none', answered: 0 }, 3, scorer)).toEqual({
      shown: false,
      reason: 'no-round',
      answered: 0,
      needed: 3,
    });
    expect(releaseRaters({ status: 'open', answered: 10, pool: pool(10) }, 3, scorer)).toEqual({
      shown: false,
      reason: 'open',
      answered: 10,
      needed: 3,
    });
    expect(scorer).not.toHaveBeenCalled();
  });

  it('is held when the round closed with fewer than three answers, or fewer than the test asks', () => {
    const scorer = read();
    expect(releaseRaters({ status: 'closed', answered: 2, pool: pool(2) }, 3, scorer)).toMatchObject({
      shown: false,
      reason: 'too-few',
    });
    expect(releaseRaters({ status: 'closed', answered: 4, pool: pool(4) }, 5, scorer)).toMatchObject({
      shown: false,
      reason: 'too-few',
      needed: 5,
    });
    // A test can't lower the minimum below three.
    expect(releaseRaters({ status: 'closed', answered: 2, pool: pool(2) }, 1, scorer)).toMatchObject({ needed: 3 });
    expect(releaseRaters({ status: 'closed', answered: 2 }, undefined, scorer)).toMatchObject({ needed: 3 });
    expect(scorer).not.toHaveBeenCalled();
  });

  it('is held when a closed round brings no pooled view, or one the scorer holds, or from fewer people', () => {
    expect(releaseRaters({ status: 'closed', answered: 5 }, 3, read())).toMatchObject({
      shown: false,
      reason: 'too-few',
    });
    expect(releaseRaters({ status: 'closed', answered: 5, pool: pool(2) }, 3, read())).toMatchObject({ shown: false });
    expect(
      releaseRaters({ status: 'closed', answered: 5, pool: pool(5) }, 3, () => ({
        released: false,
        raters: 2,
        needed: 3,
      })),
    ).toMatchObject({ shown: false, reason: 'too-few' });
    expect(releaseRaters({ status: 'closed', answered: 5, pool: pool(5) }, 3, () => scored(2))).toMatchObject({
      shown: false,
    });
  });

  it('is shown once the round is closed with enough answers, scored from its pooled view', () => {
    const scorer = read();
    expect(releaseRaters({ status: 'closed', answered: 3, pool: pool(3) }, 3, scorer)).toEqual({
      shown: true,
      result: scored(3),
    });
    expect(scorer).toHaveBeenCalledWith({ raters: 3, groups: [], words: {}, ratings: {}, meanAcquaintance: null });
  });

  it('never counts a broken count as answers', () => {
    expect(releaseRaters({ status: 'open', answered: -4 }, 3, read())).toMatchObject({ answered: 0 });
    expect(releaseRaters({ status: 'closed', answered: 3.9, pool: pool(3) }, 3, read())).toMatchObject({
      shown: true,
    });
  });
});
