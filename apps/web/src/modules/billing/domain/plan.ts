// CI proof (throwaway, #581): a website-only change.
// The signed-in person's plan, as xomoni.com's pages show it (#421, CB.2.5). It comes from `my_entitlement()`, which
// the database computes (ADR-0042): the plan that counts now, its stored status and end, and whether sales are open.

import type { PlanStatus } from './polar-event';

/** A plan, Free included. */
export type Tier = 'free' | 'plus' | 'pro';

/** The plan a page shows. */
export type PlanView =
  /**
   * No one is signed in: the page shows the plans, and no plan of anyone's. `live` says whether sales are open, or
   * null when that couldn't be read (the page then sells nothing).
   */
  | { state: 'signed_out'; live: boolean | null }
  /** The plan that counts now (`tier`), its status and end as stored (null for an account that never paid). */
  | { state: 'known'; tier: Tier; status: PlanStatus | null; validUntil: Date | null; live: boolean }
  /**
   * The plan couldn't be read (the database or the network failed, or its answer wasn't one): the page says it
   * couldn't check, and never shows Free in its place.
   */
  | { state: 'unavailable'; live: null };

/** A plan the database answered: the plan that counts now, its status and end, and whether sales are open. */
export interface PlanReading {
  tier: Tier;
  status: PlanStatus | null;
  validUntil: Date | null;
  live: boolean;
}

/** Whether `view` is a paid plan that counts now: a person who has one is sent to Polar's portal, not to a checkout. */
export const hasPaidPlan = (view: PlanView): boolean => view.state === 'known' && view.tier !== 'free';

/** A plan a paid feature can need. */
export type PaidTier = Exclude<Tier, 'free'>;

/**
 * Whether a paid part of a page opens for the signed-in person (#423, CB.4.4), as the server decided it with
 * `@xomoni/entitlements`' `planAccess` from the plan it read with the person's own session. Plain data, so a server
 * component hands it to the page as it is; the page draws it with `PlanGate` and never decides it.
 */
export type FeatureAccess =
  /**
   * Open. `mark` is what the part says about its plan: `preview` before sales open (*Plus · preview*), `plan` for a
   * plan that includes it (*Plus*), and null in a build without the paywall, which marks nothing.
   */
  | { open: true; mark: 'preview' | 'plan' | null; needs: PaidTier }
  /**
   * Closed, with nothing behind it shown or read. `plan`: the plan that counts doesn't include it (Free, or a plan that
   * ended). `unavailable`: the plan, or whether sales are open, couldn't be read; never taken for Free, and never
   * opened. `pricing` says whether `/pricing` is shown (`BILLING_PAGES`), so the part links to it only then.
   */
  | { open: false; reason: 'plan' | 'unavailable'; needs: PaidTier; pricing: boolean };
