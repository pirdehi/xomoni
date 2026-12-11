import { describe, expect, it, vi } from 'vitest';
import {
  ADA_ID,
  ALL_TAKEN,
  INTERVIEW_DONE,
  INTERVIEW_ID,
  PROFESSIONAL_SESSION,
  PROFILE,
  QUESTIONS,
  TESTED_PROFILE,
  fakeBrandAi,
  fakeBrandStore,
  interviewTurns,
  testedStore,
  turnId,
} from '@test/fakes/brand';
import { fiveResults } from '@test/fakes/brand-v2';
import { TEST_KEYS } from '../domain/instrument-v2';
import { INTERVIEW_LIMITS } from '../domain/interview';
import { BrandError } from '../domain/problems';
import { answerInterview, finishInterview, loadInterview, startInterview } from './interview';
import { oneAtATime } from './one-at-a-time';
import type { BrandStore, OneAtATime, RateLimiter } from './ports';

const allowAll: RateLimiter = () => ({ ok: true });
const refuseAll: RateLimiter = () => ({ ok: false, retryAfterMs: 4_000 });
const busy: OneAtATime = () => Promise.resolve({ busy: true });

function deps(store: BrandStore = testedStore(), over: { allow?: RateLimiter; once?: OneAtATime } = {}) {
  const ai = fakeBrandAi();
  return { store, ai, allow: over.allow ?? allowAll, once: over.once ?? oneAtATime() };
}

/** A test retaken after Ada's interview began: the values, on 2 December. */
const RETAKEN = [
  ...ALL_TAKEN,
  { ...ALL_TAKEN.find((take) => take.key === 'values')!, id: 'values-2', completedAt: '2026-12-02T10:00:00Z' },
];

describe('loadInterview (#542)', () => {
  it('reads the latest interview, whether the tests are done, and whether a retake is allowed', async () => {
    const result = await loadInterview(testedStore({ answered: 2 }));
    expect(result).toMatchObject({
      ok: true,
      value: { testsDone: true, earlier: 0, canRetake: false, profile: TESTED_PROFILE },
    });
    if (!result.ok) throw new Error('loaded');
    expect(result.value.interview).toMatchObject({ id: INTERVIEW_ID, status: 'in_progress', questions: QUESTIONS });
    expect(result.value.interview?.answers).toEqual(['Answer 1.', 'Answer 2.']);
  });

  it('has no interview before the first, and the tests not done before all four are', async () => {
    const result = await loadInterview(fakeBrandStore());
    expect(result).toMatchObject({
      ok: true,
      value: { testsDone: false, interview: null, earlier: 0, canRetake: false },
    });
  });

  it('allows a retake once a test was retaken after a finished interview, and counts the earlier ones', async () => {
    const turns = [...interviewTurns(6), ...interviewTurns(0, ['Again?'], 50)].map((turn, i) =>
      i >= 12 ? { ...turn, createdAt: `2026-12-03T00:00:0${String(i - 12)}Z` } : turn,
    );
    const store = testedStore({ finished: true }, { tests: () => Promise.resolve(RETAKEN) });
    expect(await loadInterview(store)).toMatchObject({ ok: true, value: { canRetake: true, earlier: 0 } });
    const two = testedStore({ finished: true }, { interviewTurns: () => Promise.resolve(turns) });
    expect(await loadInterview(two)).toMatchObject({
      ok: true,
      value: { earlier: 1, interview: { status: 'in_progress' } },
    });
  });

  it('says when the store failed', async () => {
    const store = fakeBrandStore({ interviewTurns: () => Promise.reject(new Error('down')) });
    expect(await loadInterview(store)).toMatchObject({ ok: false, problem: 'failed', detail: 'down' });
  });
});

describe('startInterview (#542)', () => {
  it('asks the brand AI once and stores its questions in order, one turn each', async () => {
    const d = deps(testedStore({ asked: false }));
    const result = await startInterview(d, ADA_ID);
    expect(result).toMatchObject({ ok: true, value: { status: 'in_progress', questions: QUESTIONS, answers: [] } });
    expect(d.ai.interview).toHaveBeenCalledTimes(1);
    expect(vi.mocked(d.store.addInterviewTurn).mock.calls).toEqual(
      QUESTIONS.map((question) => ['assistant', question]),
    );
  });

  it('sends only the goal, role and stage, the latest scores and the questionnaire’s answers', async () => {
    const d = deps(testedStore({ asked: false }));
    await startInterview(d, ADA_ID);
    const input = vi.mocked(d.ai.interview).mock.calls[0]?.[0];
    expect(input).toEqual({
      profile: { goal: PROFILE.goal, role: PROFILE.role, career_stage: PROFILE.careerStage },
      scores: {
        archetypes: { owl: 50, fox: 88, elk: 63 },
        'big-five': { calm: 75, bold: 40 },
        values: { care: 92 },
      },
      answers: { professional: PROFESSIONAL_SESSION.answers },
    });
    expect(d.store.session).toHaveBeenCalledWith(PROFESSIONAL_SESSION.id);
  });

  it('picks up the interview in progress, or a finished one with no retake, without a call', async () => {
    for (const store of [testedStore({ answered: 3 }), testedStore({ answered: 6, finished: true })]) {
      const d = deps(store);
      const result = await startInterview(d, ADA_ID);
      expect(result).toMatchObject({ ok: true, value: { id: INTERVIEW_ID } });
      expect(d.ai.interview).not.toHaveBeenCalled();
      expect(d.store.addInterviewTurn).not.toHaveBeenCalled();
    }
  });

  it('starts a new interview after a test was retaken, keeping the old one', async () => {
    const d = deps(testedStore({ answered: 6, finished: true }, { tests: () => Promise.resolve(RETAKEN) }));
    const result = await startInterview(d, ADA_ID);
    expect(result).toMatchObject({ ok: true, value: { status: 'in_progress', answers: [] } });
    if (!result.ok) throw new Error('started');
    expect(result.value.id).not.toBe(INTERVIEW_ID);
    expect(d.ai.interview).toHaveBeenCalledTimes(1);
  });

  it('needs the consent and the four tests', async () => {
    const noConsent = deps(testedStore({}, { profile: () => Promise.resolve(null) }));
    expect(await startInterview(noConsent, ADA_ID)).toMatchObject({ ok: false, problem: 'consent_required' });
    const testing = deps(fakeBrandStore());
    expect(await startInterview(testing, ADA_ID)).toMatchObject({ ok: false, problem: 'tests_needed' });
    const stageOnly = deps(fakeBrandStore({ profile: () => Promise.resolve(TESTED_PROFILE) }));
    expect(await startInterview(stageOnly, ADA_ID)).toMatchObject({ ok: false, problem: 'tests_needed' });
    for (const d of [noConsent, testing, stageOnly]) expect(d.ai.interview).not.toHaveBeenCalled();
  });

  it.each([
    ['rate_limited', 'ai_busy'],
    ['timeout', 'ai_busy'],
    ['budget_exhausted', 'ai_tomorrow'],
    ['quota_exhausted', 'ai_tomorrow'],
    ['unavailable', 'ai_unavailable'],
    ['invalid_output', 'ai_retry'],
    ['unsafe_output', 'ai_retry'],
  ])('turns the brand AI’s %s into %s, storing nothing', async (failure, problem) => {
    const d = deps(testedStore({ asked: false }));
    vi.mocked(d.ai.interview).mockResolvedValue({ ok: false, failure });
    expect(await startInterview(d, ADA_ID)).toEqual({ ok: false, problem, detail: `interview: ${failure}` });
    expect(d.store.addInterviewTurn).not.toHaveBeenCalled();
  });

  it('refuses questions it can’t store, as an answer to try again', async () => {
    const d = deps(testedStore({ asked: false }));
    vi.mocked(d.ai.interview).mockResolvedValue({ ok: true, value: ['Only one?'], model: 'fake', promptVersion: 1 });
    expect(await startInterview(d, ADA_ID)).toMatchObject({ ok: false, problem: 'ai_retry' });
    expect(d.store.addInterviewTurn).not.toHaveBeenCalled();
  });

  it('is limited per person, and one at a time', async () => {
    const limited = deps(testedStore({ asked: false }), { allow: refuseAll });
    expect(await startInterview(limited, ADA_ID)).toEqual({ ok: false, problem: 'rate_limited', retryAfterMs: 4_000 });
    const twice = deps(testedStore({ asked: false }), { once: busy });
    expect(await startInterview(twice, ADA_ID)).toEqual({ ok: false, problem: 'busy' });
    expect(limited.ai.interview).not.toHaveBeenCalled();
    expect(twice.ai.interview).not.toHaveBeenCalled();
  });

  it('says when the store failed while storing a question', async () => {
    const store = testedStore(
      { asked: false },
      { addInterviewTurn: () => Promise.reject(new BrandError('signed_out', 'brand_interview_turns: 42501')) },
    );
    expect(await startInterview(deps(store), ADA_ID)).toMatchObject({ ok: false, problem: 'signed_out' });
  });

  it('works without a questionnaire session to read', async () => {
    const d = deps(testedStore({ asked: false }, { session: () => Promise.resolve(null) }));
    await startInterview(d, ADA_ID);
    expect(vi.mocked(d.ai.interview).mock.calls[0]?.[0].answers).toEqual({ professional: {} });
  });
});

describe('answerInterview (#542)', () => {
  const input = (question: number, answer = 'Clear docs.', interview: unknown = INTERVIEW_ID) => ({
    interview,
    question,
    answer,
  });

  it('saves the next answer exactly as given', async () => {
    const d = deps(testedStore({ answered: 2 }));
    expect(await answerInterview(d, ADA_ID, input(2, '  Clear docs.\n'))).toEqual({
      ok: true,
      value: { answered: 3, total: 6 },
    });
    expect(d.store.addInterviewTurn).toHaveBeenCalledWith('user', '  Clear docs.\n');
  });

  it('takes the same answer sent again as saved, without storing it twice', async () => {
    const d = deps(testedStore({ answered: 2 }));
    expect(await answerInterview(d, ADA_ID, input(1, 'Answer 2.'))).toEqual({
      ok: true,
      value: { answered: 2, total: 6 },
    });
    expect(d.store.addInterviewTurn).not.toHaveBeenCalled();
  });

  it('refuses another answer to an answered question, a question ahead, or one past the end, as stale', async () => {
    const d = deps(testedStore({ answered: 2 }));
    expect(await answerInterview(d, ADA_ID, input(1, 'Something else.'))).toEqual({ ok: false, problem: 'stale' });
    expect(await answerInterview(d, ADA_ID, input(3))).toEqual({ ok: false, problem: 'stale' });
    const full = deps(testedStore({ answered: 6 }));
    expect(await answerInterview(full, ADA_ID, input(6))).toEqual({ ok: false, problem: 'stale' });
    expect(d.store.addInterviewTurn).not.toHaveBeenCalled();
  });

  it('refuses an answer to a finished interview, or to an earlier one, as stale', async () => {
    const finished = deps(testedStore({ answered: 6, finished: true }));
    expect(await answerInterview(finished, ADA_ID, input(5, 'Answer 6.'))).toEqual({ ok: false, problem: 'stale' });
    const turns = [...interviewTurns(6), ...interviewTurns(0, ['Again?'], 50)].map((turn, i) =>
      i >= 12 ? { ...turn, createdAt: '2026-12-03T00:00:00Z' } : turn,
    );
    const retaken = deps(testedStore({}, { interviewTurns: () => Promise.resolve(turns) }));
    expect(await answerInterview(retaken, ADA_ID, input(0))).toEqual({ ok: false, problem: 'stale' });
  });

  it('refuses an interview that isn’t the person’s, or none at all', async () => {
    const d = deps(testedStore({ answered: 1 }));
    expect(await answerInterview(d, ADA_ID, input(1, 'x', turnId(999)))).toEqual({
      ok: false,
      problem: 'no_interview',
    });
    expect(await answerInterview(deps(testedStore({ asked: false })), ADA_ID, input(0))).toEqual({
      ok: false,
      problem: 'no_interview',
    });
    expect(d.store.addInterviewTurn).not.toHaveBeenCalled();
  });

  it('refuses bad, missing and oversized input before reading anything', async () => {
    const d = deps();
    const cases: [unknown, string][] = [
      [null, 'bad_input'],
      ['answer', 'bad_input'],
      [[1], 'bad_input'],
      [{}, 'no_interview'],
      [input(0, 'x', 'not-an-id'), 'no_interview'],
      [{ interview: INTERVIEW_ID, answer: 'x' }, 'bad_input'],
      [input(-1), 'bad_input'],
      [input(1.5), 'bad_input'],
      [input(INTERVIEW_LIMITS.maxQuestions), 'bad_input'],
      [input(0, ''), 'blank_answer'],
      [input(0, '   '), 'blank_answer'],
      [input(0, 'x'.repeat(INTERVIEW_LIMITS.answerChars + 1)), 'too_large'],
      [{ interview: INTERVIEW_ID, question: 0, answer: 42 }, 'bad_input'],
    ];
    for (const [value, problem] of cases)
      expect(await answerInterview(d, ADA_ID, value), typeof value).toEqual({
        ok: false,
        problem,
      });
    expect(d.store.interviewTurns).not.toHaveBeenCalled();
  });

  it('is limited per person, and one write at a time', async () => {
    expect(await answerInterview(deps(testedStore(), { allow: refuseAll }), ADA_ID, input(0))).toEqual({
      ok: false,
      problem: 'rate_limited',
      retryAfterMs: 4_000,
    });
    expect(await answerInterview(deps(testedStore(), { once: busy }), ADA_ID, input(0))).toEqual({
      ok: false,
      problem: 'busy',
    });
  });

  it('says when the store failed', async () => {
    const store = testedStore({}, { addInterviewTurn: () => Promise.reject(new BrandError('too_large', '23514')) });
    expect(await answerInterview(deps(store), ADA_ID, input(0))).toMatchObject({ ok: false, problem: 'too_large' });
  });
});

describe('finishInterview (#542)', () => {
  it('records the finish of a fully answered interview, naming it', async () => {
    const d = deps(testedStore({ answered: 6 }));
    expect(await finishInterview(d, ADA_ID, INTERVIEW_ID)).toEqual({ ok: true, value: null });
    expect(d.store.finishInterview).toHaveBeenCalledWith(INTERVIEW_ID, 6);
  });

  it('takes a finished interview as done, recording nothing again', async () => {
    const d = deps(testedStore({ answered: 6, finished: true }));
    expect(await finishInterview(d, ADA_ID, INTERVIEW_ID)).toEqual({ ok: true, value: null });
    expect(d.store.finishInterview).not.toHaveBeenCalled();
  });

  it('refuses one with questions left', async () => {
    const d = deps(testedStore({ answered: 5 }));
    expect(await finishInterview(d, ADA_ID, INTERVIEW_ID)).toEqual({ ok: false, problem: 'unanswered' });
    expect(d.store.finishInterview).not.toHaveBeenCalled();
  });

  it('refuses another person’s, an earlier one, or an id that isn’t one', async () => {
    const d = deps(testedStore({ answered: 6 }));
    expect(await finishInterview(d, ADA_ID, turnId(999))).toEqual({ ok: false, problem: 'no_interview' });
    expect(await finishInterview(d, ADA_ID, { id: INTERVIEW_ID })).toEqual({ ok: false, problem: 'no_interview' });
    const turns = [...interviewTurns(6), ...interviewTurns(0, ['Again?'], 50)].map((turn, i) =>
      i >= 12 ? { ...turn, createdAt: '2026-12-03T00:00:00Z' } : turn,
    );
    const retaken = deps(testedStore({}, { interviewTurns: () => Promise.resolve(turns) }));
    expect(await finishInterview(retaken, ADA_ID, INTERVIEW_ID)).toEqual({ ok: false, problem: 'stale' });
    expect(d.store.finishInterview).not.toHaveBeenCalled();
  });

  it('is limited per person, one at a time, and says when the store failed', async () => {
    expect(await finishInterview(deps(testedStore(), { allow: refuseAll }), ADA_ID, INTERVIEW_ID)).toMatchObject({
      problem: 'rate_limited',
    });
    expect(await finishInterview(deps(testedStore(), { once: busy }), ADA_ID, INTERVIEW_ID)).toEqual({
      ok: false,
      problem: 'busy',
    });
    const store = testedStore({ answered: 6 }, { finishInterview: vi.fn(() => Promise.reject(new Error('down'))) });
    expect(await finishInterview(deps(store), ADA_ID, INTERVIEW_ID)).toMatchObject({ ok: false, problem: 'failed' });
  });

  it('keeps the finish’s event as the store reads it back', () => {
    expect(INTERVIEW_DONE.interviewId).toBe(INTERVIEW_ID);
  });
});

describe('the interview on the five tests (#635)', () => {
  /** Ada agreed and took the five tests, none of the four. */
  const fiveOnly = (over: Partial<BrandStore> = {}) =>
    fakeBrandStore({ tests: () => Promise.resolve([]), interviewTurns: () => Promise.resolve([]), ...over });

  it('may begin once each of the five has a finished level, without the four', async () => {
    expect(await loadInterview(fiveOnly(), fiveResults())).toMatchObject({ ok: true, value: { testsDone: true } });
    expect(await loadInterview(fiveOnly(), fiveResults('basic', TEST_KEYS.slice(0, 4)))).toMatchObject({
      ok: true,
      value: { testsDone: false },
    });
    // While the five tests are off, nothing of them is read: the four aren't done.
    expect(await loadInterview(fiveOnly())).toMatchObject({ ok: true, value: { testsDone: false } });
  });

  it('asks the brand AI from the five tests’ readings, with no four tests’ scores and no questionnaire', async () => {
    const store = fiveOnly();
    const d = { ...deps(store), results: fiveResults('advanced') };
    expect(await startInterview(d, ADA_ID)).toMatchObject({ ok: true });
    const input = vi.mocked(d.ai.interview).mock.calls[0]?.[0];
    expect(Object.keys(input?.tests_v2 ?? {})).toEqual([...TEST_KEYS]);
    expect(input?.tests_v2?.personality).toMatchObject({ level: 'advanced' });
    expect(input?.scores).toEqual({});
    expect(input?.answers).toEqual({ professional: {} });
    expect(store.session).not.toHaveBeenCalled();
    expect(JSON.stringify(input)).not.toContain('Sample private words');
  });

  it('is refused before the five are done, with no call to the brand AI', async () => {
    const d = { ...deps(fiveOnly()), results: fiveResults('basic', ['personality']) };
    expect(await startInterview(d, ADA_ID)).toMatchObject({ ok: false, problem: 'tests_needed' });
    expect(d.ai.interview).not.toHaveBeenCalled();
  });

  it('keeps the four first tests for the people who took them, and reads the five beside them', async () => {
    const d = { ...deps(testedStore({ asked: false })), results: fiveResults('basic', ['values-why']) };
    expect(await startInterview(d, ADA_ID)).toMatchObject({ ok: true });
    const input = vi.mocked(d.ai.interview).mock.calls[0]?.[0];
    expect(Object.keys(input?.scores ?? {})).toEqual(['archetypes', 'big-five', 'values']);
    expect(input?.answers.professional).toEqual(PROFESSIONAL_SESSION.answers);
    expect(Object.keys(input?.tests_v2 ?? {})).toEqual(['values-why']);
  });

  it('allows a retake once one of the five was finished after the latest interview began', async () => {
    const finished = fiveOnly({
      interviewTurns: () => Promise.resolve(interviewTurns(6)),
      finishedInterviews: () => Promise.resolve([INTERVIEW_DONE]),
    });
    // The sample's takes were finished on 8 December, after Ada's interview of 1 December.
    expect(await loadInterview(finished, fiveResults())).toMatchObject({ ok: true, value: { canRetake: true } });
  });
});
