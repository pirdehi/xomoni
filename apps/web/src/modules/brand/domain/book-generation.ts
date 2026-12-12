// Making the brand book (#543): one job per section (`brand_book_sections_jobs`), each section its own request to the
// brand AI, in the book's order, so no request runs long and a closed tab loses nothing. A job is queued, running,
// done (its section kept) or failed (with the gateway's failure kind as its error, never the model's words). The page
// drives the jobs one after another; this file decides which section comes next, whether one may start, how far the
// book is, and what the brand AI is told for one section. Pure.
import { type PromptInput, SECTIONS_KEPT_FROM_AI } from './ai-input';
import type { AnalysisKind } from './analyses';
import { type BookSection, parseSection } from './blocks';
import { BOOK_SECTION_KEYS, type BookSectionKey, isBookSectionKey } from './book';
import { FOUR_TESTS, type JourneyTests, testsPathOf, testsStepDone } from './journey';
import { BRAND_ROUTES } from './routes';
import { isBrandStage, stageRank } from './stages';
import { type BrandProfile, hasCurrentConsent } from './start';

/** A section job's states, as the table stores them. */
export const SECTION_JOB_STATUSES = ['queued', 'running', 'done', 'failed'] as const;

/** One section job's state. */
export type SectionJobStatus = (typeof SECTION_JOB_STATUSES)[number];

/**
 * What a failed job's `error` holds: the brand AI gateway's failure kind (#540), or `invalid_section` for an answer
 * the book couldn't store, or `failed` for anything else. A code, never the model's or the database's words, so the
 * page can say what happened in its own (`aiProblemOf`) and the super-admin sees why.
 */
export const SECTION_ERRORS = [
  'rate_limited',
  'timeout',
  'quota_exhausted',
  'budget_exhausted',
  'unavailable',
  'upstream',
  'invalid_output',
  'unsafe_output',
  'content_filtered',
  'unauthenticated',
  'bad_request',
  'too_large',
  'invalid_section',
  'failed',
] as const;

/** One of {@link SECTION_ERRORS}. */
export type SectionError = (typeof SECTION_ERRORS)[number];

/** Whether `value` is one of {@link SECTION_ERRORS}. */
export function isSectionError(value: unknown): value is SectionError {
  return typeof value === 'string' && (SECTION_ERRORS as readonly string[]).includes(value);
}

/** The error to keep for a failure of `kind`: the kind itself when it is one of {@link SECTION_ERRORS}, else `failed`. */
export function sectionErrorOf(kind: string): SectionError {
  return isSectionError(kind) ? kind : 'failed';
}

/** One section's job, as the page and the use cases read it (without the section's content). */
export interface SectionJob {
  readonly key: BookSectionKey;
  readonly status: SectionJobStatus;
  /** How many times it was started. */
  readonly attempts: number;
  /** Why it last failed, or null. */
  readonly error: SectionError | null;
  /** When it last changed. */
  readonly updatedAt: string;
}

/**
 * How long a running job may go without a change before it counts as abandoned (a tab closed mid-call on a server that
 * then stopped), and may be started again. Longer than the gateway's deadline for a section (120 seconds) with its
 * reads, so a section still being made is never made twice.
 */
export const RUNNING_STALE_MS = 180_000;

/** Whether a running job was abandoned: no change for {@link RUNNING_STALE_MS}. A time that can't be read counts. */
export function isStale(job: SectionJob, now: Date): boolean {
  if (job.status !== 'running') return false;
  const at = Date.parse(job.updatedAt);
  return Number.isNaN(at) || now.getTime() - at >= RUNNING_STALE_MS;
}

/**
 * Whether a job may be started now: `done` (kept, no call), `busy` (running, being made elsewhere), or `start` (queued,
 * failed, or abandoned while running).
 */
export function jobStart(job: SectionJob, now: Date): 'start' | 'done' | 'busy' {
  if (job.status === 'done') return 'done';
  if (job.status === 'running' && !isStale(job, now)) return 'busy';
  return 'start';
}

/** The jobs in the book's order, one per known section, the rest ignored. */
export function orderedJobs(jobs: readonly SectionJob[]): SectionJob[] {
  const byKey = new Map(jobs.map((job) => [job.key, job]));
  return BOOK_SECTION_KEYS.flatMap((key) => {
    const job = byKey.get(key);
    return job ? [job] : [];
  });
}

/** How far a book's making is. */
export interface GenerationProgress {
  /** Sections done. */
  readonly done: number;
  /** Sections in the book: twenty. */
  readonly total: number;
  /** The sections that failed last time they were tried, in order. */
  readonly failed: readonly BookSectionKey[];
  /** The first section not done yet, in order, or null when all are. */
  readonly next: BookSectionKey | null;
  /** Whether all twenty are done, so the book can be put together. */
  readonly complete: boolean;
}

/** How far the book is, from its jobs. A section with no job counts as not done. */
export function generationProgress(jobs: readonly SectionJob[]): GenerationProgress {
  const ordered = orderedJobs(jobs);
  const byKey = new Map(ordered.map((job) => [job.key, job]));
  const done = ordered.filter((job) => job.status === 'done').length;
  const next = BOOK_SECTION_KEYS.find((key) => byKey.get(key)?.status !== 'done') ?? null;
  return {
    done,
    total: BOOK_SECTION_KEYS.length,
    failed: ordered.filter((job) => job.status === 'failed').map((job) => job.key),
    next,
    complete: done === BOOK_SECTION_KEYS.length,
  };
}

/**
 * The section to make next: the first in the book's order that isn't done and isn't being made elsewhere (running and
 * not abandoned), or null when there is none to start now.
 */
export function nextSection(jobs: readonly SectionJob[], now: Date): BookSectionKey | null {
  return orderedJobs(jobs).find((job) => jobStart(job, now) === 'start')?.key ?? null;
}

/** A section done so far, with its content as stored (read leniently: a stored section that isn't valid is skipped). */
export interface WrittenSection {
  readonly key: string;
  readonly section: unknown;
}

/**
 * The sections written before `key`, in the book's order, for the brand AI to stay consistent with: each one that is
 * done and valid. Never the cover, which holds the name the person puts on their book (`SECTIONS_KEPT_FROM_AI`, which
 * the coach keeps from the AI too), and nothing after `key`.
 */
export function sectionsBefore(written: readonly WrittenSection[], key: BookSectionKey): BookSection[] {
  const place = BOOK_SECTION_KEYS.indexOf(key);
  const byKey = new Map(written.filter((entry) => isBookSectionKey(entry.key)).map((entry) => [entry.key, entry]));
  return BOOK_SECTION_KEYS.slice(0, place).flatMap((before) => {
    if (SECTIONS_KEPT_FROM_AI.includes(before)) return [];
    const entry = byKey.get(before);
    if (!entry) return [];
    const checked = parseSection(entry.section, before);
    return checked.ok ? [checked.value] : [];
  });
}

/**
 * What the brand AI is told for one section (#538's prompt input): what the interview and the analyses are told (the
 * goal, role and career stage, the latest scores, the questionnaire's answers and the interview), the latest of each
 * analysis, and the sections written so far. Never a name, an email, the book's title or the cover.
 */
export interface SectionInput extends PromptInput {
  /** The latest of each analysis, as stored, by kind. */
  readonly analyses: Readonly<Partial<Record<AnalysisKind, unknown>>>;
  /** The sections written before this one, in order, without the cover. */
  readonly book: readonly BookSection[];
}

/**
 * The most characters of JSON a section's input may have before the earliest sections written so far are shortened to
 * their key and title. Under the gateway's cap on the person's data (150,000), with room for the knowledge notes the
 * gateway adds, so a long book never makes its last sections fail as too large.
 */
export const SECTION_INPUT_CHARS = 120_000;

/** A section's input, its sections so far shortened from the earliest until it fits {@link SECTION_INPUT_CHARS}. */
export function fitSectionInput(input: SectionInput, limit: number = SECTION_INPUT_CHARS): SectionInput {
  const book = [...input.book];
  const size = () => JSON.stringify({ ...input, book }).length;
  for (let i = 0; i < book.length && size() > limit; i++) {
    const section = book[i];
    if (section) book[i] = { key: section.key, title: section.title, blocks: [] };
  }
  return { ...input, book };
}

/**
 * Where a person goes before their brand book, or null when they may make it: the start page before the current
 * consent, then the tests, the interview and the analyses, by the stage they reached. The book needs `analysed`. On
 * the five tests (`tests`, #680), the tests are their overview, and done once each has a finished level, by the
 * journey's own rule (`testsStepDone`).
 */
export function stepBeforeBook(profile: BrandProfile | null, tests: JourneyTests = FOUR_TESTS): string | null {
  if (profile === null || !hasCurrentConsent(profile)) return BRAND_ROUTES.start;
  const rank = isBrandStage(profile.stage) ? stageRank(profile.stage) : -1;
  if (!testsStepDone(profile.stage, tests)) return testsPathOf(tests);
  if (rank < stageRank('interviewed')) return BRAND_ROUTES.interview;
  if (rank < stageRank('analysed')) return BRAND_ROUTES.analyses;
  return null;
}

/** The brand AI requests the book needs: one per section not done yet, before any retry. */
export function callsNeeded(jobs: readonly SectionJob[]): number {
  const progress = generationProgress(jobs);
  return progress.total - progress.done;
}
