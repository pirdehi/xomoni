import { describe, expect, it } from 'vitest';
import { BLOCK_LIMITS, SECTION_KEYS, analysisSchema, blockSchema, isSectionKey, sectionSchema } from './blocks';

const section = (blocks: unknown[], extra: Record<string, unknown> = {}) => ({
  key: 'voice',
  title: 'Voice and tone',
  blocks,
  ...extra,
});

describe('the block schema (#540, PRD §13)', () => {
  it('takes each of the six blocks', () => {
    const blocks = [
      { type: 'heading', text: 'How you sound' },
      { type: 'paragraph', text: 'Warm, direct and specific.' },
      { type: 'list', items: ['Short sentences', 'Concrete examples'] },
      { type: 'quote', text: 'Say less, mean more.' },
      { type: 'quote', text: 'Proof beats promise.', by: 'You' },
      { type: 'pairs', items: [{ label: 'Formal', value: 'Somewhat' }] },
      { type: 'swatches', items: [{ name: 'Ink', hex: '#1f2937' }] },
    ];
    for (const block of blocks) expect(blockSchema.safeParse(block).success, JSON.stringify(block)).toBe(true);
    expect(sectionSchema.safeParse(section(blocks)).success).toBe(true);
  });

  it('refuses an unknown type, a missing field and a field outside the shape', () => {
    expect(blockSchema.safeParse({ type: 'image', src: 'x.png' }).success).toBe(false);
    expect(blockSchema.safeParse({ type: 'paragraph' }).success).toBe(false);
    expect(blockSchema.safeParse({ type: 'heading', text: 'A', level: 2 }).success).toBe(false);
  });

  it('refuses HTML, empty text, control and direction characters', () => {
    expect(blockSchema.safeParse({ type: 'paragraph', text: '<b>bold</b>' }).success).toBe(false);
    expect(blockSchema.safeParse({ type: 'paragraph', text: 'a <script src=x>' }).success).toBe(false);
    expect(blockSchema.safeParse({ type: 'paragraph', text: '   ' }).success).toBe(false);
    expect(blockSchema.safeParse({ type: 'paragraph', text: 'a\u0000b' }).success).toBe(false);
    expect(blockSchema.safeParse({ type: 'paragraph', text: 'abc‮def' }).success).toBe(false);
    expect(blockSchema.safeParse({ type: 'paragraph', text: 'two\nlines\tand a tab' }).success).toBe(true);
    expect(blockSchema.safeParse({ type: 'paragraph', text: '3 < 4 and 5 > 2' }).success).toBe(true);
  });

  it('holds the limits: 2,000 characters, 30 items, 40 blocks', () => {
    const long = 'a'.repeat(BLOCK_LIMITS.text);
    expect(blockSchema.safeParse({ type: 'paragraph', text: long }).success).toBe(true);
    expect(blockSchema.safeParse({ type: 'paragraph', text: `${long}a` }).success).toBe(false);
    const items = Array.from({ length: BLOCK_LIMITS.items }, (_, i) => `item ${i}`);
    expect(blockSchema.safeParse({ type: 'list', items }).success).toBe(true);
    expect(blockSchema.safeParse({ type: 'list', items: [...items, 'one more'] }).success).toBe(false);
    expect(blockSchema.safeParse({ type: 'list', items: [] }).success).toBe(false);
    const blocks = Array.from({ length: BLOCK_LIMITS.blocks }, () => ({ type: 'paragraph', text: 'p' }));
    expect(sectionSchema.safeParse(section(blocks)).success).toBe(true);
    expect(sectionSchema.safeParse(section([...blocks, { type: 'paragraph', text: 'p' }])).success).toBe(false);
    expect(sectionSchema.safeParse(section([])).success).toBe(false);
  });

  it('takes a colour only as #RRGGBB', () => {
    for (const hex of ['#FFF', 'red', '#12345G', '1F2937', 'url(x)'])
      expect(blockSchema.safeParse({ type: 'swatches', items: [{ name: 'X', hex }] }).success, hex).toBe(false);
  });

  it("takes a section key of the contract's 20 only, and no extra field", () => {
    expect(SECTION_KEYS).toHaveLength(20);
    expect(isSectionKey('plan-90')).toBe(true);
    expect(isSectionKey('plan-91')).toBe(false);
    expect(sectionSchema.safeParse(section([{ type: 'heading', text: 'A' }], { key: 'plan-90' })).success).toBe(true);
    expect(sectionSchema.safeParse(section([{ type: 'heading', text: 'A' }], { key: 'Plan 90' })).success).toBe(false);
    expect(sectionSchema.safeParse(section([{ type: 'heading', text: 'A' }], { key: 'appendix' })).success).toBe(false);
    expect(sectionSchema.safeParse(section([{ type: 'heading', text: 'A' }], { html: '<p>' })).success).toBe(false);
  });

  it('takes an analysis as its kind, a title and its blocks', () => {
    const blocks = [{ type: 'paragraph', text: 'p' }];
    expect(analysisSchema.safeParse({ key: 'archetype', title: 'Your archetype', blocks }).success).toBe(true);
    expect(analysisSchema.safeParse({ key: 'astrology', title: 'Your archetype', blocks }).success).toBe(false);
    expect(analysisSchema.safeParse({ title: 'Your archetype', blocks }).success).toBe(false);
    expect(analysisSchema.safeParse({ key: 'archetype', title: 'Your archetype', blocks: [] }).success).toBe(false);
    expect(analysisSchema.safeParse({ key: 'archetype', blocks }).success).toBe(false);
  });
});
