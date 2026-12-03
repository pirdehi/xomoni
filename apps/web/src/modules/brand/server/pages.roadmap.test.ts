import { NavigationThrow } from '@test/fakes/navigation';
import { redirectOf } from '@test/server-helpers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeBrandDeps, fakeBrandStore } from '@test/fakes/brand';
import { BrandError, LOAD_FAILED_MESSAGE } from '../domain/problems';
import { roadmapPageData } from './pages';

vi.mock('@/shared/supabase/server', () => ({ createServerSupabase: vi.fn() }));
vi.mock('@/modules/auth/server/session', () => ({ requireViewer: vi.fn(), currentViewer: vi.fn() }));

describe('the brand roadmap’s data (#544, #565)', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  afterEach(() => error.mockClear());

  it('gives the person’s roadmap from their stored stage, checking the session for /brand', async () => {
    const deps = fakeBrandDeps();
    const page = await roadmapPageData(deps);
    expect(page.ok && page.data.roadmap.nowNumber).toBe(2);
    expect(page.ok && page.data.roadmap.now.label).toBe('Continue your tests');
    expect(page.ok && page.data.incomplete).toBe(false);
    expect(deps.requireViewer).toHaveBeenCalledWith('/brand');
  });

  it('opens before consent: a person who never started sees the whole way first', async () => {
    const page = await roadmapPageData(fakeBrandDeps({}, fakeBrandStore({ profile: () => Promise.resolve(null) })));
    expect(page.ok && page.data.roadmap.started).toBe(false);
    expect(page.ok && page.data.roadmap.now.href).toBe('/brand/start');
  });

  it('says when it couldn’t read the profile', async () => {
    const deps = fakeBrandDeps({}, fakeBrandStore({ profile: () => Promise.reject(new Error('down')) }));
    expect(await roadmapPageData(deps)).toEqual({ ok: false, message: LOAD_FAILED_MESSAGE });
    expect(error).toHaveBeenCalledWith('brand: roadmap could not load', 'failed', 'down');
  });

  it('logs a part it couldn’t read and still gives the roadmap, marked incomplete', async () => {
    const store = fakeBrandStore({ analyses: () => Promise.reject(new BrandError('failed', 'brand_analyses: down')) });
    const page = await roadmapPageData(fakeBrandDeps({}, store));
    expect(page.ok && page.data.incomplete).toBe(true);
    expect(error).toHaveBeenCalledWith('brand: part of the roadmap could not load', 'failed', 'brand_analyses: down');
  });

  it('is the 404 while the brand book is off, reading nothing', async () => {
    const deps = fakeBrandDeps({ active: () => Promise.resolve(false) });
    expect(await redirectOf(roadmapPageData(deps))).toBe('not-found');
    expect(deps.store).not.toHaveBeenCalled();
  });

  it('sends a visitor to sign in and back to /brand', async () => {
    const deps = fakeBrandDeps({
      requireViewer: (returnTo) => Promise.reject(new NavigationThrow(`/login?next=${encodeURIComponent(returnTo)}`)),
    });
    expect(await redirectOf(roadmapPageData(deps))).toBe('/login?next=%2Fbrand');
    expect(deps.store).not.toHaveBeenCalled();
  });
});
