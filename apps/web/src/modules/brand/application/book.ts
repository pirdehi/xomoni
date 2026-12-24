// The brand book's use cases (#543): its page, making it section by section, putting it together, editing it as a new
// version, its versions and restoring one, and recording that it was printed or saved as a PDF. Each section is its
// own call to the brand AI, in the book's order, kept as it is made, so a closed tab, a reload or a second tab never
// loses a section or makes one twice: a done section is returned with no call, and one being made elsewhere is
// `busy`. A failure keeps the gateway's failure kind on its job, never the model's words. The person's book title and
// the cover, where they put their name, are never sent to the brand AI.
import {
  type Journey,
  type JourneyTestsProgress,
  journeyTestsOf,
  journeyTestsProgress,
  professionalAnswers,
  readJourney,
  testsDone,
} from './journey';
import type { BookAi, BookStore } from './book-ports';
import type { BrandStore, OneAtATime, RateLimiter } from './ports';
import type { TestsV2Store } from './tests-v2';
import { type BrandResult, guard, ok, refused } from './use-cases';
import { promptInput } from '../domain/ai-input';
import { testsV2Input } from '../domain/results-ai-v2';
import { ANALYSIS_KINDS, type AnalysisKind, analysisCards } from '../domain/analyses';
import { isSessionId } from '../domain/answer-write';
import { type BookSection, parseBook, parseSection } from '../domain/blocks';
import { type BookSectionKey, isBookSectionKey } from '../domain/book';
import { type BookOutline, bookOutline } from '../domain/book-outline';
import { applyChanges, checkBookSave, sameSection } from '../domain/book-editor';
import {
  type SectionInput,
  type SectionJob,
  fitSectionInput,
  generationProgress,
  jobStart,
  sectionErrorOf,
  sectionsBefore,
  stepBeforeBook,
} from '../domain/book-generation';
import { type BookRecord, type BookVersion, type BookVersionSummary, newestFirst } from '../domain/book-versions';
import { latestFinished } from '../domain/interview';
import { BUILT_PAGES, FOUR_TESTS, journey as journeyOf } from '../domain/journey';
import { type BrandProblem, aiProblemOf } from '../domain/problems';
import { BRAND_ROUTES } from '../domain/routes';
import { type BrandProfile, hasCurrentConsent } from '../domain/start';

/** What making the book needs: the person's brand data, their books and the brand AI, their limit, one at a time. */
export interface BookDeps {
  readonly store: BrandStore;
  readonly books: BookStore;
  readonly ai: BookAi;
  /** The person's limit on these requests. */
  readonly allow: RateLimiter;
  readonly once: OneAtATime;
  /** Now, for whether a running section was abandoned and for a section's time on the page. */
  readonly now: () => Date;
  /** The five tests' finished takes (#621), whose readings each section reads beside the four tests' scores. */
  readonly results?: Pick<TestsV2Store, 'resultInput'>;
}

/** What editing, restoring and exporting need: no brand AI. */
export type BookWriteDeps = Omit<BookDeps, 'ai'>;

/** The person's book as their pages start from it: their profile, where they go first, and their latest book. */
export interface BookContext {
  readonly profile: BrandProfile | null;
  /** The page to go to before the book (`stepBeforeBook`), or null when they may have it. */
  readonly step: string | null;
  readonly book: BookRecord | null;
  /** Which tests step 2 is, and how many of the five are finished where that was read (#760). */
  readonly tests: JourneyTestsProgress;
}

/** What `/book` shows: making the book (its jobs), reading it (its current version), or the way to start it. */
export interface BookPage extends BookContext {
  /** The book's section jobs while it is being made; empty once it has a version or before it begins. */
  readonly jobs: readonly SectionJob[];
  /** The version shown, once the book is made. */
  readonly current: BookVersion | null;
  /** The brand AI calls the person has left today, or null when they couldn't be read. */
  readonly callsLeft: number | null;
  /**
   * Your brand book as an empty book (#760), while a step comes before it (`step` isn't null): the steps that fill it
   * and its sections, each ready or waiting. Null once the book may be made.
   */
  readonly outline: BookOutline | null;
}

/** The problem of a step the person must take first. */
function stepProblem(step: string): BrandProblem {
  if (step === BRAND_ROUTES.start) return 'consent_required';
  if (step === BRAND_ROUTES.tests || step === BRAND_ROUTES.testsV2) return 'tests_needed';
  if (step === BRAND_ROUTES.interview) return 'interview_needed';
  return 'analyses_needed';
}

/**
 * The person's profile, where they go first, and their latest book (read only when they may have one). With `results`
 * (the five tests' store, given only while `BRAND_TESTS_V2` is on), the tests before the book are the five (#680).
 */
async function readContext(
  store: BrandStore,
  books: BookStore,
  results?: Pick<TestsV2Store, 'resultInput'>,
): Promise<BookContext> {
  const profile = await store.profile();
  const tests: JourneyTestsProgress = hasCurrentConsent(profile)
    ? await journeyTestsProgress(profile, results)
    : { tests: results ? { five: true, fiveDone: false } : FOUR_TESTS, finished: null };
  const step = stepBeforeBook(profile, tests.tests);
  return { profile, step, book: step === null ? await books.latestBook() : null, tests };
}

/** The calls left today of `dailyCalls`, or null when the count can't be read: the page then says nothing of them. */
async function callsLeftOf(books: BookStore, dailyCalls: number): Promise<number | null> {
  try {
    return Math.max(0, dailyCalls - (await books.aiCallsToday()));
  } catch {
    return null;
  }
}

/** `/book`: where the person goes first, or their book with its jobs or its current version. */
export async function loadBookPage(
  store: BrandStore,
  books: BookStore,
  dailyCalls: number,
  results?: Pick<TestsV2Store, 'resultInput'>,
): Promise<BrandResult<BookPage>> {
  return guard(async () => {
    const context = await readContext(store, books, results);
    const empty = { ...context, jobs: [], current: null, callsLeft: null, outline: null };
    if (context.step !== null) {
      const of = journeyOf(context.profile, BUILT_PAGES, context.tests.tests);
      return ok<BookPage>({ ...empty, outline: bookOutline(of, context.tests.finished) });
    }
    const { book } = context;
    if (book?.currentVersionId) {
      const current = await books.version(book.currentVersionId);
      return ok<BookPage>({ ...empty, current });
    }
    const [jobs, callsLeft] = await Promise.all([
      book ? books.jobs(book.id) : Promise.resolve([]),
      callsLeftOf(books, dailyCalls),
    ]);
    return ok<BookPage>({ ...empty, jobs, callsLeft });
  });
}

/** The book and its jobs, as making it goes on. */
export interface BookStatus {
  readonly book: BookRecord;
  readonly jobs: readonly SectionJob[];
}

/**
 * *Create my brand book*: starts the person's book and queues its twenty sections, once they have their analyses.
 * A book they already have is returned as it is (its sections queued again only if none were), so a double click or a
 * second tab never starts two.
 */
export async function createBook(deps: BookDeps, userId: string): Promise<BrandResult<BookStatus>> {
  const allowed = deps.allow(userId);
  if (!allowed.ok) return refused('rate_limited', { retryAfterMs: allowed.retryAfterMs });
  return guard(async () => {
    const run = await deps.once(`${userId}:book`, async (): Promise<BrandResult<BookStatus>> => {
      const { step, book: existing } = await readContext(deps.store, deps.books, deps.results);
      if (step !== null) return refused(stepProblem(step));
      const book = existing ?? (await deps.books.createBook());
      if (book.currentVersionId) return ok({ book, jobs: [] });
      let jobs = existing ? await deps.books.jobs(book.id) : [];
      if (jobs.length === 0) {
        await deps.books.queueBook(book.id);
        jobs = await deps.books.jobs(book.id);
      }
      return ok({ book, jobs });
    });
    return run.busy ? refused('busy') : run.value;
  });
}

/** What the page sends to make one section: the book and the section's key. */
function readSectionRequest(input: unknown): { book: string; section: BookSectionKey } | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null;
  const { book, section, ...rest } = input as Record<string, unknown>;
  if (Object.keys(rest).length > 0 || !isSessionId(book) || !isBookSectionKey(section)) return null;
  return { book, section };
}

/**
 * What the brand AI is told for `key`: the person's data as the analyses had it, the latest of each analysis, and the
 * sections written before this one (never the cover, never the title); or the step that's missing.
 */
async function sectionInputFor(
  deps: BookDeps,
  journey: Journey,
  bookId: string,
  key: BookSectionKey,
): Promise<{ input: SectionInput } | { problem: BrandProblem }> {
  const { profile, takes } = journey;
  if (profile === null || !testsDone(journey)) return { problem: 'tests_needed' };
  const interview = latestFinished(journey.interviews, journey.finished);
  if (!interview) return { problem: 'interview_needed' };
  const cards = analysisCards(await deps.store.analyses(), null);
  const latest = cards.map((card) => card.latest);
  if (latest.some((summary) => summary === null)) return { problem: 'analyses_needed' };
  const [records, professional, written] = await Promise.all([
    Promise.all(latest.map((summary) => deps.store.analysis(summary?.id ?? ''))),
    professionalAnswers(deps.store, takes),
    deps.books.writtenSections(bookId),
  ]);
  const analyses: Partial<Record<AnalysisKind, unknown>> = {};
  ANALYSIS_KINDS.forEach((kind, i) => {
    const record = records[i];
    if (record) analyses[kind] = record.content;
  });
  const testsV2 = testsV2Input(journey.testsV2);
  const base = promptInput({
    profile,
    takes,
    professional,
    interview,
    ...(testsV2 ? { testsV2 } : {}),
  });
  return { input: fitSectionInput({ ...base, analyses, book: sectionsBefore(written, key) }) };
}

/** A section made just now: done, one more attempt. */
const doneJob = (job: SectionJob, now: Date): SectionJob => ({
  key: job.key,
  status: 'done',
  attempts: job.attempts + 1,
  error: null,
  updatedAt: now.toISOString(),
});

/**
 * Makes one section of the person's book (`{ book, section }`, untrusted) with the brand AI, and keeps it. A section
 * already done comes back with no call; one being made elsewhere is `busy`; a failed or abandoned one is tried again.
 * A failure is kept on the section's job as the gateway's kind, and the person reads it as a calm problem. Returns the
 * section's job as it is now.
 */
export async function generateSection(
  deps: BookDeps,
  userId: string,
  input: unknown,
): Promise<BrandResult<SectionJob>> {
  const allowed = deps.allow(userId);
  if (!allowed.ok) return refused('rate_limited', { retryAfterMs: allowed.retryAfterMs });
  const request = readSectionRequest(input);
  if (!request) return refused('bad_input');
  return guard(async () => {
    const run = await deps.once(`${userId}:book`, () => makeSection(deps, request.book, request.section));
    return run.busy ? refused('busy') : run.value;
  });
}

/** {@link generateSection}'s work, one at a time per person. */
async function makeSection(deps: BookDeps, bookId: string, key: BookSectionKey): Promise<BrandResult<SectionJob>> {
  const journey = await readJourney(deps.store, deps.results);
  const step = stepBeforeBook(journey.profile, journeyTestsOf(journey, deps.results !== undefined));
  if (step !== null) return refused(stepProblem(step));
  const book = await deps.books.latestBook();
  if (book?.id !== bookId) return refused('no_book');
  const job = (await deps.books.jobs(book.id)).find((found) => found.key === key);
  if (!job) return refused('no_book', { detail: `section ${key} isn't queued` });
  const now = deps.now();
  const start = jobStart(job, now);
  if (start === 'done') return ok(job);
  if (start === 'busy') return refused('busy');

  const made = await sectionInputFor(deps, journey, book.id, key);
  if ('problem' in made) return refused(made.problem);
  await deps.books.startSection(book.id, key);
  const outcome = await deps.ai.section(key, made.input);
  if (!outcome.ok) {
    await deps.books.failSection(book.id, key, sectionErrorOf(outcome.failure));
    return refused(aiProblemOf(outcome.failure), { detail: `section ${key}: ${outcome.failure}` });
  }
  const checked = parseSection(outcome.value, key);
  if (!checked.ok) {
    await deps.books.failSection(book.id, key, 'invalid_section');
    return refused('ai_retry', { detail: `section ${key}: content that cannot be stored` });
  }
  await deps.books.finishSection(book.id, key, checked.value);
  return ok(doneJob(job, deps.now()));
}

/**
 * Puts the person's twenty sections together as their book's first version (`generated`), which moves them to
 * `book_ready`. A book that already has a version comes back with it, with no new one; one with sections still to
 * make is `sections_pending`.
 */
export async function finishBook(
  deps: BookWriteDeps,
  userId: string,
  bookId: unknown,
): Promise<BrandResult<{ versionId: string }>> {
  const allowed = deps.allow(userId);
  if (!allowed.ok) return refused('rate_limited', { retryAfterMs: allowed.retryAfterMs });
  if (!isSessionId(bookId)) return refused('bad_input');
  return guard(async () => {
    const run = await deps.once(`${userId}:book`, async (): Promise<BrandResult<{ versionId: string }>> => {
      const book = await deps.books.latestBook();
      if (book?.id !== bookId) return refused('no_book');
      if (book.currentVersionId) return ok({ versionId: book.currentVersionId });
      if (!generationProgress(await deps.books.jobs(book.id)).complete) return refused('sections_pending');
      return ok({ versionId: await deps.books.finishBook(book.id) });
    });
    return run.busy ? refused('busy') : run.value;
  });
}

/** The book being edited, read, printed or listed: the person's latest, once it has a version. */
async function shownBook(books: BookStore, bookId: string): Promise<BookRecord | null> {
  const book = await books.latestBook();
  return book?.id === bookId && book.currentVersionId ? book : null;
}

/**
 * Saves the person's edit (untrusted, `domain/book-editor.ts`'s `BookSave`): the title, and the sections that changed
 * as a new version (`edited`), which moves them to `book_edited`. The edit must start from the version shown now; one
 * made over a newer version from another tab is `book_stale`. Sections that are the same as before make no version.
 * Returns the version shown after it.
 */
export async function saveBook(
  deps: BookWriteDeps,
  userId: string,
  input: unknown,
): Promise<BrandResult<{ versionId: string }>> {
  const allowed = deps.allow(userId);
  if (!allowed.ok) return refused('rate_limited', { retryAfterMs: allowed.retryAfterMs });
  const check = checkBookSave(input);
  if (!check.ok) return refused(check.problem);
  const { save } = check;
  return guard(async () => {
    const run = await deps.once(`${userId}:book`, async (): Promise<BrandResult<{ versionId: string }>> => {
      const book = await shownBook(deps.books, save.book);
      if (!book) return refused('no_book');
      if (book.currentVersionId !== save.base) return refused('book_stale');
      const version = await deps.books.version(save.base);
      if (!version) return refused('no_book');
      const base = parseBook(version.sections);
      if (!base.ok) return refused('invalid_book', { detail: 'the version shown is not in the blocks’ shape' });
      const changed = Object.values(save.sections).filter((section): section is BookSection => {
        const was = base.value.find((found) => found.key === section.key);
        return !was || !sameSection(was, section);
      });
      if (save.title !== undefined && save.title !== book.title) await deps.books.rename(book.id, save.title);
      if (changed.length === 0) return ok({ versionId: save.base });
      const whole = parseBook(applyChanges(base.value, save.sections));
      if (!whole.ok) return refused('invalid_book');
      return ok({ versionId: await deps.books.saveVersion(book.id, whole.value) });
    });
    return run.busy ? refused('busy') : run.value;
  });
}

/**
 * Restores one of the person's earlier versions (`versionId`, untrusted) as a new version (`restored`), so nothing is
 * lost. The version already shown comes back with no new one; another person's, or one that doesn't exist, is
 * `no_book`. Returns the version shown after it.
 */
export async function restoreVersion(
  deps: BookWriteDeps,
  userId: string,
  versionId: unknown,
): Promise<BrandResult<{ versionId: string }>> {
  const allowed = deps.allow(userId);
  if (!allowed.ok) return refused('rate_limited', { retryAfterMs: allowed.retryAfterMs });
  if (!isSessionId(versionId)) return refused('no_book');
  return guard(async () => {
    const run = await deps.once(`${userId}:book`, async (): Promise<BrandResult<{ versionId: string }>> => {
      const book = await deps.books.latestBook();
      const version = book ? await deps.books.version(versionId) : null;
      if (!book || version?.bookId !== book.id) return refused('no_book');
      if (book.currentVersionId === versionId) return ok({ versionId });
      return ok({ versionId: await deps.books.restoreVersion(versionId) });
    });
    return run.busy ? refused('busy') : run.value;
  });
}

/**
 * Records that the person printed or saved their book as a PDF (`book_exported`, which moves them to `book_edited`),
 * with the version they printed. Only for their own book, once it has a version.
 */
export async function recordExport(deps: BookWriteDeps, userId: string, bookId: unknown): Promise<BrandResult> {
  const allowed = deps.allow(userId);
  if (!allowed.ok) return refused('rate_limited', { retryAfterMs: allowed.retryAfterMs });
  if (!isSessionId(bookId)) return refused('bad_input');
  return guard(async () => {
    const book = await shownBook(deps.books, bookId);
    if (!book?.currentVersionId) return refused('no_book');
    await deps.books.recordExport(book.id, book.currentVersionId);
    return ok(null);
  });
}

/** A made book's pages: the book with its current version, or where the person goes first. */
export interface ShownBook extends BookContext {
  /** The version shown now, or null when there is no book with a version yet. */
  readonly current: BookVersion | null;
}

/** The book's editor and its print view: the book and the version shown now. */
export async function loadShownBook(
  store: BrandStore,
  books: BookStore,
  results?: Pick<TestsV2Store, 'resultInput'>,
): Promise<BrandResult<ShownBook>> {
  return guard(async () => {
    const context = await readContext(store, books, results);
    const id = context.book?.currentVersionId;
    return ok<ShownBook>({ ...context, current: id ? await books.version(id) : null });
  });
}

/** The versions page: every version of the book, newest first. */
export interface VersionsPage extends BookContext {
  readonly versions: readonly BookVersionSummary[];
}

/** The versions page's data. */
export async function loadVersions(
  store: BrandStore,
  books: BookStore,
  results?: Pick<TestsV2Store, 'resultInput'>,
): Promise<BrandResult<VersionsPage>> {
  return guard(async () => {
    const context = await readContext(store, books, results);
    const versions = context.book?.currentVersionId ? newestFirst(await books.versions(context.book.id)) : [];
    return ok<VersionsPage>({ ...context, versions });
  });
}

/** A version's page: the person's context and one version of their book, or none when they have no book yet. */
export interface VersionPage extends BookContext {
  readonly version: BookVersion | null;
}

/** One version of the person's book (`versionId`, untrusted), or null when it isn't one of theirs. */
export async function loadVersion(
  store: BrandStore,
  books: BookStore,
  versionId: string,
  results?: Pick<TestsV2Store, 'resultInput'>,
): Promise<BrandResult<VersionPage | null>> {
  return guard(async (): Promise<BrandResult<VersionPage | null>> => {
    const context = await readContext(store, books, results);
    if (context.step !== null || !context.book) return ok({ ...context, version: null });
    if (!isSessionId(versionId)) return ok(null);
    const version = await books.version(versionId);
    return ok(version?.bookId === context.book.id ? { ...context, version } : null);
  });
}
