import { describe, expect, it } from 'vitest';
import { UNLOCKS_PER_HOUR } from './limits';

describe('UNLOCKS_PER_HOUR', () => {
  it('is ADR-0067 §4’s ten unlocks an hour', () => {
    expect(UNLOCKS_PER_HOUR).toBe(10);
  });

  it('is a positive whole number, as the database check needs', () => {
    expect(Number.isSafeInteger(UNLOCKS_PER_HOUR)).toBe(true);
    expect(UNLOCKS_PER_HOUR).toBeGreaterThan(0);
  });
});
