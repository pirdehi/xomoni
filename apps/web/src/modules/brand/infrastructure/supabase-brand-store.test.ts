import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@xomoni/db';
import { describe, expect, it, vi } from 'vitest';
import { ARCHETYPES, QUESTIONNAIRE, SESSIONS } from '@test/fakes/brand';
import { BrandError } from '../domain/problems';
import { createSupabaseBrandStore, problemOfDbError } from './supabase-brand-store';

type DbError = { message: string; code?: string; hint?: string | null };
type Result = { data: unknown; error: DbError | null };
const ok = (data: unknown): Result => ({ data, error: null });
const failed = (error: DbError): Result => ({ data: null, error });

/**
 * A scripted client. `rpc` answers from `rpcs` by function name (a function of its arguments, or a result); `from()`
 * records each call of its chain and resolves to `tables[table][operation]`, the operation being `select`, `upsert` or
 * `delete`.
 */
function fakeClient(
  rpcs: Record<string, Result | ((args: Record<string, unknown>) => Result)> = {},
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
    for (const method of ['select', 'order', 'limit', 'eq', 'in', 'upsert', 'delete']) {
      builder[method] = (...args: unknown[]) => {
        calls.push([table, method, args]);
        if (method === 'upsert' || method === 'delete') operation = method;
        return builder;
      };
    }
    return builder;
  });
  const rpc = vi.fn((fn: string, args: Record<string, unknown> = {}) => {
    const answer = rpcs[fn];
    return Promise.resolve(typeof answer === 'function' ? answer(args) : (answer ?? ok(null)));
  });
  return { client: { rpc, from } as unknown as SupabaseClient<Database>, rpc, calls };
}

/** `brand_test_session`'s JSON for a session. */
const sessionJson = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  status: 'in_progress',
  started_at: '2026-12-02T09:00:00Z',
  completed_at: null,
  instrument: ARCHETYPES,
  answers: {},
  scores: null,
  ...over,
});

describe('problemOfDbError (#541)', () => {
  it('reads the functions’ hints and Postgres’s codes', () => {
    expect(problemOfDbError({ message: 'x', code: 'P0001', hint: 'consent_required' })).toBe('consent_required');
    expect(problemOfDbError({ message: 'x', code: 'P0001', hint: 'incomplete' })).toBe('incomplete');
    expect(problemOfDbError({ message: 'x', code: '22023', hint: 'too_long' })).toBe('invalid_answer');
    expect(problemOfDbError({ message: 'x', code: '22023', hint: 'whatever' })).toBe('failed');
    expect(problemOfDbError({ message: 'Sign in first.', code: '42501' })).toBe('signed_out');
    expect(problemOfDbError({ message: 'x', code: 'P0002' })).toBe('not_found');
    expect(problemOfDbError({ message: 'x', code: '22P02' })).toBe('not_found');
    expect(problemOfDbError({ message: 'x', code: '08006' })).toBe('failed');
  });
});

describe('createSupabaseBrandStore', () => {
  it('reads the person’s own profile, or none', async () => {
    const row = {
      goal: 'G',
      role: 'R',
      career_stage: 'Mid-career',
      stage: 'started',
      consent_at: '2026-12-01T09:00:00Z',
      consent_version: 'brand-2026-12-01',
    };
    const { client, calls } = fakeClient({}, { brand_profiles: { select: ok(row) } });
    expect(await createSupabaseBrandStore(client).profile()).toEqual({
      goal: 'G',
      role: 'R',
      careerStage: 'Mid-career',
      stage: 'started',
      consentAt: '2026-12-01T09:00:00Z',
      consentVersion: 'brand-2026-12-01',
    });
    expect(calls[0]).toEqual([
      'brand_profiles',
      'select',
      ['goal, role, career_stage, stage, consent_at, consent_version'],
    ]);
    expect(await createSupabaseBrandStore(fakeClient().client).profile()).toBeNull();
    const down = fakeClient({}, { brand_profiles: { select: failed({ message: 'down', code: '08006' }) } });
    await expect(createSupabaseBrandStore(down.client).profile()).rejects.toMatchObject({ problem: 'failed' });
  });

  it('starts through brand_start with the consent’s version; a refused shape is bad input', async () => {
    const { client, rpc } = fakeClient({ brand_start: ok('started') });
    await createSupabaseBrandStore(client).start({ goal: 'G', role: 'R', careerStage: 'Mid-career' }, 'v1');
    expect(rpc).toHaveBeenCalledWith('brand_start', {
      goal: 'G',
      role: 'R',
      career_stage: 'Mid-career',
      consent_version: 'v1',
    });
    const refused = fakeClient({ brand_start: failed({ message: 'Say what you do.', code: '22023' }) });
    await expect(
      createSupabaseBrandStore(refused.client).start({ goal: 'G', role: 'R', careerStage: 'Mid-career' }, 'v1'),
    ).rejects.toMatchObject({ problem: 'bad_input', message: 'brand_start: Say what you do.' });
    const signedOut = fakeClient({ brand_start: failed({ message: 'Sign in first.', code: '42501' }) });
    await expect(
      createSupabaseBrandStore(signedOut.client).start({ goal: 'G', role: 'R', careerStage: 'Mid-career' }, 'v1'),
    ).rejects.toMatchObject({ problem: 'signed_out' });
  });

  it('reads the active tests', async () => {
    const list = [{ key: 'values', version: 1, kind: 'likert', title: 'V', intro: 'I', items: 3 }];
    const { client } = fakeClient({ brand_active_instruments: ok(list) });
    expect(await createSupabaseBrandStore(client).activeInstruments()).toEqual(list);
    const down = fakeClient({ brand_active_instruments: failed({ message: 'x', code: '42501' }) });
    await expect(createSupabaseBrandStore(down.client).activeInstruments()).rejects.toBeInstanceOf(BrandError);
  });

  it('starts a test, saying when there is no such test or no consent', async () => {
    const { client, rpc } = fakeClient({ brand_start_test: ok(SESSIONS.open) });
    expect(await createSupabaseBrandStore(client).startTest('values')).toBe(SESSIONS.open);
    expect(rpc).toHaveBeenCalledWith('brand_start_test', { key: 'values' });
    const missing = fakeClient({ brand_start_test: failed({ message: 'No such test.', code: 'P0002' }) });
    await expect(createSupabaseBrandStore(missing.client).startTest('values')).rejects.toMatchObject({
      problem: 'no_such_test',
    });
    const noConsent = fakeClient({
      brand_start_test: failed({ message: 'x', code: 'P0001', hint: 'consent_required' }),
    });
    await expect(createSupabaseBrandStore(noConsent.client).startTest('values')).rejects.toMatchObject({
      problem: 'consent_required',
    });
  });

  it('reads one session; another person’s, or an id that can’t be one, is none', async () => {
    const { client, rpc } = fakeClient({
      brand_test_session: (args) => ok(args.session_id === SESSIONS.open ? sessionJson(SESSIONS.open) : null),
    });
    const store = createSupabaseBrandStore(client);
    expect((await store.session(SESSIONS.open))?.instrument.title).toBe(ARCHETYPES.title);
    expect(rpc).toHaveBeenCalledWith('brand_test_session', { session_id: SESSIONS.open });
    expect(await store.session(SESSIONS.second)).toBeNull();
    const badId = fakeClient({
      brand_test_session: failed({ message: 'invalid input syntax for type uuid', code: '22P02' }),
    });
    expect(await createSupabaseBrandStore(badId.client).session('nope')).toBeNull();
    const down = fakeClient({ brand_test_session: failed({ message: 'down', code: '08006' }) });
    await expect(createSupabaseBrandStore(down.client).session(SESSIONS.open)).rejects.toMatchObject({
      problem: 'failed',
    });
  });

  it('upserts the answers given and deletes the ones cleared, in the person’s session', async () => {
    const { client, calls } = fakeClient();
    await createSupabaseBrandStore(client).saveAnswers(SESSIONS.open, { a01: 4, skills: ['A'], a02: null });
    expect(calls).toEqual([
      [
        'brand_test_answers',
        'upsert',
        [
          [
            { session_id: SESSIONS.open, item_key: 'a01', value: 4 },
            { session_id: SESSIONS.open, item_key: 'skills', value: ['A'] },
          ],
          { onConflict: 'session_id,item_key' },
        ],
      ],
      ['brand_test_answers', 'delete', []],
      ['brand_test_answers', 'eq', ['session_id', SESSIONS.open]],
      ['brand_test_answers', 'in', ['item_key', ['a02']]],
    ]);
  });

  it('writes nothing it wasn’t given', async () => {
    const { client, calls } = fakeClient();
    await createSupabaseBrandStore(client).saveAnswers(SESSIONS.open, { a01: 4 });
    expect(calls.map(([, method]) => method)).toEqual(['upsert']);
    const clearing = fakeClient();
    await createSupabaseBrandStore(clearing.client).saveAnswers(SESSIONS.open, { a01: null });
    expect(clearing.calls.map(([, method]) => method)).toEqual(['delete', 'eq', 'in']);
  });

  it('turns the answers’ refusals into problems', async () => {
    const save = (error: DbError, answers: Record<string, number> = { a01: 9 }) =>
      createSupabaseBrandStore(fakeClient({}, { brand_test_answers: { upsert: failed(error) } }).client).saveAnswers(
        SESSIONS.open,
        answers,
      );
    await expect(
      save({ message: 'Choose one point of the scale.', code: '22023', hint: 'not_on_scale' }),
    ).rejects.toMatchObject({
      problem: 'invalid_answer',
      itemKey: 'a01',
      answerProblem: 'not_on_scale',
    });
    await expect(
      save({ message: 'Choose one point.', code: '22023', hint: 'not_on_scale' }, { a01: 9, a02: 3 }),
    ).rejects.toMatchObject({ problem: 'invalid_answer', itemKey: null });
    await expect(
      save({ message: 'new row violates row-level security policy for table "brand_test_answers"', code: '42501' }),
    ).rejects.toMatchObject({ problem: 'finished' });
    await expect(
      save({ message: 'permission denied for table brand_test_answers', code: '42501' }),
    ).rejects.toMatchObject({ problem: 'signed_out' });
    await expect(save({ message: 'down', code: '08006' })).rejects.toMatchObject({ problem: 'failed' });
    const clearing = fakeClient({}, { brand_test_answers: { delete: failed({ message: 'down', code: '08006' }) } });
    await expect(
      createSupabaseBrandStore(clearing.client).saveAnswers(SESSIONS.open, { a01: null }),
    ).rejects.toMatchObject({ problem: 'failed' });
  });

  it('finishes a test through brand_complete_test, with the database’s scores', async () => {
    const scores = { dimensions: { owl: 50, fox: 75 }, primary: 'fox', secondary: 'owl' };
    const { client, rpc } = fakeClient({ brand_complete_test: ok(scores) });
    expect(await createSupabaseBrandStore(client).completeTest(SESSIONS.open)).toEqual(scores);
    expect(rpc).toHaveBeenCalledWith('brand_complete_test', { session_id: SESSIONS.open });
    const incomplete = fakeClient({ brand_complete_test: failed({ message: 'x', code: 'P0001', hint: 'incomplete' }) });
    await expect(createSupabaseBrandStore(incomplete.client).completeTest(SESSIONS.open)).rejects.toMatchObject({
      problem: 'incomplete',
    });
  });

  it('lists every take with its test, scores or progress, reading each version’s key once', async () => {
    const sessions = [
      {
        id: SESSIONS.open,
        instrument_id: 1,
        status: 'in_progress',
        started_at: '2026-12-02T09:00:00Z',
        completed_at: null,
      },
      {
        id: SESSIONS.second,
        instrument_id: 1,
        status: 'completed',
        started_at: '2026-12-01T10:00:00Z',
        completed_at: '2026-12-01T10:15:00Z',
      },
      {
        id: SESSIONS.first,
        instrument_id: 1,
        status: 'completed',
        started_at: '2026-11-01T10:00:00Z',
        completed_at: '2026-11-01T10:20:00Z',
      },
      {
        id: SESSIONS.questions,
        instrument_id: 4,
        status: 'completed',
        started_at: '2026-11-02T10:00:00Z',
        completed_at: '2026-11-02T10:30:00Z',
      },
      {
        id: '00000000-0000-4000-b000-0000000000ee',
        instrument_id: 9,
        status: 'completed',
        started_at: '2026-10-01T10:00:00Z',
        completed_at: '2026-10-01T10:30:00Z',
      },
    ];
    const results = [
      { session_id: SESSIONS.second, scores: { dimensions: { fox: 87.5 }, primary: 'fox' } },
      { session_id: SESSIONS.first, scores: { dimensions: { fox: 62.5 }, primary: 'fox' } },
      { session_id: SESSIONS.questions, scores: {} },
    ];
    const { client, rpc, calls } = fakeClient(
      {
        brand_test_session: (args) =>
          args.session_id === SESSIONS.open
            ? ok(sessionJson(SESSIONS.open, { answers: { a01: 3, a02: 4 } }))
            : args.session_id === SESSIONS.questions
              ? ok(sessionJson(SESSIONS.questions, { status: 'completed', instrument: QUESTIONNAIRE }))
              : ok(null),
      },
      { brand_test_sessions: { select: ok(sessions) }, brand_test_results: { select: ok(results) } },
    );
    const records = await createSupabaseBrandStore(client).tests();
    expect(records.map((r) => [r.id, r.key, r.status, r.progress?.answered ?? null, r.scores])).toEqual([
      [SESSIONS.open, 'archetypes', 'in_progress', 2, null],
      [SESSIONS.second, 'archetypes', 'completed', null, { dimensions: { fox: 87.5 }, primary: 'fox' }],
      [SESSIONS.first, 'archetypes', 'completed', null, { dimensions: { fox: 62.5 }, primary: 'fox' }],
      [SESSIONS.questions, 'professional', 'completed', null, {}],
    ]);
    // The open take for version 1, one take each of versions 4 and 9 (9's is gone, so it is left out).
    expect(rpc.mock.calls.map(([, args]) => (args as { session_id: string }).session_id)).toEqual([
      SESSIONS.open,
      SESSIONS.questions,
      '00000000-0000-4000-b000-0000000000ee',
    ]);
    expect(calls).toContainEqual(['brand_test_sessions', 'order', ['started_at', { ascending: false }]]);
  });

  it('says when the takes couldn’t be read', async () => {
    const sessionsDown = fakeClient(
      {},
      { brand_test_sessions: { select: failed({ message: 'down', code: '08006' }) } },
    );
    await expect(createSupabaseBrandStore(sessionsDown.client).tests()).rejects.toMatchObject({ problem: 'failed' });
    const resultsDown = fakeClient(
      {},
      {
        brand_test_sessions: { select: ok([]) },
        brand_test_results: { select: failed({ message: 'x', code: '42501' }) },
      },
    );
    await expect(createSupabaseBrandStore(resultsDown.client).tests()).rejects.toMatchObject({ problem: 'signed_out' });
  });

  it('lists a finished take whose result is missing without scores', async () => {
    const { client } = fakeClient(
      { brand_test_session: () => ok(sessionJson(SESSIONS.second, { status: 'completed' })) },
      {
        brand_test_sessions: {
          select: ok([
            { id: SESSIONS.second, instrument_id: 1, status: 'completed', started_at: 'a', completed_at: 'b' },
          ]),
        },
        brand_test_results: { select: ok([]) },
      },
    );
    expect((await createSupabaseBrandStore(client).tests())[0]?.scores).toBeNull();
  });

  it('records the sign-up through brand_record_event, saying why when it can’t (#544)', async () => {
    const { client, rpc } = fakeClient({ brand_record_event: ok('signed_up') });
    await createSupabaseBrandStore(client).recordSignedUp();
    expect(rpc).toHaveBeenCalledWith('brand_record_event', { kind: 'signed_up' });
    const signedOut = fakeClient({ brand_record_event: failed({ message: 'Sign in first.', code: '42501' }) });
    await expect(createSupabaseBrandStore(signedOut.client).recordSignedUp()).rejects.toMatchObject({
      problem: 'signed_out',
      message: 'brand_record_event: Sign in first.',
    });
    const down = fakeClient({ brand_record_event: failed({ message: 'timeout', code: '57014' }) });
    await expect(createSupabaseBrandStore(down.client).recordSignedUp()).rejects.toMatchObject({ problem: 'failed' });
  });
});
