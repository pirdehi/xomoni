// The raters' Server Actions (#619): `actions.ts` only exposes them; their work, with its checks, is `raters.ts`'s
// (`raters.test.ts`).
import { describe, expect, it, vi } from 'vitest';
import { makeRaterLinks, revokeRaterLink } from './actions';
import { makeRaterLinksWork, revokeRaterLinkWork } from './raters';

vi.mock('./raters', () => ({ makeRaterLinksWork: vi.fn(), revokeRaterLinkWork: vi.fn() }));
vi.mock('./book-actions', () => ({}));
vi.mock('./ai', () => ({ brandAi: {} }));
vi.mock('./brand-data', () => ({ brandDataStore: vi.fn() }));
vi.mock('./access', () => ({ requireBrandSession: vi.fn() }));
vi.mock('@/modules/auth/server/session', () => ({ currentViewer: vi.fn(), requireViewer: vi.fn() }));

describe('the raters’ Server Actions (#619)', () => {
  it('make links with the form as the page sent it', async () => {
    const made = { made: [] };
    vi.mocked(makeRaterLinksWork).mockResolvedValue(made);
    const form = new FormData();
    form.set('count', '3');
    await expect(makeRaterLinks(form)).resolves.toBe(made);
    expect(makeRaterLinksWork).toHaveBeenCalledWith(form);
  });

  it('revoke a link by the id the page sent', async () => {
    vi.mocked(revokeRaterLinkWork).mockResolvedValue({ revoked: true });
    await expect(revokeRaterLink('an-id')).resolves.toEqual({ revoked: true });
    expect(revokeRaterLinkWork).toHaveBeenCalledWith('an-id');
  });
});
