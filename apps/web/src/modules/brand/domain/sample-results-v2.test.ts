import { describe, expect, it } from 'vitest';
import { TEST_KEYS, publicInstrumentV2 } from './instrument-v2';
import { sampleResultInputV2, sampleTestV2 } from './sample-results-v2';

describe('the results sample (#621)', () => {
  it('has one test of each kind that passes the contract, with a report key and made-up answers', () => {
    for (const key of TEST_KEYS) {
      const test = sampleTestV2(key);
      expect(test.key).toBe(key);
      expect(test.title).toMatch(/^Sample: /);
      const input = sampleResultInputV2(key, 'advanced');
      expect(Object.keys(input.answers).length).toBeGreaterThan(0);
      expect(input.level).toBe('advanced');
      expect(sampleResultInputV2(key, 'basic').level).toBe('basic');
    }
  });

  it('links only to example.org, and keeps its report key out of what a person sees', () => {
    for (const key of TEST_KEYS) {
      const test = sampleTestV2(key);
      for (const r of test.references) expect(r.url === '' || r.url.startsWith('https://example.org/')).toBe(true);
      expect(JSON.stringify(publicInstrumentV2(test))).not.toContain('"report"');
    }
  });

  it('gives each take its own id', () => {
    const ids = TEST_KEYS.map((key) => sampleResultInputV2(key, 'basic').sessionId);
    expect(new Set(ids).size).toBe(TEST_KEYS.length);
  });
});
