import 'server-only';
// The brand book's Server Actions' work (#543): making the book, each section, putting it together, saving an edit,
// restoring a version and recording an export. `actions.ts` exposes each as a Server Action (the one file a page may
// call the server through). Each checks the brand book's switch and the session again (a visitor signs in and comes
// back; an account with an authenticator app acts only from a session that gave a code), takes only ids and the
// edit's content from the page, checks them with the domain's schemas and limits, takes the person's rate limit, and
// runs one at a time per person. The brand AI is called only from here, through the gateway, which checks the session,
// the daily budget and the output again. A failure comes back as a calm message, never the model's words.
import { redirect } from 'next/navigation';
import {
  type BookStatus,
  createBook,
  finishBook,
  generateSection,
  recordExport,
  restoreVersion,
  saveBook,
} from '../application/book';
import type { SectionJob } from '../domain/book-generation';
import { BRAND_PROBLEM_MESSAGES, type BrandProblem, isAiProblem } from '../domain/problems';
import { BRAND_ROUTES } from '../domain/routes';
import { requireBookSession } from './book-access';
import { bookAi } from './book-ai';
import { bookAiLimiter, bookWriteLimiter } from './book-limits';
import { brandOnce } from './limits';
import { testsHomePath, testsV2Results } from './tests-v2';

/** What a brand book action gets back when it didn't go on: the problem, and a message safe to show. */
export interface BookActionState {
  readonly error?: string;
  /** Why, for the page to offer the right next step: *Try again* for the brand AI's, *Reload* for `book_stale`. */
  readonly problem?: BrandProblem;
}

/**
 * The refusal of an action, after the redirects a step the person must take first calls for: the start page, the
 * tests, the interview, the analyses. An unexpected failure or the brand AI's is logged with its kind, never with any
 * text the person or the model wrote.
 */
function refusal(problem: BrandProblem, action: string, detail?: string): BookActionState {
  if (problem === 'consent_required') redirect(BRAND_ROUTES.start);
  if (problem === 'tests_needed') redirect(testsHomePath());
  if (problem === 'interview_needed') redirect(BRAND_ROUTES.interview);
  if (problem === 'analyses_needed') redirect(BRAND_ROUTES.analyses);
  if (problem === 'failed' || isAiProblem(problem)) console.error(`brand: ${action} failed`, detail);
  return { error: BRAND_PROBLEM_MESSAGES[problem], problem };
}

/**
 * The signed-in person and what their book's use cases need: their data, their books and the brand AI as them, the
 * limit on writes (`writes`) or on making the book, and one piece of book work at a time. Signed out, they sign in and
 * come back to their brand book.
 */
async function session(writes: boolean) {
  const { viewer, books, store } = await requireBookSession(BRAND_ROUTES.book);
  const allow = writes ? bookWriteLimiter : bookAiLimiter;
  return {
    userId: viewer.id,
    deps: { store, books, ai: bookAi, allow, once: brandOnce, now: () => new Date(), results: await testsV2Results() },
  };
}

/** *Create my brand book*: the person's book with its twenty sections queued, or the one they have. */
export async function createBrandBookWork(): Promise<BookActionState & { status?: BookStatus }> {
  const { userId, deps } = await session(false);
  const result = await createBook(deps, userId);
  if (!result.ok) return refusal(result.problem, 'create book', result.detail);
  return { status: result.value };
}

/** Makes one section, `{ book, section }`, or returns it done with no call; its job as it is now. */
export async function generateBookSectionWork(input: unknown): Promise<BookActionState & { job?: SectionJob }> {
  const { userId, deps } = await session(false);
  const result = await generateSection(deps, userId, input);
  if (!result.ok) return refusal(result.problem, 'make book section', result.detail);
  return { job: result.value };
}

/** Puts the twenty sections together as the book's first version; the version's id. */
export async function finishBrandBookWork(bookId: unknown): Promise<BookActionState & { versionId?: string }> {
  const { userId, deps } = await session(false);
  const result = await finishBook(deps, userId, bookId);
  if (!result.ok) return refusal(result.problem, 'finish book', result.detail);
  return { versionId: result.value.versionId };
}

/** Saves the person's edit as a new version (and their title); the version shown after it. */
export async function saveBrandBookWork(input: unknown): Promise<BookActionState & { versionId?: string }> {
  const { userId, deps } = await session(true);
  const result = await saveBook(deps, userId, input);
  if (!result.ok) return refusal(result.problem, 'save book', result.detail);
  return { versionId: result.value.versionId };
}

/** Restores an earlier version as a new one; the version shown after it. */
export async function restoreBookVersionWork(versionId: unknown): Promise<BookActionState & { versionId?: string }> {
  const { userId, deps } = await session(true);
  const result = await restoreVersion(deps, userId, versionId);
  if (!result.ok) return refusal(result.problem, 'restore book version', result.detail);
  return { versionId: result.value.versionId };
}

/** Records that the person printed or saved their book as a PDF. */
export async function recordBookExportWork(bookId: unknown): Promise<BookActionState & { recorded?: true }> {
  const { userId, deps } = await session(true);
  const result = await recordExport(deps, userId, bookId);
  if (!result.ok) return refusal(result.problem, 'record book export', result.detail);
  return { recorded: true };
}
