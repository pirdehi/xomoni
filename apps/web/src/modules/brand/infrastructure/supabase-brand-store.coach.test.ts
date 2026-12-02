import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@xomoni/db';
import { describe, expect, it, vi } from 'vitest';
import { BrandError } from '../domain/problems';
import { createSupabaseBrandStore } from './supabase-brand-store';

type DbError = { message: string; code?: string; hint?: string | null };
type Result = { data: unknown; error: DbError | null };
const ok = (data: unknown): Result => ({ data, error: null });
const failed = (error: DbError): Result => ({ data: null, error });

/**
 * A scripted client for the coach's calls (#546): `from()` records each call of its chain and resolves to
 * `tables[table][operation]` (`select` or `insert`).
 */
function fakeClient(tables: Record<string, Partial<Record<'select' | 'insert', Result>>> = {}) {
  const calls: [string, string, unknown[]][] = [];
  const from = vi.fn((table: string) => {
    let operation: 'select' | 'insert' = 'select';
    const done = () => Promise.resolve(tables[table]?.[operation] ?? ok(null));
    const builder: Record<string, unknown> = {
      then: (resolve: (value: Result) => unknown, reject: (reason: unknown) => unknown) => done().then(resolve, reject),
      maybeSingle: () => done(),
      single: () => done(),
    };
    for (const method of ['select', 'order', 'limit', 'not', 'insert']) {
      builder[method] = (...args: unknown[]) => {
        calls.push([table, method, args]);
        if (method === 'insert') operation = 'insert';
        return builder;
      };
    }
    return builder;
  });
  return { client: { from, rpc: vi.fn() } as unknown as SupabaseClient<Database>, calls };
}

const ROW = {
  id: 'm1',
  role: 'user',
  content: 'How do I describe my brand?',
  in_domain: true,
  created_at: '2026-12-02T09:00:00+00:00',
};

describe('the brand store’s coach messages (#546)', () => {
  it('reads the person’s latest messages, newest first from the table, and gives them oldest first', async () => {
    const answer = {
      ...ROW,
      id: 'm2',
      role: 'assistant',
      content: 'Lead with a promise.',
      created_at: '2026-12-02T09:01:00+00:00',
    };
    const { client, calls } = fakeClient({ brand_coach_messages: { select: ok([answer, ROW]) } });
    expect(await createSupabaseBrandStore(client).coachMessages(60)).toEqual([
      { id: 'm1', role: 'user', content: 'How do I describe my brand?', inDomain: true, createdAt: ROW.created_at },
      { id: 'm2', role: 'assistant', content: 'Lead with a promise.', inDomain: true, createdAt: answer.created_at },
    ]);
    expect(calls).toEqual([
      ['brand_coach_messages', 'select', ['id, role, content, in_domain, created_at']],
      ['brand_coach_messages', 'order', ['created_at', { ascending: false }]],
      ['brand_coach_messages', 'order', ['id', { ascending: false }]],
      ['brand_coach_messages', 'limit', [60]],
    ]);
  });

  it('keeps the read within bounds, and reads an unknown role as the person’s and no verdict as none', async () => {
    const { client, calls } = fakeClient({
      brand_coach_messages: { select: ok([{ ...ROW, role: 'system', in_domain: null }]) },
    });
    const store = createSupabaseBrandStore(client);
    expect(await store.coachMessages(0)).toEqual([expect.objectContaining({ role: 'user', inDomain: null })]);
    await store.coachMessages(5000);
    expect(calls.filter(([, method]) => method === 'limit').map(([, , args]) => args[0])).toEqual([1, 1000]);
  });

  it('adds a message with only its role, words and verdict, as the column grants allow, and reads it back', async () => {
    const { client, calls } = fakeClient({ brand_coach_messages: { insert: ok({ ...ROW, in_domain: false }) } });
    expect(await createSupabaseBrandStore(client).addCoachMessage('user', ROW.content, false)).toEqual({
      id: 'm1',
      role: 'user',
      content: ROW.content,
      inDomain: false,
      createdAt: ROW.created_at,
    });
    expect(calls[0]).toEqual([
      'brand_coach_messages',
      'insert',
      [{ role: 'user', content: ROW.content, in_domain: false }],
    ]);
  });

  it('turns the database’s refusals into problems, never its words', async () => {
    const tooLong = fakeClient({
      brand_coach_messages: { insert: failed({ message: 'check violated', code: '23514' }) },
    });
    await expect(createSupabaseBrandStore(tooLong.client).addCoachMessage('user', 'x', true)).rejects.toMatchObject({
      problem: 'too_large',
    });
    const signedOut = fakeClient({ brand_coach_messages: { insert: failed({ message: 'denied', code: '42501' }) } });
    await expect(createSupabaseBrandStore(signedOut.client).addCoachMessage('user', 'x', true)).rejects.toMatchObject({
      problem: 'signed_out',
    });
    const down = fakeClient({ brand_coach_messages: { select: failed({ message: 'down', code: '08006' }) } });
    const error: unknown = await createSupabaseBrandStore(down.client)
      .coachMessages(10)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BrandError);
    expect(error).toMatchObject({ problem: 'failed' });
  });
});

describe('the brand store’s current book (#546)', () => {
  it('reads the sections of the person’s book’s current version', async () => {
    const sections = [{ key: 'cover', title: 'Ada', blocks: [] }];
    const { client, calls } = fakeClient({ brand_books: { select: ok({ current: { sections } }) } });
    expect(await createSupabaseBrandStore(client).currentBook()).toEqual(sections);
    expect(calls).toEqual([
      ['brand_books', 'select', ['current:brand_book_versions!brand_books_current_version_id_fkey(sections)']],
      ['brand_books', 'not', ['current_version_id', 'is', null]],
      ['brand_books', 'order', ['updated_at', { ascending: false }]],
      ['brand_books', 'limit', [1]],
    ]);
  });

  it('is null before there is a book or a version', async () => {
    expect(await createSupabaseBrandStore(fakeClient().client).currentBook()).toBeNull();
    const noVersion = fakeClient({ brand_books: { select: ok({ current: null }) } });
    expect(await createSupabaseBrandStore(noVersion.client).currentBook()).toBeNull();
  });

  it('turns a failed read into a problem', async () => {
    const down = fakeClient({ brand_books: { select: failed({ message: 'down', code: '08006' }) } });
    await expect(createSupabaseBrandStore(down.client).currentBook()).rejects.toMatchObject({ problem: 'failed' });
  });
});
