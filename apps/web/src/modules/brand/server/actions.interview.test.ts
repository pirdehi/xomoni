// The interview's and the analyses' Server Actions (#542), through the real brand AI gateway on its fake model: the
// session and the store are played, the gateway's database calls are scripted, and every failure of the AI is set off
// with a marker in the person's own data, as a browser test would.
import { NavigationThrow } from '@test/fakes/navigation';
import { redirectOf } from '@test/server-helpers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ADA_ID,
  ALL_TAKEN,
  ANALYSES,
  INTERVIEW_ID,
  QUESTIONS,
  TESTED_PROFILE,
  analysisSummary,
  fakeBrandStore,
  interviewTurns,
  testedStore,
  turnId,
} from '@test/fakes/brand';
import { FAKE_MARKERS } from '@test/fakes/brand-ai';
import type { BrandStore } from '../application/ports';
import { BRAND_PROBLEM_MESSAGES } from '../domain/problems';
import { requireBrandSession } from './access';
import { finishInterview, generateAnalysis, regenerateAnalysis, saveInterviewAnswer, startInterview } from './actions';

vi.mock('./access', () => ({ requireBrandSession: vi.fn() }));
const session = vi.mocked(requireBrandSession);

const limit = vi.hoisted(() => ({ allow: vi.fn((_key: string) => ({ ok: true }) as const) }));
vi.mock('./limits', async () => {
  const { oneAtATime } = await import('../application/one-at-a-time');
  return {
    aiLimiter: (key: string) => limit.allow(key),
    interviewLimiter: (key: string) => limit.allow(key),
    brandOnce: oneAtATime(),
  };
});

// The gateway's own checks run as they do on the server: the person signed in, and the database's prompts, knowledge,
// usage log and budget scripted.
const viewer = vi.hoisted(() => {
  const signedIn: { current: { id: string } | null } = { current: { id: 'ada' } };
  return signedIn;
});
const callsToday = vi.hoisted(() => ({ value: 0 }));
vi.mock('@/modules/auth/server/session', () => ({
  currentViewer: () => Promise.resolve(viewer.current),
  requireViewer: () => Promise.resolve(viewer.current),
}));
vi.mock('@/shared/supabase/server', () => ({
  createServerSupabase: () =>
    Promise.resolve({
      rpc: (fn: string, args: Record<string, unknown> = {}) => {
        if (fn === 'brand_ai_calls_today') return Promise.resolve({ data: callsToday.value, error: null });
        if (fn === 'brand_prompt')
          return Promise.resolve({
            data: { key: args.key, version: 4, body: `Made-up ${String(args.key)}.` },
            error: null,
          });
        if (fn === 'brand_kb_search') return Promise.resolve({ data: [], error: null });
        if (fn === 'brand_log_ai_usage') return Promise.resolve({ data: 1, error: null });
        return Promise.resolve({ data: null, error: { message: 'unknown', code: '42883' } });
      },
    }),
}));

const as = (store: BrandStore) => session.mockResolvedValue({ viewer: { id: ADA_ID }, store });

/** Ada with a marker in her goal, so the brand AI plays that failure for the interview. */
const markedGoal = (marker: string) =>
  testedStore({ asked: false }, { profile: () => Promise.resolve({ ...TESTED_PROFILE, goal: `${marker} Be known` }) });

/** Ada with her interview finished, its first answer carrying a marker, so the brand AI plays that failure. */
const markedInterview = (marker: string, analyses = [] as ReturnType<typeof analysisSummary>[]) =>
  testedStore(
    { finished: true },
    {
      interviewTurns: () =>
        Promise.resolve(
          interviewTurns(6).map((turn, i) => (i === 6 ? { ...turn, content: `${marker} Clear docs.` } : turn)),
        ),
      analyses: () => Promise.resolve(analyses),
    },
  );

const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

beforeEach(() => {
  session.mockReset();
  limit.allow.mockReset();
  limit.allow.mockReturnValue({ ok: true });
  viewer.current = { id: ADA_ID };
  callsToday.value = 0;
  vi.stubEnv('BRAND_AI_FAKE', '1');
  vi.stubEnv('ZAI_API_KEY', '');
});

afterEach(() => {
  vi.unstubAllEnvs();
  error.mockClear();
});

describe('startInterview (#542)', () => {
  it('asks the brand AI for the questions and stores them, in order, as the person', async () => {
    const store = testedStore({ asked: false });
    as(store);
    const result = await startInterview();
    expect(result.error).toBeUndefined();
    expect(result.interview).toMatchObject({ status: 'in_progress', questions: QUESTIONS, answers: [] });
    expect(store.addInterviewTurn).toHaveBeenCalledTimes(6);
    expect(session).toHaveBeenCalledWith('/brand/interview');
    expect(limit.allow).toHaveBeenCalledWith(ADA_ID);
  });

  it('picks up the interview in progress after a reload, with no new call', async () => {
    const store = testedStore({ answered: 2 });
    as(store);
    expect((await startInterview()).interview).toMatchObject({ id: INTERVIEW_ID, answers: ['Answer 1.', 'Answer 2.'] });
    expect(store.addInterviewTurn).not.toHaveBeenCalled();
  });

  it('needs a session, and is the 404 while the brand book is off', async () => {
    session.mockRejectedValue(new NavigationThrow('/login?next=%2Fbrand%2Finterview'));
    expect(await redirectOf(startInterview())).toBe('/login?next=%2Fbrand%2Finterview');
    session.mockRejectedValue(new NavigationThrow('not-found'));
    expect(await redirectOf(startInterview())).toBe('not-found');
  });

  it('sends a person to their tests before all four are done, and to the start page before consent', async () => {
    as(fakeBrandStore());
    expect(await redirectOf(startInterview())).toBe('/brand/tests');
    as(testedStore({ asked: false }, { profile: () => Promise.resolve(null) }));
    expect(await redirectOf(startInterview())).toBe('/brand/start');
  });

  it.each([
    [FAKE_MARKERS.rate_limited, 'ai_busy'],
    [FAKE_MARKERS.timeout, 'ai_busy'],
    [FAKE_MARKERS.invalid_json, 'ai_retry'],
    [FAKE_MARKERS.quota, 'ai_tomorrow'],
    [FAKE_MARKERS.upstream, 'ai_unavailable'],
  ])('says calmly when the brand AI fails (%s), storing nothing and logging only the kind', async (marker, problem) => {
    const store = markedGoal(marker);
    as(store);
    const result = await startInterview();
    expect(result).toEqual({ error: BRAND_PROBLEM_MESSAGES[problem as 'ai_busy'], problem });
    expect(store.addInterviewTurn).not.toHaveBeenCalled();
    expect(JSON.stringify(error.mock.calls)).not.toContain('Be known');
  });

  it('says come back tomorrow once the day’s AI budget is used', async () => {
    callsToday.value = 60;
    as(testedStore({ asked: false }));
    expect(await startInterview()).toEqual({ error: BRAND_PROBLEM_MESSAGES.ai_tomorrow, problem: 'ai_tomorrow' });
  });

  it('says to sign in again when the gateway finds no session', async () => {
    viewer.current = null;
    as(testedStore({ asked: false }));
    expect(await startInterview()).toEqual({ error: BRAND_PROBLEM_MESSAGES.signed_out, problem: 'signed_out' });
  });

  it('is rate-limited per person', async () => {
    limit.allow.mockReturnValue({ ok: false, retryAfterMs: 5_000 } as never);
    const store = testedStore({ asked: false });
    as(store);
    expect(await startInterview()).toEqual({ error: BRAND_PROBLEM_MESSAGES.rate_limited, problem: 'rate_limited' });
    expect(store.interviewTurns).not.toHaveBeenCalled();
  });

  it('never shows the model’s own words in an error', async () => {
    as(markedGoal(FAKE_MARKERS.clinical));
    const result = await startInterview();
    expect(result.problem).toBe('ai_retry');
    expect(result.error).not.toMatch(/sertraline|depression/i);
  });
});

describe('saveInterviewAnswer (#542)', () => {
  it('saves the next answer as given, and says how far the interview is', async () => {
    const store = testedStore({ answered: 1 });
    as(store);
    expect(await saveInterviewAnswer({ interview: INTERVIEW_ID, question: 1, answer: 'Founders.' })).toEqual({
      answered: 2,
      total: 6,
    });
    expect(store.addInterviewTurn).toHaveBeenCalledWith('user', 'Founders.');
  });

  it('refuses bad, missing and oversized input with a message', async () => {
    as(testedStore({ answered: 1 }));
    const cases: [unknown, keyof typeof BRAND_PROBLEM_MESSAGES][] = [
      [undefined, 'bad_input'],
      ['Founders.', 'bad_input'],
      [{ interview: INTERVIEW_ID, question: 'one', answer: 'x' }, 'bad_input'],
      [{ interview: INTERVIEW_ID, question: 1 }, 'bad_input'],
      [{ interview: INTERVIEW_ID, question: 1, answer: '  ' }, 'blank_answer'],
      [{ interview: INTERVIEW_ID, question: 1, answer: 'x'.repeat(2001) }, 'too_large'],
      [{ interview: 'x', question: 1, answer: 'x' }, 'no_interview'],
    ];
    for (const [input, problem] of cases)
      expect(await saveInterviewAnswer(input)).toEqual({ error: BRAND_PROBLEM_MESSAGES[problem], problem });
  });

  it('refuses another person’s interview as one that doesn’t exist, and a page behind another tab as stale', async () => {
    const store = testedStore({ answered: 1 });
    as(store);
    expect(await saveInterviewAnswer({ interview: turnId(9999), question: 1, answer: 'x' })).toEqual({
      error: BRAND_PROBLEM_MESSAGES.no_interview,
      problem: 'no_interview',
    });
    expect(await saveInterviewAnswer({ interview: INTERVIEW_ID, question: 0, answer: 'Changed.' })).toEqual({
      error: BRAND_PROBLEM_MESSAGES.stale,
      problem: 'stale',
    });
    expect(store.addInterviewTurn).not.toHaveBeenCalled();
  });

  it('needs a session, is the 404 while off, and is rate-limited', async () => {
    session.mockRejectedValue(new NavigationThrow('/login?next=%2Fbrand%2Finterview'));
    expect(await redirectOf(saveInterviewAnswer({}))).toBe('/login?next=%2Fbrand%2Finterview');
    session.mockRejectedValue(new NavigationThrow('not-found'));
    expect(await redirectOf(saveInterviewAnswer({}))).toBe('not-found');
    as(testedStore({ answered: 1 }));
    limit.allow.mockReturnValue({ ok: false, retryAfterMs: 1_000 } as never);
    expect(await saveInterviewAnswer({ interview: INTERVIEW_ID, question: 1, answer: 'x' })).toMatchObject({
      problem: 'rate_limited',
    });
  });

  it('says when the store failed, logging it', async () => {
    as(testedStore({ answered: 1 }, { addInterviewTurn: () => Promise.reject(new Error('down')) }));
    expect(await saveInterviewAnswer({ interview: INTERVIEW_ID, question: 1, answer: 'x' })).toEqual({
      error: BRAND_PROBLEM_MESSAGES.failed,
      problem: 'failed',
    });
    expect(error).toHaveBeenCalledWith('brand: save interview answer failed', 'down');
  });
});

describe('finishInterview (#542)', () => {
  it('finishes a fully answered interview and opens the analyses', async () => {
    const store = testedStore({ answered: 6 });
    as(store);
    expect(await redirectOf(finishInterview(INTERVIEW_ID))).toBe('/brand/analyses');
    expect(store.finishInterview).toHaveBeenCalledWith(INTERVIEW_ID, 6);
  });

  it('refuses one with questions left, another person’s, or an id that isn’t one', async () => {
    as(testedStore({ answered: 5 }));
    expect(await finishInterview(INTERVIEW_ID)).toEqual({
      error: BRAND_PROBLEM_MESSAGES.unanswered,
      problem: 'unanswered',
    });
    expect(await finishInterview(turnId(9999))).toMatchObject({ problem: 'no_interview' });
    expect(await finishInterview({ id: INTERVIEW_ID })).toMatchObject({ problem: 'no_interview' });
  });

  it('needs a session, is the 404 while off, and is rate-limited', async () => {
    session.mockRejectedValue(new NavigationThrow('/login?next=%2Fbrand%2Finterview'));
    expect(await redirectOf(finishInterview(INTERVIEW_ID))).toBe('/login?next=%2Fbrand%2Finterview');
    session.mockRejectedValue(new NavigationThrow('not-found'));
    expect(await redirectOf(finishInterview(INTERVIEW_ID))).toBe('not-found');
    as(testedStore({ answered: 6 }));
    limit.allow.mockReturnValue({ ok: false, retryAfterMs: 1_000 } as never);
    expect(await finishInterview(INTERVIEW_ID)).toMatchObject({ problem: 'rate_limited' });
  });
});

describe('generateAnalysis (#542)', () => {
  it('makes the analysis with the brand AI and keeps it with what it was built from', async () => {
    const store = testedStore({ answered: 6, finished: true });
    as(store);
    const result = await generateAnalysis('archetype');
    expect(result.error).toBeUndefined();
    expect(result.analysis).toMatchObject({ id: ANALYSES.older, kind: 'archetype', title: 'Your archetype analysis' });
    expect(store.saveAnalysis).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'archetype', model: 'fake', promptVersion: 4 }),
    );
    expect(session).toHaveBeenCalledWith('/brand/analyses');
  });

  it('returns one already made without a call', async () => {
    const store = testedStore(
      { answered: 6, finished: true },
      { analyses: () => Promise.resolve([analysisSummary('archetype')]) },
    );
    as(store);
    expect((await generateAnalysis('archetype')).analysis?.id).toBe(ANALYSES.archetype);
    expect(store.saveAnalysis).not.toHaveBeenCalled();
  });

  it('refuses a kind that isn’t one of the three', async () => {
    as(testedStore({ answered: 6, finished: true }));
    for (const kind of ['mbti', undefined, 3, { kind: 'archetype' }, 'x'.repeat(10_000)])
      expect(await generateAnalysis(kind)).toEqual({ error: BRAND_PROBLEM_MESSAGES.bad_input, problem: 'bad_input' });
  });

  it.each([
    [FAKE_MARKERS.rate_limited, 'ai_busy'],
    [FAKE_MARKERS.timeout, 'ai_busy'],
    [FAKE_MARKERS.invalid_json, 'ai_retry'],
  ])('says calmly when the brand AI fails (%s), keeping nothing', async (marker, problem) => {
    const store = markedInterview(marker);
    as(store);
    expect(await generateAnalysis('professional')).toEqual({
      error: BRAND_PROBLEM_MESSAGES[problem as 'ai_busy'],
      problem,
    });
    expect(store.saveAnalysis).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith(
      'brand: make analysis failed',
      expect.stringMatching(/^analysis professional: /),
    );
  });

  it('sends a person to the interview before it is finished', async () => {
    as(testedStore({ answered: 6 }));
    expect(await redirectOf(generateAnalysis('archetype'))).toBe('/brand/interview');
  });

  it('needs a session, is the 404 while off, and is rate-limited', async () => {
    session.mockRejectedValue(new NavigationThrow('/login?next=%2Fbrand%2Fanalyses'));
    expect(await redirectOf(generateAnalysis('archetype'))).toBe('/login?next=%2Fbrand%2Fanalyses');
    session.mockRejectedValue(new NavigationThrow('not-found'));
    expect(await redirectOf(regenerateAnalysis('archetype'))).toBe('not-found');
    const store = testedStore({ answered: 6, finished: true });
    as(store);
    limit.allow.mockReturnValue({ ok: false, retryAfterMs: 1_000 } as never);
    expect(await generateAnalysis('archetype')).toMatchObject({ problem: 'rate_limited' });
    expect(store.saveAnalysis).not.toHaveBeenCalled();
  });
});

describe('regenerateAnalysis (#542)', () => {
  const retaken = [
    ...ALL_TAKEN,
    { ...ALL_TAKEN.find((take) => take.key === 'values')!, id: 'values-2', completedAt: '2026-12-02T10:00:00Z' },
  ];

  it('makes a new analysis after a retake, keeping the old one', async () => {
    const store = testedStore(
      { answered: 6, finished: true },
      { tests: () => Promise.resolve(retaken), analyses: () => Promise.resolve([analysisSummary('archetype')]) },
    );
    as(store);
    expect((await regenerateAnalysis('archetype')).analysis?.id).toBe(ANALYSES.older);
    expect(store.saveAnalysis).toHaveBeenCalledTimes(1);
  });

  it('makes nothing when the latest is up to date', async () => {
    const store = testedStore(
      { answered: 6, finished: true },
      { analyses: () => Promise.resolve([analysisSummary('archetype')]) },
    );
    as(store);
    expect((await regenerateAnalysis('archetype')).analysis?.id).toBe(ANALYSES.archetype);
    expect(store.saveAnalysis).not.toHaveBeenCalled();
  });

  it('says calmly when the brand AI fails', async () => {
    as(markedInterview(FAKE_MARKERS.timeout, [analysisSummary('archetype', { basis: null })]));
    expect(await regenerateAnalysis('archetype')).toMatchObject({ problem: 'ai_busy' });
    expect(error).toHaveBeenCalledWith('brand: update analysis failed', 'analysis archetype: timeout');
  });
});
