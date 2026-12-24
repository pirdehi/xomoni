import { describe, expect, it, vi } from 'vitest';
import {
  ALL_TAKEN,
  INTERVIEW_ID,
  PROFESSIONAL_SESSION,
  PROFILE,
  TESTED_PROFILE,
  fakeBrandStore,
  testedStore,
} from '@test/fakes/brand';
import { fiveResults } from '@test/fakes/brand-v2';
import { latestTakes } from '../domain/ai-input';
import { TEST_KEYS } from '../domain/instrument-v2';
import {
  fiveTestsFinished,
  fourTestsDone,
  journeyTests,
  journeyTestsOf,
  journeyTestsProgress,
  latestInterview,
  professionalAnswers,
  readJourney,
  testsDone,
  testsTakenAt,
} from './journey';

describe('a person’s journey to their analyses (#542)', () => {
  it('reads the profile, the latest takes, the interviews and their finishes in one go', async () => {
    const store = testedStore({ answered: 6, finished: true });
    const journey = await readJourney(store);
    expect(journey.profile).toEqual(TESTED_PROFILE);
    expect(Object.keys(journey.takes).sort()).toEqual(['archetypes', 'big-five', 'professional', 'values']);
    expect(journey.interviews).toHaveLength(1);
    expect(journey.finished).toEqual([{ interviewId: INTERVIEW_ID, at: '2026-12-01T12:30:00Z' }]);
    expect(latestInterview(journey)?.id).toBe(INTERVIEW_ID);
    // Without the five tests' store (the switch off), none of the five is read.
    expect(journey.testsV2).toEqual([]);
  });

  it('has no latest interview before the first', async () => {
    expect(latestInterview(await readJourney(fakeBrandStore()))).toBeNull();
  });

  it('counts the four tests done only at `tested` or later with all four taken', () => {
    const takes = latestTakes(ALL_TAKEN);
    expect(fourTestsDone(TESTED_PROFILE, takes)).toBe(true);
    expect(fourTestsDone({ ...TESTED_PROFILE, stage: 'book_edited' }, takes)).toBe(true);
    expect(fourTestsDone(PROFILE, takes)).toBe(false);
    expect(fourTestsDone({ ...TESTED_PROFILE, stage: 'unknown' }, takes)).toBe(false);
    expect(fourTestsDone(null, takes)).toBe(false);
    expect(fourTestsDone(TESTED_PROFILE, latestTakes(ALL_TAKEN.filter((take) => take.key !== 'values')))).toBe(false);
  });
});

describe('the journey on the five tests (#635)', () => {
  it('reads each of the five finished at a level, scored, while the five tests are on', async () => {
    const results = fiveResults('basic');
    const journey = await readJourney(fakeBrandStore(), results);
    expect(results.resultInput).toHaveBeenCalledTimes(5);
    expect(journey.testsV2.map((finished) => finished.result.test)).toEqual([...TEST_KEYS]);
    expect(fiveTestsFinished(journey)).toBe(true);
  });

  it('counts the tests done with the five each finished, at any stage, without the four', async () => {
    const journey = await readJourney(fakeBrandStore({ tests: vi.fn(() => Promise.resolve([])) }), fiveResults());
    expect(journey.profile?.stage).toBe('testing');
    expect(Object.keys(journey.takes)).toEqual([]);
    expect(testsDone(journey)).toBe(true);
  });

  it('does not count them done with one of the five not finished, nor with nothing read', async () => {
    const four = await readJourney(fakeBrandStore(), fiveResults('basic', TEST_KEYS.slice(0, 4)));
    expect(fiveTestsFinished(four)).toBe(false);
    expect(testsDone(four)).toBe(false);
    const none = await readJourney(fakeBrandStore(), { resultInput: vi.fn(() => Promise.resolve(null)) });
    expect(testsDone(none)).toBe(false);
  });

  it('leaves out a test of the five that can’t be read, and the four first tests still count', async () => {
    const results = {
      resultInput: vi.fn((key: string) =>
        key === 'personality' ? Promise.reject(new Error('down')) : fiveResults().resultInput(key),
      ),
    };
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const journey = await readJourney(testedStore(), results);
    expect(journey.testsV2).toHaveLength(4);
    expect(fiveTestsFinished(journey)).toBe(false);
    // People who took the four first tests before the five go on with them.
    expect(testsDone(journey)).toBe(true);
  });

  it('gives when each test was finished, the four’s and the five’s, for a retake’s check', async () => {
    const journey = await readJourney(testedStore(), fiveResults('advanced', ['values-why']));
    const at = testsTakenAt(journey);
    expect(at).toHaveLength(5);
    expect(at[4]).toBe('2026-12-08T09:00:00Z');
  });

  it('reads the professional questionnaire’s answers only when it was taken', async () => {
    const store = testedStore();
    expect(await professionalAnswers(store, latestTakes(ALL_TAKEN))).toEqual(PROFESSIONAL_SESSION.answers);
    const none = fakeBrandStore();
    expect(await professionalAnswers(none, {})).toEqual({});
    expect(none.session).not.toHaveBeenCalled();
  });
});

describe('which tests the journey is on, for the pages that read only the profile (#680)', () => {
  it('is the four without the five tests’ store (off, or only their sample), reading nothing', async () => {
    expect(await journeyTests(PROFILE)).toEqual({ five: false, fiveDone: false });
    expect(journeyTestsOf({ testsV2: [] }, false)).toEqual({ five: false, fiveDone: false });
  });

  it('is the five, done once each has a finished level, read while the stage is before `tested`', async () => {
    const all = fiveResults('basic');
    expect(await journeyTests(PROFILE, all)).toEqual({ five: true, fiveDone: true });
    expect(all.resultInput).toHaveBeenCalledTimes(5);
    const four = fiveResults('basic', TEST_KEYS.slice(0, 4));
    expect(await journeyTests(PROFILE, four)).toEqual({ five: true, fiveDone: false });
    expect(await journeyTests(null, fiveResults('basic'))).toEqual({ five: true, fiveDone: true });
  });

  it('reads none of the five once the stage says the tests are done (the four’s, before the switch)', async () => {
    const results = fiveResults('basic');
    expect(await journeyTests(TESTED_PROFILE, results)).toEqual({ five: true, fiveDone: false });
    expect(results.resultInput).not.toHaveBeenCalled();
  });

  it('reads the journey’s own five when it has them', async () => {
    const journey = await readJourney(fakeBrandStore(), fiveResults('basic'));
    expect(journeyTestsOf(journey, true)).toEqual({ five: true, fiveDone: true });
    expect(journeyTestsOf({ testsV2: journey.testsV2.slice(1) }, true)).toEqual({ five: true, fiveDone: false });
  });
});

describe('how far the five tests are, for your brand book’s outline (#760)', () => {
  it('counts the five with a finished level while the stage is before `tested`', async () => {
    const two = fiveResults('basic', TEST_KEYS.slice(0, 2));
    expect(await journeyTestsProgress(PROFILE, two)).toEqual({ tests: { five: true, fiveDone: false }, finished: 2 });
    expect(two.resultInput).toHaveBeenCalledTimes(5);
    expect(await journeyTestsProgress(PROFILE, fiveResults('basic'))).toEqual({
      tests: { five: true, fiveDone: true },
      finished: 5,
    });
    expect(await journeyTestsProgress(PROFILE, fiveResults('basic', []))).toEqual({
      tests: { five: true, fiveDone: false },
      finished: 0,
    });
  });

  it('counts nothing on the four tests, or once the stage says the tests are done, reading none of the five', async () => {
    expect(await journeyTestsProgress(PROFILE)).toEqual({ tests: { five: false, fiveDone: false }, finished: null });
    const results = fiveResults('basic');
    expect(await journeyTestsProgress(TESTED_PROFILE, results)).toEqual({
      tests: { five: true, fiveDone: false },
      finished: null,
    });
    expect(results.resultInput).not.toHaveBeenCalled();
  });

  it('counts only the tests it could read: one that fails to load is left out, not the page', async () => {
    const results = {
      resultInput: vi.fn((key: string) =>
        key === 'personality' ? Promise.reject(new Error('down')) : fiveResults('basic').resultInput(key),
      ),
    };
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await journeyTestsProgress(PROFILE, results)).toEqual({
      tests: { five: true, fiveDone: false },
      finished: 4,
    });
    error.mockRestore();
  });
});
