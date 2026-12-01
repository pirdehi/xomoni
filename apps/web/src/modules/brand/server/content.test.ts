import { describe, expect, it } from 'vitest';
import { BLOCK_LIMITS, BOOK_SECTION_KEYS, blockSchema, isBookSectionKey, parseSection, plainText } from './content';

describe("the brand book's content model, for other modules (#540)", () => {
  it('is the domain’s own: twenty sections, the six blocks and their limits', () => {
    expect(BOOK_SECTION_KEYS).toHaveLength(20);
    expect(isBookSectionKey('plan-90')).toBe(true);
    expect(isBookSectionKey('appendix')).toBe(false);
    expect(BLOCK_LIMITS).toMatchObject({ blocksPerSection: 40, textLength: 2000, listItems: 30 });
    expect(blockSchema.safeParse({ type: 'paragraph', text: 'Warm.' }).success).toBe(true);
    expect(plainText(5).safeParse('too long').success).toBe(false);
  });

  it('checks a section and that it is the one expected', () => {
    const section = { key: 'voice', title: 'Voice and tone', blocks: [{ type: 'paragraph', text: 'Warm.' }] };
    expect(parseSection(section, 'voice')).toEqual({ ok: true, value: section });
    expect(parseSection(section, 'cover')).toEqual({ ok: false, problems: ['key: Expected the section "cover".'] });
  });
});
