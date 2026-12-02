import 'server-only';
// The brand book's access (#543): the brand module's one check (`access.ts`: the switch, then the session), and the
// person's books as them, with the brand AI's daily budget for the page to say how many calls are left.
import { currentBrandAiSettings } from '@/modules/brand-ai/server/config';
import { createServerSupabase } from '@/shared/supabase/server';
import type { BookStore } from '../application/book-ports';
import { createSupabaseBookStore } from '../infrastructure/supabase-book-store';
import { type BrandDeps, type BrandSession, brandDeps, requireBrandSession } from './access';

/** What the brand book's pages and actions need from the request, beyond the brand module's; tests replace them. */
export interface BookRequestDeps extends BrandDeps {
  /** The person's books, as the signed-in person. */
  readonly books: () => Promise<BookStore>;
  /** Each person's brand AI calls a day (`BRAND_AI_DAILY_CALLS`, 60 unless set). */
  readonly dailyCalls: () => number;
}

/** The request's own: the brand module's, the books on the person's Supabase session, and the gateway's budget. */
export const bookRequestDeps: BookRequestDeps = {
  ...brandDeps,
  books: async () => createSupabaseBookStore(await createServerSupabase()),
  dailyCalls: () => currentBrandAiSettings().dailyCalls,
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
