import { describe, expect, it } from 'vitest';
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
import { BrandError } from '../domain/problems';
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
