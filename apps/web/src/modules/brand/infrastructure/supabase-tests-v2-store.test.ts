import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@xomoni/db';
import { describe, expect, it, vi } from 'vitest';
import { V2_KEY, V2_LISTING, V2_TAKE_ID } from '@test/fakes/brand-v2';
import { TestsV2Error } from '../application/tests-v2';
import { sampleResultInputV2 } from '../domain/sample-results-v2';
import { SAMPLE_PUBLIC_TEST } from '../domain/sample-test-v2';
import {
  createSupabaseConsentsV2Store,
  createSupabaseTestsV2Store,
  problemOfV2DbError,
} from './supabase-tests-v2-store';

type DbError = { message: string; code?: string; hint?: string | null };
type Result = { data: unknown; error: DbError | null };
const ok = (data: unknown): Result => ({ data, error: null });
const failed = (error: DbError): Result => ({ data: null, error });

/** A scripted client: `rpc` answers by function name; `from()` records its chain and answers per operation. */
function fakeClient(
  rpcs: Record<string, Result> = {},
  tables: Record<string, Partial<Record<'select' | 'upsert' | 'delete', Result>>> = {},
) {
  const calls: [string, string, unknown[]][] = [];
  const from = vi.fn((table: string) => {
    let operation: 'select' | 'upsert' | 'delete' = 'select';
    const done = () => Promise.resolve(tables[table]?.[operation] ?? ok(null));
    const builder: Record<string, unknown> = {
      then: (resolve: (value: Result) => unknown, reject: (reason: unknown) => unknown) => done().then(resolve, reject),
      maybeSingle: () => done(),
    };
    for (const method of ['select', 'eq', 'in', 'upsert', 'delete']) {
      builder[method] = (...args: unknown[]) => {
        calls.push([table, method, args]);
        if (method === 'upsert' || method === 'delete') operation = method;
        return builder;
      };
    }
    return builder;
  });
  const rpc = vi.fn((fn: string) => Promise.resolve(rpcs[fn] ?? ok(null)));
  return { client: { rpc, from } as unknown as SupabaseClient<Database>, rpc, calls };
}

const TEST_JSON = JSON.parse(JSON.stringify(SAMPLE_PUBLIC_TEST)) as unknown;

describe('problemOfV2DbError (#617)', () => {
  it('reads the functions’ hints, the trigger’s codes and Postgres’s', () => {
    expect(problemOfV2DbError({ message: 'x', code: 'P0001', hint: 'consent_required' })).toBe('consent_required');
    expect(problemOfV2DbError({ message: 'x', code: 'P0001', hint: 'incomplete' })).toBe('incomplete');
    expect(problemOfV2DbError({ message: 'x', code: 'P0001', hint: 'advanced_locked' })).toBe('advanced_locked');
    expect(problemOfV2DbError({ message: 'x', code: '22023', hint: 'pile_full' })).toBe('invalid_answer');
    expect(problemOfV2DbError({ message: 'x', code: '22023', hint: 'whatever' })).toBe('failed');
    expect(problemOfV2DbError({ message: 'Sign in first.', code: '42501' })).toBe('signed_out');
    expect(problemOfV2DbError({ message: 'new row violates row-level security policy', code: '42501' })).toBe(
      'finished',
    );
    expect(problemOfV2DbError({ message: 'x', code: 'P0002' })).toBe('not_found');
    expect(problemOfV2DbError({ message: 'x', code: '08006' })).toBe('failed');
  });
});

describe('createSupabaseTestsV2Store', () => {
  it('lists the tests and reads one with the person’s take', async () => {
    const take = {
      id: V2_TAKE_ID,
      status: 'in_progress',
      level: 'basic',
      started_at: '2026-12-07T09:00:00Z',
      completed_at: null,
      answers: { v01: 4 },
    };
    const { client, rpc } = fakeClient({
      brand_tests_v2: ok([V2_LISTING]),
      brand_my_test_v2: ok({ instrument: TEST_JSON, session: take }),
    });
    const store = createSupabaseTestsV2Store(client);
    expect(await store.tests()).toEqual([V2_LISTING]);
    expect((await store.myTest(V2_KEY))?.take?.answers).toEqual({ v01: 4 });
    expect(rpc).toHaveBeenCalledWith('brand_my_test_v2', { key: V2_KEY });
  });

  it('reads the profile, or none', async () => {
    expect(await createSupabaseTestsV2Store(fakeClient().client).profile()).toBeNull();
  });

  it('starts, finishes and continues through the database’s functions', async () => {
    const { client, rpc } = fakeClient({
      brand_start_test_v2: ok(V2_TAKE_ID),
      brand_complete_test_v2: ok('advanced'),
    });
    const store = createSupabaseTestsV2Store(client);
    expect(await store.start(V2_KEY)).toBe(V2_TAKE_ID);
    expect(await store.complete(V2_TAKE_ID)).toBe('advanced');
    await store.continueAdvanced(V2_TAKE_ID);
    expect(rpc).toHaveBeenCalledWith('brand_continue_advanced', { session_id: V2_TAKE_ID });
  });

  it('turns the functions’ refusals into problems', async () => {
    const { client } = fakeClient({
      brand_start_test_v2: failed({ message: 'No such test.', code: 'P0002' }),
      brand_continue_advanced: failed({ message: 'x', code: 'P0001', hint: 'advanced_locked' }),
    });
    const store = createSupabaseTestsV2Store(client);
    await expect(store.start('nope')).rejects.toMatchObject({ problem: 'no_such_test' });
    await expect(store.continueAdvanced(V2_TAKE_ID)).rejects.toMatchObject({ problem: 'advanced_locked' });
  });

  it('clears first, then upserts the rest in the order given', async () => {
    const { client, calls } = fakeClient();
    await createSupabaseTestsV2Store(client).saveAnswers(V2_TAKE_ID, {
      'mood-before': null,
      'c-family': 'very',
      'value-cards': { order: ['c-family'] },
    });
    expect(calls.map(([, method]) => method)).toEqual(['delete', 'eq', 'in', 'upsert']);
    const upsert = calls.find(([, method]) => method === 'upsert')?.[2][0] as { item_key: string }[];
    expect(upsert.map((row) => row.item_key)).toEqual(['c-family', 'value-cards']);
  });

  it('names an answer the trigger refused, and a take finished meanwhile', async () => {
    const refusing = fakeClient(
      {},
      {
        brand_test_answers: {
          upsert: failed({ message: 'doesn’t fit (pile_full).', code: '22023', hint: 'pile_full' }),
        },
      },
    );
    await expect(
      createSupabaseTestsV2Store(refusing.client).saveAnswers(V2_TAKE_ID, { 'c-family': 'very' }),
    ).rejects.toMatchObject({ problem: 'invalid_answer', itemKey: 'c-family', answerProblem: 'pile_full' });
    const finished = fakeClient(
      {},
      { brand_test_answers: { upsert: failed({ message: 'violates row-level security policy', code: '42501' }) } },
    );
    await expect(
      createSupabaseTestsV2Store(finished.client).saveAnswers(V2_TAKE_ID, { v01: 4 }),
    ).rejects.toBeInstanceOf(TestsV2Error);
  });
});

describe('the five tests’ consents on Supabase (#622)', () => {
  const row = {
    id: 'c1',
    scope: 'tests',
    version: 'tests-2026-12-08',
    adult: true,
    given_at: '2026-12-08T09:00:00Z',
    ended_at: null,
    end_reason: null,
    test_title: null,
    section_title: null,
  };

  it('maps the consents’ hints to their problems', () => {
    for (const hint of ['tests_consent_required', 'mood_consent_required', 'section_consent_required'])
      expect(problemOfV2DbError({ message: 'x', code: 'P0001', hint })).toBe(hint);
    expect(problemOfV2DbError({ message: 'x', code: 'P0001', hint: 'rate_limited' })).toBe('rate_limited');
    for (const hint of ['adult_required', 'bad_scope', 'bad_version'])
      expect(problemOfV2DbError({ message: 'x', code: '22023', hint })).toBe('bad_input');
  });

  it('reads the consents through brand_my_consents', async () => {
    const { client, rpc } = fakeClient({ brand_my_consents: ok([row, { id: 'odd' }]) });
    const consents = await createSupabaseConsentsV2Store(client).consents();
    expect(rpc).toHaveBeenCalledWith('brand_my_consents');
    expect(consents).toEqual([
      {
        id: 'c1',
        scope: 'tests',
        version: 'tests-2026-12-08',
        adult: true,
        givenAt: '2026-12-08T09:00:00Z',
        endedAt: null,
        endReason: null,
        testTitle: null,
        sectionTitle: null,
      },
    ]);
  });

  it('gives a consent with the age confirmed, and withdraws one', async () => {
    const { client, rpc } = fakeClient({ brand_withdraw_consent: ok(true) });
    const store = createSupabaseConsentsV2Store(client);
    await store.giveConsent('mood', 'mood-2026-12-08');
    expect(rpc).toHaveBeenCalledWith('brand_give_consent', { scope: 'mood', version: 'mood-2026-12-08', adult: true });
    expect(await store.withdrawConsent('mood')).toBe(true);
    expect(rpc).toHaveBeenCalledWith('brand_withdraw_consent', { scope: 'mood' });
  });

  it('throws each refusal as its problem', async () => {
    const { client } = fakeClient({
      brand_my_consents: failed({ message: 'Sign in first.', code: '42501' }),
      brand_give_consent: failed({ message: 'No such section.', code: 'P0002' }),
      brand_withdraw_consent: failed({ message: 'down', code: '08006' }),
    });
    const store = createSupabaseConsentsV2Store(client);
    await expect(store.consents()).rejects.toMatchObject({ problem: 'signed_out' });
    await expect(store.giveConsent('section:values-why:nope', 'v')).rejects.toMatchObject({ problem: 'not_found' });
    await expect(store.withdrawConsent('tests')).rejects.toMatchObject({ problem: 'failed' });
    const tests = fakeClient({
      brand_give_consent: failed({ message: 'x', code: 'P0001', hint: 'tests_consent_required' }),
    });
    await expect(createSupabaseConsentsV2Store(tests.client).giveConsent('mood', 'v')).rejects.toBeInstanceOf(
      TestsV2Error,
    );
  });

  it('is part of the five tests’ store', async () => {
    const { client, rpc } = fakeClient({ brand_my_consents: ok([]) });
    expect(await createSupabaseTestsV2Store(client).consents()).toEqual([]);
    expect(rpc).toHaveBeenCalledWith('brand_my_consents');
  });
});

describe('the results’ input (#621)', () => {
  const input = sampleResultInputV2('personality', 'advanced');
  /** `brand_result_input_v2`'s row for the sample's take, the definition as stored (JSON). */
  const row = (patch: Record<string, unknown> = {}) => ({
    session_id: input.sessionId,
    level: input.level,
    completed_at: input.completedAt,
    definition: JSON.parse(JSON.stringify(input.instrument)) as unknown,
    answers: input.answers,
    ...patch,
  });

  it('reads the latest finished take with its test’s full definition, checked against the contract', async () => {
    const { client, rpc } = fakeClient({ brand_result_input_v2: ok(row()) });
    const read = await createSupabaseTestsV2Store(client).resultInput('personality');
    expect(rpc).toHaveBeenCalledWith('brand_result_input_v2', { key: 'personality' });
    expect(read).toMatchObject({
      sessionId: input.sessionId,
      level: 'advanced',
      completedAt: input.completedAt,
      answers: input.answers,
    });
    expect(read?.instrument.key).toBe('personality');
    expect(read?.instrument.norms?.groups.map((g) => g.key)).toEqual(['women-25-34', 'men-25-34']);
  });

  it('reads no finished take as none', async () => {
    const { client } = fakeClient({ brand_result_input_v2: ok(null) });
    expect(await createSupabaseTestsV2Store(client).resultInput('personality')).toBeNull();
  });

  it('turns the function’s refusal into its problem', async () => {
    const { client } = fakeClient({
      brand_result_input_v2: failed({ message: 'Sign in first.', code: '42501' }),
    });
    const refused = createSupabaseTestsV2Store(client).resultInput('personality');
    await expect(refused).rejects.toBeInstanceOf(TestsV2Error);
    await expect(refused).rejects.toMatchObject({ problem: 'signed_out' });
    const down = fakeClient({ brand_result_input_v2: failed({ message: 'down', code: '08006' }) });
    await expect(createSupabaseTestsV2Store(down.client).resultInput('personality')).rejects.toMatchObject({
      problem: 'failed',
      message: expect.stringContaining('brand_result_input_v2') as unknown,
    });
  });

  it('fails a row out of shape, or a definition the contract refuses, as failed', async () => {
    for (const bad of [
      row({ level: 'expert' }),
      row({ session_id: 7 }),
      row({ answers: 'all of them' }),
      { nothing: true },
      row({ definition: { ...(row().definition as object), schema: 3 } }),
      row({ definition: { ...(row().definition as object), parts: [] } }),
    ]) {
      const { client } = fakeClient({ brand_result_input_v2: ok(bad) });
      const read = createSupabaseTestsV2Store(client).resultInput('personality');
      await expect(read).rejects.toBeInstanceOf(TestsV2Error);
      await expect(read).rejects.toMatchObject({ problem: 'failed' });
    }
  });
});
