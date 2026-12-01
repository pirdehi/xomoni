import { describe, expect, it } from 'vitest';
import { BRAND_OUTPUT_VALIDATORS } from './validators';

describe("the gateway's output validators (#540)", () => {
  it("checks a section with the brand module's own schema", () => {
    const section = { key: 'voice', title: 'Voice', blocks: [{ type: 'paragraph', text: 'Warm.' }] };
    expect(BRAND_OUTPUT_VALIDATORS.section('voice')(section)).toEqual({ ok: true, value: section });
    expect(BRAND_OUTPUT_VALIDATORS.section('voice')({ ...section, blocks: [{ type: 'image' }] })).toMatchObject({
      ok: false,
      problem: expect.stringContaining('blocks.0') as string,
    });
    expect(BRAND_OUTPUT_VALIDATORS.section('cover')(section)).toEqual({
      ok: false,
      problem: 'key: Expected the section "cover".',
    });
    expect(BRAND_OUTPUT_VALIDATORS.section('appendix')(section)).toEqual({
      ok: false,
      problem: 'no section "appendix"',
    });
  });

  it('checks an analysis as its kind, a title and its blocks', () => {
    const analysis = { key: 'archetype', title: 'Your archetype', blocks: [{ type: 'list', items: ['Sage'] }] };
    expect(BRAND_OUTPUT_VALIDATORS.analysis('archetype')(analysis)).toEqual({ ok: true, value: analysis });
    expect(BRAND_OUTPUT_VALIDATORS.analysis('archetype')({ blocks: [] }).ok).toBe(false);
  });

  it("knows the brand book's 20 sections", () => {
    expect(BRAND_OUTPUT_VALIDATORS.isSectionKey('promise-proof')).toBe(true);
    expect(BRAND_OUTPUT_VALIDATORS.isSectionKey('appendix')).toBe(false);
  });
});
