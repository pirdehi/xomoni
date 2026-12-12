import { describe, expect, it, vi } from 'vitest';
import {
  ALL_TAKEN,
  ANALYSES,
  DONE_SESSION,
  PROFILE,
  RECORDS,
  SESSIONS,
  analysisSummary,
  fakeBrandStore,
} from '@test/fakes/brand';
import { V2_LISTING, fiveResults, myV2Test, v2Take } from '@test/fakes/brand-v2';
import { TEST_KEYS } from '../domain/instrument-v2';
import { BrandError } from '../domain/problems';
import type { TakeV2 } from '../domain/session-v2';
import { loadRoadmap } from './roadmap';

const BOOK_READY = { ...PROFILE, stage: 'book_ready' };
const ALL_THREE = [analysisSummary('archetype'), analysisSummary('personality'), analysisSummary('professional')];

describe('loadRoadmap (#565)', () => {
  it('reads the profile, the tests and the analyses, and builds the roadmap with the four tests as sub-steps', async () => {
    const store = fakeBrandStore();
    const read = await loadRoadmap(store);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.value.incomplete).toBe(false);
    expect(read.value.failures).toEqual([]);
    expect(read.value.roadmap.nowNumber).toBe(2);
    const tests = read.value.roadmap.steps.find((step) => step.id === 'tests')?.tests;
    expect(tests?.map((test) => test.state)).toEqual(['in_progress', 'not_started', 'not_started', 'in_progress']);
    expect(store.tests).toHaveBeenCalledTimes(1);
    expect(store.analyses).toHaveBeenCalledTimes(1);
    // The archetype result is read only once the book is ready.
    expect(store.session).not.toHaveBeenCalled();
    expect(read.value.roadmap.glance).toBeNull();
  });

  it('works for a person who never started: no profile, every test not started', async () => {
    const store = fakeBrandStore({ profile: () => Promise.resolve(null), tests: () => Promise.resolve([]) });
    const read = await loadRoadmap(store);
    expect(read.ok && read.value.roadmap.started).toBe(false);
    expect(read.ok && read.value.roadmap.now.label).toBe('Start your brand book');
  });

  it('once the book is ready, names the primary archetype from the latest archetype take and links the analysis', async () => {
    const store = fakeBrandStore({
      profile: () => Promise.resolve(BOOK_READY),
      tests: () => Promise.resolve(ALL_TAKEN),
      analyses: () => Promise.resolve(ALL_THREE),
    });
    const read = await loadRoadmap(store);
    expect(store.session).toHaveBeenCalledWith(SESSIONS.second);
    expect(read.ok && read.value.roadmap.glance).toEqual({
      primary: { name: 'The Fox', description: 'Quick and curious.' },
      archetypeAnalysis: `/brand/analyses/${ANALYSES.archetype}`,
      visual: '/brand/book#section-visual',
      plan: '/brand/book#section-plan-90',
      book: '/brand/book',
    });
  });

  it('fails only when the profile can’t be read, with why', async () => {
    const store = fakeBrandStore({ profile: () => Promise.reject(new BrandError('failed', 'brand_profiles: down')) });
    expect(await loadRoadmap(store)).toMatchObject({ ok: false, problem: 'failed', detail: 'brand_profiles: down' });
    expect(store.tests).not.toHaveBeenCalled();
  });

  it('leaves out what else can’t be read, says so, and keeps the roadmap', async () => {
    const store = fakeBrandStore({
      tests: () => Promise.reject(new BrandError('failed', 'brand_test_sessions: down')),
      analyses: () => Promise.reject(new Error('network')),
    });
    const read = await loadRoadmap(store);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.value.incomplete).toBe(true);
    expect(read.value.failures.map((failure) => failure.problem)).toEqual(['failed', 'failed']);
    expect(read.value.roadmap.steps.find((step) => step.id === 'tests')?.tests).toBeNull();
    expect(read.value.roadmap.steps.find((step) => step.id === 'analyses')?.analyses).toBeNull();
    expect(read.value.roadmap.nowNumber).toBe(2);
  });

  it('keeps the glance without the archetype when its result can’t be read', async () => {
    const store = fakeBrandStore({
      profile: () => Promise.resolve(BOOK_READY),
      tests: () => Promise.resolve(RECORDS),
      session: () => Promise.reject(new BrandError('failed', 'brand_test_session: down')),
    });
    const read = await loadRoadmap(store);
    expect(read.ok && read.value.incomplete).toBe(true);
    expect(read.ok && read.value.roadmap.glance?.primary).toBeNull();
    expect(read.ok && read.value.roadmap.glance?.book).toBe('/brand/book');
  });

  it('shows no archetype when the take isn’t the person’s (the store gives none)', async () => {
    const store = fakeBrandStore({
      profile: () => Promise.resolve(BOOK_READY),
      tests: () => Promise.resolve(ALL_TAKEN),
      session: () => Promise.resolve(null),
    });
    const read = await loadRoadmap(store);
    expect(read.ok && read.value.roadmap.glance?.primary).toBeNull();
    expect(read.ok && read.value.incomplete).toBe(false);
  });

  it('reads the archetype from the test as taken, never from another session', async () => {
    const store = fakeBrandStore({
      profile: () => Promise.resolve(BOOK_READY),
      tests: () => Promise.resolve(ALL_TAKEN),
    });
    await loadRoadmap(store);
    expect(store.session).toHaveBeenCalledTimes(1);
    expect(store.session).toHaveBeenCalledWith(DONE_SESSION.id);
  });
});

describe('loadRoadmap on the five tests (#635)', () => {
  /** The five tests' store: the sample test listed under each key, with `take` for each. */
  const fiveStore = (take: TakeV2 | null = null) => ({
    tests: vi.fn(() => Promise.resolve(TEST_KEYS.map((key) => ({ ...V2_LISTING, key })))),
    myTest: vi.fn((_key: string) => Promise.resolve(myV2Test(take))),
  });

  it('reads nothing of the five while the switch is off, or only shows their sample', async () => {
    for (const testsSwitch of ['off', 'sample'] as const) {
      const five = fiveStore();
      const read = await loadRoadmap(fakeBrandStore(), { testsSwitch, store: five });
      expect(five.tests).not.toHaveBeenCalled();
      expect(five.myTest).not.toHaveBeenCalled();
      if (!read.ok) throw new Error('loaded');
      expect(read.value.roadmap.testSet).toBe('four');
      const step = read.value.roadmap.steps.find((one) => one.id === 'tests');
      expect(step?.tests).toHaveLength(4);
      expect(step?.sampleV2 !== null).toBe(testsSwitch === 'sample');
    }
  });

  it('reads each of the five with the person’s take while they are on, step 2 the five', async () => {
    const five = fiveStore(v2Take({ answers: { v01: 5 } }));
    const read = await loadRoadmap(fakeBrandStore(), { testsSwitch: 'on', store: five });
    expect(five.myTest.mock.calls.map(([key]) => key)).toEqual([...TEST_KEYS]);
    if (!read.ok) throw new Error('loaded');
    expect(read.value.incomplete).toBe(false);
    const step = read.value.roadmap.steps.find((one) => one.id === 'tests');
    expect(step?.title).toBe('Five tests');
    expect(step?.testsV2?.map((test) => test.state)).toEqual(Array(5).fill('in_progress'));
    // Ada began the archetypes and the questionnaire of the four: kept as her earlier tests.
    expect(step?.earlierTests?.map((test) => test.key)).toEqual(['archetypes', 'professional']);
    expect(read.value.roadmap.nowNumber).toBe(2);
  });

  it('moves on to the interview once each of the five has a finished level', async () => {
    const read = await loadRoadmap(fakeBrandStore(), {
      testsSwitch: 'on',
      store: fiveStore(v2Take({ status: 'completed' })),
    });
    if (!read.ok) throw new Error('loaded');
    expect(read.value.roadmap.nowNumber).toBe(3);
    expect(read.value.roadmap.now.href).toBe('/brand/interview');
  });

  it('leaves the five out, and says so, when they can’t be read: the page still loads', async () => {
    const five = { tests: vi.fn(() => Promise.reject(new Error('down'))), myTest: vi.fn() };
    const read = await loadRoadmap(fakeBrandStore(), { testsSwitch: 'on', store: five });
    if (!read.ok) throw new Error('loaded');
    expect(read.value.incomplete).toBe(true);
    expect(read.value.failures).toHaveLength(1);
    const step = read.value.roadmap.steps.find((one) => one.id === 'tests');
    expect(step?.testsV2).toBeNull();
    expect(step?.status).toBe('now');
  });

  it('is on the four when the switch says on but no store of the five is given', async () => {
    const read = await loadRoadmap(fakeBrandStore(), { testsSwitch: 'on' });
    expect(read.ok && read.value.roadmap.testSet).toBe('four');
  });
});

describe('the roadmap’s glance on the five tests (#680)', () => {
  /** The five tests' store with each test finished at basic, and its results as `results` gives them. */
  const fiveStore = (results = fiveResults('basic')) => ({
    tests: vi.fn(() => Promise.resolve(TEST_KEYS.map((key) => ({ ...V2_LISTING, key })))),
    myTest: vi.fn((_key: string) => Promise.resolve(myV2Test(v2Take({ status: 'completed' })))),
    resultInput: results.resultInput,
  });
  const readyStore = () =>
    fakeBrandStore({ profile: () => Promise.resolve(BOOK_READY), tests: () => Promise.resolve(ALL_TAKEN) });

  it('names the archetype and shadow test’s lead once the book is ready, reading no take of the four', async () => {
    const store = readyStore();
    const read = await loadRoadmap(store, { testsSwitch: 'on', store: fiveStore() });
    expect(read.ok && read.value.roadmap.glance?.primary).toEqual({
      name: 'Sample sage',
      description: 'What the sample sage archetype stands for.',
    });
    expect(store.session).not.toHaveBeenCalled();
  });

  it('keeps the four’s archetype for a person whose five have no archetype result', async () => {
    const store = readyStore();
    const read = await loadRoadmap(store, {
      testsSwitch: 'on',
      store: fiveStore(fiveResults('basic', ['personality'])),
    });
    expect(read.ok && read.value.roadmap.glance?.primary?.name).toBe('The Fox');
    expect(store.session).toHaveBeenCalledWith(DONE_SESSION.id);
  });

  it('reads the four’s alone while the switch is sample or off, and none of the five before the book is ready', async () => {
    for (const testsSwitch of ['sample', 'off'] as const) {
      const five = fiveStore();
      const read = await loadRoadmap(readyStore(), { testsSwitch, store: five });
      expect(read.ok && read.value.roadmap.glance?.primary?.name).toBe('The Fox');
      expect(five.resultInput).not.toHaveBeenCalled();
    }
    const five = fiveStore();
    await loadRoadmap(fakeBrandStore(), { testsSwitch: 'on', store: five });
    expect(five.resultInput).not.toHaveBeenCalled();
  });
});
