import { NavigationThrow } from '@test/fakes/navigation';
import { redirectOf } from '@test/server-helpers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROFILE, fakeBrandDeps, fakeBrandStore } from '@test/fakes/brand';
import { LOAD_FAILED_MESSAGE } from '../domain/problems';
import { overviewPageData } from './pages';

vi.mock('@/shared/supabase/server', () => ({ createServerSupabase: vi.fn() }));
vi.mock('@/modules/auth/server/session', () => ({ requireViewer: vi.fn(), currentViewer: vi.fn() }));

describe('My Brand Book’s overview (#544)', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  afterEach(() => error.mockClear());

  it('gives the person’s journey from their stored stage, checking the session for /brand', async () => {
    const deps = fakeBrandDeps();
    const page = await overviewPageData(deps);
    expect(page.ok && page.data.journey.stage).toBe(PROFILE.stage);
    expect(page.ok && page.data.journey.next.label).toBe('Continue your tests');
    expect(deps.requireViewer).toHaveBeenCalledWith('/brand');
  });

  it('opens before consent: a person who never started sees where it begins', async () => {
    const page = await overviewPageData(fakeBrandDeps({}, fakeBrandStore({ profile: () => Promise.resolve(null) })));
    expect(page.ok && page.data.journey.started).toBe(false);
    expect(page.ok && page.data.journey.next.href).toBe('/brand/start');
  });

  it('says when it couldn’t read', async () => {
    const deps = fakeBrandDeps({}, fakeBrandStore({ profile: () => Promise.reject(new Error('down')) }));
    expect(await overviewPageData(deps)).toEqual({ ok: false, message: LOAD_FAILED_MESSAGE });
    expect(error).toHaveBeenCalledWith('brand: overview could not load', 'failed', 'down');
  });

  it('is the 404 while the brand book is off, reading nothing', async () => {
    const deps = fakeBrandDeps({ active: () => Promise.resolve(false) });
    expect(await redirectOf(overviewPageData(deps))).toBe('not-found');
    expect(deps.store).not.toHaveBeenCalled();
  });

  it('sends a visitor to sign in and back to /brand', async () => {
    const deps = fakeBrandDeps({
      requireViewer: (returnTo) => Promise.reject(new NavigationThrow(`/login?next=${encodeURIComponent(returnTo)}`)),
    });
    expect(await redirectOf(overviewPageData(deps))).toBe('/login?next=%2Fbrand');
    expect(deps.store).not.toHaveBeenCalled();
  });
});
