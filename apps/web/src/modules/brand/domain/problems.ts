// Why something on the brand book's pages didn't happen (#541), in words a person can act on. The database's own
// messages and codes stay in the server's logs. Pure.
import { ANSWER_PROBLEMS, type AnswerProblem } from './answers';

/**
 * What went wrong: signed out (or a code still owed from an authenticator app), no consent yet, a test that isn't
 * there, a session that isn't the person's or doesn't exist, a test already finished, a test not fully answered, an
 * answer that doesn't fit its question, a request that isn't one or is too large, too many writes, or anything else.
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
  | 'failed';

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
};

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
