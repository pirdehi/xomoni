import { NavigationThrow } from '@test/fakes/navigation';
import { redirectOf } from '@test/server-helpers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ADA_ID, fakeBrandDeps, fakeBrandStore } from '@test/fakes/brand';
import { brandDeps, requireBrandSession } from './access';

const client = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock('@/shared/supabase/server', () => ({ createServerSupabase: () => Promise.resolve(client) }));
vi.mock('@/modules/auth/server/session', () => ({ requireViewer: vi.fn(), currentViewer: vi.fn() }));

describe('requireBrandSession (#541)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('gives the signed-in person and the store, as them', async () => {
    const store = fakeBrandStore();
    const deps = fakeBrandDeps({}, store);
    expect(await requireBrandSession('/brand/start', deps)).toEqual({ viewer: { id: ADA_ID }, store });
    expect(deps.requireViewer).toHaveBeenCalledWith('/brand/start');
  });

  it('is the site’s 404 while the brand book is off, before the session is read', async () => {
    const deps = fakeBrandDeps({ active: () => Promise.resolve(false) });
    expect(await redirectOf(requireBrandSession('/brand/start', deps))).toBe('not-found');
    expect(deps.requireViewer).not.toHaveBeenCalled();
    expect(deps.store).not.toHaveBeenCalled();
  });

  it('sends a visitor to sign in and back, reading nothing', async () => {
    const deps = fakeBrandDeps({
      requireViewer: () => Promise.reject(new NavigationThrow('/login?next=%2Fbrand%2Ftests')),
    });
    expect(await redirectOf(requireBrandSession('/brand/tests', deps))).toBe('/login?next=%2Fbrand%2Ftests');
    expect(deps.store).not.toHaveBeenCalled();
  });

  it('by default, uses auth’s checks and a store on the request’s Supabase session', async () => {
    const store = await brandDeps.store();
    client.from.mockReturnValue({
      select: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: null }) }),
    });
    expect(await store.profile()).toBeNull();
    expect(client.from).toHaveBeenCalledWith('brand_profiles');
  });
});
