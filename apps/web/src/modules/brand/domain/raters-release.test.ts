import { describe, expect, it } from 'vitest';
import { releaseRaters } from './raters-release';
import type { RatersResult } from './scoring-v2/perception';

/** A pooled result from `raters` people, as a closed round would give it. */
function pooled(raters: number): RatersResult {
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

describe('the raters’ view (#621)', () => {
  it('is held with no round, or while the round is open, however many answered', () => {
    expect(releaseRaters({ status: 'none', answered: 0 }, 3)).toEqual({
      shown: false,
      reason: 'no-round',
      answered: 0,
      needed: 3,
    });
    expect(releaseRaters({ status: 'open', answered: 10, result: pooled(10) }, 3)).toEqual({
      shown: false,
      reason: 'open',
      answered: 10,
      needed: 3,
    });
  });

  it('is held when the round closed with fewer than three answers, or fewer than the test asks', () => {
    expect(releaseRaters({ status: 'closed', answered: 2, result: pooled(2) }, 3)).toMatchObject({
      shown: false,
      reason: 'too-few',
    });
    expect(releaseRaters({ status: 'closed', answered: 4, result: pooled(4) }, 5)).toMatchObject({
      shown: false,
      reason: 'too-few',
      needed: 5,
    });
    // A test can't lower the minimum below three.
    expect(releaseRaters({ status: 'closed', answered: 2, result: pooled(2) }, 1)).toMatchObject({ needed: 3 });
    expect(releaseRaters({ status: 'closed', answered: 2, result: pooled(2) }, undefined)).toMatchObject({ needed: 3 });
  });

  it('is held when a closed round brings no released result, or one from fewer people than it says', () => {
    expect(releaseRaters({ status: 'closed', answered: 5 }, 3)).toMatchObject({ shown: false, reason: 'too-few' });
    expect(
      releaseRaters({ status: 'closed', answered: 5, result: { released: false, raters: 2, needed: 3 } }, 3),
    ).toMatchObject({ shown: false });
    expect(releaseRaters({ status: 'closed', answered: 5, result: pooled(2) }, 3)).toMatchObject({ shown: false });
  });

  it('is shown once the round is closed with enough answers', () => {
    const result = pooled(3);
    expect(releaseRaters({ status: 'closed', answered: 3, result }, 3)).toEqual({ shown: true, result });
  });

  it('never counts a broken count as answers', () => {
    expect(releaseRaters({ status: 'open', answered: -4 }, 3)).toMatchObject({ answered: 0 });
    expect(releaseRaters({ status: 'closed', answered: 3.9, result: pooled(3) }, 3)).toMatchObject({ shown: true });
  });
});
