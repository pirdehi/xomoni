import { describe, expect, it } from 'vitest';
import {
  BOOK_SOURCES,
  SOURCE_LABELS,
  isBookSource,
  newestFirst,
} from './book-versions';

describe('a brand book’s versions (#543)', () => {
  it('knows the three sources, each with its words', () => {
    expect(BOOK_SOURCES).toEqual(['generated', 'edited', 'restored']);
    expect(SOURCE_LABELS).toEqual({
      generated: 'Made by the brand AI',
      edited: 'Edited by you',
      restored: 'Restored from an earlier version',
    });
    expect(isBookSource('edited')).toBe(true);
    expect(isBookSource('imported')).toBe(false);
    expect(isBookSource(null)).toBe(false);
  });

  it('lists them newest first, one of the same time by id', () => {
    const a = { id: 'a', source: 'generated' as const, createdAt: '2026-12-01T10:00:00Z' };
    const b = { id: 'b', source: 'edited' as const, createdAt: '2026-12-02T10:00:00Z' };
    const c = { id: 'c', source: 'restored' as const, createdAt: '2026-12-02T10:00:00Z' };
    expect(newestFirst([a, b, c]).map((v) => v.id)).toEqual(['c', 'b', 'a']);
  });
});
