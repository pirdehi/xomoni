// Why something on the brand book's pages didn't happen (#541), in words a person can act on. The database's own
// messages and codes stay in the server's logs. Pure.
import { ANSWER_PROBLEMS, type AnswerProblem } from './answers';

/**
 * What went wrong: signed out (or a code still owed from an authenticator app), no consent yet, a test that isn't
 * there, a session that isn't the person's or doesn't exist, a test already finished, a test not fully answered, an
 * answer that doesn't fit its question, a request that isn't one or is too large, too many writes, or anything else.
 *
 * The interview and the analyses (#542) add: the four tests not all done yet, no finished interview yet, no interview
 * to answer, a page behind what another tab did, an interview with questions left, an empty answer, the same AI task
 * already running, and the brand AI's failures, as the person can act on them: busy (try again shortly), today's
 * allowance used (tomorrow), unavailable for now, or an answer that didn't come out right (try again).
 *
 * The brand book (#543) adds: the analyses not done yet, a book or version that isn't the person's or doesn't exist,
 * a book changed in another tab since the page opened, an edit that doesn't fit the blocks' rules or is too large to
 * save at once, and sections still being made.
 */
export type BrandProblem =
  | 'signed_out'
  | 'consent_required'
  | 'no_such_test'
  | 'not_found'
  | 'finished'
  | 'incomplete'
  | 'invalid_answer'
  | 'bad_input'
  | 'too_large'
  | 'rate_limited'
  | 'failed'
  | 'tests_needed'
  | 'interview_needed'
  | 'no_interview'
  | 'stale'
  | 'unanswered'
  | 'blank_answer'
  | 'busy'
  | 'ai_busy'
  | 'ai_tomorrow'
  | 'ai_unavailable'
  | 'ai_retry'
  | 'analyses_needed'
  | 'no_book'
  | 'book_stale'
  | 'invalid_book'
  | 'book_too_large'
  | 'sections_pending';

/** The words a person reads for each {@link BrandProblem}. */
export const BRAND_PROBLEM_MESSAGES: Readonly<Record<BrandProblem, string>> = {
  signed_out: 'Your session has ended. Sign in again to go on; your saved answers are kept.',
  consent_required: 'Agree to how your brand data is used before you take a test.',
  no_such_test: 'This test isn’t available right now.',
  not_found: 'We can’t find this test. Open it again from your tests.',
  finished: 'This test is already finished. Retake it from your tests to answer again.',
  incomplete: 'Answer every question to finish this test.',
  invalid_answer: 'One of your answers doesn’t fit its question. Check it and try again.',
  bad_input: 'That didn’t look right. Reload the page and try again.',
  too_large: 'That answer is too long to save.',
  rate_limited: 'You’re answering faster than we can save. Wait a few seconds; your answers are kept.',
  failed: 'We couldn’t save that. Check your connection and try again; your answers are kept.',
  tests_needed: 'Finish your four tests first: the interview builds on them.',
  interview_needed: 'Finish your interview first: your analyses build on it.',
  no_interview: 'There’s no interview to answer just now. Open your interview again.',
  stale: 'Your interview changed in another tab. Reload the page to go on where you left off.',
  unanswered: 'Answer every question to finish your interview.',
  blank_answer: 'Write an answer before you go on.',
  busy: 'This is already being made. Wait a moment, then reload the page.',
  ai_busy: 'Xomoni’s brand AI is busy just now. Try again in a minute; everything you’ve done is kept.',
  ai_tomorrow: 'You’ve used today’s brand AI allowance. Come back tomorrow; everything you’ve done is kept.',
  ai_unavailable: 'Xomoni’s brand AI is unavailable for the moment. Try again later; everything you’ve done is kept.',
  ai_retry: 'The brand AI’s answer didn’t come out right this time. Try again.',
  analyses_needed: 'Your analyses come first: your brand book builds on them.',
  no_book: 'We can’t find this brand book or version. Open your brand book again.',
  book_stale: 'Your brand book changed in another tab. Reload the page to see the latest; every version is kept.',
  invalid_book: 'Something in your changes doesn’t fit. Check the fields marked in red and try again.',
  book_too_large: 'Your changes are too large to save at once. Shorten some sections, then save again.',
  sections_pending: 'Some sections aren’t made yet. Let the page finish making them first.',
};

/**
 * The problem to show for each way a brand AI task can fail (the gateway's failure kinds, #540), as the person can act
 * on it. Never the model's words: the page says what happened in its own.
 * - busy or slow (`rate_limited`, `timeout`): try again shortly;
 * - today's allowance used (`quota_exhausted`, `budget_exhausted`): come back tomorrow;
 * - not working for now (`unavailable`, `upstream`): try again later;
 * - an answer that couldn't be used (`invalid_output`, `unsafe_output`, `content_filtered`): try again;
 * - nobody signed in (`unauthenticated`): sign in again;
 * - anything else (`bad_request`, `too_large`, a kind this version doesn't know): failed.
 */
export const AI_FAILURE_PROBLEMS: Readonly<Record<string, BrandProblem>> = {
  rate_limited: 'ai_busy',
  timeout: 'ai_busy',
  quota_exhausted: 'ai_tomorrow',
  budget_exhausted: 'ai_tomorrow',
  unavailable: 'ai_unavailable',
  upstream: 'ai_unavailable',
  invalid_output: 'ai_retry',
  unsafe_output: 'ai_retry',
  content_filtered: 'ai_retry',
  unauthenticated: 'signed_out',
  bad_request: 'failed',
  too_large: 'failed',
};

/** The problem for a brand AI failure of `kind` ({@link AI_FAILURE_PROBLEMS}); `failed` for one it doesn't know. */
export function aiProblemOf(kind: string): BrandProblem {
  return Object.hasOwn(AI_FAILURE_PROBLEMS, kind) ? (AI_FAILURE_PROBLEMS[kind] ?? 'failed') : 'failed';
}

/** Whether `problem` is one of the brand AI's, which the page shows with *Try again*. */
export function isAiProblem(problem: BrandProblem): boolean {
  return problem === 'ai_busy' || problem === 'ai_tomorrow' || problem === 'ai_unavailable' || problem === 'ai_retry';
}

/** A failure of the brand store, with the problem to show and, for the logs, the database's own words. */
export class BrandError extends Error {
  /** What to tell the person. */
  readonly problem: BrandProblem;
  /** For an answer that doesn't fit: which item, and why. */
  readonly itemKey: string | null;
  /** For an answer that doesn't fit: the database's reason, one of answers.ts's codes. */
  readonly answerProblem: AnswerProblem | null;

  constructor(problem: BrandProblem, detail: string, item?: { key: string | null; problem: AnswerProblem | null }) {
    super(detail);
    this.name = 'BrandError';
    this.problem = problem;
    this.itemKey = item?.key ?? null;
    this.answerProblem = item?.problem ?? null;
  }
}

/** The problem behind anything a store threw: its own, or `failed` for anything unexpected. */
export function problemOf(error: unknown): BrandProblem {
  return error instanceof BrandError ? error.problem : 'failed';
}

/** Whether `value` is one of answers.ts's codes, as the database's trigger gives them in its hint. */
export function isAnswerProblem(value: unknown): value is AnswerProblem {
  return typeof value === 'string' && Object.hasOwn(ANSWER_PROBLEMS, value);
}

/** What a brand page says when it couldn't read the person's data; nothing of theirs is lost. */
export const LOAD_FAILED_MESSAGE =
  'We couldn’t load this page just now. Reload it to try again; nothing you saved is lost.';
