import { describe, expect, it } from 'vitest';
import { slidingWindowLimiter } from './rate-limit';

describe('slidingWindowLimiter (#541)', () => {
  it('allows the limit in a window, then says how long to wait', () => {
    let now = 1_000;
    const allow = slidingWindowLimiter({ limit: 3, windowMs: 60_000, now: () => now });
    expect([allow('ada'), allow('ada'), allow('ada')]).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    now += 10_000;
    expect(allow('ada')).toEqual({ ok: false, retryAfterMs: 50_000 });
  });

  it('slides: each write leaves the window a window after it was made', () => {
    let now = 0;
    const allow = slidingWindowLimiter({ limit: 2, windowMs: 1_000, now: () => now });
    allow('ada');
    now = 500;
    allow('ada');
    now = 999;
    expect(allow('ada').ok).toBe(false);
    now = 1_000;
    expect(allow('ada').ok).toBe(true);
    expect(allow('ada').ok).toBe(false);
    now = 1_500;
    expect(allow('ada').ok).toBe(true);
  });

  it('counts each person apart', () => {
    const allow = slidingWindowLimiter({ limit: 1, windowMs: 60_000, now: () => 0 });
    expect(allow('ada').ok).toBe(true);
    expect(allow('ada').ok).toBe(false);
    expect(allow('grace').ok).toBe(true);
  });

  it('forgets the person written to longest ago beyond what it remembers', () => {
    const allow = slidingWindowLimiter({ limit: 1, windowMs: 60_000, now: () => 0, remembered: 2 });
    allow('ada');
    allow('grace');
    allow('linus');
    expect(allow('ada').ok).toBe(true);
    expect(allow('linus').ok).toBe(false);
  });

  it('uses the real clock by default', () => {
    const allow = slidingWindowLimiter({ limit: 1, windowMs: 60_000 });
    expect(allow('ada').ok).toBe(true);
    const refused = allow('ada');
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.retryAfterMs).toBeGreaterThan(59_000);
  });
});
