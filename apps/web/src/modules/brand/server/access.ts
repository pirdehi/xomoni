import 'server-only';
import { notFound } from 'next/navigation';
import { currentViewer, requireViewer } from '@/modules/auth/server/session';
import { createServerSupabase } from '@/shared/supabase/server';
import type { BrandStore } from '../application/ports';
import { createSupabaseBrandStore } from '../infrastructure/supabase-brand-store';
import { brandBookActive } from './flag';

/** The signed-in person, as the brand book needs them. */
export interface BrandViewer {
  /** Their user id. */
  readonly id: string;
}

/** What the brand book's pages, actions and routes need from the request; tests replace them. */
export interface BrandDeps {
  /** Whether the brand book is on for this request (`flag.ts`). */
  readonly active: () => Promise<boolean>;
  /**
   * The signed-in person, or a redirect: to sign in and back to `returnTo` when signed out, to the code page first when
   * the session owes a code from the account's authenticator app (auth's `requireViewer`).
   */
  readonly requireViewer: (returnTo: string) => Promise<BrandViewer>;
  /** The signed-in person, or null (signed out, or still owing a code); for a route handler, which answers 401. */
  readonly currentViewer: () => Promise<BrandViewer | null>;
  /** The brand store, as the signed-in person. */
  readonly store: () => Promise<BrandStore>;
}

/** The request's own: the switch, auth's session checks, and the store on the person's Supabase session. */
export const brandDeps: BrandDeps = {
  active: brandBookActive,
  requireViewer,
  currentViewer,
  /** The store on the request's Supabase session. */
  store: async () => createSupabaseBrandStore(await createServerSupabase()),
};

/** A signed-in person and the store, as them, for one request. */
export interface BrandSession {
  readonly viewer: BrandViewer;
  readonly store: BrandStore;
}

/**
 * The brand book's one access check, for every brand page and Server Action (#541): the site's 404 while the brand
 * book is off; then a signed-out visitor goes to sign in and back to `returnTo`, and a session that owes a code from
 * the account's authenticator app to the code page first. The database checks the person again in every call.
 */
export async function requireBrandSession(returnTo: string, deps: BrandDeps = brandDeps): Promise<BrandSession> {
  if (!(await deps.active())) notFound();
  const viewer = await deps.requireViewer(returnTo);
  return { viewer: { id: viewer.id }, store: await deps.store() };
}
