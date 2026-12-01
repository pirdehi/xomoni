import { describe, expect, it } from 'vitest';
import { BOOK_SECTIONS, BOOK_SECTION_KEYS, isBookSectionKey, sectionNumber, sectionTitle } from './book';

describe('the brand book’s sections', () => {
  it('are the contract’s twenty keys, in order', () => {
    // The database's brand_book_section_keys() returns the same list (brand_book.test.sql).
    expect(BOOK_SECTION_KEYS).toEqual([
      'cover',
      'at-a-glance',
      'story',
      'primary-archetype',
      'secondary-archetype',
      'personality',
      'values',
      'strengths',
      'identity-prism',
      'audience',
      'positioning',
      'promise-proof',
      'pillars',
      'voice',
      'messages',
      'bios',
      'visual',
      'channels',
      'plan-90',
      'guardrails',
    ]);
  });

  it('each have a title', () => {
    expect(BOOK_SECTIONS.map((section) => section.title)).toHaveLength(20);
    expect(sectionTitle('cover')).toBe('Cover');
    expect(sectionTitle('plan-90')).toBe('90-day starter plan');
    for (const key of BOOK_SECTION_KEYS) expect(sectionTitle(key).length).toBeGreaterThan(0);
  });

  it('are numbered from 1 to 20', () => {
    expect(sectionNumber('cover')).toBe(1);
    expect(sectionNumber('primary-archetype')).toBe(4);
    expect(sectionNumber('guardrails')).toBe(20);
  });

  it('are told apart from anything else', () => {
    expect(isBookSectionKey('voice')).toBe(true);
    expect(isBookSectionKey('Voice')).toBe(false);
    expect(isBookSectionKey('book.voice')).toBe(false);
    expect(isBookSectionKey(4)).toBe(false);
  });
});
