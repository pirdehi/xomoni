import { describe, expect, it } from 'vitest';
import { advancedAccess, fixedAdvancedAccess } from './advanced-access';

describe('the paid level’s port until #620 (#617)', () => {
  it('says nobody has the advanced level on the site', async () => {
    expect(await advancedAccess.advancedAccess('anyone')).toBe('none');
  });

  it('can be made to answer otherwise, for tests', async () => {
    expect(await fixedAdvancedAccess('active').advancedAccess('ada')).toBe('active');
    expect(await fixedAdvancedAccess('expired').advancedAccess('ada')).toBe('expired');
  });
});
