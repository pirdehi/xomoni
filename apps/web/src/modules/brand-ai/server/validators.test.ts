import { describe, expect, it } from 'vitest';
import { BRAND_OUTPUT_VALIDATORS } from './validators';

describe("the gateway's output validators (#540)", () => {
  it('checks a section against the block schema', () => {
    const section = { key: 'voice', title: 'Voice', blocks: [{ type: 'paragraph', text: 'Warm.' }] };
    expect(BRAND_OUTPUT_VALIDATORS.section('voice')(section)).toEqual({ ok: true, value: section });
    expect(BRAND_OUTPUT_VALIDATORS.section('voice')({ ...section, blocks: [] }).ok).toBe(false);
  });

  it('checks an analysis as a title and its blocks', () => {
    const analysis = { title: 'Your archetype', blocks: [{ type: 'list', items: ['Sage'] }] };
    expect(BRAND_OUTPUT_VALIDATORS.analysis('archetype')(analysis)).toEqual({ ok: true, value: analysis });
    expect(BRAND_OUTPUT_VALIDATORS.analysis('archetype')({ blocks: [] }).ok).toBe(false);
  });
});
