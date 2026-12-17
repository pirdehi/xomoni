import { NavigationThrow } from '@test/fakes/navigation';
import { redirectOf } from '@test/server-helpers';
import { describe, expect, it, vi } from 'vitest';
import { fakeBrandDeps } from '@test/fakes/brand';
import { coachPageRedirect } from './pages';

vi.mock('@/shared/supabase/server', () => ({ createServerSupabase: vi.fn() }));
vi.mock('@/modules/auth/server/session', () => ({ requireViewer: vi.fn(), currentViewer: vi.fn() }));

describe('the coach’s old page (#546), Xomoni’s since #748', () => {
  it('opens the agent’s window on the journey, after the session is checked for /brand/coach', async () => {
    const deps = fakeBrandDeps();
    expect(await redirectOf(coachPageRedirect(deps))).toBe('/brand?xomoni=open');
    expect(deps.requireViewer).toHaveBeenCalledWith('/brand/coach');
  });

  it('sends a visitor to sign in, and is the 404 while the brand book is off', async () => {
    const signedOut = fakeBrandDeps({
      requireViewer: () => Promise.reject(new NavigationThrow('/login?next=%2Fbrand%2Fcoach')),
    });
    expect(await redirectOf(coachPageRedirect(signedOut))).toBe('/login?next=%2Fbrand%2Fcoach');
    const off = fakeBrandDeps({ active: () => Promise.resolve(false) });
    expect(await redirectOf(coachPageRedirect(off))).toBe('not-found');
    expect(off.requireViewer).not.toHaveBeenCalled();
  });
});
