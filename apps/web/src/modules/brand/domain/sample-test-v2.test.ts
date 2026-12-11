import { describe, expect, it } from 'vitest';
import { levelKeysV2 } from './answers-v2';
import { PART_KINDS, parseInstrumentV2 } from './instrument-v2';
import { SAMPLE_PUBLIC_TEST, SAMPLE_TEST, SAMPLE_TEST_DEFINITION } from './sample-test-v2';

describe('the sample of the five tests’ pages (#617)', () => {
  it('fits the contract, and has every kind a person answers', () => {
    expect(parseInstrumentV2(SAMPLE_TEST_DEFINITION).ok).toBe(true);
    const kinds = new Set(SAMPLE_TEST.parts.map((p) => p.kind));
    for (const kind of PART_KINDS.filter((k) => k !== 'rater-form')) expect(kinds.has(kind)).toBe(true);
  });

  it('asks something more at advanced, and keeps its scoring key off the page', () => {
    expect(levelKeysV2(SAMPLE_PUBLIC_TEST, 'advanced').length).toBeGreaterThan(
      levelKeysV2(SAMPLE_PUBLIC_TEST, 'basic').length,
    );
    expect(JSON.stringify(SAMPLE_PUBLIC_TEST)).not.toMatch(/"dimension"|"points"|"reverse"/);
  });

  it('is synthetic: its links go to example.org, its words say Sample', () => {
    for (const reference of SAMPLE_TEST.references)
      expect(reference.url === '' || reference.url.startsWith('https://example.org/')).toBe(true);
    expect(SAMPLE_TEST.title).toMatch(/^Sample/);
  });
});
