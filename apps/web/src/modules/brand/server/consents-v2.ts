import 'server-only';
// The five tests' consents on the account page (#622, ADR-0061): reading them and withdrawing one. Neither needs the
// five tests' switch: whoever gave a consent can always see and withdraw it, as they can always delete their brand
// data. Both run with the request's own session, so the database reads and ends only the caller's consents; nothing
// takes an id from the page but the scope, which is checked before the database is asked.
import { currentViewer, requireViewer } from '@/modules/auth/server/session';
import { createServerSupabase } from '@/shared/supabase/server';
import { loadConsentsV2, withdrawConsentV2 } from '../application/consent-v2';
import type { ConsentsV2Store } from '../application/tests-v2';
import type { ConsentRecord, WithdrawState } from '../domain/consent-v2';
import { createSupabaseConsentsV2Store } from '../infrastructure/supabase-tests-v2-store';
import { testsV2Message } from './tests-v2';

/** What the account page's consents need from the request; tests replace them. */
export interface ConsentsDeps {
  /** The signed-in person, or null. */
  readonly viewer: () => Promise<{ id: string } | null>;
  /** The signed-in person, or a redirect to sign in and back to `returnTo`. */
  readonly requireViewer: (returnTo: string) => Promise<unknown>;
  /** The store, with the request's session. */
  readonly store: () => Promise<ConsentsV2Store>;
}

const DEFAULT_DEPS: ConsentsDeps = {
  viewer: currentViewer,
  requireViewer,
  store: async () => createSupabaseConsentsV2Store(await createServerSupabase()),
};

/**
 * Every consent the signed-in person gave to the five tests, newest first; null when signed out or when they couldn't
 * be read, so the page still loads without the card. Reads the request's cookies: call it inside `<Suspense>`.
 */
export async function accountConsents(deps: ConsentsDeps = DEFAULT_DEPS): Promise<ConsentRecord[] | null> {
  if (!(await deps.viewer())) return null;
  const result = await loadConsentsV2(await deps.store());
  if (!result.ok) {
    console.error('brand: consents could not load', result.problem, result.detail);
    return null;
  }
  return result.value;
}

/** Withdraws the signed-in person's consent of `scope` (untrusted), deleting what it covered. */
export async function withdrawConsentWork(scope: unknown, deps: ConsentsDeps = DEFAULT_DEPS): Promise<WithdrawState> {
  await deps.requireViewer('/account');
  const result = await withdrawConsentV2(await deps.store(), scope);
  if (result.ok) return { withdrawn: result.value };
  if (result.problem === 'failed') console.error('brand: withdraw consent failed', result.detail);
  return { error: testsV2Message(result.problem) };
}
