import { describe, expect, it } from 'vitest';
import { BRAND_PROBLEM_MESSAGES, BrandError, LOAD_FAILED_MESSAGE, isAnswerProblem, problemOf } from './problems';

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
