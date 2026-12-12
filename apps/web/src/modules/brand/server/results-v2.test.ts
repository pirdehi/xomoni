import { NavigationThrow } from '@test/fakes/navigation';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADA_ID, PROFILE } from '@test/fakes/brand';
import { V2_KEY, fakeTestsV2Deps, fakeTestsV2Store } from '@test/fakes/brand-v2';
import type { RaterRoundPort } from '../application/results-v2';
import { TestsV2Error } from '../application/tests-v2';
import { LOAD_FAILED_MESSAGE } from '../domain/problems';
import type { ReportV2 } from '../domain/report-v2';
import { sampleResultInputV2 } from '../domain/sample-results-v2';
import { createServerSupabase } from '@/shared/supabase/server';
import { groupParam, requestRaterRound, resultsV2PageData, sampleResultsPageData } from './results-v2';

vi.mock('@/shared/supabase/server', () => ({ createServerSupabase: vi.fn() }));
vi.mock('@/modules/auth/server/session', () => ({ requireViewer: vi.fn(), currentViewer: vi.fn() }));

/** Where `work` navigated: its destination, or `not-found`. */
async function navigated(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    if (error instanceof NavigationThrow) return error.destination;
    throw error;
  }
  throw new Error('expected a navigation');
}

/** Every percentile the report shows, in order. */
function percentiles(report: ReportV2 | null): number[] {
  return (report?.sections ?? []).flatMap((section) =>
    section.blocks.flatMap((block) => (block.kind === 'scores' ? block.rows.map((row) => row.percentile ?? -1) : [])),
  );
}

/** A store whose latest finished take of personality is the sample's, at basic. */
const personalityStore = () =>
  fakeTestsV2Store({ resultInput: vi.fn(() => Promise.resolve(sampleResultInputV2('personality', 'basic'))) });

describe('resultsV2PageData (#621)', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  afterEach(() => error.mockClear());

  it('answers the not-found page for a key that isn’t one of the five, before anything else', async () => {
    const store = fakeTestsV2Store();
    const requireViewer = vi.fn(() => Promise.resolve({ id: ADA_ID }));
    const deps = fakeTestsV2Deps(store, { requireViewer });
    expect(await navigated(resultsV2PageData('archetypes', null, deps))).toBe('not-found');
    expect(await navigated(resultsV2PageData('../personality', null, deps))).toBe('not-found');
    expect(requireViewer).not.toHaveBeenCalled();
    expect(store.resultInput).not.toHaveBeenCalled();
  });

  it('answers the site’s 404 while the five tests or the brand book are off', async () => {
    const store = personalityStore();
    expect(await navigated(resultsV2PageData('personality', null, fakeTestsV2Deps(store, { on: () => false })))).toBe(
      'not-found',
    );
    const off = fakeTestsV2Deps(store, { active: () => Promise.resolve(false) });
    expect(await navigated(resultsV2PageData('personality', null, off))).toBe('not-found');
    expect(store.resultInput).not.toHaveBeenCalled();
  });

  it('sends a visitor to sign in and back to the results page', async () => {
    const deps = fakeTestsV2Deps(undefined, {
      requireViewer: (to) => Promise.reject(new NavigationThrow(`/login?next=${to}`)),
    });
    expect(await navigated(resultsV2PageData('values-why', null, deps))).toBe(
      '/login?next=/brand/tests/v2/values-why/results',
    );
  });

  it('sends a person who hasn’t agreed to the start page', async () => {
    const deps = fakeTestsV2Deps(fakeTestsV2Store({ profile: () => Promise.resolve(null) }));
    expect(await navigated(resultsV2PageData(V2_KEY, null, deps))).toBe('/brand/start');
  });

  it('shows no report while no level is finished, with the test’s title and sources', async () => {
    const page = await resultsV2PageData(V2_KEY, null, fakeTestsV2Deps());
    expect(page).toMatchObject({
      ok: true,
      data: { profile: PROFILE, key: V2_KEY, result: null, report: null, norms: null },
    });
    if (!page.ok) throw new Error('expected a page');
    expect(page.data.sources.references.length).toBeGreaterThan(0);
  });

  it('answers the not-found page for a test the database doesn’t hold', async () => {
    expect(await navigated(resultsV2PageData('personality', null, fakeTestsV2Deps()))).toBe('not-found');
  });

  it('reports a finished take, with the norm groups to compare with', async () => {
    const store = personalityStore();
    const page = await resultsV2PageData('personality', null, fakeTestsV2Deps(store));
    if (!page.ok) throw new Error('expected a page');
    expect(store.resultInput).toHaveBeenCalledWith('personality');
    expect(page.data.report).toMatchObject({ test: 'personality', level: 'basic' });
    expect(page.data.title).toBe('Sample: your personality');
    expect(page.data.norms?.group).toBeNull();
    expect(page.data.norms?.groups.map((g) => g.key)).toEqual(['women-25-34', 'men-25-34']);
    expect(page.data.sources.attribution?.text).toMatch(/made-up norm sample/);
    expect(percentiles(page.data.report).length).toBeGreaterThan(0);
  });

  it('scores against the group picked, and against everyone for a group that isn’t the test’s', async () => {
    const everyone = await resultsV2PageData('personality', null, fakeTestsV2Deps(personalityStore()));
    const women = await resultsV2PageData('personality', 'women-25-34', fakeTestsV2Deps(personalityStore()));
    const unknown = await resultsV2PageData('personality', 'nobody', fakeTestsV2Deps(personalityStore()));
    if (!everyone.ok || !women.ok || !unknown.ok) throw new Error('expected pages');
    expect(women.data.norms?.group?.key).toBe('women-25-34');
    expect(percentiles(women.data.report)).not.toEqual(percentiles(everyone.data.report));
    expect(unknown.data.norms?.group).toBeNull();
    expect(percentiles(unknown.data.report)).toEqual(percentiles(everyone.data.report));
  });

  it('says when it couldn’t read, and logs why', async () => {
    const down = fakeTestsV2Deps(fakeTestsV2Store({ resultInput: () => Promise.reject(new Error('down')) }));
    expect(await resultsV2PageData('personality', null, down)).toEqual({ ok: false, message: LOAD_FAILED_MESSAGE });
    expect(error).toHaveBeenCalledWith('brand: results v2 could not load', 'failed', 'down');
    const refused = fakeTestsV2Deps(
      fakeTestsV2Store({ resultInput: () => Promise.reject(new TestsV2Error('failed', 'bad shape')) }),
    );
    expect(await resultsV2PageData('personality', null, refused)).toEqual({ ok: false, message: LOAD_FAILED_MESSAGE });
  });

  it('asks the raters’ round once, for perception only, with the take’s id', async () => {
    const input = sampleResultInputV2('brand-perception', 'basic');
    const raters: RaterRoundPort = { round: vi.fn(() => Promise.resolve({ status: 'none', answered: 0 } as const)) };
    const store = fakeTestsV2Store({ resultInput: () => Promise.resolve(input) });
    const page = await resultsV2PageData('brand-perception', null, fakeTestsV2Deps(store), raters);
    expect(page).toMatchObject({ ok: true, data: { key: 'brand-perception', norms: null } });
    expect(raters.round).toHaveBeenCalledOnce();
    expect(raters.round).toHaveBeenCalledWith(ADA_ID, input.sessionId);
    await resultsV2PageData('personality', null, fakeTestsV2Deps(personalityStore()), raters);
    expect(raters.round).toHaveBeenCalledOnce();
  });

  it('reads the raters’ round on the request’s session, as the caller (#637)', async () => {
    const rpc = vi.fn(() =>
      Promise.resolve({ data: { round: 'closed', released: false, responses: 2, minimum: 3 }, error: null }),
    );
    vi.mocked(createServerSupabase).mockResolvedValue({ rpc } as never);
    await expect(requestRaterRound.round(ADA_ID, 'any')).resolves.toEqual({ status: 'closed', answered: 2 });
    expect(rpc).toHaveBeenCalledWith('brand_rater_results');
  });

  it('fails the perception page, logged, when the round can’t be read (#637)', async () => {
    const store = fakeTestsV2Store({
      resultInput: () => Promise.resolve(sampleResultInputV2('brand-perception', 'advanced')),
    });
    const down: RaterRoundPort = { round: () => Promise.reject(new Error('rounds down')) };
    expect(await resultsV2PageData('brand-perception', null, fakeTestsV2Deps(store), down)).toEqual({
      ok: false,
      message: LOAD_FAILED_MESSAGE,
    });
    expect(error).toHaveBeenCalledWith('brand: results v2 could not load', 'failed', 'rounds down');
  });
});

describe('groupParam (#621)', () => {
  it('takes one short key from the address, or none', () => {
    expect(groupParam('women-25-34')).toBe('women-25-34');
    expect(groupParam(['men-25-34', 'women-25-34'])).toBe('men-25-34');
    expect(groupParam(undefined)).toBeNull();
    expect(groupParam([])).toBeNull();
    expect(groupParam('')).toBeNull();
    expect(groupParam('Women')).toBeNull();
    expect(groupParam('-women')).toBeNull();
    expect(groupParam('a b')).toBeNull();
    expect(groupParam('<script>')).toBeNull();
    expect(groupParam('a'.repeat(40))).toBe('a'.repeat(40));
    expect(groupParam('a'.repeat(41))).toBeNull();
  });
});

describe('sampleResultsPageData (#621)', () => {
  it('shows the personality sample at basic by default, with its sources', async () => {
    const page = await sampleResultsPageData(undefined, undefined, fakeTestsV2Deps());
    expect(page).toMatchObject({ key: 'personality', level: 'basic', report: { test: 'personality', level: 'basic' } });
    expect(page.sources.attribution?.text).toMatch(/made-up norm sample/);
    expect(await sampleResultsPageData('nope', 'expert', fakeTestsV2Deps())).toMatchObject({
      key: 'personality',
      level: 'basic',
    });
  });

  it('picks a test and the advanced level from the address', async () => {
    const page = await sampleResultsPageData('values-why', 'advanced', fakeTestsV2Deps());
    expect(page).toMatchObject({
      key: 'values-why',
      level: 'advanced',
      report: { test: 'values-why', level: 'advanced' },
    });
    expect(page.sources.attribution).toBeUndefined();
    expect(page.sources.references.length).toBeGreaterThan(0);
  });

  it('answers the site’s 404 while the sample is off, and reads nothing', async () => {
    const store = fakeTestsV2Store();
    expect(
      await navigated(sampleResultsPageData(undefined, undefined, fakeTestsV2Deps(store, { sample: () => false }))),
    ).toBe('not-found');
    expect(
      await navigated(
        sampleResultsPageData('personality', 'basic', fakeTestsV2Deps(store, { active: () => Promise.resolve(false) })),
      ),
    ).toBe('not-found');
    expect(store.resultInput).not.toHaveBeenCalled();
  });
});
