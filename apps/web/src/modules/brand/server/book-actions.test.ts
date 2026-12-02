// The brand book's Server Actions (#543), through the real brand AI gateway on its fake model: the session, the
// person's brand data and their books are played, the gateway's database calls are scripted, and every failure of the
// AI is set off with a marker in the person's own data, as a browser test would.
import { NavigationThrow } from '@test/fakes/navigation';
import { redirectOf } from '@test/server-helpers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADA_ID, fakeBrandStore } from '@test/fakes/brand';
import { FAKE_MARKERS } from '@test/fakes/brand-ai';
import {
  ANALYSED_PROFILE,
  BOOK_ID,
  MADE_BOOK,
  VERSIONS,
  analysedStore,
  fakeBookStore,
  madeBookStore,
  sampleSection,
} from '@test/fakes/brand-book';
import type { BookStore } from '../application/book-ports';
import type { BrandStore } from '../application/ports';
import { BRAND_PROBLEM_MESSAGES } from '../domain/problems';
import {
  createBrandBook,
  finishBrandBook,
  generateBookSection,
  recordBookExport,
  restoreBookVersion,
  saveBrandBook,
} from './actions';
import { requireBookSession } from './book-access';
import { createBrandBookWork, recordBookExportWork } from './book-actions';

vi.mock('./book-access', () => ({ requireBookSession: vi.fn() }));
const session = vi.mocked(requireBookSession);

const limit = vi.hoisted(() => ({
  ai: vi.fn((_key: string) => ({ ok: true }) as const),
  writes: vi.fn((_key: string) => ({ ok: true }) as const),
}));
vi.mock('./book-limits', () => ({
  bookAiLimiter: (key: string) => limit.ai(key),
  bookWriteLimiter: (key: string) => limit.writes(key),
}));
vi.mock('./limits', async () => {
  const { oneAtATime } = await import('../application/one-at-a-time');
  return { aiLimiter: () => ({ ok: true }), interviewLimiter: () => ({ ok: true }), brandOnce: oneAtATime() };
});

// The gateway's own checks run as they do on the server: the person signed in, and the database's prompts, knowledge,
// usage log and budget scripted.
const viewer = vi.hoisted(() => {
  const signedIn: { current: { id: string } | null } = { current: { id: 'ada' } };
  return signedIn;
});
const callsToday = vi.hoisted(() => ({ value: 0 }));
vi.mock('@/modules/auth/server/session', () => ({
  currentViewer: () => Promise.resolve(viewer.current),
  requireViewer: () => Promise.resolve(viewer.current),
}));
vi.mock('@/shared/supabase/server', () => ({
  createServerSupabase: () =>
    Promise.resolve({
      rpc: (fn: string, args: Record<string, unknown> = {}) => {
        if (fn === 'brand_ai_calls_today') return Promise.resolve({ data: callsToday.value, error: null });
        if (fn === 'brand_prompt')
          return Promise.resolve({
            data: { key: args.key, version: 5, body: `Made-up ${String(args.key)}.` },
            error: null,
          });
        if (fn === 'brand_kb_search') return Promise.resolve({ data: [], error: null });
        if (fn === 'brand_log_ai_usage') return Promise.resolve({ data: 1, error: null });
        return Promise.resolve({ data: null, error: { message: 'unknown', code: '42883' } });
      },
    }),
}));

const as = (store: BrandStore, books: BookStore) => session.mockResolvedValue({ viewer: { id: ADA_ID }, store, books });

/** Ada with a marker in her goal, so the brand AI plays that failure for every section. */
const marked = (marker: string) =>
  analysedStore({ profile: vi.fn(() => Promise.resolve({ ...ANALYSED_PROFILE, goal: `${marker} Be known` })) });

const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

beforeEach(() => {
  session.mockReset();
  limit.ai.mockReset();
  limit.ai.mockReturnValue({ ok: true });
  limit.writes.mockReset();
  limit.writes.mockReturnValue({ ok: true });
  viewer.current = { id: ADA_ID };
  callsToday.value = 0;
  vi.stubEnv('BRAND_AI_FAKE', '1');
  vi.stubEnv('ZAI_API_KEY', '');
});

afterEach(() => {
  vi.unstubAllEnvs();
  error.mockClear();
});

/** Each action, called with input that would do its work for Ada. */
const ACTIONS = {
  create: () => createBrandBook(),
  section: () => generateBookSection({ book: BOOK_ID, section: 'cover' }),
  finish: () => finishBrandBook(BOOK_ID),
  save: () => saveBrandBook({ book: BOOK_ID, base: VERSIONS.generated, title: 'Ada’s brand' }),
  restore: () => restoreBookVersion(VERSIONS.generated),
  export: () => recordBookExport(BOOK_ID),
};

describe('every brand book action (#543)', () => {
  it.each(Object.entries(ACTIONS))('%s needs a session, and is the 404 while the brand book is off', async (_, act) => {
    session.mockRejectedValue(new NavigationThrow('/login?next=%2Fbrand%2Fbook'));
    expect(await redirectOf(act())).toBe('/login?next=%2Fbrand%2Fbook');
    session.mockRejectedValue(new NavigationThrow('not-found'));
    expect(await redirectOf(act())).toBe('not-found');
  });

  it('is its work in book-actions.ts, exposed as a Server Action', async () => {
    as(analysedStore(), madeBookStore());
    expect(await createBrandBook()).toEqual(await createBrandBookWork());
    expect(await recordBookExport(BOOK_ID)).toEqual(await recordBookExportWork(BOOK_ID));
  });

  it('comes back to the brand book after signing in', async () => {
    as(analysedStore(), fakeBookStore());
    await createBrandBook();
    expect(session).toHaveBeenCalledWith('/brand/book');
  });
});

describe('createBrandBook (#543)', () => {
  it('starts the book and queues its sections', async () => {
    const books = fakeBookStore({ latestBook: vi.fn(() => Promise.resolve(null)) });
    as(analysedStore(), books);
    const result = await createBrandBook();
    expect(result.error).toBeUndefined();
    expect(result.status?.book.id).toBe(BOOK_ID);
    expect(result.status?.jobs).toHaveLength(20);
    expect(books.queueBook).toHaveBeenCalledWith(BOOK_ID);
    expect(limit.ai).toHaveBeenCalledWith(ADA_ID);
  });

  it('sends a person to the step they are on before their analyses', async () => {
    const at = (stage: string) => fakeBrandStore({ profile: () => Promise.resolve({ ...ANALYSED_PROFILE, stage }) });
    for (const [store, step] of [
      [fakeBrandStore({ profile: () => Promise.resolve(null) }), '/brand/start'],
      [at('testing'), '/brand/tests'],
      [at('tested'), '/brand/interview'],
      [at('interviewed'), '/brand/analyses'],
    ] as const) {
      as(store, fakeBookStore());
      expect(await redirectOf(createBrandBook())).toBe(step);
    }
  });

  it('is rate-limited per person', async () => {
    limit.ai.mockReturnValue({ ok: false, retryAfterMs: 5_000 } as never);
    const books = fakeBookStore();
    as(analysedStore(), books);
    expect(await createBrandBook()).toEqual({ error: BRAND_PROBLEM_MESSAGES.rate_limited, problem: 'rate_limited' });
    expect(books.createBook).not.toHaveBeenCalled();
  });
});

describe('generateBookSection (#543)', () => {
  it('makes a section with the brand AI and keeps it', async () => {
    const books = fakeBookStore();
    as(analysedStore(), books);
    const result = await generateBookSection({ book: BOOK_ID, section: 'cover' });
    expect(result.error).toBeUndefined();
    expect(result.job).toMatchObject({ key: 'cover', status: 'done', attempts: 1 });
    const kept = books.finishSection.mock.calls[0]?.[2];
    expect(kept?.key).toBe('cover');
    expect(kept?.blocks.length).toBeGreaterThan(0);
  });

  it('returns a section already made with no call to the brand AI', async () => {
    const books = fakeBookStore({}, 3);
    as(analysedStore(), books);
    expect((await generateBookSection({ book: BOOK_ID, section: 'story' })).job?.status).toBe('done');
    expect(books.startSection).not.toHaveBeenCalled();
  });

  it('refuses bad, missing and oversized input with a message', async () => {
    const books = fakeBookStore();
    as(analysedStore(), books);
    for (const input of [
      undefined,
      'cover',
      { book: BOOK_ID },
      { book: BOOK_ID, section: 'x'.repeat(5_000) },
      { book: 'nope', section: 'cover' },
      { book: BOOK_ID, section: 'cover', html: '<script>' },
    ])
      expect(await generateBookSection(input)).toEqual({
        error: BRAND_PROBLEM_MESSAGES.bad_input,
        problem: 'bad_input',
      });
    expect(books.startSection).not.toHaveBeenCalled();
  });

  it('refuses another person’s book as none', async () => {
    const books = fakeBookStore();
    as(analysedStore(), books);
    expect(await generateBookSection({ book: VERSIONS.other, section: 'cover' })).toEqual({
      error: BRAND_PROBLEM_MESSAGES.no_book,
      problem: 'no_book',
    });
    expect(books.startSection).not.toHaveBeenCalled();
  });

  it.each([
    [FAKE_MARKERS.rate_limited, 'ai_busy', 'rate_limited'],
    [FAKE_MARKERS.timeout, 'ai_busy', 'timeout'],
    [FAKE_MARKERS.invalid_json, 'ai_retry', 'invalid_output'],
    [FAKE_MARKERS.quota, 'ai_tomorrow', 'quota_exhausted'],
    [FAKE_MARKERS.upstream, 'ai_unavailable', 'upstream'],
    [FAKE_MARKERS.clinical, 'ai_retry', 'unsafe_output'],
  ])(
    'says calmly when the brand AI fails (%s), keeping the kind on the section, never the model’s words',
    async (marker, problem, kind) => {
      const books = fakeBookStore();
      as(marked(marker), books);
      const result = await generateBookSection({ book: BOOK_ID, section: 'cover' });
      expect(result).toEqual({ error: BRAND_PROBLEM_MESSAGES[problem as 'ai_busy'], problem });
      expect(books.failSection).toHaveBeenCalledWith(BOOK_ID, 'cover', kind);
      expect(books.finishSection).not.toHaveBeenCalled();
      expect(JSON.stringify(error.mock.calls)).not.toMatch(/Be known|sertraline/);
    },
  );

  it('makes the section after one answer that wasn’t JSON, within one request', async () => {
    const books = fakeBookStore();
    as(marked(FAKE_MARKERS.invalid_json_once), books);
    expect((await generateBookSection({ book: BOOK_ID, section: 'cover' })).job?.status).toBe('done');
  });

  it('says come back tomorrow once the day’s AI budget is used, keeping the sections made', async () => {
    callsToday.value = 60;
    const books = fakeBookStore({}, 5);
    as(analysedStore(), books);
    expect(await generateBookSection({ book: BOOK_ID, section: 'personality' })).toEqual({
      error: BRAND_PROBLEM_MESSAGES.ai_tomorrow,
      problem: 'ai_tomorrow',
    });
    expect(books.failSection).toHaveBeenCalledWith(BOOK_ID, 'personality', 'budget_exhausted');
  });

  it('says to sign in again when the gateway finds no session', async () => {
    viewer.current = null;
    as(analysedStore(), fakeBookStore());
    expect(await generateBookSection({ book: BOOK_ID, section: 'cover' })).toEqual({
      error: BRAND_PROBLEM_MESSAGES.signed_out,
      problem: 'signed_out',
    });
  });

  it('is rate-limited per person, and one at a time', async () => {
    limit.ai.mockReturnValue({ ok: false, retryAfterMs: 5_000 } as never);
    const books = fakeBookStore();
    as(analysedStore(), books);
    expect(await generateBookSection({ book: BOOK_ID, section: 'cover' })).toMatchObject({ problem: 'rate_limited' });
    limit.ai.mockReturnValue({ ok: true });
    let release: () => void = () => undefined;
    const slow = fakeBookStore({ startSection: vi.fn(() => new Promise<void>((resolve) => (release = resolve))) });
    as(analysedStore(), slow);
    const first = generateBookSection({ book: BOOK_ID, section: 'cover' });
    await vi.waitFor(() => expect(slow.startSection).toHaveBeenCalled());
    expect(await generateBookSection({ book: BOOK_ID, section: 'cover' })).toEqual({
      error: BRAND_PROBLEM_MESSAGES.busy,
      problem: 'busy',
    });
    release();
    expect((await first).job?.status).toBe('done');
  });

  it('logs an unexpected failure with its kind only', async () => {
    as(analysedStore(), fakeBookStore({ startSection: vi.fn(() => Promise.reject(new Error('connection reset'))) }));
    expect(await generateBookSection({ book: BOOK_ID, section: 'cover' })).toMatchObject({ problem: 'failed' });
    expect(error).toHaveBeenCalledWith('brand: make book section failed', 'connection reset');
  });
});

describe('finishBrandBook (#543)', () => {
  it('puts the made sections together as the first version', async () => {
    const books = fakeBookStore({}, 20);
    as(analysedStore(), books);
    expect(await finishBrandBook(BOOK_ID)).toEqual({ versionId: VERSIONS.generated });
  });

  it('refuses while sections are still being made, and another person’s book', async () => {
    as(analysedStore(), fakeBookStore({}, 12));
    expect(await finishBrandBook(BOOK_ID)).toEqual({
      error: BRAND_PROBLEM_MESSAGES.sections_pending,
      problem: 'sections_pending',
    });
    expect(await finishBrandBook(VERSIONS.other)).toMatchObject({ problem: 'no_book' });
    expect(await finishBrandBook({ id: BOOK_ID })).toMatchObject({ problem: 'bad_input' });
  });
});

describe('saveBrandBook (#543)', () => {
  const edit = (over: Record<string, unknown> = {}) => ({
    book: BOOK_ID,
    base: VERSIONS.generated,
    sections: { voice: sampleSection('voice', 'How I sound') },
    ...over,
  });

  it('keeps the edit as a new version', async () => {
    const books = madeBookStore();
    as(analysedStore(), books);
    expect(await saveBrandBook(edit())).toEqual({ versionId: VERSIONS.edited });
    expect(books.saveVersion).toHaveBeenCalledTimes(1);
    expect(limit.writes).toHaveBeenCalledWith(ADA_ID);
  });

  it('refuses bad, missing and oversized input, HTML and over-limit blocks, before anything is written', async () => {
    const books = madeBookStore();
    as(analysedStore(), books);
    const block = (blocks: unknown[]) => ({ voice: { ...sampleSection('voice'), blocks } });
    const cases: [unknown, keyof typeof BRAND_PROBLEM_MESSAGES][] = [
      [undefined, 'bad_input'],
      [{}, 'bad_input'],
      [edit({ book: 'x' }), 'bad_input'],
      [edit({ sections: { nonsense: sampleSection('voice') } }), 'bad_input'],
      [edit({ sections: block([{ type: 'paragraph', text: '<script>alert(1)</script>' }]) }), 'invalid_book'],
      [edit({ sections: block([{ type: 'paragraph', text: 'x'.repeat(2001) }]) }), 'invalid_book'],
      [edit({ sections: block(Array.from({ length: 41 }, () => ({ type: 'paragraph', text: 'x' }))) }), 'invalid_book'],
      [edit({ sections: block([{ type: 'list', items: Array.from({ length: 31 }, () => 'x') }]) }), 'invalid_book'],
      [edit({ sections: block([{ type: 'swatches', items: [{ name: 'Ink', hex: 'url(x)' }] }]) }), 'invalid_book'],
      [edit({ title: '<b>Me</b>' }), 'invalid_book'],
      [edit({ sections: block([{ type: 'paragraph', text: 'x'.repeat(900_000) }]) }), 'book_too_large'],
    ];
    for (const [input, problem] of cases)
      expect(await saveBrandBook(input), problem).toEqual({
        error: BRAND_PROBLEM_MESSAGES[problem],
        problem,
      });
    expect(books.saveVersion).not.toHaveBeenCalled();
    expect(books.rename).not.toHaveBeenCalled();
  });

  it('refuses another person’s book, and an edit over a newer version', async () => {
    as(analysedStore(), madeBookStore());
    expect(await saveBrandBook(edit({ book: VERSIONS.other }))).toMatchObject({ problem: 'no_book' });
    as(
      analysedStore(),
      madeBookStore({ latestBook: vi.fn(() => Promise.resolve({ ...MADE_BOOK, currentVersionId: VERSIONS.edited })) }),
    );
    expect(await saveBrandBook(edit())).toEqual({ error: BRAND_PROBLEM_MESSAGES.book_stale, problem: 'book_stale' });
  });

  it('is rate-limited per person', async () => {
    limit.writes.mockReturnValue({ ok: false, retryAfterMs: 5_000 } as never);
    as(analysedStore(), madeBookStore());
    expect(await saveBrandBook(edit())).toMatchObject({ problem: 'rate_limited' });
  });
});

describe('restoreBookVersion (#543)', () => {
  it('restores an earlier version as a new one', async () => {
    const books = madeBookStore({
      latestBook: vi.fn(() => Promise.resolve({ ...MADE_BOOK, currentVersionId: VERSIONS.edited })),
    });
    as(analysedStore(), books);
    expect(await restoreBookVersion(VERSIONS.generated)).toEqual({ versionId: VERSIONS.edited });
    expect(books.restoreVersion).toHaveBeenCalledWith(VERSIONS.generated);
  });

  it('refuses another person’s version, a bad id and too many restores', async () => {
    const books = madeBookStore();
    as(analysedStore(), books);
    expect(await restoreBookVersion(VERSIONS.other)).toEqual({
      error: BRAND_PROBLEM_MESSAGES.no_book,
      problem: 'no_book',
    });
    expect(await restoreBookVersion('../x')).toMatchObject({ problem: 'no_book' });
    limit.writes.mockReturnValue({ ok: false, retryAfterMs: 5_000 } as never);
    expect(await restoreBookVersion(VERSIONS.generated)).toMatchObject({ problem: 'rate_limited' });
    expect(books.restoreVersion).not.toHaveBeenCalled();
  });
});

describe('recordBookExport (#543)', () => {
  it('records the export of the person’s own made book', async () => {
    const books = madeBookStore();
    as(analysedStore(), books);
    expect(await recordBookExport(BOOK_ID)).toEqual({ recorded: true });
    expect(books.recordExport).toHaveBeenCalledWith(BOOK_ID, VERSIONS.generated);
  });

  it('refuses another person’s book, one not made yet, bad input and too many', async () => {
    as(analysedStore(), madeBookStore());
    expect(await recordBookExport(VERSIONS.other)).toMatchObject({ problem: 'no_book' });
    expect(await recordBookExport(undefined)).toMatchObject({ problem: 'bad_input' });
    as(analysedStore(), fakeBookStore());
    expect(await recordBookExport(BOOK_ID)).toMatchObject({ problem: 'no_book' });
    limit.writes.mockReturnValue({ ok: false, retryAfterMs: 5_000 } as never);
    expect(await recordBookExport(BOOK_ID)).toMatchObject({ problem: 'rate_limited' });
  });
});
