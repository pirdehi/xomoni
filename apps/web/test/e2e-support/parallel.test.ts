import { describe, expect, it } from 'vitest';
import { ALONE, ALONE_TAG, MAX_WORKERS, WORKERS_ENV, websiteWorkers } from '../../e2e/support/parallel';
import { FAKE_POLAR } from '../../e2e/support/polar';
import { WEBSITE_WORKERS } from '../../../../tooling/ci-changes-lib.mjs';
import { ALONE_TAG as SHARDS_ALONE_TAG } from '../../../../tooling/e2e-shards-lib.mjs';

// The website's browser tests side by side (#651): how many workers, and the locks of the tests that touch what a
// shard's tests share.

describe("the website tests' workers", () => {
  it('is one on a developer’s computer, when XOMONI_E2E_WORKERS is unset or empty', () => {
    expect(websiteWorkers(undefined, false)).toBe(1);
    expect(websiteWorkers('', false)).toBe(1);
    expect(websiteWorkers('  ', false)).toBe(1);
  });

  it('is WEBSITE_WORKERS on CI, the number the shards are balanced for', () => {
    expect(WEBSITE_WORKERS).toBeGreaterThan(1);
    expect(WEBSITE_WORKERS).toBeLessThanOrEqual(MAX_WORKERS);
    expect(websiteWorkers(undefined, true)).toBe(WEBSITE_WORKERS);
  });

  it('is XOMONI_E2E_WORKERS when set, from one to the most, on CI or not', () => {
    expect(websiteWorkers('1', true)).toBe(1);
    expect(websiteWorkers('3', false)).toBe(3);
    expect(websiteWorkers(` ${String(MAX_WORKERS)} `, true)).toBe(MAX_WORKERS);
  });

  it('fails the run on anything else, rather than guessing', () => {
    for (const bad of ['0', '-2', '2.5', 'four', '3 workers', String(MAX_WORKERS + 1), '1e1'])
      expect(() => websiteWorkers(bad, true), bad).toThrow(new RegExp(`^${WORKERS_ENV} is`));
  });
});

describe('the locks of the tests that share a shard’s state', () => {
  it('runs an ALONE test only while no other runs, tagged so the shards’ balance finds it in the log', () => {
    expect(ALONE).toEqual({ tag: '@alone', lock: '-exclusive-' });
    expect(ALONE_TAG).toBe(SHARDS_ALONE_TAG);
  });

  it('runs the fake Polar’s tests one at a time, under a lock of their own rather than alone', () => {
    expect(FAKE_POLAR).toEqual({ lock: 'fake-polar' });
    expect(FAKE_POLAR.lock).not.toBe(ALONE.lock);
  });
});
