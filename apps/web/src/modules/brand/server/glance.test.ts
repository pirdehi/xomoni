import { redirectOf } from '@test/server-helpers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROFILE, fakeBrandDeps, fakeBrandStore } from '@test/fakes/brand';
import { visualBook } from '@test/fakes/brand-book';
import { brandGlanceData } from './glance';

vi.mock('@/shared/supabase/server', () => ({ createServerSupabase: vi.fn() }));
vi.mock('@/modules/auth/server/session', () => ({ requireViewer: vi.fn(), currentViewer: vi.fn() }));

const READY = { ...PROFILE, stage: 'book_ready' };

describe('the brand at a glance for a page (#566)', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  afterEach(() => error.mockClear());

  it('gives the glance once the book is ready, checking the session for the page it is on', async () => {
    const deps = fakeBrandDeps(
      {},
      fakeBrandStore({ profile: () => Promise.resolve(READY), currentBook: () => Promise.resolve(visualBook()) }),
    );
    const glance = await brandGlanceData('/dashboard', deps);
    expect(glance?.fonts).toEqual({ heading: 'Fraunces', body: 'Inter' });
    expect(deps.requireViewer).toHaveBeenCalledWith('/dashboard');
    expect(await brandGlanceData(undefined, deps)).not.toBeNull();
    expect(deps.requireViewer).toHaveBeenLastCalledWith('/brand');
  });

  it('is nothing before the book is ready', async () => {
    expect(await brandGlanceData('/brand', fakeBrandDeps())).toBeNull();
  });

  it('never fails the page: a failure is logged and the card left out', async () => {
    const deps = fakeBrandDeps({}, fakeBrandStore({ profile: () => Promise.reject(new Error('down')) }));
    expect(await brandGlanceData('/brand', deps)).toBeNull();
    expect(error).toHaveBeenCalledWith('brand: the glance could not load', 'failed', 'down');
  });

  it('is the 404 while the brand book is off, and asks a signed-out visitor to sign in', async () => {
    expect(await redirectOf(brandGlanceData('/brand', fakeBrandDeps({ active: () => Promise.resolve(false) })))).toBe(
      'not-found',
    );
    const signedOut = fakeBrandDeps({ requireViewer: () => Promise.reject(new Error('NEXT_REDIRECT /login')) });
    await expect(brandGlanceData('/brand', signedOut)).rejects.toThrow('NEXT_REDIRECT /login');
  });
});
