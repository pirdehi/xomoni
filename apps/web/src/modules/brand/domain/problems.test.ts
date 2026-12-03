import { describe, expect, it } from 'vitest';
import {
  AI_FAILURE_PROBLEMS,
  BRAND_PROBLEM_MESSAGES,
  BrandError,
  LOAD_FAILED_MESSAGE,
  aiProblemOf,
  isAiProblem,
  isAnswerProblem,
  problemOf,
} from './problems';

describe('brand problems (#541)', () => {
  it('words every problem plainly, without the database’s words', () => {
    for (const message of [...Object.values(BRAND_PROBLEM_MESSAGES), LOAD_FAILED_MESSAGE]) {
      expect(message).toMatch(/[.!]$/);
      expect(message).not.toMatch(/rpc|sql|postgres|row-level|supabase/i);
    }
  });

  it('keeps a store’s problem, its item and the reason; anything else failed', () => {
    const error = new BrandError('invalid_answer', 'brand_test_answers: bad', { key: 'a01', problem: 'not_on_scale' });
    expect(problemOf(error)).toBe('invalid_answer');
    expect(error).toMatchObject({ itemKey: 'a01', answerProblem: 'not_on_scale', message: 'brand_test_answers: bad' });
    expect(new BrandError('not_found', 'gone')).toMatchObject({ itemKey: null, answerProblem: null });
    expect(problemOf(new Error('boom'))).toBe('failed');
    expect(problemOf('boom')).toBe('failed');
  });

  it('knows answers.ts’s codes from anything else', () => {
    expect(isAnswerProblem('too_long')).toBe(true);
    expect(isAnswerProblem('consent_required')).toBe(false);
    expect(isAnswerProblem(null)).toBe(false);
  });
});

describe('the brand AI’s failures, as a person can act on them (#542)', () => {
  it('says busy or slow is worth a retry shortly, a spent allowance tomorrow, and a broken answer try again', () => {
    expect(aiProblemOf('rate_limited')).toBe('ai_busy');
    expect(aiProblemOf('timeout')).toBe('ai_busy');
    expect(aiProblemOf('quota_exhausted')).toBe('ai_tomorrow');
    expect(aiProblemOf('budget_exhausted')).toBe('ai_tomorrow');
    expect(aiProblemOf('unavailable')).toBe('ai_unavailable');
    expect(aiProblemOf('upstream')).toBe('ai_unavailable');
    expect(aiProblemOf('invalid_output')).toBe('ai_retry');
    expect(aiProblemOf('unsafe_output')).toBe('ai_retry');
    expect(aiProblemOf('content_filtered')).toBe('ai_retry');
    expect(aiProblemOf('unauthenticated')).toBe('signed_out');
    expect(aiProblemOf('bad_request')).toBe('failed');
    expect(aiProblemOf('too_large')).toBe('failed');
  });

  it('treats a kind it doesn’t know, or an object’s own names, as failed', () => {
    for (const kind of ['', 'something_new', 'toString', '__proto__', 'constructor'])
      expect(aiProblemOf(kind), kind).toBe('failed');
  });

  it('words each one calmly: when to come back, and that nothing is lost', () => {
    expect(BRAND_PROBLEM_MESSAGES.ai_busy).toMatch(/try again in a minute/i);
    expect(BRAND_PROBLEM_MESSAGES.ai_tomorrow).toMatch(/come back tomorrow/i);
    expect(BRAND_PROBLEM_MESSAGES.ai_unavailable).toMatch(/unavailable/i);
    expect(BRAND_PROBLEM_MESSAGES.ai_retry).toMatch(/try again/i);
    for (const problem of Object.values(AI_FAILURE_PROBLEMS))
      expect(BRAND_PROBLEM_MESSAGES[problem]).not.toMatch(/model|glm|z\.ai|json|429|500/i);
  });

  it('knows which problems are the AI’s', () => {
    for (const problem of ['ai_busy', 'ai_tomorrow', 'ai_unavailable', 'ai_retry'] as const)
      expect(isAiProblem(problem)).toBe(true);
    for (const problem of ['failed', 'busy', 'rate_limited', 'stale'] as const)
      expect(isAiProblem(problem)).toBe(false);
  });
});

describe('the brand book’s problems (#543)', () => {
  it('says what to do, and that nothing saved is lost', () => {
    expect(BRAND_PROBLEM_MESSAGES.analyses_needed).toMatch(/analyses come first/i);
    expect(BRAND_PROBLEM_MESSAGES.no_book).toMatch(/can’t find/i);
    expect(BRAND_PROBLEM_MESSAGES.book_stale).toMatch(/another tab.*reload.*kept/i);
    expect(BRAND_PROBLEM_MESSAGES.invalid_book).toMatch(/marked in red/i);
    expect(BRAND_PROBLEM_MESSAGES.book_too_large).toMatch(/too large/i);
    expect(BRAND_PROBLEM_MESSAGES.sections_pending).toMatch(/aren’t made yet/i);
  });

  it('isn’t the brand AI’s, so the page offers its own next step', () => {
    for (const problem of ['analyses_needed', 'no_book', 'book_stale', 'invalid_book', 'book_too_large'] as const)
      expect(isAiProblem(problem)).toBe(false);
  });
});
