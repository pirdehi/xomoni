import { describe, expect, it, vi } from 'vitest';
import { ADA_ID, PROFILE } from '@test/fakes/brand';
import { fakeTestsV2Store, myV2Test } from '@test/fakes/brand-v2';
import { TEST_KEYS } from '../domain/instrument-v2';
import { sampleResultInputV2 } from '../domain/sample-results-v2';
import { type RaterRoundPort, finishedTestV2, finishedTestsV2, loadResultsV2 } from './results-v2';
import { TestsV2Error } from './tests-v2';

const noRound = (): RaterRoundPort & { round: ReturnType<typeof vi.fn> } => ({
  round: vi.fn(() => Promise.resolve({ status: 'none' as const, answered: 0 })),
});

describe('loadResultsV2 (#621)', () => {
  it('refuses a key that isn’t one of the five before reading anything', async () => {
    const store = fakeTestsV2Store();
    for (const key of ['tarot', '', 42, null, '../personality'])
      expect(await loadResultsV2(store, noRound(), ADA_ID, key)).toEqual({ ok: false, problem: 'not_found' });
    expect(store.resultInput).not.toHaveBeenCalled();
  });

  it('has no result before a level is finished, with the test’s title and sources', async () => {
    const store = fakeTestsV2Store({ myTest: vi.fn(() => Promise.resolve(myV2Test())) });
    const result = await loadResultsV2(store, noRound(), ADA_ID, 'values-why');
    expect(result).toMatchObject({
      ok: true,
      value: { profile: PROFILE, key: 'values-why', result: null, report: null, norms: null },
    });
    if (!result.ok) return;
    expect(result.value.sources.references.length).toBeGreaterThan(0);
    expect(result.value.sources.attribution?.text).toMatch(/^Sample credit/);
  });

  it('is not found when the database has no such test at all', async () => {
    const store = fakeTestsV2Store({ myTest: vi.fn(() => Promise.resolve(null)) });
    expect(await loadResultsV2(store, noRound(), ADA_ID, 'personality')).toEqual({ ok: false, problem: 'not_found' });
  });

  it('scores the latest finished level, compares it with the group picked, and builds its report', async () => {
    const store = fakeTestsV2Store({
      resultInput: vi.fn(() => Promise.resolve(sampleResultInputV2('personality', 'basic'))),
    });
    const raters = noRound();
    const result = await loadResultsV2(store, raters, ADA_ID, 'personality', 'women-25-34');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(store.resultInput).toHaveBeenCalledWith('personality');
    expect(result.value.result?.level).toBe('basic');
    expect(result.value.report?.title).toBe('Sample: your personality: your basic results');
    expect(result.value.norms?.group).toEqual({ key: 'women-25-34', label: 'women aged 25 to 34' });
    expect(result.value.sources.attribution?.text).toContain('CC BY 4.0');
    expect(raters.round).not.toHaveBeenCalled();
  });

  it('asks for the raters’ round only for perception, with the take’s own id', async () => {
    const input = sampleResultInputV2('brand-perception', 'advanced');
    const store = fakeTestsV2Store({ resultInput: vi.fn(() => Promise.resolve(input)) });
    const raters = noRound();
    const result = await loadResultsV2(store, raters, ADA_ID, 'brand-perception');
    expect(raters.round).toHaveBeenCalledWith(ADA_ID, input.sessionId);
    expect(result.ok && result.value.norms).toBeNull();
  });

  it('turns a store’s failure into its problem, and anything else into failed', async () => {
    const refused = fakeTestsV2Store({
      resultInput: vi.fn(() => Promise.reject(new TestsV2Error('signed_out', 'brand_result_input_v2: JWT'))),
    });
    expect(await loadResultsV2(refused, noRound(), ADA_ID, 'personality')).toEqual({
      ok: false,
      problem: 'signed_out',
      detail: 'brand_result_input_v2: JWT',
    });
    const broken = fakeTestsV2Store({ profile: vi.fn(() => Promise.reject(new Error('boom'))) });
    expect(await loadResultsV2(broken, noRound(), ADA_ID, 'personality')).toMatchObject({
      ok: false,
      problem: 'failed',
    });
  });
});

describe('finishedTestsV2 (#621)', () => {
  it('scores every test with a finished level, in the order they are taken', async () => {
    const resultInput = vi.fn((key: string) =>
      Promise.resolve(key === 'archetype-shadow' || key === 'personality' ? sampleResultInputV2(key, 'basic') : null),
    );
    const finished = await finishedTestsV2({ resultInput });
    expect(resultInput.mock.calls.map(([key]) => key)).toEqual([...TEST_KEYS]);
    expect(finished.map((f) => f.result.test)).toEqual(['personality', 'archetype-shadow']);
  });

  it('leaves out a test that can’t be read, and says so in the server’s log', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const finished = await finishedTestsV2({
      resultInput: vi.fn((key: string) =>
        key === 'values-why'
          ? Promise.reject(new Error('down'))
          : Promise.resolve(sampleResultInputV2('personality', 'basic')),
      ),
    });
    expect(finished).toHaveLength(4);
    expect(errors).toHaveBeenCalledWith('brand: a v2 result could not be read', 'values-why', 'down');
    errors.mockRestore();
  });
});

describe('finishedTestV2 (#680)', () => {
  it('scores the one test asked for, reading no other', async () => {
    const resultInput = vi.fn((key: string) =>
      Promise.resolve(key === 'archetype-shadow' ? sampleResultInputV2(key, 'basic') : null),
    );
    const finished = await finishedTestV2({ resultInput }, 'archetype-shadow');
    expect(finished?.result).toMatchObject({ test: 'archetype-shadow', level: 'basic' });
    expect(resultInput.mock.calls).toEqual([['archetype-shadow']]);
  });

  it('is nothing before a level is finished, or when it can’t be read, which is logged', async () => {
    expect(await finishedTestV2({ resultInput: () => Promise.resolve(null) }, 'personality')).toBeNull();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await finishedTestV2({ resultInput: () => Promise.reject(new Error('gone')) }, 'personality')).toBeNull();
    expect(errors).toHaveBeenCalledWith('brand: a v2 result could not be read', 'personality', 'gone');
    errors.mockRestore();
  });
});
