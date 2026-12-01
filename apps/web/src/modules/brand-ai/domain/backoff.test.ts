import { describe, expect, it } from 'vitest';
import { DEFAULT_BACKOFF, backoffDelay, retryAfterMs } from './backoff';

describe('backoffDelay (#540)', () => {
  const policy = { maxAttempts: 4, baseMs: 1_000, capMs: 8_000 };

  it('doubles each step, with at least half of it for sure', () => {
    expect(backoffDelay(1, policy, () => 0)).toBe(500);
    expect(backoffDelay(2, policy, () => 0)).toBe(1_000);
    expect(backoffDelay(3, policy, () => 0)).toBe(2_000);
  });

  it('draws the other half from the random number, so servers that failed together spread apart', () => {
    expect(backoffDelay(1, policy, () => 0.5)).toBe(750);
    expect(backoffDelay(1, policy, () => 0.999)).toBe(1_000);
    const delays = new Set([0.1, 0.4, 0.7].map((draw) => backoffDelay(2, policy, () => draw)));
    expect(delays.size).toBe(3);
  });

  it('never waits longer than the cap, however many tries failed', () => {
    expect(backoffDelay(10, policy, () => 0.999)).toBe(7_996);
    expect(backoffDelay(10, policy, () => 0)).toBe(4_000);
  });

  it("takes a server's Retry-After as a floor, never shortening it", () => {
    expect(backoffDelay(1, policy, () => 0, 3_000)).toBe(3_000);
    expect(backoffDelay(3, policy, () => 0.5, 100)).toBe(3_000);
    expect(backoffDelay(1, policy, () => 0, null)).toBe(500);
  });

  it('defaults to four tries about 1, 2 and 4 seconds apart', () => {
    expect(DEFAULT_BACKOFF).toEqual({ maxAttempts: 4, baseMs: 1_000, capMs: 8_000 });
  });
});

describe('retryAfterMs (#540)', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');

  it('reads whole seconds', () => {
    expect(retryAfterMs('3', now)).toBe(3_000);
    expect(retryAfterMs(' 0 ', now)).toBe(0);
  });

  it('reads an HTTP date from now on', () => {
    expect(retryAfterMs('Tue, 01 Dec 2026 12:00:05 GMT', now)).toBe(5_000);
  });

  it('caps a long wait at a minute', () => {
    expect(retryAfterMs('3600', now)).toBe(60_000);
    expect(retryAfterMs('Wed, 02 Dec 2026 12:00:00 GMT', now)).toBe(60_000);
  });

  it('ignores an absent, unreadable or past value', () => {
    expect(retryAfterMs(null, now)).toBeNull();
    expect(retryAfterMs('soon', now)).toBeNull();
    expect(retryAfterMs('-2', now)).toBeNull();
    expect(retryAfterMs('Mon, 30 Nov 2026 12:00:00 GMT', now)).toBeNull();
  });
});
