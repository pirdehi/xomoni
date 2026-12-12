import 'server-only';
// The brand book's access (#543): the brand module's one check (`access.ts`: the switch, then the session), and the
// person's books as them, with the brand AI's daily budget for the page to say how many calls are left, and the five
// tests' results while they are on, for the step before the book (#680).
import { currentBrandAiSettings } from '@/modules/brand-ai/server/config';
import { createServerSupabase } from '@/shared/supabase/server';
import type { BookStore } from '../application/book-ports';
import type { TestsV2Store } from '../application/tests-v2';
import { createSupabaseBookStore } from '../infrastructure/supabase-book-store';
import { type BrandDeps, type BrandSession, brandDeps, requireBrandSession } from './access';
import { testsV2Results } from './tests-v2';

/** What the brand book's pages and actions need from the request, beyond the brand module's; tests replace them. */
export interface BookRequestDeps extends BrandDeps {
  /** The person's books, as the signed-in person. */
  readonly books: () => Promise<BookStore>;
  /** Each person's brand AI calls a day (`BRAND_AI_DAILY_CALLS`, 60 unless set). */
  readonly dailyCalls: () => number;
  /**
   * The five tests' results as the person, only while `BRAND_TESTS_V2` is on (`testsV2Results`), so the step before the
   * book is the five tests (#680); none, as without it, while they are off or shown only as a sample.
   */
  readonly results?: () => Promise<Pick<TestsV2Store, 'resultInput'> | undefined>;
}

/**
 * The request's own: the brand module's (`brandDeps`, read when called, so a test that replaces that module still
 * loads this one), the books on the person's Supabase session, and the gateway's budget.
 */
export const bookRequestDeps: BookRequestDeps = {
  /** The brand book's switch for this request. */
  active: () => brandDeps.active(),
  /** The signed-in person, or a redirect to sign in and back. */
  requireViewer: (returnTo) => brandDeps.requireViewer(returnTo),
  /** The signed-in person, or null. */
  currentViewer: () => brandDeps.currentViewer(),
  /** The brand store as the person. */
  store: () => brandDeps.store(),
  /** The book store on the request's Supabase session. */
  books: async () => createSupabaseBookStore(await createServerSupabase()),
  /** The gateway's own setting, so the page counts the same budget the gateway keeps. */
  dailyCalls: () => currentBrandAiSettings().dailyCalls,
  /** The five tests' store while they are on. */
  results: () => testsV2Results(),
};

/** A signed-in person with their brand data and their books, as them, for one request. */
export interface BookSession extends BrandSession {
  readonly books: BookStore;
}

/**
 * The brand book's check for each of its pages and Server Actions: the site's 404 while the brand book is off, then
 * the session (a visitor signs in and comes back to `returnTo`), then the person's data and books as them. The
 * database checks the person again in every call.
 */
export async function requireBookSession(
  returnTo: string,
  deps: BookRequestDeps = bookRequestDeps,
): Promise<BookSession> {
  const session = await requireBrandSession(returnTo, deps);
  return { ...session, books: await deps.books() };
}
