import { describe, expect, it } from 'vitest';
import { V2_LISTING, myV2Test, v2Take } from '@test/fakes/brand-v2';
import {
  FIVE_TEST_NAMES,
  type FiveTestRead,
  LEVEL_NAMES,
  allFiveFinished,
  finishedLevel,
  fiveTestsDone,
  fiveTestsTime,
  roadmapSampleV2,
  roadmapTestsV2,
  sampleResultsPath,
} from './five-tests';
import { TEST_KEYS, type TestKey } from './instrument-v2';
import { type TakeV2, takeProgress } from './session-v2';

/** One of the five as the roadmap reads it: the sample test under `key`, with `take`. */
const read = (key: TestKey, take: TakeV2 | null = null, minutes = { basic: 6, advanced: 15 }): FiveTestRead => ({
  listing: { ...V2_LISTING, key, minutes },
  test: myV2Test(take),
});

describe('the five tests on the journey (#635)', () => {
  it('names each of the five shortly, in the order they are taken, and each level', () => {
    expect(Object.keys(FIVE_TEST_NAMES)).toEqual([...TEST_KEYS]);
    expect(Object.values(FIVE_TEST_NAMES)).toEqual([
      'Personality',
      'Values and why',
      'Strengths and career',
      'Archetype and shadow',
      'Brand perception',
    ]);
    expect(LEVEL_NAMES).toEqual({ basic: 'Basic', advanced: 'Advanced' });
  });

  it('reads the level finished: the take’s own once done, basic while it goes on at advanced, else none', () => {
    expect(finishedLevel(null)).toBeNull();
    expect(finishedLevel(undefined)).toBeNull();
    expect(finishedLevel(v2Take())).toBeNull();
    expect(finishedLevel(v2Take({ status: 'completed' }))).toBe('basic');
    expect(finishedLevel(v2Take({ level: 'advanced' }))).toBe('basic');
    expect(finishedLevel(v2Take({ level: 'advanced', status: 'completed' }))).toBe('advanced');
  });

  it('counts the five done only with every one of them finished at a level', () => {
    expect(allFiveFinished(TEST_KEYS)).toBe(true);
    expect(allFiveFinished([...TEST_KEYS, 'archetypes'])).toBe(true);
    expect(allFiveFinished(TEST_KEYS.slice(1))).toBe(false);
    expect(allFiveFinished(['archetypes', 'big-five', 'values', 'professional', 'other'])).toBe(false);
    expect(allFiveFinished([])).toBe(false);
    const done = TEST_KEYS.map((key) => read(key, v2Take({ status: 'completed' })));
    expect(fiveTestsDone(done)).toBe(true);
    expect(fiveTestsDone([...done.slice(0, 4), read('brand-perception', v2Take())])).toBe(false);
    expect(fiveTestsDone(done.slice(0, 4))).toBe(false);
  });

  it('lists each with its level, state, progress, its page and its results once a level is finished', () => {
    const tests = roadmapTestsV2([
      read('personality'),
      read('values-why', v2Take({ answers: { v01: 5, v02: 3 } })),
      read('strengths-career', v2Take({ status: 'completed', completedAt: '2026-12-09T10:00:00Z' })),
      read('archetype-shadow', v2Take({ level: 'advanced' })),
      read('brand-perception', v2Take({ level: 'advanced', status: 'completed', completedAt: '2026-12-10T10:00:00Z' })),
    ]);
    expect(tests.map((test) => [test.key, test.state, test.level, test.finished])).toEqual([
      ['personality', 'not_started', 'basic', null],
      ['values-why', 'in_progress', 'basic', null],
      ['strengths-career', 'done', 'basic', 'basic'],
      ['archetype-shadow', 'in_progress', 'advanced', 'basic'],
      ['brand-perception', 'done', 'advanced', 'advanced'],
    ]);
    expect(tests.map((test) => test.href)).toEqual(TEST_KEYS.map((key) => `/brand/tests/v2/${key}`));
    expect(tests.map((test) => test.results)).toEqual([
      null,
      null,
      '/brand/tests/v2/strengths-career/results',
      '/brand/tests/v2/archetype-shadow/results',
      '/brand/tests/v2/brand-perception/results',
    ]);
    expect(tests[0]?.progress).toBeNull();
    // As the test's own page counts it: an optional choice left empty counts as done.
    const basic = takeProgress(myV2Test(v2Take({ answers: { v01: 5, v02: 3 } }))).basic;
    expect(tests[1]?.progress).toEqual({ answered: basic.done, total: basic.total });
    expect(basic.done).toBeGreaterThanOrEqual(2);
    expect(basic.total).toBeGreaterThan(basic.done);
    expect(tests[2]?.progress).toBeNull();
    expect(tests[2]?.doneAt).toBe('2026-12-09T10:00:00Z');
    expect(tests[3]?.doneAt).toBeNull();
    expect(tests[3]?.progress?.total).toBeGreaterThan(tests[1]?.progress?.total ?? 0);
    expect(tests[4]?.doneAt).toBe('2026-12-10T10:00:00Z');
  });

  it('leaves out a test that isn’t one of the five', () => {
    const other = { ...read('personality'), listing: { ...V2_LISTING, key: 'archetypes' } };
    expect(roadmapTestsV2([other, read('values-why')]).map((test) => test.key)).toEqual(['values-why']);
  });

  it('says how long the basic levels take, from the tests’ own minutes, or without a number', () => {
    expect(fiveTestsTime(TEST_KEYS.map((key) => read(key).listing))).toBe('About 30 minutes in all at the basic level');
    expect(fiveTestsTime(null)).toBe('A few minutes each at the basic level');
    expect(fiveTestsTime([])).toBe('A few minutes each at the basic level');
    const { minutes: _none, ...without } = V2_LISTING;
    expect(fiveTestsTime([read('personality').listing, without])).toBe('A few minutes each at the basic level');
  });

  it('points to the sample of the pages and of each test’s results, which save nothing', () => {
    expect(sampleResultsPath('values-why')).toBe('/brand/tests/v2/sample/results?test=values-why&level=basic');
    const sample = roadmapSampleV2();
    expect(sample.href).toBe('/brand/tests/v2/sample');
    expect(sample.tests.map((test) => test.key)).toEqual([...TEST_KEYS]);
    expect(sample.tests.every((test) => test.results.startsWith('/brand/tests/v2/sample/results?test='))).toBe(true);
  });
});
