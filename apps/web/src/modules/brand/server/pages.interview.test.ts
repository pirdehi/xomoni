import { NavigationThrow } from '@test/fakes/navigation';
import { redirectOf } from '@test/server-helpers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ANALYSES,
  INTERVIEW_ID,
  PROFILE,
  analysisRecord,
  analysisSummary,
  fakeBrandDeps,
  fakeBrandStore,
  testedStore,
} from '@test/fakes/brand';
import { fakeTestsV2Deps, fakeTestsV2Store, fiveResults } from '@test/fakes/brand-v2';
import type { BrandStore } from '../application/ports';
import { LOAD_FAILED_MESSAGE } from '../domain/problems';
import { analysesPageData, analysisPageData, interviewPageData } from './pages';

vi.mock('@/shared/supabase/server', () => ({ createServerSupabase: vi.fn() }));
vi.mock('@/modules/auth/server/session', () => ({ requireViewer: vi.fn(), currentViewer: vi.fn() }));

const NO_CONSENT = { ...PROFILE, consentAt: null, consentVersion: null };
const down = () => Promise.reject(new Error('down'));

describe('the interview’s and the analyses’ pages (#542)', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  afterEach(() => error.mockClear());

  describe('the interview', () => {
    it('gives the latest interview once the four tests are done', async () => {
      const deps = fakeBrandDeps({}, testedStore({ answered: 2 }));
      const page = await interviewPageData(deps);
      expect(page).toMatchObject({ ok: true, data: { testsDone: true, interview: { id: INTERVIEW_ID }, earlier: 0 } });
      expect(deps.requireViewer).toHaveBeenCalledWith('/brand/interview');
    });

    it('gives no interview on the first visit: the page asks for one', async () => {
      const page = await interviewPageData(fakeBrandDeps({}, testedStore({ asked: false })));
      expect(page).toMatchObject({ ok: true, data: { interview: null } });
    });

    it('sends a person to the start page before consent, and to their tests before all four are done', async () => {
      const noConsent = fakeBrandStore({ profile: () => Promise.resolve(NO_CONSENT) });
      expect(await redirectOf(interviewPageData(fakeBrandDeps({}, noConsent)))).toBe('/brand/start');
      expect(await redirectOf(interviewPageData(fakeBrandDeps()))).toBe('/brand/tests');
    });

    it('needs a session, is the 404 while off, and says when it couldn’t read', async () => {
      const signedOut = fakeBrandDeps({
        requireViewer: () => Promise.reject(new NavigationThrow('/login?next=%2Fbrand%2Finterview')),
      });
      expect(await redirectOf(interviewPageData(signedOut))).toBe('/login?next=%2Fbrand%2Finterview');
      expect(signedOut.store).not.toHaveBeenCalled();
      expect(await redirectOf(interviewPageData(fakeBrandDeps({ active: () => Promise.resolve(false) })))).toBe(
        'not-found',
      );
      const broken = fakeBrandDeps({}, testedStore({}, { interviewTurns: down }));
      expect(await interviewPageData(broken)).toEqual({ ok: false, message: LOAD_FAILED_MESSAGE });
      expect(error).toHaveBeenCalledWith('brand: interview could not load', 'failed', 'down');
    });
  });

  describe('the analyses', () => {
    it('gives one card per analysis once the interview is finished', async () => {
      const store = testedStore(
        { answered: 6, finished: true },
        { analyses: () => Promise.resolve([analysisSummary('archetype')]) },
      );
      const deps = fakeBrandDeps({}, store);
      const page = await analysesPageData(deps);
      expect(page).toMatchObject({ ok: true, data: { interviewDone: true, cards: [{ kind: 'archetype' }, {}, {}] } });
      expect(deps.requireViewer).toHaveBeenCalledWith('/brand/analyses');
    });

    it('sends a person where they belong first: the start, their tests, or the interview', async () => {
      const noConsent = fakeBrandStore({ profile: () => Promise.resolve(NO_CONSENT) });
      expect(await redirectOf(analysesPageData(fakeBrandDeps({}, noConsent)))).toBe('/brand/start');
      expect(await redirectOf(analysesPageData(fakeBrandDeps()))).toBe('/brand/tests');
      expect(await redirectOf(analysesPageData(fakeBrandDeps({}, testedStore({ answered: 6 }))))).toBe(
        '/brand/interview',
      );
    });

    it('is the 404 while off, and says when it couldn’t read', async () => {
      expect(await redirectOf(analysesPageData(fakeBrandDeps({ active: () => Promise.resolve(false) })))).toBe(
        'not-found',
      );
      const broken = fakeBrandDeps({}, testedStore({ finished: true }, { analyses: down }));
      expect(await analysesPageData(broken)).toEqual({ ok: false, message: LOAD_FAILED_MESSAGE });
    });
  });

  describe('one analysis', () => {
    it('gives the person’s own analysis, read-only', async () => {
      const record = analysisRecord('professional');
      const deps = fakeBrandDeps({}, fakeBrandStore({ analysis: () => Promise.resolve(record) }));
      expect(await analysisPageData(ANALYSES.professional, deps)).toEqual({ ok: true, data: { analysis: record } });
      expect(deps.requireViewer).toHaveBeenCalledWith(`/brand/analyses/${ANALYSES.professional}`);
    });

    it('is the not-found page for another person’s analysis, one that doesn’t exist, or an id that isn’t one', async () => {
      const deps = fakeBrandDeps();
      expect(await redirectOf(analysisPageData(ANALYSES.archetype, deps))).toBe('not-found');
      expect(await redirectOf(analysisPageData('not-an-id', deps))).toBe('not-found');
    });

    it('is the 404 while off, and says when it couldn’t read', async () => {
      expect(
        await redirectOf(analysisPageData(ANALYSES.archetype, fakeBrandDeps({ active: () => Promise.resolve(false) }))),
      ).toBe('not-found');
      const broken = fakeBrandDeps({}, fakeBrandStore({ analysis: down }));
      expect(await analysisPageData(ANALYSES.archetype, broken)).toEqual({ ok: false, message: LOAD_FAILED_MESSAGE });
    });
  });
});

describe('the interview’s and the analyses’ pages on the five tests (#635)', () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  /** The five tests on, their results read from `results`. */
  const on = (results = fiveResults()) =>
    fakeTestsV2Deps(fakeTestsV2Store({ resultInput: results.resultInput }), { on: () => true });
  const off = (results = fiveResults()) =>
    fakeTestsV2Deps(fakeTestsV2Store({ resultInput: results.resultInput }), { on: () => false });
  /** Ada agreed and took none of the four. */
  const fiveOnly = (over: Partial<BrandStore> = {}) =>
    fakeBrandStore({ tests: () => Promise.resolve([]), interviewTurns: () => Promise.resolve([]), ...over });

  it('opens the interview once each of the five has a finished level', async () => {
    const page = await interviewPageData(fakeBrandDeps({}, fiveOnly()), on());
    expect(page).toMatchObject({ ok: true, data: { testsDone: true, interview: null } });
  });

  it('sends a person to the five tests before they are done (#542’s redirect), and to the four while off', async () => {
    const someDone = on(fiveResults('basic', ['personality']));
    expect(await redirectOf(interviewPageData(fakeBrandDeps({}, fiveOnly()), someDone))).toBe('/brand/tests/v2');
    expect(await redirectOf(interviewPageData(fakeBrandDeps({}, fiveOnly()), off()))).toBe('/brand/tests');
    expect(await redirectOf(analysesPageData(fakeBrandDeps({}, fiveOnly()), someDone))).toBe('/brand/tests/v2');
  });

  it('keeps sending a person with the five done to the interview before their analyses (#542)', async () => {
    expect(await redirectOf(analysesPageData(fakeBrandDeps({}, fiveOnly()), on()))).toBe('/brand/interview');
  });

  it('lists every result on My Analyses once the interview is finished, and none while off', async () => {
    const store = () =>
      testedStore({ answered: 6, finished: true }, { analyses: () => Promise.resolve([analysisSummary('archetype')]) });
    const page = await analysesPageData(fakeBrandDeps({}, store()), on(fiveResults('basic', ['values-why'])));
    expect(page.ok && page.data.results?.map((link) => link.key)).toEqual([
      'values-why',
      'archetypes',
      'big-five',
      'values',
      'professional',
    ]);
    const without = await analysesPageData(fakeBrandDeps({}, store()), off());
    expect(without.ok && without.data.results).toBeNull();
  });

  it('leads Finish later to the five tests while they are on, and to the four’s page while off (#680)', async () => {
    const page = await interviewPageData(fakeBrandDeps({}, fiveOnly()), on());
    expect(page).toMatchObject({ ok: true, data: { testsHref: '/brand/tests/v2' } });
    const four = await interviewPageData(fakeBrandDeps({}, testedStore({ answered: 2 })), off());
    expect(four).toMatchObject({ ok: true, data: { testsHref: '/brand/tests' } });
    const sample = fakeTestsV2Deps(fakeTestsV2Store(), { on: () => false, sample: () => true });
    const sampled = await interviewPageData(fakeBrandDeps({}, testedStore({ answered: 2 })), sample);
    expect(sampled).toMatchObject({ ok: true, data: { testsHref: '/brand/tests' } });
  });

  it('keeps the four first tests for the people who took them: their interview opens with the five on', async () => {
    const page = await interviewPageData(fakeBrandDeps({}, testedStore({ answered: 2 })), on(fiveResults('basic', [])));
    expect(page).toMatchObject({ ok: true, data: { testsDone: true, interview: { id: INTERVIEW_ID } } });
  });
});
