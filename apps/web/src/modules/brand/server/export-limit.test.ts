import { describe, expect, it } from 'vitest';
import { windowLimiter } from './export-limit';

const MINUTE = 60_000;

describe('windowLimiter (#547)', () => {
  it('lets each person download 5 times in any 10 minutes by default', () => {
    let now = 0;
    const allow = windowLimiter(undefined, undefined, () => now);
    for (let i = 0; i < 5; i++) {
      expect(allow('ada')).toEqual({ allowed: true });
      now += MINUTE;
    }
    // Five in the last ten minutes: the oldest, at 0, leaves the window at 10 minutes.
    expect(allow('ada')).toEqual({ allowed: false, retryAfterMs: 5 * MINUTE });
    expect(allow('bob')).toEqual({ allowed: true });
    now = 10 * MINUTE - 1;
    expect(allow('ada')).toEqual({ allowed: false, retryAfterMs: 1 });
    now = 10 * MINUTE;
    expect(allow('ada')).toEqual({ allowed: true });
  });

  it('doesn’t count a refused attempt, so waiting is always enough', () => {
    let now = 0;
    const allow = windowLimiter(1, MINUTE, () => now);
    expect(allow('ada').allowed).toBe(true);
    for (let i = 0; i < 10; i++) {
      now += 1000;
      expect(allow('ada').allowed).toBe(false);
    }
    now = MINUTE;
    expect(allow('ada').allowed).toBe(true);
  });

  it('remembers a bounded number of people, forgetting the one heard from longest ago first', () => {
    const allow = windowLimiter(1, MINUTE, () => 0);
    for (let i = 0; i <= 10_000; i++) allow(`p${String(i)}`);
    expect(allow('p0').allowed).toBe(true);
    expect(allow('p10000').allowed).toBe(false);
  });
});
