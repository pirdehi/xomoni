import { describe, expect, it } from 'vitest';
import { type BrandAiFailure, FAILURE_KINDS, isTransient } from './failures';

describe('isTransient (#540)', () => {
  it('says trying again later may help when the model was busy, slow, briefly down or unusable', () => {
    const transient: BrandAiFailure[] = [
      { kind: 'rate_limited', retryAfterMs: null },
      { kind: 'timeout' },
      { kind: 'upstream', status: 503, code: null },
      { kind: 'upstream', status: null, code: 'network' },
      { kind: 'invalid_output', problem: 'not JSON' },
      { kind: 'unsafe_output' },
    ];
    for (const failure of transient) expect(isTransient(failure), failure.kind).toBe(true);
  });

  it("says it won't when a quota, a filter, a size, the budget, the request or the setup is the cause", () => {
    const lasting: BrandAiFailure[] = [
      { kind: 'quota_exhausted', code: '1308' },
      { kind: 'content_filtered' },
      { kind: 'upstream', status: 401, code: '1000' },
      { kind: 'unauthenticated' },
      { kind: 'bad_request', problem: 'not a section key' },
      { kind: 'too_large', size: 40_000, limit: 32_000 },
      { kind: 'budget_exhausted', limit: 60 },
      { kind: 'unavailable', reason: 'not_configured' },
    ];
    for (const failure of lasting) expect(isTransient(failure), failure.kind).toBe(false);
  });

  it('lists every kind once', () => {
    expect(new Set(FAILURE_KINDS).size).toBe(FAILURE_KINDS.length);
    expect(FAILURE_KINDS).toHaveLength(12);
  });
});
