import type { AnswerChanges } from '../domain/answer-write';
import type { TestRecord } from '../domain/history';
import type { TestScores } from '../domain/scoring';
import type { ActiveInstrument, TestSession } from '../domain/session';
import type { BrandProfile, StartInput } from '../domain/start';

/**
 * A person's brand data (#541), read and written as the signed-in person: their profile, the active tests, their
 * sessions and answers. Every write the database makes on their behalf goes through its `brand_*` functions, which
 * check the caller, the consent and the shape; answers are written to the person's own session in progress, which Row
 * Level Security and the answers' trigger check. A call that fails throws a `BrandError` with its problem.
 */
export interface BrandStore {
  /** The person's profile, or null when they never started. */
  profile(): Promise<BrandProfile | null>;
  /** Records the goal, role and career stage, and the consent to `consentVersion` (`brand_start`). */
  start(input: StartInput, consentVersion: string): Promise<void>;
  /** The active tests, in the order they are taken. */
  activeInstruments(): Promise<ActiveInstrument[]>;
  /** Starts a test, or returns the session already in progress of it; its id. */
  startTest(key: string): Promise<string>;
  /** One of the person's own sessions, or null when there is no such session of theirs. */
  session(id: string): Promise<TestSession | null>;
  /** Saves answers in one of the person's sessions in progress: a value is written, `null` clears it. */
  saveAnswers(sessionId: string, answers: AnswerChanges): Promise<void>;
  /** Finishes one of the person's sessions in progress; the scores the database computed. */
  completeTest(sessionId: string): Promise<TestScores>;
  /** Every take of every test the person began, with scores or progress. */
  tests(): Promise<TestRecord[]>;
  /**
   * Records that the person signed up (`brand_record_event('signed_up')`, #544), for the super-admin's funnel and
   * timeline. It makes their profile, at `signed_up`, when they have none; the landing calls it once, for a new account.
   */
  recordSignedUp(): Promise<void>;
}

/** Whether a person (by key) may write now; when not, how long until they may. */
export type RateLimiter = (
  key: string,
) => { readonly ok: true } | { readonly ok: false; readonly retryAfterMs: number };
