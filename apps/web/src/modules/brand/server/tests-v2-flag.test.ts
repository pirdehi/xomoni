import { describe, expect, it } from 'vitest';
import { TESTS_V2_VARIABLE, testsV2Mode, testsV2On, testsV2SampleOn } from './tests-v2-flag';

describe('the five tests’ switch, BRAND_TESTS_V2 (#617)', () => {
  it('is on or sample only as written, off for anything else', () => {
    expect(TESTS_V2_VARIABLE).toBe('BRAND_TESTS_V2');
    expect(testsV2Mode({ BRAND_TESTS_V2: 'on' })).toBe('on');
    expect(testsV2Mode({ BRAND_TESTS_V2: 'sample' })).toBe('sample');
    for (const value of [undefined, '', 'ON', 'true', 'preview'])
      expect(testsV2Mode({ BRAND_TESTS_V2: value })).toBe('off');
  });

  it('shows the sample on a preview deployment when unset, never in production', () => {
    expect(testsV2Mode({ VERCEL_ENV: 'preview' })).toBe('sample');
    expect(testsV2Mode({ VERCEL_ENV: 'production' })).toBe('off');
    expect(testsV2Mode({ VERCEL_ENV: 'preview', BRAND_TESTS_V2: 'off' })).toBe('off');
  });

  it('opens the tests only when on, and the sample when on or sample', () => {
    expect(testsV2On({ BRAND_TESTS_V2: 'on' })).toBe(true);
    expect(testsV2On({ BRAND_TESTS_V2: 'sample' })).toBe(false);
    expect(testsV2SampleOn({ BRAND_TESTS_V2: 'on' })).toBe(true);
    expect(testsV2SampleOn({ BRAND_TESTS_V2: 'sample' })).toBe(true);
    expect(testsV2SampleOn({})).toBe(false);
  });
});
