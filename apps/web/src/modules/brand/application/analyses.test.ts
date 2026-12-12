import { describe, expect, it, vi } from 'vitest';
import {
  ADA_ID,
  ALL_TAKEN,
  ANALYSES,
  BASIS,
  INTERVIEW_DONE,
  INTERVIEW_ID,
  PROFILE,
  QUESTIONS,
  TESTED_PROFILE,
  analysisContent,
  analysisRecord,
  analysisSummary,
  fakeBrandAi,
  fakeBrandStore,
  interviewTurns,
  testedStore,
} from '@test/fakes/brand';
import { fiveResults } from '@test/fakes/brand-v2';
import { ANALYSIS_KINDS, inputsOf } from '../domain/analyses';
import { TEST_KEYS } from '../domain/instrument-v2';
import { sampleResultInputV2 } from '../domain/sample-results-v2';
import { BrandError } from '../domain/problems';
import { loadAnalyses, loadAnalysis, makeAnalysis } from './analyses';
import { oneAtATime } from './one-at-a-time';
import type { BrandStore, OneAtATime, RateLimiter } from './ports';

const allowAll: RateLimiter = () => ({ ok: true });
const NOW = new Date('2026-12-02T08:00:00Z');

function deps(store: BrandStore, over: { allow?: RateLimiter; once?: OneAtATime } = {}) {
  return { store, ai: fakeBrandAi(), allow: over.allow ?? allowAll, once: over.once ?? oneAtATime(), now: () => NOW };
}

/** Ada with her interview finished and the analyses of `kinds` made from her latest takes. */
const interviewed = (summaries = [analysisSummary('archetype')], over: Partial<BrandStore> = {}) =>
  testedStore({ answered: 6, finished: true }, { analyses: () => Promise.resolve(summaries), ...over });

/** Her values retaken after everything was made. */
const RETAKEN = [
  ...ALL_TAKEN,
  { ...ALL_TAKEN.find((take) => take.key === 'values')!, id: 'values-2', completedAt: '2026-12-02T10:00:00Z' },
];

describe('loadAnalyses (#542)', () => {
  it('lists each analysis with every earlier one, and what is out of date', async () => {
    const older = analysisSummary('archetype', { id: ANALYSES.older, createdAt: '2026-12-01T12:59:00Z' });
    const result = await loadAnalyses(interviewed([analysisSummary('archetype'), older]));
    expect(result).toMatchObject({
      ok: true,
      value: { testsDone: true, interviewDone: true, interviewOutdated: false },
    });
    if (!result.ok) throw new Error('loaded');
    expect(result.value.cards.map((card) => card.kind)).toEqual(ANALYSIS_KINDS);
    expect(result.value.cards[0]).toMatchObject({ outdated: false, latest: { id: ANALYSES.archetype } });
    expect(result.value.cards[0]?.history.map((s) => s.id)).toEqual([ANALYSES.archetype, ANALYSES.older]);
    expect(result.value.cards[1]?.latest).toBeNull();
  });

  it('marks analyses out of date after a retake, and the interview too', async () => {
    const result = await loadAnalyses(interviewed(undefined, { tests: () => Promise.resolve(RETAKEN) }));
    expect(result).toMatchObject({ ok: true, value: { interviewOutdated: true, cards: [{ outdated: true }, {}, {}] } });
  });

  it('knows when the interview isn’t finished, or the tests aren’t done', async () => {
    expect(await loadAnalyses(testedStore({ answered: 6 }))).toMatchObject({
      ok: true,
      value: { interviewDone: false, testsDone: true, interviewOutdated: false },
    });
    expect(await loadAnalyses(fakeBrandStore())).toMatchObject({
      ok: true,
      value: { interviewDone: false, testsDone: false },
    });
  });

  it('says when the store failed', async () => {
    const store = interviewed(undefined, { analyses: () => Promise.reject(new Error('down')) });
    expect(await loadAnalyses(store)).toMatchObject({ ok: false, problem: 'failed' });
  });
});

describe('loadAnalysis (#542)', () => {
  it('reads one of the person’s analyses, or none', async () => {
    const record = analysisRecord('personality');
    const store = fakeBrandStore({ analysis: (id) => Promise.resolve(id === ANALYSES.personality ? record : null) });
    expect(await loadAnalysis(store, ANALYSES.personality)).toEqual({ ok: true, value: record });
    expect(await loadAnalysis(store, ANALYSES.older)).toEqual({ ok: true, value: null });
  });

  it('reads nothing for an id that isn’t one', async () => {
    const store = fakeBrandStore();
    expect(await loadAnalysis(store, '../etc/passwd')).toEqual({ ok: true, value: null });
    expect(store.analysis).not.toHaveBeenCalled();
  });

  it('says when the store failed', async () => {
    const store = fakeBrandStore({ analysis: () => Promise.reject(new BrandError('signed_out', '42501')) });
    expect(await loadAnalysis(store, ANALYSES.archetype)).toMatchObject({ ok: false, problem: 'signed_out' });
  });
});

describe('makeAnalysis (#542)', () => {
  it('makes a missing analysis from the latest takes and the interview, and keeps what it was built from', async () => {
    const d = deps(interviewed([]));
    const result = await makeAnalysis(d, ADA_ID, 'personality', 'first');
    expect(result).toEqual({
      ok: true,
      value: {
        id: ANALYSES.older,
        kind: 'personality',
        title: 'Your personality analysis',
        createdAt: NOW.toISOString(),
        basis: BASIS,
      },
    });
    expect(d.store.saveAnalysis).toHaveBeenCalledWith({
      kind: 'personality',
      inputs: inputsOf(BASIS),
      content: analysisContent('personality'),
      model: 'fake',
      promptVersion: 2,
    });
  });

  it('sends the profile’s three answers, the scores, the questionnaire and the interview, and nothing else', async () => {
    const d = deps(interviewed([]));
    await makeAnalysis(d, ADA_ID, 'archetype', 'first');
    const [kind, input] = vi.mocked(d.ai.analysis).mock.calls[0] ?? [];
    expect(kind).toBe('archetype');
    expect(Object.keys(input ?? {})).toEqual(['profile', 'scores', 'answers', 'interview']);
    expect(input?.profile).toEqual({ goal: PROFILE.goal, role: PROFILE.role, career_stage: PROFILE.careerStage });
    expect(input?.interview).toHaveLength(6);
    expect(input?.interview?.[0]).toEqual({ question: 'What do people come to you for first?', answer: 'Answer 1.' });
  });

  it('returns an analysis already there without a call: a reload, a double click or a second tab', async () => {
    const d = deps(interviewed());
    expect(await makeAnalysis(d, ADA_ID, 'archetype', 'first')).toMatchObject({
      ok: true,
      value: { id: ANALYSES.archetype },
    });
    expect(await makeAnalysis(d, ADA_ID, 'archetype', 'update')).toMatchObject({
      ok: true,
      value: { id: ANALYSES.archetype },
    });
    expect(d.ai.analysis).not.toHaveBeenCalled();
    expect(d.store.saveAnalysis).not.toHaveBeenCalled();
  });

  it('updates an out-of-date analysis with a new one, built from the retaken test; making it first doesn’t', async () => {
    const d = deps(interviewed(undefined, { tests: () => Promise.resolve(RETAKEN) }));
    expect(await makeAnalysis(d, ADA_ID, 'archetype', 'first')).toMatchObject({
      ok: true,
      value: { id: ANALYSES.archetype },
    });
    expect(d.ai.analysis).not.toHaveBeenCalled();
    const result = await makeAnalysis(d, ADA_ID, 'archetype', 'update');
    expect(result).toMatchObject({ ok: true, value: { id: ANALYSES.older } });
    expect(vi.mocked(d.store.saveAnalysis).mock.calls[0]?.[0].inputs).toEqual(
      inputsOf({ ...BASIS, sessions: { ...BASIS.sessions, values: 'values-2' } }),
    );
  });

  it('updates one whose inputs can’t be read', async () => {
    const d = deps(interviewed([analysisSummary('archetype', { basis: null })]));
    expect(await makeAnalysis(d, ADA_ID, 'archetype', 'update')).toMatchObject({
      ok: true,
      value: { id: ANALYSES.older },
    });
    expect(d.ai.analysis).toHaveBeenCalledTimes(1);
  });

  it('needs the consent, the four tests and a finished interview', async () => {
    const cases: [BrandStore, string][] = [
      [
        interviewed([], { profile: () => Promise.resolve({ ...TESTED_PROFILE, consentVersion: 'old' }) }),
        'consent_required',
      ],
      [fakeBrandStore(), 'tests_needed'],
      [testedStore({ answered: 6 }), 'interview_needed'],
      [testedStore({ asked: false }), 'interview_needed'],
    ];
    for (const [store, problem] of cases) {
      const d = deps(store);
      expect(await makeAnalysis(d, ADA_ID, 'archetype', 'first')).toEqual({ ok: false, problem });
      expect(d.ai.analysis).not.toHaveBeenCalled();
    }
  });

  it('refuses a kind that isn’t one of the three', async () => {
    const d = deps(interviewed([]));
    for (const kind of ['mbti', '', null, 7, { kind: 'archetype' }, 'Archetype'])
      expect(await makeAnalysis(d, ADA_ID, kind, 'first')).toEqual({ ok: false, problem: 'bad_input' });
    expect(d.store.interviewTurns).not.toHaveBeenCalled();
  });

  it.each([
    ['rate_limited', 'ai_busy'],
    ['timeout', 'ai_busy'],
    ['invalid_output', 'ai_retry'],
    ['budget_exhausted', 'ai_tomorrow'],
    ['upstream', 'ai_unavailable'],
  ])('turns the brand AI’s %s into %s, keeping nothing', async (failure, problem) => {
    const d = deps(interviewed([]));
    vi.mocked(d.ai.analysis).mockResolvedValue({ ok: false, failure });
    expect(await makeAnalysis(d, ADA_ID, 'professional', 'first')).toEqual({
      ok: false,
      problem,
      detail: `analysis professional: ${failure}`,
    });
    expect(d.store.saveAnalysis).not.toHaveBeenCalled();
  });

  it('refuses content that isn’t the analysis asked for, or isn’t plain text', async () => {
    const d = deps(interviewed([]));
    vi.mocked(d.ai.analysis).mockResolvedValue({
      ok: true,
      value: analysisContent('archetype'),
      model: 'fake',
      promptVersion: 1,
    });
    expect(await makeAnalysis(d, ADA_ID, 'professional', 'first')).toMatchObject({ ok: false, problem: 'ai_retry' });
    vi.mocked(d.ai.analysis).mockResolvedValue({
      ok: true,
      value: { ...analysisContent('professional'), blocks: [{ type: 'paragraph', text: '<b>Hi</b>' }] },
      model: 'fake',
      promptVersion: 1,
    });
    expect(await makeAnalysis(d, ADA_ID, 'professional', 'first')).toMatchObject({ ok: false, problem: 'ai_retry' });
    expect(d.store.saveAnalysis).not.toHaveBeenCalled();
  });

  it('is limited per person, and one at a time per kind', async () => {
    const limited = deps(interviewed([]), { allow: () => ({ ok: false, retryAfterMs: 9_000 }) });
    expect(await makeAnalysis(limited, ADA_ID, 'archetype', 'first')).toEqual({
      ok: false,
      problem: 'rate_limited',
      retryAfterMs: 9_000,
    });
    const busy = deps(interviewed([]), { once: () => Promise.resolve({ busy: true }) });
    expect(await makeAnalysis(busy, ADA_ID, 'archetype', 'first')).toEqual({ ok: false, problem: 'busy' });
    expect(limited.ai.analysis).not.toHaveBeenCalled();
    expect(busy.ai.analysis).not.toHaveBeenCalled();
  });

  it('runs the three kinds side by side, but not the same kind twice', async () => {
    let release: (() => void) | undefined;
    const d = deps(interviewed([]));
    vi.mocked(d.ai.analysis).mockImplementationOnce(
      (kind) =>
        new Promise((resolve) => {
          release = () => resolve({ ok: true, value: analysisContent(kind), model: 'fake', promptVersion: 1 });
        }),
    );
    const first = makeAnalysis(d, ADA_ID, 'archetype', 'first');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await makeAnalysis(d, ADA_ID, 'archetype', 'first')).toEqual({ ok: false, problem: 'busy' });
    expect(await makeAnalysis(d, ADA_ID, 'personality', 'first')).toMatchObject({ ok: true });
    release?.();
    expect(await first).toMatchObject({ ok: true });
  });

  it('says when keeping it failed', async () => {
    const store = interviewed([], { saveAnalysis: () => Promise.reject(new BrandError('bad_input', '22023')) });
    expect(await makeAnalysis(deps(store), ADA_ID, 'archetype', 'first')).toMatchObject({
      ok: false,
      problem: 'bad_input',
    });
  });

  it('works without a questionnaire session to read', async () => {
    const d = deps(interviewed([], { session: () => Promise.resolve(null) }));
    await makeAnalysis(d, ADA_ID, 'archetype', 'first');
    expect(vi.mocked(d.ai.analysis).mock.calls[0]?.[1].answers).toEqual({ professional: {} });
  });

  it('builds on the latest finished interview, not one in progress', async () => {
    const turns = [...interviewTurns(6), ...interviewTurns(1, ['Again?'], 50)].map((turn, i) =>
      i >= 12 ? { ...turn, createdAt: `2026-12-03T00:00:0${String(i - 12)}Z` } : turn,
    );
    const d = deps(interviewed([], { interviewTurns: () => Promise.resolve(turns) }));
    await makeAnalysis(d, ADA_ID, 'archetype', 'first');
    expect(vi.mocked(d.ai.analysis).mock.calls[0]?.[1].interview).toHaveLength(6);
  });
});

describe('the analyses on the five tests (#635)', () => {
  /** Ada took the five tests (none of the four) and finished her interview, with the analyses of `summaries`. */
  const fiveOnly = (summaries = [analysisSummary('archetype')], over: Partial<BrandStore> = {}) =>
    fakeBrandStore({
      tests: () => Promise.resolve([]),
      interviewTurns: () => Promise.resolve(interviewTurns(6)),
      finishedInterviews: () => Promise.resolve([INTERVIEW_DONE]),
      analyses: () => Promise.resolve(summaries),
      ...over,
    });

  it('lists every result while the five are on: the five’s finished levels, then the four’s', async () => {
    const result = await loadAnalyses(interviewed(), fiveResults('advanced', ['personality', 'values-why']));
    if (!result.ok) throw new Error('loaded');
    expect(result.value.results?.map((link) => [link.set, link.key, link.level])).toEqual([
      ['five', 'personality', 'advanced'],
      ['five', 'values-why', 'advanced'],
      ['four', 'archetypes', null],
      ['four', 'big-five', null],
      ['four', 'values', null],
      ['four', 'professional', null],
    ]);
  });

  it('lists no results while the five are off: the page is as it was', async () => {
    const result = await loadAnalyses(interviewed());
    expect(result).toMatchObject({ ok: true, value: { results: null } });
  });

  it('counts the tests done with the five alone, and the analyses not out of date when built from them', async () => {
    const basis = {
      sessions: {},
      testsV2: Object.fromEntries(
        TEST_KEYS.map((key) => [key, { session: sampleResultInputV2(key, 'basic').sessionId, level: 'basic' }]),
      ),
      interview: INTERVIEW_ID,
    };
    const made = analysisSummary('archetype', { basis });
    const result = await loadAnalyses(fiveOnly([made]), fiveResults('basic'));
    expect(result).toMatchObject({ ok: true, value: { testsDone: true, interviewDone: true } });
    if (!result.ok) throw new Error('loaded');
    expect(result.value.cards[0]?.outdated).toBe(false);
    // The same takes finished again at advanced make it out of date.
    const deeper = await loadAnalyses(fiveOnly([made]), fiveResults('advanced'));
    expect(deeper.ok && deeper.value.cards[0]?.outdated).toBe(true);
  });

  it('makes an analysis from the five tests’ readings, and keeps what it was built from', async () => {
    const store = fiveOnly([]);
    const d = { ...deps(store), results: fiveResults('basic') };
    expect(await makeAnalysis(d, ADA_ID, 'personality', 'first')).toMatchObject({ ok: true });
    const input = vi.mocked(d.ai.analysis).mock.calls[0]?.[1];
    expect(Object.keys(input?.tests_v2 ?? {})).toEqual([...TEST_KEYS]);
    expect(input?.interview).toHaveLength(QUESTIONS.length);
    const saved = vi.mocked(store.saveAnalysis).mock.calls[0]?.[0];
    expect(saved?.inputs).toMatchObject({ version: 2, sessions: {}, interview: INTERVIEW_ID });
    expect(Object.keys((saved?.inputs as { tests_v2: object }).tests_v2)).toEqual([...TEST_KEYS]);
  });

  it('is refused before the five are done, with no call', async () => {
    const d = { ...deps(fiveOnly([])), results: fiveResults('basic', ['personality']) };
    expect(await makeAnalysis(d, ADA_ID, 'personality', 'first')).toMatchObject({
      ok: false,
      problem: 'tests_needed',
    });
    expect(d.ai.analysis).not.toHaveBeenCalled();
  });
});
