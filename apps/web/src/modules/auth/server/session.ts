import 'server-only';
import { redirect } from 'next/navigation';
import { createServerSupabase } from '@/shared/supabase/server';
import { getAccount, getAccountDates, getSessionState } from '../application/use-cases';
import { ROUTES, safeNextPath, signInPathFor, twoFactorPath } from '../domain/routes';
import type { AccountDates, AccountDetails, Viewer } from '../domain/viewer';
import { isSuperadmin } from '../infrastructure/supabase-superadmin';
import { authDeps } from './deps';

export type { AccountDates, AccountDetails, Viewer } from '../domain/viewer';
export { LANDING_FROM_SIGN_IN } from '../domain/routes';

// The super-admin console's pages have their own sign-in page (#516); every other page uses the site's.
const signInFor = (returnTo?: string) =>
  returnTo ? `${signInPathFor(returnTo)}?next=${encodeURIComponent(returnTo)}` : ROUTES.signIn;

/**
 * Turns an untrusted `next` value (a query parameter) into a same-site path, or `fallback`: absolute URLs,
 * protocol-relative `//host` and backslash tricks fall back, so a link can't turn a sign-in into an open redirect.
 */
export function sameSitePath(raw: string | null | undefined, fallback: string): string {
  return safeNextPath(raw, fallback);
}

/**
 * The page that asks for a code from the account's authenticator app (#173), returning to `next` (a same-site path)
 * afterwards.
 */
export function secondFactorPath(next: string): string {
  return twoFactorPath(next);
}

/**
 * Data Access Layer entry point: the signed-in viewer, or `null`. A session that still owes a code from the account's
 * authenticator app (`aal1` with a verified factor, #173) is not signed in yet, so it gets `null` too.
 * Reads the request's cookies, so call it inside a `<Suspense>` boundary.
 */
export async function currentViewer(): Promise<Viewer | null> {
  const state = await getSessionState(await authDeps());
  return state.status === 'signed_in' ? state.viewer : null;
}

/**
 * Like {@link currentViewer}, but sends signed-out visitors to sign in and back here afterwards (on the console's own
 * sign-in page when `returnTo` is one of the console's pages, #516), and a session that owes a code to the code page
 * and back (#173). This is the server's check of the session's `aal` claim: a page
 * behind it never renders for a stolen password or session alone when the account has an authenticator app.
 */
export async function requireViewer(returnTo?: string): Promise<Viewer> {
  const state = await getSessionState(await authDeps());
  if (state.status === 'signed_out') redirect(signInFor(returnTo));
  if (state.status === 'second_factor_needed') redirect(twoFactorPath(returnTo));
  return state.viewer;
}

/**
 * Whether the person signed in on this request is a super-admin (`public.is_superadmin()`, ADR-0048), for what a
 * super-admin sees before everyone else, such as the brand book's preview (#564). Signed out, a session that still owes
 * a code from the account's authenticator app, or any error is a no: closed when in doubt.
 */
export async function viewerIsSuperadmin(): Promise<boolean> {
  try {
    if ((await currentViewer()) === null) return false;
    return await isSuperadmin(await createServerSupabase());
  } catch {
    return false;
  }
}

/**
 * When the signed-in account was made and its email confirmed, for the landing after a sign-up (#544); `null` when
 * signed out or still owing a code from the account's authenticator app. Asks the provider, so call it once per landing.
 */
export async function currentAccountDates(): Promise<AccountDates | null> {
  return getAccountDates(await authDeps());
}

/**
 * The account page's data; sends signed-out visitors to sign in and back afterwards, and a session that owes a code
 * from the account's authenticator app to the code page first (#173).
 */
export async function requireAccount(returnTo: string): Promise<AccountDetails> {
  const deps = await authDeps();
  const state = await getSessionState(deps);
  if (state.status === 'second_factor_needed') redirect(twoFactorPath(returnTo));
  const account = state.status === 'signed_in' ? await getAccount(deps) : null;
  if (!account) redirect(signInFor(returnTo));
  return account;
}

/**
 * The code page's guard (#173): the person who owes a code, or a redirect. Signed out → sign in, returning to `next`;
 * nothing owed (already `aal2`, or no authenticator app) → straight on to `next`, same-site only.
 */
export async function requireSecondFactorStep(next: string | null): Promise<Viewer> {
  const state = await getSessionState(await authDeps());
  if (state.status === 'signed_out') redirect(signInFor(safeNextPath(next)));
  if (state.status === 'signed_in') redirect(safeNextPath(next));
  return state.viewer;
}
