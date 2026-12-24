import { describe, expect, it, vi } from 'vitest';
import {
  type BookDeps,
  createBook,
  finishBook,
  generateSection,
  loadBookPage,
  loadShownBook,
  loadVersion,
  loadVersions,
  recordExport,
  restoreVersion,
  saveBook,
} from './book';
import { oneAtATime } from './one-at-a-time';
import type { OneAtATime } from './ports';
import { BrandError } from '../domain/problems';
import { RUNNING_STALE_MS } from '../domain/book-generation';
import { TEST_KEYS } from '../domain/instrument-v2';
import { sampleResultInputV2 } from '../domain/sample-results-v2';
import { fiveResults } from '@test/fakes/brand-v2';
import { ADA_ID, TESTED_PROFILE, analysisSummary, fakeBrandStore } from '@test/fakes/brand';
import {
  ANALYSED_PROFILE,
  BOOK_ID,
  type MockBookStore,
  MADE_BOOK,
  NEW_BOOK,
  VERSIONS,
  analysedStore,
  fakeBookAi,
  fakeBookStore,
  job,
  jobs,
  madeBookStore,
  sampleBook,
  sampleSection,
  version,
} from '@test/fakes/brand-book';

const NOW = new Date('2026-12-02T09:10:00Z');

/** What a test replaces of the deps: each part a fake whose calls it reads. */
interface TestDeps {
  store: ReturnType<typeof analysedStore>;
  books: MockBookStore;
  ai: ReturnType<typeof fakeBookAi>;
  allow: BookDeps['allow'];
  once: OneAtATime;
  now: () => Date;
}

/** The book's use cases' deps as Ada, analysed, with her book being made; each part replaceable. */
function deps(over: Partial<TestDeps> = {}): TestDeps {
  return {
    store: analysedStore(),
    books: fakeBookStore(),
    ai: fakeBookAi(),
    allow: vi.fn<BookDeps['allow']>(() => ({ ok: true })),
    once: oneAtATime(),
    now: () => NOW,
    ...over,
  };
}

const limited = () => vi.fn<BookDeps['allow']>(() => ({ ok: false, retryAfterMs: 4_000 }));

/** A store that isn't far enough on for the book: `stage`, with or without consent. */
const atStage = (stage: string) =>
  analysedStore({ profile: vi.fn(() => Promise.resolve({ ...ANALYSED_PROFILE, stage })) });

describe('loadBookPage (#543)', () => {
  it('names the step a person must take first, reading no book', async () => {
    const books = fakeBookStore();
    const result = await loadBookPage(atStage('tested'), books, 60);
    expect(result).toMatchObject({ ok: true, value: { step: '/interview', book: null, jobs: [] } });
    expect(books.latestBook).not.toHaveBeenCalled();
    expect(await loadBookPage(fakeBrandStore({ profile: () => Promise.resolve(null) }), books, 60)).toMatchObject({
      value: { step: '/start' },
    });
  });

  it('before the analyses, has the book’s outline: its steps and its sections, each ready or waiting (#760)', async () => {
    const result = await loadBookPage(atStage('tested'), fakeBookStore(), 60);
    const outline = result.ok ? result.value.outline : null;
    expect(outline?.steps.map((step) => [step.id, step.status])).toEqual([
      ['start', 'done'],
      ['tests', 'done'],
      ['interview', 'current'],
      ['analyses', 'upcoming'],
      ['book', 'upcoming'],
    ]);
    expect(outline?.ready).toBe(7);
    expect(outline?.sections).toHaveLength(20);
    const never = await loadBookPage(fakeBrandStore({ profile: () => Promise.resolve(null) }), fakeBookStore(), 60);
    expect(never.ok && never.value.outline?.ready).toBe(0);
  });

  it('has no outline once the book may be made, nor while it is made or read', async () => {
    const before = await loadBookPage(
      analysedStore(),
      fakeBookStore({ latestBook: vi.fn(() => Promise.resolve(null)) }),
      60,
    );
    expect(before.ok && before.value.outline).toBeNull();
    const made = await loadBookPage(analysedStore(), madeBookStore(), 60);
    expect(made.ok && made.value.outline).toBeNull();
  });

  it('before the book, has no jobs and the day’s requests left', async () => {
    const books = fakeBookStore({ latestBook: vi.fn(() => Promise.resolve(null)) });
    const result = await loadBookPage(analysedStore(), books, 60);
    expect(result).toEqual({
      ok: true,
      value: expect.objectContaining({ step: null, book: null, jobs: [], current: null, callsLeft: 56 }),
    });
  });

  it('while the book is made, has its jobs; the requests left are unknown when they can’t be read', async () => {
    const books = fakeBookStore({ aiCallsToday: vi.fn(() => Promise.reject(new BrandError('failed', 'x'))) }, 3);
    const result = await loadBookPage(analysedStore(), books, 60);
    expect(result.ok && result.value.jobs.filter((found) => found.status === 'done')).toHaveLength(3);
    expect(result.ok && result.value.callsLeft).toBeNull();
    const spent = fakeBookStore({ aiCallsToday: vi.fn(() => Promise.resolve(75)) });
    expect(await loadBookPage(analysedStore(), spent, 60)).toMatchObject({ value: { callsLeft: 0 } });
  });

  it('once made, has the version shown and no jobs', async () => {
    const books = madeBookStore();
    const result = await loadBookPage(analysedStore(), books, 60);
    expect(result).toMatchObject({
      ok: true,
      value: { book: MADE_BOOK, current: { id: VERSIONS.generated }, jobs: [] },
    });
    expect(books.jobs).not.toHaveBeenCalled();
  });

  it('turns a store’s failure into its problem', async () => {
    const books = fakeBookStore({ latestBook: vi.fn(() => Promise.reject(new Error('down'))) });
    expect(await loadBookPage(analysedStore(), books, 60)).toMatchObject({ ok: false, problem: 'failed' });
  });
});

describe('createBook (#543)', () => {
  it('starts the book and queues its twenty sections', async () => {
    const books = fakeBookStore({ latestBook: vi.fn(() => Promise.resolve(null)) });
    const allow = vi.fn<BookDeps['allow']>(() => ({ ok: true }));
    const result = await createBook(deps({ books, allow }), ADA_ID);
    expect(result).toMatchObject({ ok: true, value: { book: NEW_BOOK } });
    expect(result.ok && result.value.jobs).toHaveLength(20);
    expect(books.createBook).toHaveBeenCalledTimes(1);
    expect(books.queueBook).toHaveBeenCalledWith(BOOK_ID);
    expect(allow).toHaveBeenCalledWith(ADA_ID);
  });

  it('returns the book the person has, never starting a second', async () => {
    const books = fakeBookStore({}, 4);
    const result = await createBook(deps({ books }), ADA_ID);
    expect(result).toMatchObject({ ok: true, value: { book: NEW_BOOK } });
    expect(books.createBook).not.toHaveBeenCalled();
    expect(books.queueBook).not.toHaveBeenCalled();
    const made = madeBookStore();
    expect(await createBook(deps({ books: made }), ADA_ID)).toEqual({ ok: true, value: { book: MADE_BOOK, jobs: [] } });
    expect(made.queueBook).not.toHaveBeenCalled();
  });

  it('queues the sections of a book that has none, as after a failure between the two steps', async () => {
    const books = fakeBookStore({ jobs: vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce(jobs()) });
    expect(await createBook(deps({ books }), ADA_ID)).toMatchObject({ ok: true });
    expect(books.queueBook).toHaveBeenCalledWith(BOOK_ID);
  });

  it('sends a person to the step they are on before their analyses', async () => {
    const cases = [
      [fakeBrandStore({ profile: () => Promise.resolve(null) }), 'consent_required'],
      [atStage('testing'), 'tests_needed'],
      [atStage('tested'), 'interview_needed'],
      [atStage('interviewed'), 'analyses_needed'],
    ] as const;
    for (const [store, problem] of cases) {
      const books = fakeBookStore();
      expect(await createBook(deps({ store, books }), ADA_ID)).toMatchObject({ ok: false, problem });
      expect(books.createBook).not.toHaveBeenCalled();
    }
  });

  it('is rate-limited, and one at a time per person', async () => {
    const books = fakeBookStore();
    expect(await createBook(deps({ books, allow: limited() }), ADA_ID)).toEqual({
      ok: false,
      problem: 'rate_limited',
      retryAfterMs: 4_000,
    });
    expect(books.latestBook).not.toHaveBeenCalled();
    const once = vi.fn(() => Promise.resolve({ busy: true as const }));
    expect(await createBook(deps({ once }), ADA_ID)).toEqual({ ok: false, problem: 'busy' });
  });

  it('turns a store’s failure into its problem', async () => {
    const books = fakeBookStore({ createBook: vi.fn(() => Promise.reject(new BrandError('signed_out', 'x'))) });
    books.latestBook.mockResolvedValue(null);
    expect(await createBook(deps({ books }), ADA_ID)).toMatchObject({ ok: false, problem: 'signed_out' });
  });
});

describe('generateSection (#543)', () => {
  const ask = (section = 'cover', book = BOOK_ID) => ({ book, section });

  it('makes the first section with the brand AI and keeps it', async () => {
    const d = deps();
    const result = await generateSection(d, ADA_ID, ask());
    expect(result).toEqual({
      ok: true,
      value: { key: 'cover', status: 'done', attempts: 1, error: null, updatedAt: NOW.toISOString() },
    });
    expect(d.books.startSection).toHaveBeenCalledWith(BOOK_ID, 'cover');
    expect(d.ai.section).toHaveBeenCalledWith('cover', expect.any(Object));
    expect(d.books.finishSection).toHaveBeenCalledWith(BOOK_ID, 'cover', sampleSection('cover'));
    expect(d.books.failSection).not.toHaveBeenCalled();
  });

  it('tells the brand AI the person’s data, their analyses and the sections so far, never the cover or the title', async () => {
    const books = fakeBookStore(
      {
        latestBook: vi.fn(() => Promise.resolve({ ...NEW_BOOK, title: 'Ada’s secret title' })),
        writtenSections: vi.fn(() =>
          Promise.resolve(
            sampleBook()
              .slice(0, 5)
              .map((section) => ({
                key: section.key,
                section: section.key === 'cover' ? sampleSection('cover', 'Ada Lovelace') : section,
              })),
          ),
        ),
      },
      5,
    );
    const d = deps({ books });
    expect(await generateSection(d, ADA_ID, ask('personality'))).toMatchObject({ ok: true });
    const input = d.ai.section.mock.calls[0]?.[1];
    expect(input?.profile).toEqual({
      goal: 'Be known for clear writing',
      role: 'Technical writer',
      career_stage: 'Mid-career',
    });
    expect(Object.keys(input?.analyses ?? {})).toEqual(['archetype', 'personality', 'professional']);
    expect(input?.interview).toHaveLength(6);
    expect(input?.book.map((section) => section.key)).toEqual([
      'at-a-glance',
      'story',
      'primary-archetype',
      'secondary-archetype',
    ]);
    const sent = JSON.stringify(input);
    expect(sent).not.toContain('Ada Lovelace');
    expect(sent).not.toContain('Ada’s secret title');
    expect(sent).not.toMatch(/@|email/i);
  });

  it('tells the brand AI the five tests’ readings once a level is finished, never a private answer (#621)', async () => {
    const results = {
      resultInput: vi.fn((key: string) =>
        Promise.resolve(key === 'values-why' || key === 'archetype-shadow' ? sampleResultInputV2(key, 'basic') : null),
      ),
    };
    const d = { ...deps(), results };
    expect(await generateSection(d, ADA_ID, ask('personality'))).toMatchObject({ ok: true });
    const input = d.ai.section.mock.calls[0]?.[1];
    expect(Object.keys(input?.tests_v2 ?? {})).toEqual(['values-why', 'archetype-shadow']);
    expect(input?.tests_v2?.['values-why']).toMatchObject({ level: 'basic', top_values: expect.any(Array) });
    expect(input?.scores).toBeDefined();
    const sent = JSON.stringify(input);
    expect(sent).toContain('Sample words: helping small teams');
    expect(sent).not.toContain('Sample private words');
    expect(results.resultInput).toHaveBeenCalledTimes(5);
  });

  it('makes the section from the four tests alone when the five aren’t on, or none is finished (#621)', async () => {
    const off = deps();
    await generateSection(off, ADA_ID, ask('personality'));
    expect(off.ai.section.mock.calls[0]?.[1]).not.toHaveProperty('tests_v2');
    const none = { ...deps(), results: { resultInput: vi.fn(() => Promise.resolve(null)) } };
    await generateSection(none, ADA_ID, ask('personality'));
    expect(none.ai.section.mock.calls[0]?.[1]).not.toHaveProperty('tests_v2');
  });

  it('returns a section already made with no call, so a reload or a second tab never makes it twice', async () => {
    const d = deps({ books: fakeBookStore({}, 3) });
    expect(await generateSection(d, ADA_ID, ask('story'))).toMatchObject({
      ok: true,
      value: { key: 'story', status: 'done' },
    });
    expect(d.ai.section).not.toHaveBeenCalled();
    expect(d.books.startSection).not.toHaveBeenCalled();
  });

  it('waits for a section being made elsewhere, and makes one abandoned there again', async () => {
    const running = (msAgo: number) =>
      fakeBookStore({
        jobs: vi.fn(() =>
          Promise.resolve(
            jobs().map((found) =>
              found.key === 'cover'
                ? job('cover', 'running', { updatedAt: new Date(NOW.getTime() - msAgo).toISOString() })
                : found,
            ),
          ),
        ),
      });
    const fresh = deps({ books: running(5_000) });
    expect(await generateSection(fresh, ADA_ID, ask())).toEqual({ ok: false, problem: 'busy' });
    expect(fresh.ai.section).not.toHaveBeenCalled();
    const stale = deps({ books: running(RUNNING_STALE_MS + 1) });
    expect(await generateSection(stale, ADA_ID, ask())).toMatchObject({ ok: true, value: { attempts: 2 } });
    expect(stale.ai.section).toHaveBeenCalledTimes(1);
  });

  it('tries a failed section again', async () => {
    const books = fakeBookStore({
      jobs: vi.fn(() =>
        Promise.resolve([job('cover', 'failed', { error: 'timeout', attempts: 2 }), ...jobs().slice(1)]),
      ),
    });
    const d = deps({ books });
    expect(await generateSection(d, ADA_ID, ask())).toMatchObject({ ok: true, value: { status: 'done', attempts: 3 } });
  });

  it.each([
    ['rate_limited', 'ai_busy'],
    ['timeout', 'ai_busy'],
    ['invalid_output', 'ai_retry'],
    ['unsafe_output', 'ai_retry'],
    ['budget_exhausted', 'ai_tomorrow'],
    ['quota_exhausted', 'ai_tomorrow'],
    ['unavailable', 'ai_unavailable'],
    ['something new', 'failed'],
  ])('keeps the failure %s on the section as a code, and says it calmly', async (failure, problem) => {
    const ai = fakeBookAi({ section: vi.fn(() => Promise.resolve({ ok: false as const, failure })) });
    const d = deps({ ai });
    const result = await generateSection(d, ADA_ID, ask());
    expect(result).toMatchObject({ ok: false, problem });
    expect(d.books.failSection).toHaveBeenCalledWith(
      BOOK_ID,
      'cover',
      failure === 'something new' ? 'failed' : failure,
    );
    expect(d.books.finishSection).not.toHaveBeenCalled();
  });

  it('refuses an answer that can’t be stored as the section asked for', async () => {
    for (const value of [
      sampleSection('story'),
      { key: 'cover', title: 'x', blocks: [{ type: 'paragraph', text: '<b>x</b>' }] },
    ]) {
      const ai = fakeBookAi({
        section: vi.fn(() => Promise.resolve({ ok: true as const, value, model: 'fake', promptVersion: 1 })),
      });
      const d = deps({ ai });
      expect(await generateSection(d, ADA_ID, ask())).toMatchObject({ ok: false, problem: 'ai_retry' });
      expect(d.books.failSection).toHaveBeenCalledWith(BOOK_ID, 'cover', 'invalid_section');
    }
  });

  it('refuses bad, missing and extra input before anything is read', async () => {
    for (const input of [
      undefined,
      'cover',
      [],
      {},
      { book: BOOK_ID },
      { book: 'not-a-uuid', section: 'cover' },
      { book: BOOK_ID, section: 'nonsense' },
      { book: BOOK_ID, section: 'cover', extra: 1 },
    ]) {
      const d = deps();
      expect(await generateSection(d, ADA_ID, input)).toEqual({ ok: false, problem: 'bad_input' });
      expect(d.store.profile).not.toHaveBeenCalled();
    }
  });

  it('refuses another person’s book, or a book that isn’t the person’s latest, as none', async () => {
    const d = deps();
    expect(await generateSection(d, ADA_ID, ask('cover', VERSIONS.other))).toMatchObject({
      ok: false,
      problem: 'no_book',
    });
    const none = deps({ books: fakeBookStore({ latestBook: vi.fn(() => Promise.resolve(null)) }) });
    expect(await generateSection(none, ADA_ID, ask())).toMatchObject({ ok: false, problem: 'no_book' });
    const unqueued = deps({ books: fakeBookStore({ jobs: vi.fn(() => Promise.resolve([])) }) });
    expect(await generateSection(unqueued, ADA_ID, ask())).toMatchObject({ ok: false, problem: 'no_book' });
    expect(d.ai.section).not.toHaveBeenCalled();
  });

  it('needs the step before: the analyses, the interview, the tests', async () => {
    expect(await generateSection(deps({ store: atStage('interviewed') }), ADA_ID, ask())).toMatchObject({
      problem: 'analyses_needed',
    });
    const noAnalyses = analysedStore({ analyses: vi.fn(() => Promise.resolve([analysisSummary('archetype')])) });
    expect(await generateSection(deps({ store: noAnalyses }), ADA_ID, ask())).toMatchObject({
      problem: 'analyses_needed',
    });
    const noInterview = analysedStore({ finishedInterviews: vi.fn(() => Promise.resolve([])) });
    expect(await generateSection(deps({ store: noInterview }), ADA_ID, ask())).toMatchObject({
      problem: 'interview_needed',
    });
    const noTests = analysedStore({ tests: vi.fn(() => Promise.resolve([])) });
    const d = deps({ store: noTests });
    expect(await generateSection(d, ADA_ID, ask())).toMatchObject({ problem: 'tests_needed' });
    expect(d.books.startSection).not.toHaveBeenCalled();
  });

  it('is rate-limited, one at a time per person, and turns a store’s failure into its problem', async () => {
    const d = deps({ allow: limited() });
    expect(await generateSection(d, ADA_ID, ask())).toMatchObject({ ok: false, problem: 'rate_limited' });
    expect(d.ai.section).not.toHaveBeenCalled();
    const once = vi.fn(() => Promise.resolve({ busy: true as const }));
    expect(await generateSection(deps({ once }), ADA_ID, ask())).toEqual({ ok: false, problem: 'busy' });
    const books = fakeBookStore({
      startSection: vi.fn(() => Promise.reject(new BrandError('busy', 'bad_transition'))),
    });
    expect(await generateSection(deps({ books }), ADA_ID, ask())).toMatchObject({ ok: false, problem: 'busy' });
  });

  it('reads a missing questionnaire as no answers', async () => {
    const store = analysedStore({ session: vi.fn(() => Promise.resolve(null)) });
    const d = deps({ store });
    expect(await generateSection(d, ADA_ID, ask())).toMatchObject({ ok: true });
    expect(d.ai.section.mock.calls[0]?.[1].answers).toEqual({ professional: {} });
  });

  it('leaves out an analysis that can no longer be read', async () => {
    const store = analysedStore({ analysis: vi.fn(() => Promise.resolve(null)) });
    const d = deps({ store });
    expect(await generateSection(d, ADA_ID, ask())).toMatchObject({ ok: true });
    expect(d.ai.section.mock.calls[0]?.[1].analyses).toEqual({});
  });
});

describe('finishBook (#543)', () => {
  it('puts the twenty sections together as the first version', async () => {
    const books = fakeBookStore({}, 20);
    expect(await finishBook(deps({ books }), ADA_ID, BOOK_ID)).toEqual({
      ok: true,
      value: { versionId: VERSIONS.generated },
    });
    expect(books.finishBook).toHaveBeenCalledWith(BOOK_ID);
  });

  it('returns the version a made book has, with no new one', async () => {
    const books = madeBookStore();
    expect(await finishBook(deps({ books }), ADA_ID, BOOK_ID)).toEqual({
      ok: true,
      value: { versionId: VERSIONS.generated },
    });
    expect(books.finishBook).not.toHaveBeenCalled();
  });

  it('refuses while sections are still to make, another person’s book, a bad id, and too many requests', async () => {
    expect(await finishBook(deps({ books: fakeBookStore({}, 19) }), ADA_ID, BOOK_ID)).toEqual({
      ok: false,
      problem: 'sections_pending',
    });
    expect(await finishBook(deps(), ADA_ID, VERSIONS.other)).toEqual({ ok: false, problem: 'no_book' });
    expect(await finishBook(deps(), ADA_ID, 'x')).toEqual({ ok: false, problem: 'bad_input' });
    expect(await finishBook(deps({ allow: limited() }), ADA_ID, BOOK_ID)).toMatchObject({ problem: 'rate_limited' });
    const once = vi.fn(() => Promise.resolve({ busy: true as const }));
    expect(await finishBook(deps({ once }), ADA_ID, BOOK_ID)).toEqual({ ok: false, problem: 'busy' });
  });
});

describe('saveBook (#543)', () => {
  const edit = (over: Record<string, unknown> = {}) => ({
    book: BOOK_ID,
    base: VERSIONS.generated,
    sections: { voice: sampleSection('voice', 'How I sound') },
    ...over,
  });

  it('keeps the changed sections as a new version of the whole book', async () => {
    const books = madeBookStore();
    expect(await saveBook(deps({ books }), ADA_ID, edit())).toEqual({
      ok: true,
      value: { versionId: VERSIONS.edited },
    });
    const saved = books.saveVersion.mock.calls[0]?.[1];
    expect(saved).toHaveLength(20);
    expect(saved?.find((section) => section.key === 'voice')?.title).toBe('How I sound');
    expect(saved?.find((section) => section.key === 'story')).toEqual(sampleSection('story'));
    expect(books.rename).not.toHaveBeenCalled();
  });

  it('renames the book with no new version when only the title changed, or a section is as it was', async () => {
    const books = madeBookStore();
    const result = await saveBook(deps({ books }), ADA_ID, {
      book: BOOK_ID,
      base: VERSIONS.generated,
      title: 'Ada’s brand',
    });
    expect(result).toEqual({ ok: true, value: { versionId: VERSIONS.generated } });
    expect(books.rename).toHaveBeenCalledWith(BOOK_ID, 'Ada’s brand');
    expect(books.saveVersion).not.toHaveBeenCalled();
    const same = madeBookStore();
    expect(
      await saveBook(deps({ books: same }), ADA_ID, edit({ sections: { voice: sampleSection('voice') } })),
    ).toEqual({
      ok: true,
      value: { versionId: VERSIONS.generated },
    });
    expect(same.saveVersion).not.toHaveBeenCalled();
    expect(same.rename).not.toHaveBeenCalled();
  });

  it('does both when the title and a section changed, leaving the same title alone', async () => {
    const books = madeBookStore();
    expect(await saveBook(deps({ books }), ADA_ID, edit({ title: 'Ada’s brand' }))).toMatchObject({ ok: true });
    expect(books.rename).toHaveBeenCalledTimes(1);
    expect(books.saveVersion).toHaveBeenCalledTimes(1);
    const same = madeBookStore();
    await saveBook(deps({ books: same }), ADA_ID, edit({ title: MADE_BOOK.title }));
    expect(same.rename).not.toHaveBeenCalled();
  });

  it('refuses an edit made over a version saved meanwhile in another tab', async () => {
    const books = madeBookStore({
      latestBook: vi.fn(() => Promise.resolve({ ...MADE_BOOK, currentVersionId: VERSIONS.edited })),
    });
    expect(await saveBook(deps({ books }), ADA_ID, edit())).toEqual({ ok: false, problem: 'book_stale' });
    expect(books.saveVersion).not.toHaveBeenCalled();
  });

  it('refuses bad input, content that breaks the rules, and a save too large, before anything is read', async () => {
    const books = madeBookStore();
    const html = { ...sampleSection('voice'), blocks: [{ type: 'paragraph', text: '<script>x</script>' }] };
    expect(await saveBook(deps({ books }), ADA_ID, 'x')).toEqual({ ok: false, problem: 'bad_input' });
    expect(await saveBook(deps({ books }), ADA_ID, edit({ sections: { voice: html } }))).toEqual({
      ok: false,
      problem: 'invalid_book',
    });
    const huge = { ...sampleSection('voice'), blocks: [{ type: 'paragraph', text: 'x'.repeat(900_000) }] };
    expect(await saveBook(deps({ books }), ADA_ID, edit({ sections: { voice: huge } }))).toEqual({
      ok: false,
      problem: 'book_too_large',
    });
    expect(books.latestBook).not.toHaveBeenCalled();
  });

  it('refuses another person’s book, a book not made yet, and a version that can’t be edited', async () => {
    expect(await saveBook(deps({ books: madeBookStore() }), ADA_ID, edit({ book: VERSIONS.other }))).toEqual({
      ok: false,
      problem: 'no_book',
    });
    expect(await saveBook(deps({ books: fakeBookStore() }), ADA_ID, edit())).toEqual({ ok: false, problem: 'no_book' });
    const gone = madeBookStore({ version: vi.fn(() => Promise.resolve(null)) });
    expect(await saveBook(deps({ books: gone }), ADA_ID, edit())).toEqual({ ok: false, problem: 'no_book' });
    const odd = madeBookStore({ version: vi.fn(() => Promise.resolve(version(VERSIONS.generated, { sections: [] }))) });
    expect(await saveBook(deps({ books: odd }), ADA_ID, edit())).toMatchObject({ ok: false, problem: 'invalid_book' });
  });

  it('is rate-limited and one at a time, and turns the database’s refusal into its problem', async () => {
    expect(await saveBook(deps({ allow: limited() }), ADA_ID, edit())).toMatchObject({ problem: 'rate_limited' });
    const once = vi.fn(() => Promise.resolve({ busy: true as const }));
    expect(await saveBook(deps({ once }), ADA_ID, edit())).toEqual({ ok: false, problem: 'busy' });
    const books = madeBookStore({ saveVersion: vi.fn(() => Promise.reject(new BrandError('invalid_book', 'x'))) });
    expect(await saveBook(deps({ books }), ADA_ID, edit())).toMatchObject({ ok: false, problem: 'invalid_book' });
  });
});

describe('restoreVersion (#543)', () => {
  it('restores an earlier version as a new one', async () => {
    const books = madeBookStore({
      latestBook: vi.fn(() => Promise.resolve({ ...MADE_BOOK, currentVersionId: VERSIONS.edited })),
    });
    expect(await restoreVersion(deps({ books }), ADA_ID, VERSIONS.generated)).toEqual({
      ok: true,
      value: { versionId: VERSIONS.edited },
    });
    expect(books.restoreVersion).toHaveBeenCalledWith(VERSIONS.generated);
  });

  it('makes no new version of the one shown now', async () => {
    const books = madeBookStore();
    expect(await restoreVersion(deps({ books }), ADA_ID, VERSIONS.generated)).toEqual({
      ok: true,
      value: { versionId: VERSIONS.generated },
    });
    expect(books.restoreVersion).not.toHaveBeenCalled();
  });

  it('refuses another person’s version, one that doesn’t exist, a bad id, with no book, and too many', async () => {
    const other = madeBookStore({
      version: vi.fn(() => Promise.resolve(version(VERSIONS.other, { bookId: VERSIONS.other }))),
    });
    expect(await restoreVersion(deps({ books: other }), ADA_ID, VERSIONS.other)).toEqual({
      ok: false,
      problem: 'no_book',
    });
    expect(other.restoreVersion).not.toHaveBeenCalled();
    expect(await restoreVersion(deps({ books: madeBookStore() }), ADA_ID, VERSIONS.other)).toEqual({
      ok: false,
      problem: 'no_book',
    });
    expect(await restoreVersion(deps(), ADA_ID, 'x')).toEqual({ ok: false, problem: 'no_book' });
    const none = fakeBookStore({ latestBook: vi.fn(() => Promise.resolve(null)) });
    expect(await restoreVersion(deps({ books: none }), ADA_ID, VERSIONS.generated)).toEqual({
      ok: false,
      problem: 'no_book',
    });
    expect(await restoreVersion(deps({ allow: limited() }), ADA_ID, VERSIONS.generated)).toMatchObject({
      problem: 'rate_limited',
    });
    const once = vi.fn(() => Promise.resolve({ busy: true as const }));
    expect(await restoreVersion(deps({ once }), ADA_ID, VERSIONS.generated)).toEqual({ ok: false, problem: 'busy' });
  });
});

describe('recordExport (#543)', () => {
  it('records the export of the version shown', async () => {
    const books = madeBookStore();
    expect(await recordExport(deps({ books }), ADA_ID, BOOK_ID)).toEqual({ ok: true, value: null });
    expect(books.recordExport).toHaveBeenCalledWith(BOOK_ID, VERSIONS.generated);
  });

  it('refuses a book not made yet, another person’s, a bad id, and too many', async () => {
    expect(await recordExport(deps(), ADA_ID, BOOK_ID)).toEqual({ ok: false, problem: 'no_book' });
    expect(await recordExport(deps({ books: madeBookStore() }), ADA_ID, VERSIONS.other)).toEqual({
      ok: false,
      problem: 'no_book',
    });
    expect(await recordExport(deps(), ADA_ID, 42)).toEqual({ ok: false, problem: 'bad_input' });
    expect(await recordExport(deps({ allow: limited() }), ADA_ID, BOOK_ID)).toMatchObject({ problem: 'rate_limited' });
  });
});

describe('the made book’s pages (#543)', () => {
  it('reads the book with the version shown, or none before it is made', async () => {
    expect(await loadShownBook(analysedStore(), madeBookStore())).toMatchObject({
      ok: true,
      value: { step: null, book: MADE_BOOK, current: { id: VERSIONS.generated } },
    });
    expect(await loadShownBook(analysedStore(), fakeBookStore())).toMatchObject({ ok: true, value: { current: null } });
    expect(await loadShownBook(atStage('tested'), madeBookStore())).toMatchObject({
      value: { step: '/interview', book: null, current: null },
    });
  });

  it('lists the versions newest first, none before the book is made', async () => {
    const result = await loadVersions(analysedStore(), madeBookStore());
    expect(result.ok && result.value.versions.map((v) => v.id)).toEqual([VERSIONS.edited, VERSIONS.generated]);
    expect(await loadVersions(analysedStore(), fakeBookStore())).toMatchObject({ value: { versions: [] } });
  });

  it('reads one of the person’s versions, and nothing of another’s', async () => {
    expect(await loadVersion(analysedStore(), madeBookStore(), VERSIONS.edited)).toMatchObject({
      ok: true,
      value: { version: { id: VERSIONS.edited } },
    });
    expect(await loadVersion(analysedStore(), madeBookStore(), VERSIONS.other)).toEqual({ ok: true, value: null });
    expect(await loadVersion(analysedStore(), madeBookStore(), 'not-an-id')).toEqual({ ok: true, value: null });
    const theirs = madeBookStore({
      version: vi.fn(() => Promise.resolve(version(VERSIONS.other, { bookId: VERSIONS.other }))),
    });
    expect(await loadVersion(analysedStore(), theirs, VERSIONS.other)).toEqual({ ok: true, value: null });
    const none = fakeBookStore({ latestBook: vi.fn(() => Promise.resolve(null)) });
    expect(await loadVersion(analysedStore(), none, VERSIONS.edited)).toMatchObject({
      value: { book: null, version: null },
    });
    expect(
      await loadVersion(
        fakeBrandStore({ profile: () => Promise.resolve(TESTED_PROFILE) }),
        madeBookStore(),
        VERSIONS.edited,
      ),
    ).toMatchObject({
      value: { step: '/interview' },
    });
  });
});

describe('the step before the book on the five tests (#680)', () => {
  const someFive = () => fiveResults('basic', TEST_KEYS.slice(0, 2));

  it('is the five tests’ overview until each has a finished level, then the interview', async () => {
    const books = fakeBookStore();
    expect(await loadBookPage(atStage('testing'), books, 60, someFive())).toMatchObject({
      ok: true,
      value: { step: '/tests/v2', book: null },
    });
    expect(await loadBookPage(atStage('started'), books, 60, fiveResults('basic'))).toMatchObject({
      value: { step: '/interview' },
    });
    expect(books.latestBook).not.toHaveBeenCalled();
  });

  it('counts the five tests finished in the book’s outline (#760)', async () => {
    const result = await loadBookPage(atStage('testing'), fakeBookStore(), 60, someFive());
    const tests = result.ok ? result.value.outline?.steps.find((step) => step.id === 'tests') : undefined;
    expect(tests).toMatchObject({ status: 'current', state: '2 of 5 tests finished' });
    expect(tests?.action?.href).toBe('/tests/v2');
  });

  it('shows the five tests’ step on the outline of a person who hasn’t agreed yet', async () => {
    const result = await loadBookPage(
      fakeBrandStore({ profile: () => Promise.resolve(null) }),
      fakeBookStore(),
      60,
      someFive(),
    );
    const tests = result.ok ? result.value.outline?.steps.find((step) => step.id === 'tests') : undefined;
    expect(tests).toMatchObject({ status: 'upcoming', state: 'Waiting' });
    expect(tests?.summary).toMatch(/^Five tests/);
  });

  it('is the four tests’ page while the five are off or a sample (no store given)', async () => {
    expect(await loadBookPage(atStage('testing'), fakeBookStore(), 60)).toMatchObject({
      value: { step: '/tests' },
    });
  });

  it('keeps the journey of a person who finished the four before, reading none of the five', async () => {
    const results = fiveResults('basic', []);
    expect(await loadBookPage(atStage('tested'), fakeBookStore(), 60, results)).toMatchObject({
      value: { step: '/interview' },
    });
    expect(await loadBookPage(analysedStore(), fakeBookStore(), 60, results)).toMatchObject({ value: { step: null } });
    expect(results.resultInput).not.toHaveBeenCalled();
  });

  it('asks for consent first, reading none of the five', async () => {
    const results = fiveResults('basic');
    const none = fakeBrandStore({ profile: () => Promise.resolve(null) });
    expect(await loadBookPage(none, fakeBookStore(), 60, results)).toMatchObject({ value: { step: '/start' } });
    expect(results.resultInput).not.toHaveBeenCalled();
  });

  it('is the same on the made book’s pages', async () => {
    expect(await loadShownBook(atStage('testing'), madeBookStore(), someFive())).toMatchObject({
      value: { step: '/tests/v2', book: null },
    });
    expect(await loadVersions(atStage('testing'), madeBookStore(), someFive())).toMatchObject({
      value: { step: '/tests/v2', versions: [] },
    });
    expect(await loadVersion(atStage('testing'), madeBookStore(), VERSIONS.edited, someFive())).toMatchObject({
      value: { step: '/tests/v2', version: null },
    });
  });

  it('refuses making the book before the five, as tests_needed, which the actions send to the five', async () => {
    const books = fakeBookStore();
    const before = { ...deps({ store: atStage('testing'), books }), results: someFive() };
    expect(await createBook(before, ADA_ID)).toMatchObject({ ok: false, problem: 'tests_needed' });
    expect(await generateSection(before, ADA_ID, { book: BOOK_ID, section: 'cover' })).toMatchObject({
      ok: false,
      problem: 'tests_needed',
    });
    const fiveDone = { ...deps({ store: atStage('started'), books }), results: fiveResults('basic') };
    expect(await createBook(fiveDone, ADA_ID)).toMatchObject({ ok: false, problem: 'interview_needed' });
    expect(books.createBook).not.toHaveBeenCalled();
  });
});
