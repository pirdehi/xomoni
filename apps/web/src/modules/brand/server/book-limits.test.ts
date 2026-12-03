import { describe, expect, it } from 'vitest';
import { BOOK_AI_REQUESTS_PER_MINUTE, BOOK_WRITES_PER_MINUTE, bookAiLimiter, bookWriteLimiter } from './book-limits';

describe('the brand book’s limits (#543)', () => {
  it('leaves room for a whole book of twenty sections and a few retries in a minute', () => {
    expect(BOOK_AI_REQUESTS_PER_MINUTE).toBeGreaterThanOrEqual(30);
    for (let i = 0; i < BOOK_AI_REQUESTS_PER_MINUTE; i++) expect(bookAiLimiter('ada').ok).toBe(true);
    expect(bookAiLimiter('ada').ok).toBe(false);
    expect(bookAiLimiter('grace').ok).toBe(true);
  });

  it('holds saves, restores and exports to a person’s pace', () => {
    for (let i = 0; i < BOOK_WRITES_PER_MINUTE; i++) expect(bookWriteLimiter('ada').ok).toBe(true);
    const refused = bookWriteLimiter('ada');
    expect(refused.ok).toBe(false);
    expect(!refused.ok && refused.retryAfterMs).toBeGreaterThan(0);
  });
});
