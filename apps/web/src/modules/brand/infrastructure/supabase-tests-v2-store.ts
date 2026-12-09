import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@xomoni/db';
import { type ConsentsV2Store, type TestsV2Problem, type TestsV2Store, TestsV2Error } from '../application/tests-v2';
import { isAnswerV2Problem } from '../domain/answers-v2';
import { isConsentV2Problem, parseConsents } from '../domain/consent-v2';
import type { Level } from '../domain/instrument-v2';
import { ResultInputError, parseResultInputV2 } from '../domain/results-v2';
import { parseMyTestV2, parseTestsV2 } from '../domain/session-v2';

type Client = SupabaseClient<Database>;

/** What a Supabase call fails with: Postgres's code, message and hint (the database's own reason code). */
interface DbError {
  readonly message: string;
  readonly code?: string;
  readonly hint?: string | null;
}

/**
 * The problem behind a database error from the five tests' functions and the answers' table (#617):
 * - the five tests' consents' hints (#622): `tests_consent_required`, `mood_consent_required`,
 *   `section_consent_required`, from the functions and the answers' consent trigger; `rate_limited` past a day's
 *   consents; `adult_required`, `bad_scope` and `bad_version`, a request that isn't one;
 * - the functions' hints: `consent_required`, `incomplete` (a question left, or basic not finished before advanced),
 *   `advanced_locked` (the access port refused the advanced level), and answers-v2.ts's codes from the answers' trigger
 *   (`22023`), an answer that doesn't fit;
 * - `42501`: signed out or owing a code from an authenticator app; on the answers' table, a row Row Level Security
 *   refuses: a take finished meanwhile, or not the person's;
 * - `P0002`: no such test, or no such take of the caller's; `22P02`: an id that can't be one.
 * Anything else failed.
 */
export function problemOfV2DbError(error: DbError): TestsV2Problem {
  if (isConsentV2Problem(error.hint)) return error.hint;
  if (error.hint === 'rate_limited') return 'rate_limited';
  if (error.hint === 'adult_required' || error.hint === 'bad_scope' || error.hint === 'bad_version') return 'bad_input';
  if (error.hint === 'consent_required') return 'consent_required';
  if (error.hint === 'incomplete') return 'incomplete';
  if (error.hint === 'advanced_locked') return 'advanced_locked';
  if (error.code === '22023' && isAnswerV2Problem(error.hint)) return 'invalid_answer';
  if (error.code === '42501') return /row-level security/i.test(error.message) ? 'finished' : 'signed_out';
  if (error.code === 'P0002' || error.code === '22P02') return 'not_found';
  return 'failed';
}

function fail(what: string, error: DbError, problem: TestsV2Problem = problemOfV2DbError(error)): never {
  throw new TestsV2Error(problem, `${what}: ${error.message}`);
}

/**
 * The five tests' consents on Supabase (#622), as the signed-in person: `brand_my_consents`, `brand_give_consent` (the
 * age confirmed: the pages ask for it before any consent is given) and `brand_withdraw_consent`, each on the caller.
 */
export function createSupabaseConsentsV2Store(supabase: Pick<Client, 'rpc'>): ConsentsV2Store {
  return {
    async consents() {
      const { data, error } = await supabase.rpc('brand_my_consents');
      if (error) fail('brand_my_consents', error);
      return parseConsents(data);
    },

    async giveConsent(scope, version) {
      const { error } = await supabase.rpc('brand_give_consent', { scope, version, adult: true });
      if (error) fail('brand_give_consent', error, error.code === 'P0002' ? 'not_found' : problemOfV2DbError(error));
    },

    async withdrawConsent(scope) {
      const { data, error } = await supabase.rpc('brand_withdraw_consent', { scope });
      if (error) fail('brand_withdraw_consent', error);
      return data;
    },
  };
}

/**
 * The five tests' store on Supabase (#617), as the signed-in person: the profile from its table (Row Level Security
 * gives each person their own), the tests and the takes through `brand_tests_v2`, `brand_my_test_v2`,
 * `brand_start_test_v2`, `brand_complete_test_v2` and `brand_continue_advanced`, a finished take with its test's full
 * definition for the results through `brand_result_input_v2` (#621), and the answers upserted into the person's take
 * in progress (cleared ones deleted first), which the table's policies and `brand_check_answer` check.
 */
export function createSupabaseTestsV2Store(supabase: Client): TestsV2Store {
  return {
    ...createSupabaseConsentsV2Store(supabase),

    async profile() {
      const { data, error } = await supabase
        .from('brand_profiles')
        .select('goal, role, career_stage, stage, consent_at, consent_version')
        .maybeSingle();
      if (error) fail('brand_profiles', error);
      return data
        ? {
            goal: data.goal,
            role: data.role,
            careerStage: data.career_stage,
            stage: data.stage,
            consentAt: data.consent_at,
            consentVersion: data.consent_version,
          }
        : null;
    },

    async tests() {
      const { data, error } = await supabase.rpc('brand_tests_v2');
      if (error) fail('brand_tests_v2', error);
      return parseTestsV2(data);
    },

    async myTest(key) {
      const { data, error } = await supabase.rpc('brand_my_test_v2', { key });
      if (error) fail('brand_my_test_v2', error);
      return parseMyTestV2(data);
    },

    async start(key) {
      const { data, error } = await supabase.rpc('brand_start_test_v2', { key });
      if (error)
        fail('brand_start_test_v2', error, error.code === 'P0002' ? 'no_such_test' : problemOfV2DbError(error));
      return data;
    },

    async saveAnswers(sessionId, answers) {
      const entries = Object.entries(answers);
      const cleared = entries.filter(([, value]) => value === null).map(([key]) => key);
      if (cleared.length > 0) {
        const { error } = await supabase
          .from('brand_test_answers')
          .delete()
          .eq('session_id', sessionId)
          .in('item_key', cleared);
        if (error) fail('brand_test_answers', error);
      }
      // In the order sent, so each answer is checked after the ones before it (a card, then the ranking).
      const rows = entries.flatMap(([key, value]) =>
        value === null ? [] : [{ session_id: sessionId, item_key: key, value: value as Json }],
      );
      if (rows.length === 0) return;
      const { error } = await supabase.from('brand_test_answers').upsert(rows, { onConflict: 'session_id,item_key' });
      if (!error) return;
      const problem = problemOfV2DbError(error);
      if (problem === 'invalid_answer') {
        const named = /\(([a-z_]+)\)/.exec(error.message)?.[1];
        throw new TestsV2Error(problem, `brand_test_answers: ${error.message}`, {
          key: rows.length === 1 ? (rows[0]?.item_key ?? null) : null,
          problem: isAnswerV2Problem(error.hint) ? error.hint : isAnswerV2Problem(named) ? named : null,
        });
      }
      fail('brand_test_answers', error, problem);
    },

    async complete(sessionId) {
      const { data, error } = await supabase.rpc('brand_complete_test_v2', { session_id: sessionId });
      if (error) fail('brand_complete_test_v2', error);
      return (data === 'advanced' ? 'advanced' : 'basic') satisfies Level;
    },

    async continueAdvanced(sessionId) {
      const { error } = await supabase.rpc('brand_continue_advanced', { session_id: sessionId });
      if (error) fail('brand_continue_advanced', error);
    },

    async resultInput(key) {
      const { data, error } = await supabase.rpc('brand_result_input_v2', { key });
      if (error) fail('brand_result_input_v2', error);
      try {
        return parseResultInputV2(data);
      } catch (problem) {
        if (problem instanceof ResultInputError) throw new TestsV2Error('failed', problem.message);
        throw problem;
      }
    },
  };
}
