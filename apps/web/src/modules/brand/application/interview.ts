// The interview's use cases (#542): reading it, starting it (the brand AI's five to eight questions, stored as turns),
// saving each answer as given, and finishing it, which moves the person on to their analyses. A person's interview
// writes run one at a time and within their rate limit; each checks that the interview is theirs and the latest, and
// that the page isn't behind what another tab did. The questions are asked once: a reload picks the interview up from
// its stored turns, never a new call. A retake is a new interview, allowed only after a test was retaken, and every
// earlier interview is kept. While the five tests are on (#635), it begins once each of the five has a finished level
// (or the four first tests are done, for the people who took them), and the brand AI reads the five's results.
import { promptInput } from '../domain/ai-input';
import { isSessionId } from '../domain/answer-write';
import {
  INTERVIEW_LIMITS,
  type InterviewView,
  canRetakeInterview,
  checkAnswerText,
  finishOf,
  interviewView,
  questionsToStore,
  splitInterviews,
} from '../domain/interview';
import { aiProblemOf } from '../domain/problems';
import { testsV2Input } from '../domain/results-ai-v2';
import { type BrandProfile, hasCurrentConsent } from '../domain/start';
import { type Journey, latestInterview, professionalAnswers, readJourney, testsDone, testsTakenAt } from './journey';
import type { BrandAi, BrandStore, OneAtATime, RateLimiter } from './ports';
import type { TestsV2Store } from './tests-v2';
import { type BrandResult, guard, ok, refused } from './use-cases';

/** What the interview's writes need: the store and the brand AI as the person, their rate limit, and one at a time. */
export interface InterviewDeps {
  readonly store: BrandStore;
  readonly ai: BrandAi;
  /** The person's limit on interview writes. */
  readonly allow: RateLimiter;
  readonly once: OneAtATime;
  /** The five tests' finished takes (#621), given only while they are on (#635): what the questions read beside. */
  readonly results?: Pick<TestsV2Store, 'resultInput'>;
}

/** What the interview's page shows. */
export interface InterviewPage {
  readonly profile: BrandProfile | null;
  /** Whether the tests are done, so the interview may begin: the five while they are on (#635), or the four. */
  readonly testsDone: boolean;
  /** The latest interview, finished or not; null before the first. */
  readonly interview: InterviewView | null;
  /** How many interviews came before it, each kept. */
  readonly earlier: number;
  /** Whether the person may take the interview again: a test was retaken since the latest began. */
  readonly canRetake: boolean;
}

/** The key the person's interview writes run under, one at a time. */
const interviewKey = (userId: string) => `${userId}:interview`;

/** The latest interview as its page shows it, or null. */
function latestView(journey: Journey): InterviewView | null {
  const latest = latestInterview(journey);
  return latest ? interviewView(latest, journey.finished) : null;
}

/**
 * The interview's page: the latest interview, whether the tests are done, and whether a retake is allowed; `results`
 * is the five tests' store, given only while they are on (#635).
 */
export async function loadInterview(
  store: BrandStore,
  results?: Pick<TestsV2Store, 'resultInput'>,
): Promise<BrandResult<InterviewPage>> {
  return guard(async () => {
    const journey = await readJourney(store, results);
    const interview = latestView(journey);
    return ok({
      profile: journey.profile,
      testsDone: testsDone(journey),
      interview,
      earlier: Math.max(0, journey.interviews.length - 1),
      canRetake: canRetakeInterview(interview, testsTakenAt(journey)),
    });
  });
}

/**
 * Starts the person's interview: the brand AI's questions from their profile, latest scores and questionnaire, and the
 * five tests' readings while they are on (#635), stored one by one as `assistant` turns. An interview already open is
 * returned as it is, with no call; so is a finished one, unless a test was retaken since it began, when this is a
 * retake, a new interview. Needs the consent and the tests done (the five, or the four first tests). The brand AI's failures come back as problems the person can act on.
 */
export async function startInterview(deps: InterviewDeps, userId: string): Promise<BrandResult<InterviewView>> {
  const allowed = deps.allow(userId);
  if (!allowed.ok) return refused('rate_limited', { retryAfterMs: allowed.retryAfterMs });
  return guard(async () => {
    const run = await deps.once(interviewKey(userId), async (): Promise<BrandResult<InterviewView>> => {
      const journey = await readJourney(deps.store, deps.results);
      const { profile, takes } = journey;
      if (!hasCurrentConsent(profile) || profile === null) return refused('consent_required');
      if (!testsDone(journey)) return refused('tests_needed');
      const latest = latestView(journey);
      if (latest && (latest.status !== 'finished' || !canRetakeInterview(latest, testsTakenAt(journey))))
        return ok(latest);

      const testsV2 = testsV2Input(journey.testsV2);
      const input = promptInput({
        profile,
        takes,
        professional: await professionalAnswers(deps.store, takes),
        ...(testsV2 ? { testsV2 } : {}),
      });
      const outcome = await deps.ai.interview(input);
      if (!outcome.ok) return refused(aiProblemOf(outcome.failure), { detail: `interview: ${outcome.failure}` });
      const questions = questionsToStore(outcome.value);
      if (!questions) return refused('ai_retry', { detail: 'interview: questions that cannot be stored' });

      // One by one, so each has its own time and the order the brand AI gave stays the order they are asked in.
      const stored = [];
      for (const question of questions) stored.push(await deps.store.addInterviewTurn('assistant', question));
      const [interview] = splitInterviews(stored);
      return interview ? ok(interviewView(interview, journey.finished)) : refused('failed');
    });
    return run.busy ? refused('busy') : run.value;
  });
}

/** One answer, as the interview's page sends it: the interview's id, the question's place (from 0), and the answer. */
export interface AnswerInput {
  readonly interview: string;
  readonly question: number;
  readonly answer: string;
}

/** How far the interview is once an answer is saved. */
export interface AnswerSaved {
  readonly answered: number;
  readonly total: number;
}

/** The answer's fields from an untrusted value, or the problem with them. */
function readAnswer(
  input: unknown,
): AnswerInput | { problem: 'bad_input' | 'no_interview' | 'blank_answer' | 'too_large' } {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return { problem: 'bad_input' };
  const { interview, question, answer } = input as Record<string, unknown>;
  if (!isSessionId(interview)) return { problem: 'no_interview' };
  if (typeof question !== 'number' || !Number.isInteger(question) || question < 0) return { problem: 'bad_input' };
  if (question >= INTERVIEW_LIMITS.maxQuestions) return { problem: 'bad_input' };
  const text = checkAnswerText(answer);
  if (!text.ok)
    return {
      problem: text.problem === 'blank' ? 'blank_answer' : text.problem === 'too_long' ? 'too_large' : 'bad_input',
    };
  return { interview, question, answer: text.text };
}

/**
 * Saves the person's answer to one question of their latest interview, exactly as given, as a `user` turn: the next
 * question only, so the answers stay in the questions' order. The same answer sent again (a double click, a retry after
 * a lost reply) is taken as saved; another interview, a finished one, or a question the page shouldn't be on is
 * `stale`, so the page reloads rather than misplace an answer.
 */
export async function answerInterview(
  deps: InterviewDeps,
  userId: string,
  input: unknown,
): Promise<BrandResult<AnswerSaved>> {
  const allowed = deps.allow(userId);
  if (!allowed.ok) return refused('rate_limited', { retryAfterMs: allowed.retryAfterMs });
  const read = readAnswer(input);
  if ('problem' in read) return refused(read.problem);
  return guard(async () => {
    const run = await deps.once(interviewKey(userId), async (): Promise<BrandResult<AnswerSaved>> => {
      const [turns, finished] = await Promise.all([deps.store.interviewTurns(), deps.store.finishedInterviews()]);
      const interviews = splitInterviews(turns);
      const latest = interviews[interviews.length - 1];
      if (!latest || latest.id !== read.interview)
        return refused(interviews.some((interview) => interview.id === read.interview) ? 'stale' : 'no_interview');
      if (finishOf(latest, finished)) return refused('stale');
      const total = latest.questions.length;
      const next = latest.answers.length;
      if (read.question < next)
        return latest.answers[read.question]?.text === read.answer ? ok({ answered: next, total }) : refused('stale');
      if (read.question > next || next >= total) return refused('stale');
      await deps.store.addInterviewTurn('user', read.answer);
      return ok({ answered: next + 1, total });
    });
    return run.busy ? refused('busy') : run.value;
  });
}

/**
 * Finishes the person's latest interview once every question is answered (`interview_done`, which moves them to
 * `interviewed`); finishing it again is taken as done. Another or an older interview is `stale`.
 */
export async function finishInterview(deps: InterviewDeps, userId: string, interviewId: unknown): Promise<BrandResult> {
  const allowed = deps.allow(userId);
  if (!allowed.ok) return refused('rate_limited', { retryAfterMs: allowed.retryAfterMs });
  if (!isSessionId(interviewId)) return refused('no_interview');
  return guard(async () => {
    const run = await deps.once(interviewKey(userId), async (): Promise<BrandResult> => {
      const [turns, finished] = await Promise.all([deps.store.interviewTurns(), deps.store.finishedInterviews()]);
      const interviews = splitInterviews(turns);
      const latest = interviews[interviews.length - 1];
      if (!latest || latest.id !== interviewId)
        return refused(interviews.some((interview) => interview.id === interviewId) ? 'stale' : 'no_interview');
      if (finishOf(latest, finished)) return ok(null);
      if (latest.answers.length < latest.questions.length) return refused('unanswered');
      await deps.store.finishInterview(latest.id, latest.questions.length);
      return ok(null);
    });
    return run.busy ? refused('busy') : run.value;
  });
}
