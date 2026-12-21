import { redirectOf } from '@test/server-helpers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROFILE, fakeBrandDeps, fakeBrandStore } from '@test/fakes/brand';
import { visualBook } from '@test/fakes/brand-book';
import { fakeTestsV2Deps, fakeTestsV2Store, fiveResults } from '@test/fakes/brand-v2';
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
    expect(deps.requireViewer).toHaveBeenLastCalledWith('/journey');
  });

  it('is nothing before the book is ready', async () => {
    expect(await brandGlanceData('/journey', fakeBrandDeps())).toBeNull();
  });

  it('never fails the page: a failure is logged and the card left out', async () => {
    const deps = fakeBrandDeps({}, fakeBrandStore({ profile: () => Promise.reject(new Error('down')) }));
    expect(await brandGlanceData('/journey', deps)).toBeNull();
    expect(error).toHaveBeenCalledWith('brand: the glance could not load', 'failed', 'down');
  });

  it('is the 404 while the brand book is off, and asks a signed-out visitor to sign in', async () => {
    expect(await redirectOf(brandGlanceData('/journey', fakeBrandDeps({ active: () => Promise.resolve(false) })))).toBe(
      'not-found',
    );
    const signedOut = fakeBrandDeps({ requireViewer: () => Promise.reject(new Error('NEXT_REDIRECT /login')) });
    await expect(brandGlanceData('/journey', signedOut)).rejects.toThrow('NEXT_REDIRECT /login');
  });
});

describe('the glance’s primary archetype on the five tests, for a page (#680)', () => {
  const ready = () =>
    fakeBrandDeps(
      {},
      fakeBrandStore({ profile: () => Promise.resolve(READY), currentBook: () => Promise.resolve(visualBook()) }),
    );
  const v2 = (on: boolean, sample: boolean, results = fiveResults('basic')) =>
    fakeTestsV2Deps(fakeTestsV2Store({ resultInput: results.resultInput }), { on: () => on, sample: () => sample });

  it('is the archetype and shadow test’s lead while the five tests are on', async () => {
    expect((await brandGlanceData('/journey', ready(), v2(true, true)))?.primaryArchetype).toBe('Sample sage');
  });

  it('is the four’s, reading none of the five, while they are a sample or off', async () => {
    for (const sample of [true, false]) {
      const results = fiveResults('basic');
      expect((await brandGlanceData('/journey', ready(), v2(false, sample, results)))?.primaryArchetype).toBe(
        'The Fox',
      );
      expect(results.resultInput).not.toHaveBeenCalled();
    }
  });
});
