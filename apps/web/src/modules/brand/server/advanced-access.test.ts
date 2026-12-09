import { describe, expect, it } from 'vitest';
import { advancedAccess, fixedAdvancedAccess } from './advanced-access';

describe('the paid level’s port until #620 (#617)', () => {
  it('opens the advanced level to everyone on the site until payment (founder, 2026-12-07)', async () => {
    expect(await advancedAccess.advancedAccess('anyone')).toBe('active');
  });

  it('can be made to answer otherwise, for tests', async () => {
    expect(await fixedAdvancedAccess('active').advancedAccess('ada')).toBe('active');
    expect(await fixedAdvancedAccess('expired').advancedAccess('ada')).toBe('expired');
    expect(await fixedAdvancedAccess('none').advancedAccess('ada')).toBe('none');
  });
});
