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

  it('asks the visual section for its palette and its two fonts, and says what it missed (#566)', () => {
    const palette = {
      type: 'swatches',
      items: ['#1F2937', '#FAFAF7', '#2563EB', '#6B8F71'].map((hex, i) => ({ name: `Colour ${String(i)}`, hex })),
    };
    const fonts = { type: 'typography', heading: { font: 'Fraunces', why: 'Soft.' }, body: { font: 'Inter' } };
    const visual = (blocks: unknown[]) => ({ key: 'visual', title: 'Visual direction', blocks });
    expect(BRAND_OUTPUT_VALIDATORS.section('visual')(visual([palette, fonts]))).toEqual({
      ok: true,
      value: visual([palette, fonts]),
    });
    expect(BRAND_OUTPUT_VALIDATORS.section('visual')(visual([palette]))).toEqual({
      ok: false,
      problem: 'blocks: The visual section has exactly one typography block, a heading font and a body font.',
    });
    expect(
      BRAND_OUTPUT_VALIDATORS.section('visual')(visual([{ ...palette, items: palette.items.slice(0, 2) }, fonts])),
    ).toEqual({
      ok: false,
      problem: 'blocks: The palette has 4 to 6 colours, not 2.',
    });
    // A font outside the list is the contract's problem first.
    expect(
      BRAND_OUTPUT_VALIDATORS.section('visual')(visual([palette, { ...fonts, body: { font: 'Comic Sans' } }])),
    ).toEqual({ ok: false, problem: 'blocks.1.body.font: Choose a font from the list.' });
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

  it('checks a report’s narrative against the facts it was asked from, naming paths only (#636)', () => {
    const report = {
      test: 'personality',
      level: 'basic',
      title: 'T',
      sections: [
        {
          key: 'domains',
          title: 'Your domains',
          facts: [
            {
              id: 'f1',
              kind: 'score',
              says: 'Fixture Sky: 3.0 of 5',
              based_on: ['Fixture Sky: 3.0 of 5'],
              names: ['Fixture Sky'],
            },
          ],
        },
      ],
    };
    const validate = BRAND_OUTPUT_VALIDATORS.report({ report });
    const good = { summary: [{ text: 'Fixture Sky sits at 3.0 of 5.', facts: ['f1'] }], sections: [] };
    expect(validate(good)).toEqual({ ok: true, value: good });
    const bad = validate({
      summary: [{ text: 'Fixture Sky is at the 97th percentile.', facts: ['f2'] }],
      sections: [],
    });
    expect(bad).toEqual({ ok: false, problem: 'summary.0.facts: no fact "f2"' });
    expect(BRAND_OUTPUT_VALIDATORS.report({})(good)).toEqual({
      ok: false,
      problem: 'the report’s facts could not be read',
    });
  });
});
