import { cookies } from 'next/headers';
import { NavigationThrow } from '@test/fakes/navigation';
import { redirectOf } from '@test/server-helpers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrandDeps, fakeBrandStore } from '@test/fakes/brand';
import { V2_LISTING, fakeTestsV2Deps, fakeTestsV2Store, myV2Test, v2Take } from '@test/fakes/brand-v2';
import { TEST_KEYS } from '../domain/instrument-v2';
import type { TakeV2 } from '../domain/session-v2';
import { JOURNEY_SEEN_COOKIE } from '../domain/journey-map';
import { BrandError, LOAD_FAILED_MESSAGE } from '../domain/problems';
import { roadmapPageData } from './pages';

vi.mock('@/shared/supabase/server', () => ({ createServerSupabase: vi.fn() }));
vi.mock('@/modules/auth/server/session', () => ({ requireViewer: vi.fn(), currentViewer: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: vi.fn() }));

/** The request's cookies, as `cookies()` gives them: the journey's, when `seen` is given. */
function withSeen(seen: string | undefined) {
  vi.mocked(cookies).mockResolvedValue({
    get: (name: string) => (name === JOURNEY_SEEN_COOKIE && seen !== undefined ? { name, value: seen } : undefined),
  } as unknown as Awaited<ReturnType<typeof cookies>>);
}

describe('the brand roadmap’s data (#544, #565)', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  beforeEach(() => withSeen(undefined));
  afterEach(() => error.mockClear());

  it('gives where the traveller was last seen in this browser, from its cookie (#736)', async () => {
    withSeen('v1_3_0-1-2_n');
    const page = await roadmapPageData(fakeBrandDeps());
    expect(page.ok && page.data.seen).toEqual({ at: 3, done: [0, 1, 2], progress: null });
  });

  it('gives no position on a first visit, or for a cookie this build doesn’t write (#736)', async () => {
    expect(await roadmapPageData(fakeBrandDeps()).then((page) => page.ok && page.data.seen)).toBeNull();
    for (const forged of ['v1_99_0_n', 'v1_3_2-1_n', '{"at":3}', ''])
      expect(
        await (withSeen(forged), roadmapPageData(fakeBrandDeps())).then((page) => page.ok && page.data.seen),
        forged,
      ).toBeNull();
  });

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

describe('the roadmap’s tests step under the five tests’ switch (#635)', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  afterEach(() => error.mockClear());
  /** The five tests' deps with `on` and `sample`, the sample test listed under each of the five keys. */
  const v2 = (on: boolean, sample: boolean, store = fakeTestsV2Store()) =>
    fakeTestsV2Deps(store, { on: () => on, sample: () => sample });
  const fiveStore = (take: TakeV2 | null = null) =>
    fakeTestsV2Store({
      tests: vi.fn(() => Promise.resolve(TEST_KEYS.map((key) => ({ ...V2_LISTING, key })))),
      myTest: vi.fn(() => Promise.resolve(myV2Test(take))),
    });
  const testsStep = (page: Awaited<ReturnType<typeof roadmapPageData>>) =>
    page.ok ? page.data.roadmap.steps.find((step) => step.id === 'tests') : undefined;

  it('off: the four tests, and nothing of the five read', async () => {
    const store = fiveStore();
    const page = await roadmapPageData(fakeBrandDeps(), v2(false, false, store));
    expect(testsStep(page)).toMatchObject({ title: 'Four tests', testsV2: null, sampleV2: null });
    expect(store.tests).not.toHaveBeenCalled();
  });

  it('sample: the four tests, with the way to the five’s sample, and nothing of the five read', async () => {
    const store = fiveStore();
    const page = await roadmapPageData(fakeBrandDeps(), v2(false, true, store));
    expect(testsStep(page)).toMatchObject({ title: 'Four tests', testsV2: null });
    expect(testsStep(page)?.sampleV2?.href).toBe('/brand/tests/v2/sample');
    expect(store.tests).not.toHaveBeenCalled();
  });

  it('on: the five tests, each with its take, as the person', async () => {
    const store = fiveStore(v2Take({ status: 'completed' }));
    const page = await roadmapPageData(fakeBrandDeps(), v2(true, true, store));
    expect(testsStep(page)).toMatchObject({ title: 'Five tests', status: 'done', tests: null });
    expect(testsStep(page)?.testsV2).toHaveLength(5);
    expect(page.ok && page.data.roadmap.now.href).toBe('/brand/interview');
  });

  it('on: logs the five when they can’t be read, and still gives the roadmap', async () => {
    const store = fakeTestsV2Store({ tests: () => Promise.reject(new Error('v2 down')) });
    const page = await roadmapPageData(fakeBrandDeps(), v2(true, true, store));
    expect(page.ok && page.data.incomplete).toBe(true);
    expect(testsStep(page)?.testsV2).toBeNull();
    expect(error).toHaveBeenCalledWith('brand: part of the roadmap could not load', 'failed', 'v2 down');
  });
});
