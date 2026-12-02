import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@xomoni/db';
import { describe, expect, it, vi } from 'vitest';
import { BrandError } from '../domain/problems';
import { createSupabaseBookStore, problemOfBookError } from './supabase-book-store';
import { BOOK_ID, VERSIONS, sampleBook, sampleSection } from '@test/fakes/brand-book';

type DbError = { message: string; code?: string; hint?: string | null };
type Result = { data: unknown; error: DbError | null };
type Operation = 'select' | 'insert' | 'update';
const ok = (data: unknown): Result => ({ data, error: null });
const failed = (error: DbError): Result => ({ data: null, error });

/**
 * A scripted client for the book's calls (#543): `from()` records each call of its chain and resolves to
 * `tables[table][operation]`, and `rpc` records its function and arguments and answers from `rpcs` by name.
 */
function fakeClient(
  tables: Record<string, Partial<Record<Operation, Result>>> = {},
  rpcs: Record<string, Result> = {},
) {
  const calls: [string, string, unknown[]][] = [];
  const from = vi.fn((table: string) => {
    let operation: Operation = 'select';
    const done = () => Promise.resolve(tables[table]?.[operation] ?? ok(null));
    const builder: Record<string, unknown> = {
      then: (resolve: (value: Result) => unknown, reject: (reason: unknown) => unknown) => done().then(resolve, reject),
      maybeSingle: () => done(),
      single: () => done(),
    };
    for (const method of ['select', 'order', 'limit', 'eq', 'insert', 'update']) {
      builder[method] = (...args: unknown[]) => {
        calls.push([table, method, args]);
        if (method === 'insert' || method === 'update') operation = method;
        return builder;
      };
    }
    return builder;
  });
  const rpc = vi.fn((fn: string, _args?: unknown) => Promise.resolve(rpcs[fn] ?? ok(null)));
  return { client: { from, rpc } as unknown as SupabaseClient<Database>, calls, rpc };
}

const BOOK_ROW = { id: BOOK_ID, title: 'My brand book', current_version_id: null, created_at: '2026-12-02T09:00:00Z' };
const BOOK = { id: BOOK_ID, title: 'My brand book', currentVersionId: null, createdAt: '2026-12-02T09:00:00Z' };

/** What a store call threw: its problem. */
async function problemOf(work: Promise<unknown>) {
  const error = await work.then(
    () => null,
    (thrown: unknown) => thrown,
  );
  expect(error).toBeInstanceOf(BrandError);
  return (error as BrandError).problem;
}

describe('the database’s refusals as problems (#543)', () => {
  it('reads each function’s code and hint', () => {
    expect(problemOfBookError({ message: 'No such brand book.', code: 'P0002' })).toBe('no_book');
    expect(problemOfBookError({ message: 'x', code: '22P02' })).toBe('no_book');
    expect(problemOfBookError({ message: 'x', code: 'P0001', hint: 'sections_pending' })).toBe('sections_pending');
    expect(problemOfBookError({ message: 'x', code: '22023', hint: 'invalid_book' })).toBe('invalid_book');
    expect(problemOfBookError({ message: 'x', code: '22023', hint: 'invalid_section' })).toBe('invalid_book');
    expect(problemOfBookError({ message: 'x', code: '23514' })).toBe('invalid_book');
    expect(problemOfBookError({ message: 'x', code: '22023', hint: 'bad_transition' })).toBe('busy');
    expect(problemOfBookError({ message: 'Sign in first.', code: '42501' })).toBe('signed_out');
    expect(problemOfBookError({ message: 'x', code: 'XX000' })).toBe('failed');
  });
});

describe('the book store: books (#543)', () => {
  it('reads the person’s latest book, or none', async () => {
    const { client, calls } = fakeClient({ brand_books: { select: ok(BOOK_ROW) } });
    expect(await createSupabaseBookStore(client).latestBook()).toEqual(BOOK);
    expect(calls).toEqual([
      ['brand_books', 'select', ['id, title, current_version_id, created_at']],
      ['brand_books', 'order', ['created_at', { ascending: false }]],
      ['brand_books', 'order', ['id', { ascending: false }]],
      ['brand_books', 'limit', [1]],
    ]);
    expect(await createSupabaseBookStore(fakeClient().client).latestBook()).toBeNull();
  });

  it('starts a book with only its title, as the column grants allow', async () => {
    const { client, calls } = fakeClient({ brand_books: { insert: ok(BOOK_ROW) } });
    expect(await createSupabaseBookStore(client).createBook()).toEqual(BOOK);
    expect(calls[0]).toEqual(['brand_books', 'insert', [{ title: 'My brand book' }]]);
  });

  it('renames the person’s own book, and says when there was none of theirs to rename', async () => {
    const { client, calls } = fakeClient({ brand_books: { update: ok([{ id: BOOK_ID }]) } });
    await createSupabaseBookStore(client).rename(BOOK_ID, 'Ada’s brand');
    expect(calls).toEqual([
      ['brand_books', 'update', [{ title: 'Ada’s brand' }]],
      ['brand_books', 'eq', ['id', BOOK_ID]],
      ['brand_books', 'select', ['id']],
    ]);
    const none = fakeClient({ brand_books: { update: ok([]) } });
    expect(await problemOf(createSupabaseBookStore(none.client).rename(BOOK_ID, 'x'))).toBe('no_book');
    const long = fakeClient({ brand_books: { update: failed({ message: 'check', code: '23514' }) } });
    expect(await problemOf(createSupabaseBookStore(long.client).rename(BOOK_ID, 'x'))).toBe('invalid_book');
  });

  it('throws each table’s failure as its problem, without the database’s words reaching the page', async () => {
    const { client } = fakeClient({
      brand_books: { select: failed({ message: 'Sign in first.', code: '42501' }), insert: failed({ message: 'x' }) },
    });
    const store = createSupabaseBookStore(client);
    expect(await problemOf(store.latestBook())).toBe('signed_out');
    expect(await problemOf(store.createBook())).toBe('failed');
  });
});

describe('the book store: section jobs (#543)', () => {
  const JOB = {
    section_key: 'story',
    status: 'failed',
    attempts: 2,
    error: 'timeout',
    updated_at: '2026-12-02T09:05:00Z',
  };

  it('reads the book’s jobs, each status and error as known, skipping a section it doesn’t know', async () => {
    const { client, calls } = fakeClient({
      brand_book_sections_jobs: {
        select: ok([
          JOB,
          { ...JOB, section_key: 'voice', status: 'paused', error: null },
          { ...JOB, section_key: 'cover', status: 'failed', error: 'The model said something odd' },
          { ...JOB, section_key: 'nonsense' },
        ]),
      },
    });
    expect(await createSupabaseBookStore(client).jobs(BOOK_ID)).toEqual([
      { key: 'story', status: 'failed', attempts: 2, error: 'timeout', updatedAt: JOB.updated_at },
      { key: 'voice', status: 'queued', attempts: 2, error: null, updatedAt: JOB.updated_at },
      { key: 'cover', status: 'failed', attempts: 2, error: 'failed', updatedAt: JOB.updated_at },
    ]);
    expect(calls).toEqual([
      ['brand_book_sections_jobs', 'select', ['section_key, status, attempts, error, updated_at']],
      ['brand_book_sections_jobs', 'eq', ['book_id', BOOK_ID]],
    ]);
  });

  it('reads the sections done so far, with their content as stored', async () => {
    const story = sampleSection('story');
    const { client, calls } = fakeClient({
      brand_book_sections_jobs: { select: ok([{ section_key: 'story', section: story }]) },
    });
    expect(await createSupabaseBookStore(client).writtenSections(BOOK_ID)).toEqual([{ key: 'story', section: story }]);
    expect(calls).toContainEqual(['brand_book_sections_jobs', 'eq', ['status', 'done']]);
  });

  it('queues the book, and moves a section’s job through the database’s function', async () => {
    const { client, rpc } = fakeClient();
    const store = createSupabaseBookStore(client);
    await store.queueBook(BOOK_ID);
    await store.startSection(BOOK_ID, 'story');
    await store.finishSection(BOOK_ID, 'story', sampleSection('story'));
    await store.failSection(BOOK_ID, 'voice', 'rate_limited');
    expect(rpc.mock.calls).toEqual([
      ['brand_queue_book', { book_id: BOOK_ID }],
      ['brand_update_section_job', { book_id: BOOK_ID, section_key: 'story', status: 'running' }],
      [
        'brand_update_section_job',
        { book_id: BOOK_ID, section_key: 'story', status: 'done', section: sampleSection('story') },
      ],
      ['brand_update_section_job', { book_id: BOOK_ID, section_key: 'voice', status: 'failed', error: 'rate_limited' }],
    ]);
  });

  it('throws the database’s refusals as problems', async () => {
    const { client } = fakeClient(
      { brand_book_sections_jobs: { select: failed({ message: 'x', code: '42501' }) } },
      {
        brand_queue_book: failed({ message: 'No such brand book.', code: 'P0002' }),
        brand_update_section_job: failed({ message: 'done', code: '22023', hint: 'bad_transition' }),
      },
    );
    const store = createSupabaseBookStore(client);
    expect(await problemOf(store.jobs(BOOK_ID))).toBe('signed_out');
    expect(await problemOf(store.writtenSections(BOOK_ID))).toBe('signed_out');
    expect(await problemOf(store.queueBook(BOOK_ID))).toBe('no_book');
    expect(await problemOf(store.startSection(BOOK_ID, 'story'))).toBe('busy');
    expect(await problemOf(store.finishSection(BOOK_ID, 'story', sampleSection('story')))).toBe('busy');
    expect(await problemOf(store.failSection(BOOK_ID, 'story', 'timeout'))).toBe('busy');
  });
});

describe('the book store: versions (#543)', () => {
  const ROW = {
    id: VERSIONS.generated,
    book_id: BOOK_ID,
    source: 'generated',
    sections: sampleBook(),
    created_at: '2026-12-02T10:00:00Z',
  };

  it('puts the book together, saves an edit and restores a version through the database’s functions', async () => {
    const { client, rpc } = fakeClient(
      {},
      {
        brand_finish_book: ok(VERSIONS.generated),
        brand_save_book_version: ok(VERSIONS.edited),
        brand_restore_book_version: ok(VERSIONS.edited),
      },
    );
    const store = createSupabaseBookStore(client);
    expect(await store.finishBook(BOOK_ID)).toBe(VERSIONS.generated);
    expect(await store.saveVersion(BOOK_ID, sampleBook())).toBe(VERSIONS.edited);
    expect(await store.restoreVersion(VERSIONS.generated)).toBe(VERSIONS.edited);
    expect(rpc.mock.calls).toEqual([
      ['brand_finish_book', { book_id: BOOK_ID }],
      ['brand_save_book_version', { book_id: BOOK_ID, sections: sampleBook() }],
      ['brand_restore_book_version', { version_id: VERSIONS.generated }],
    ]);
  });

  it('lists the versions newest first without their sections, skipping a source it doesn’t know', async () => {
    const { client, calls } = fakeClient({
      brand_book_versions: {
        select: ok([
          { id: VERSIONS.edited, source: 'edited', created_at: '2026-12-02T11:00:00Z' },
          { id: 'x', source: 'imported', created_at: '2026-12-02T10:30:00Z' },
        ]),
      },
    });
    expect(await createSupabaseBookStore(client).versions(BOOK_ID)).toEqual([
      { id: VERSIONS.edited, source: 'edited', createdAt: '2026-12-02T11:00:00Z' },
    ]);
    expect(calls).toEqual([
      ['brand_book_versions', 'select', ['id, source, created_at']],
      ['brand_book_versions', 'eq', ['book_id', BOOK_ID]],
      ['brand_book_versions', 'order', ['created_at', { ascending: false }]],
      ['brand_book_versions', 'limit', [500]],
    ]);
  });

  it('reads one version whole, or none for an id that isn’t one of the person’s', async () => {
    const { client } = fakeClient({ brand_book_versions: { select: ok(ROW) } });
    expect(await createSupabaseBookStore(client).version(VERSIONS.generated)).toEqual({
      id: VERSIONS.generated,
      bookId: BOOK_ID,
      source: 'generated',
      createdAt: ROW.created_at,
      sections: sampleBook(),
    });
    expect(await createSupabaseBookStore(fakeClient().client).version(VERSIONS.other)).toBeNull();
    const odd = fakeClient({ brand_book_versions: { select: ok({ ...ROW, source: 'imported' }) } });
    expect(await createSupabaseBookStore(odd.client).version(VERSIONS.generated)).toBeNull();
    const bad = fakeClient({ brand_book_versions: { select: failed({ message: 'invalid uuid', code: '22P02' }) } });
    expect(await createSupabaseBookStore(bad.client).version('x')).toBeNull();
    const down = fakeClient({ brand_book_versions: { select: failed({ message: 'x', code: 'XX000' }) } });
    expect(await problemOf(createSupabaseBookStore(down.client).version(VERSIONS.generated))).toBe('failed');
    expect(await problemOf(createSupabaseBookStore(down.client).versions(BOOK_ID))).toBe('failed');
  });

  it('throws the database’s refusals as problems', async () => {
    const { client } = fakeClient(
      {},
      {
        brand_finish_book: failed({ message: 'pending', code: 'P0001', hint: 'sections_pending' }),
        brand_save_book_version: failed({ message: 'shape', code: '22023', hint: 'invalid_book' }),
        brand_restore_book_version: failed({ message: 'No such version.', code: 'P0002' }),
      },
    );
    const store = createSupabaseBookStore(client);
    expect(await problemOf(store.finishBook(BOOK_ID))).toBe('sections_pending');
    expect(await problemOf(store.saveVersion(BOOK_ID, sampleBook()))).toBe('invalid_book');
    expect(await problemOf(store.restoreVersion(VERSIONS.other))).toBe('no_book');
  });
});

describe('the book store: export and the day’s calls (#543)', () => {
  it('records the export with the book and the version printed', async () => {
    const { client, rpc } = fakeClient();
    await createSupabaseBookStore(client).recordExport(BOOK_ID, VERSIONS.generated);
    expect(rpc).toHaveBeenCalledWith('brand_record_event', {
      kind: 'book_exported',
      detail: { book_id: BOOK_ID, version_id: VERSIONS.generated },
    });
    const refused = fakeClient({}, { brand_record_event: failed({ message: 'x', code: '42501' }) });
    expect(await problemOf(createSupabaseBookStore(refused.client).recordExport(BOOK_ID, VERSIONS.generated))).toBe(
      'signed_out',
    );
  });

  it('counts the day’s brand AI calls, refusing an answer of another shape', async () => {
    expect(await createSupabaseBookStore(fakeClient({}, { brand_ai_calls_today: ok(7) }).client).aiCallsToday()).toBe(
      7,
    );
    expect(
      await problemOf(createSupabaseBookStore(fakeClient({}, { brand_ai_calls_today: ok('7') }).client).aiCallsToday()),
    ).toBe('failed');
    expect(
      await problemOf(
        createSupabaseBookStore(
          fakeClient({}, { brand_ai_calls_today: failed({ message: 'x', code: '42501' }) }).client,
        ).aiCallsToday(),
      ),
    ).toBe('signed_out');
  });
});
