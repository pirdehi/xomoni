import 'server-only';
// The advanced level of the brand tests on xomoni.com's server (#620, ADR-0042 as amended): the port the tests' pages
// (#617) and the brand book (#621) ask before they show or take an advanced section, and the billing page's reading.
// Read with the signed-in person's own session, so Row Level Security and two-step verification apply; decided here,
// on the server, and handed to the page as plain data it can't change.
import { currentViewer } from '@/modules/auth/server/session';
import { createServerSupabase } from '@/shared/supabase/server';
import { readAdvancedLevel } from '../application/advanced';
import type { AdvancedLevel } from '../domain/advanced';
import { readFoundingOpen, readMyAdvancedPurchases } from '../infrastructure/supabase-advanced';
import { websitePaywall } from './plan';

export type { AdvancedLevel } from '../domain/advanced';

/**
 * The advanced level of whoever is signed in: `{ state: 'none' | 'active' | 'expired', validUntil, refreshEligible,
 * founding, live, open, mark, outOfDate }`, or `signed_out`, or `unavailable` when it couldn't be read (never taken for
 * none). `open` is the one answer a page needs: whether the advanced level may be taken and read now (bought and
 * active, before sales open as a preview, or in a build without the paywall, `XOMONI_PAYWALL=off`). `outOfDate`: the
 * purchase ran out, so earlier results stay readable but are marked out of date, and `refreshEligible` offers the
 * refresh. There is no `userId` argument on purpose: a person can only ask about themselves. Reads the request's
 * cookies: call it inside `<Suspense>`.
 */
export async function advancedAccess(
  env: Readonly<Record<string, string | undefined>> = { XOMONI_PAYWALL: process.env.XOMONI_PAYWALL },
): Promise<AdvancedLevel> {
  return readAdvancedLevel(
    {
      signedIn: async () => (await currentViewer()) !== null,
      read: async () => readMyAdvancedPurchases(await createServerSupabase()),
    },
    Date.now(),
    websitePaywall(env) === 'off',
  );
}

/**
 * Whether a founding seat is left for the signed-in person's first purchase, for the billing page's line about the
 * founding price; null when it couldn't be read, when the page says nothing about it.
 */
export async function advancedFoundingOpen(): Promise<boolean | null> {
  return readFoundingOpen(await createServerSupabase()).catch(() => null);
}
