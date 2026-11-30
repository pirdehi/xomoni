import 'server-only';
// The signed-in person's plan for xomoni.com's pages (#421, CB.2.5): `/pricing` and `/account/billing` (#422), and the
// website's Reach place (#423). Read with the person's own session, so Row Level Security and two-step verification
// apply (ADR-0036). Whether a paid part opens is decided here, on the server, with the one check of ADR-0042
// (`planAccess`): the page is handed the answer, never the means to change it.
import { type Entitlement, type Feature, type Paywall, paywallFrom, planAccess } from '@xomoni/entitlements';
import { currentViewer } from '@/modules/auth/server/session';
import { billingPagesOn } from '@/shared/config/billing-pages';
import { createServerSupabase } from '@/shared/supabase/server';
import { readEntitlement } from '../application/read-entitlement';
import type { FeatureAccess, PlanView } from '../domain/plan';
import { readBillingLive, readMyEntitlement } from '../infrastructure/supabase-billing';

export type { FeatureAccess, PlanView } from '../domain/plan';

/**
 * The plan of whoever is signed in: `signed_out` (with whether sales are open), `known` (the plan that counts now, its status and end, and whether
 * sales are open), or `unavailable` when it couldn't be read. Reads the request's cookies: call it inside `<Suspense>`.
 */
export async function currentPlan(): Promise<PlanView> {
  return readEntitlement({
    signedIn: async () => (await currentViewer()) !== null,
    read: async () => readMyEntitlement(await createServerSupabase()),
    live: async () => readBillingLive(await createServerSupabase()),
  });
}

/**
 * xomoni.com's paywall, from the server's `XOMONI_PAYWALL` (ADR-0042, decision 7): `off` opens every paid part, as it
 * does for a build of Xomoni, so anyone may run the website without it; anything else, or nothing, leaves it on.
 */
export function websitePaywall(
  env: Readonly<Record<string, string | undefined>> = { XOMONI_PAYWALL: process.env.XOMONI_PAYWALL },
): Paywall {
  return paywallFrom(env.XOMONI_PAYWALL);
}

/**
 * Whether `feature` opens at `now` for the plan in `view`, with `planAccess`, the same check as the extension's. The
 * database's tier is already the plan that counts now, and was just read, so it is heard at `now`. Whether sales are
 * open, when it couldn't be read, counts as open: a part opens as a preview only when xomoni.com said sales haven't
 * started. A plan that couldn't be read closes the part as `unavailable`, never as Free and never open, unless the
 * paywall is off.
 */
export function accessFor(
  view: PlanView,
  feature: Feature,
  now: number,
  { paywall, pricing }: { paywall: Paywall; pricing: boolean },
): FeatureAccess {
  const heard: Entitlement | null =
    view.state === 'known'
      ? { tier: view.tier, status: view.status, validUntil: view.validUntil?.getTime() ?? null, checkedAt: now }
      : null;
  const access = planAccess(heard, feature, now, { live: view.live ?? true, paywall });
  const needs = access.needs === 'pro' ? 'pro' : 'plus';
  if (access.open)
    return {
      open: true,
      mark: access.reason === 'preview' ? 'preview' : access.reason === 'plan' ? 'plan' : null,
      needs,
    };
  const unread = view.state === 'unavailable' || view.live === null;
  return { open: false, reason: unread ? 'unavailable' : 'plan', needs, pricing };
}

/**
 * Whether `feature` opens for whoever is signed in, decided on the server from the plan `currentPlan()` reads with
 * their own session, this server's paywall, and whether `/pricing` is shown. Reads the request's cookies: call it
 * inside `<Suspense>`.
 */
export async function featureAccess(feature: Feature): Promise<FeatureAccess> {
  const view = await currentPlan();
  return accessFor(view, feature, Date.now(), { paywall: websitePaywall(), pricing: billingPagesOn() });
}
