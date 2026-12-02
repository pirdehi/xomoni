import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@xomoni/db';
import { describe, expect, it, vi } from 'vitest';
import { ANALYSES, BASIS, analysisContent } from '@test/fakes/brand';
import { inputsOf } from '../domain/analyses';
import { BrandError } from '../domain/problems';
import { createSupabaseBrandStore } from './supabase-brand-store';

type DbError = { message: string; code?: string; hint?: string | null };
type Result = { data: unknown; error: DbError | null };
const ok = (data: unknown): Result => ({ data, error: null });
const failed = (error: DbError): Result => ({ data: null, error });

/**
 * A scripted client for the interview's and the analyses' calls (#542): `from()` records each call of its chain and
 * resolves to `tables[table][operation]` (`select` or `insert`), and `rpc` answers from `rpcs` by function name.
 */
function fakeClient(
  tables: Record<string, Partial<Record<'select' | 'insert', Result>>> = {},
  rpcs: Record<string, Result> = {},
) {
  const calls: [string, string, unknown[]][] = [];
  const from = vi.fn((table: string) => {
    let operation: 'select' | 'insert' = 'select';
    const done = () => Promise.resolve(tables[table]?.[operation] ?? ok(null));
    const builder: Record<string, unknown> = {
      then: (resolve: (value: Result) => unknown, reject: (reason: unknown) => unknown) => done().then(resolve, reject),
      maybeSingle: () => done(),
      single: () => done(),
    };
    for (const method of ['select', 'order', 'limit', 'eq', 'insert']) {
      builder[method] = (...args: unknown[]) => {
        calls.push([table, method, args]);
        if (method === 'insert') operation = 'insert';
        return builder;
      };
    }
    return builder;
  });
  const rpc = vi.fn((fn: string) => Promise.resolve(rpcs[fn] ?? ok(null)));
  return { client: { from, rpc } as unknown as SupabaseClient<Database>, calls, rpc };
}

const TURN = { id: 't1', role: 'assistant', content: 'Who do you serve?', created_at: '2026-12-01T12:00:00+00:00' };

describe('the brand store’s interview (#542)', () => {
  it('reads the person’s turns in the order they were stored', async () => {
    const { client, calls } = fakeClient({
      brand_interview_turns: { select: ok([TURN, { ...TURN, id: 't2', role: 'user', content: 'Founders.' }]) },
    });
    expect(await createSupabaseBrandStore(client).interviewTurns()).toEqual([
      { id: 't1', role: 'assistant', content: 'Who do you serve?', createdAt: TURN.created_at },
      { id: 't2', role: 'user', content: 'Founders.', createdAt: TURN.created_at },
    ]);
    expect(calls).toEqual([
      ['brand_interview_turns', 'select', ['id, role, content, created_at']],
      ['brand_interview_turns', 'order', ['created_at', { ascending: true }]],
      ['brand_interview_turns', 'order', ['id', { ascending: true }]],
      ['brand_interview_turns', 'limit', [1000]],
    ]);
  });

  it('reads a role the table doesn’t allow as the person’s', async () => {
    const { client } = fakeClient({ brand_interview_turns: { select: ok([{ ...TURN, role: 'system' }]) } });
    expect((await createSupabaseBrandStore(client).interviewTurns())[0]?.role).toBe('user');
  });

  it('adds a turn with only its role and words, as the column grants allow, and reads it back', async () => {
    const { client, calls } = fakeClient({ brand_interview_turns: { insert: ok(TURN) } });
    expect(await createSupabaseBrandStore(client).addInterviewTurn('assistant', 'Who do you serve?')).toEqual({
      id: 't1',
      role: 'assistant',
      content: 'Who do you serve?',
      createdAt: TURN.created_at,
    });
    expect(calls[0]).toEqual([
      'brand_interview_turns',
      'insert',
      [{ role: 'assistant', content: 'Who do you serve?' }],
    ]);
  });

  it('turns a refused turn into its problem: too long, signed out, or failed', async () => {
    const cases: [DbError, string][] = [
      [{ message: 'check', code: '23514' }, 'too_large'],
      [{ message: 'row-level security', code: '42501' }, 'signed_out'],
      [{ message: 'down', code: '08006' }, 'failed'],
    ];
    for (const [error, problem] of cases) {
      const { client } = fakeClient({ brand_interview_turns: { insert: failed(error) } });
      const thrown = await createSupabaseBrandStore(client)
        .addInterviewTurn('user', 'x')
        .catch((e: unknown) => e);
      expect(thrown).toBeInstanceOf(BrandError);
      expect((thrown as BrandError).problem).toBe(problem);
    }
    const { client } = fakeClient({ brand_interview_turns: { select: failed({ message: 'down' }) } });
    await expect(createSupabaseBrandStore(client).interviewTurns()).rejects.toMatchObject({ problem: 'failed' });
  });

  it('reads each finished interview from the person’s `interview_done` events, skipping one that names none', async () => {
    const { client, calls } = fakeClient({
      brand_events: {
        select: ok([
          { detail: { interview: 't1', questions: 6 }, created_at: '2026-12-01T12:30:00Z' },
          { detail: {}, created_at: '2026-12-01T12:31:00Z' },
          { detail: { interview: 7 }, created_at: '2026-12-01T12:32:00Z' },
          { detail: ['t1'], created_at: '2026-12-01T12:33:00Z' },
          { detail: null, created_at: '2026-12-01T12:34:00Z' },
        ]),
      },
    });
    expect(await createSupabaseBrandStore(client).finishedInterviews()).toEqual([
      { interviewId: 't1', at: '2026-12-01T12:30:00Z' },
    ]);
    expect(calls).toContainEqual(['brand_events', 'eq', ['kind', 'interview_done']]);
  });

  it('records the finish through brand_record_event, naming the interview', async () => {
    const { client, rpc } = fakeClient();
    await createSupabaseBrandStore(client).finishInterview('t1', 6);
    expect(rpc).toHaveBeenCalledWith('brand_record_event', {
      kind: 'interview_done',
      detail: { interview: 't1', questions: 6 },
    });
  });

  it('says when the events can’t be read or the finish recorded', async () => {
    const { client } = fakeClient(
      { brand_events: { select: failed({ message: 'x', code: '42501' }) } },
      { brand_record_event: failed({ message: 'x', code: '42501' }) },
    );
    const store = createSupabaseBrandStore(client);
    await expect(store.finishedInterviews()).rejects.toMatchObject({ problem: 'signed_out' });
    await expect(store.finishInterview('t1', 6)).rejects.toMatchObject({ problem: 'signed_out' });
  });
});

describe('the brand store’s analyses (#542)', () => {
  const row = {
    id: ANALYSES.archetype,
    kind: 'archetype',
    inputs: inputsOf(BASIS),
    created_at: '2026-12-01T13:00:00Z',
  };

  it('lists the person’s analyses newest first, with each title from its content, not the content itself', async () => {
    const { client, calls } = fakeClient({
      brand_analyses: {
        select: ok([
          { ...row, title: 'Your archetype analysis' },
          { ...row, id: 'p', kind: 'personality', inputs: {}, title: null },
          { ...row, id: 'x', kind: 'astrology', title: 'Stars' },
        ]),
      },
    });
    expect(await createSupabaseBrandStore(client).analyses()).toEqual([
      {
        id: ANALYSES.archetype,
        kind: 'archetype',
        title: 'Your archetype analysis',
        createdAt: row.created_at,
        basis: BASIS,
      },
      { id: 'p', kind: 'personality', title: 'Personality analysis', createdAt: row.created_at, basis: null },
    ]);
    expect(calls[0]).toEqual(['brand_analyses', 'select', ['id, kind, inputs, created_at, title:content->title']]);
    expect(calls).toContainEqual(['brand_analyses', 'order', ['created_at', { ascending: false }]]);
  });

  it('reads one analysis whole, or none: another person’s, one that doesn’t exist, or an id that isn’t one', async () => {
    const content = analysisContent('archetype');
    const { client, calls } = fakeClient({
      brand_analyses: { select: ok({ ...row, content, model: 'glm-4.7-flash', prompt_version: 3 }) },
    });
    expect(await createSupabaseBrandStore(client).analysis(ANALYSES.archetype)).toEqual({
      id: ANALYSES.archetype,
      kind: 'archetype',
      title: 'Your archetype analysis',
      createdAt: row.created_at,
      basis: BASIS,
      content,
      model: 'glm-4.7-flash',
      promptVersion: 3,
    });
    expect(calls).toContainEqual(['brand_analyses', 'eq', ['id', ANALYSES.archetype]]);

    for (const result of [ok(null), failed({ message: 'invalid uuid', code: '22P02' })]) {
      const none = fakeClient({ brand_analyses: { select: result } });
      expect(await createSupabaseBrandStore(none.client).analysis('x')).toBeNull();
    }
    const odd = fakeClient({
      brand_analyses: { select: ok({ ...row, kind: 'astrology', content: [], model: 'm', prompt_version: 1 }) },
    });
    expect(await createSupabaseBrandStore(odd.client).analysis(ANALYSES.archetype)).toBeNull();
    const untitled = fakeClient({
      brand_analyses: { select: ok({ ...row, content: 'text', model: 'm', prompt_version: 1 }) },
    });
    expect((await createSupabaseBrandStore(untitled.client).analysis(ANALYSES.archetype))?.title).toBe(
      'Archetype analysis',
    );
  });

  it('keeps a new analysis through brand_save_analysis, and returns its id', async () => {
    const { client, rpc } = fakeClient({}, { brand_save_analysis: ok(ANALYSES.personality) });
    const content = analysisContent('personality');
    const id = await createSupabaseBrandStore(client).saveAnalysis({
      kind: 'personality',
      inputs: inputsOf(BASIS),
      content,
      model: 'fake',
      promptVersion: 2,
    });
    expect(id).toBe(ANALYSES.personality);
    expect(rpc).toHaveBeenCalledWith('brand_save_analysis', {
      kind: 'personality',
      inputs: inputsOf(BASIS),
      content,
      model: 'fake',
      prompt_version: 2,
    });
  });

  it('turns a refusal into its problem', async () => {
    const cases: [DbError, string][] = [
      [{ message: 'kind', code: '22023' }, 'bad_input'],
      [{ message: 'sign in', code: '42501' }, 'signed_out'],
      [{ message: 'check', code: '23514' }, 'failed'],
    ];
    for (const [error, problem] of cases) {
      const { client } = fakeClient({}, { brand_save_analysis: failed(error) });
      await expect(
        createSupabaseBrandStore(client).saveAnalysis({
          kind: 'archetype',
          inputs: {},
          content: analysisContent('archetype'),
          model: 'fake',
          promptVersion: 1,
        }),
      ).rejects.toMatchObject({ problem });
    }
    const list = fakeClient({ brand_analyses: { select: failed({ message: 'x', code: '08006' }) } });
    await expect(createSupabaseBrandStore(list.client).analyses()).rejects.toMatchObject({ problem: 'failed' });
    await expect(createSupabaseBrandStore(list.client).analysis(ANALYSES.archetype)).rejects.toMatchObject({
      problem: 'failed',
    });
  });
});
