// `/pricing`'s plans, prices and words (#688), in ONE place, and the rule for what each plan's button does.
//
// PLACEHOLDERS. The three plans, what each includes and their prices are the default page the founder approved on
// 2026-12-12 from the plan of 2026-11-22 (Free, Plus $9, Pro $19). They are not decided: change them here, and only
// here, once they are. They don't come from Polar: Polar's checkout shows the real price, with any tax, before anyone
// pays, and what a paid plan opens today is `@xomoni/entitlements`' catalogue.
//
// Nothing can be bought while sales are closed (`billing_settings.live`, ADR-0042): the paid plans' buttons then say
// *Coming soon* and start nothing. Once sales are open, the buttons do what `/pricing` did since #422: a visitor signs
// in first, a person on Free starts a checkout, a person who pays manages their plan. Pure.
import type { PlanView, Tier } from './plan';

/** A plan's price as the page shows it: whole US dollars, monthly for a paid plan. */
export interface Price {
  /** In US dollars. */
  amount: number;
  /** `month` for a plan paid monthly; null for Free. */
  per: 'month' | null;
}

/** One plan's card on `/pricing`. */
export interface PlanCard {
  tier: Tier;
  name: string;
  price: Price;
  /** One line under the price: who the plan is for. */
  summary: string;
  /** What it includes, a line each. */
  includes: readonly string[];
  /** A word beside its name, on the plan the page puts first; none on the others. */
  tag?: string;
}

/** The three plans, Free, Plus and Pro, in the page's order. Placeholders until the founder decides them. */
export const PLAN_CARDS: readonly [PlanCard, PlanCard, PlanCard] = [
  {
    tier: 'free',
    name: 'Free',
    price: { amount: 0, per: null },
    summary: 'To begin your brand book.',
    includes: [
      'Discovery, the basic level',
      'Your brand at a glance',
      'Your data stays yours: export or delete it any time',
    ],
  },
  {
    tier: 'plus',
    name: 'Plus',
    price: { amount: 9, per: 'month' },
    summary: 'Your whole brand book.',
    includes: [
      'Discovery in full, every layer',
      'All 20 sections, written with our brand AI',
      'Versions, and a PDF to keep',
    ],
    // Not "Most chosen": nobody can choose a plan before sales open, so the page claims no one's choice.
    tag: 'Recommended',
  },
  {
    tier: 'pro',
    name: 'Pro',
    price: { amount: 19, per: 'month' },
    summary: 'Your brand book, then everything that keeps it alive.',
    includes: ['Everything in Plus', 'Footprint', 'Planning'],
  },
];

/** The page's own words. */
export const PRICING_PAGE = {
  kicker: 'Pricing',
  title: 'Plans',
  lead: 'Start with your brand book for free. Move up when you want the whole of it, and the help that follows.',
  alwaysFree: {
    title: 'Always free, on every plan',
    body: 'Exporting, deleting or moving your data. Every safety limit we keep.',
  },
  /** Said while sales are closed, before the payment line. */
  closed: 'Paid plans aren’t on sale yet.',
  payment: 'Payments by Polar. The price, with any tax where you live, is shown before you pay.',
  /** The one-time pass, offered beside the plans once sales are open. */
  pass: { name: '30 days of Plus', summary: 'Plus once, for 30 days, with nothing to cancel.' },
  /** The page's description for search results and link previews, under 160 characters. */
  description:
    'Xomoni’s plans: start your brand book for free, then Plus and Pro, and what stays free on every plan. Payments by Polar.',
} as const;

/** A price as the page writes it: `$0`, `$9`. */
export function priceText(price: Price): string {
  return `$${String(price.amount)}`;
}

/** What a paid plan's button does now. */
export type Offer = 'closed' | 'unavailable' | 'sign_in' | 'buy' | 'manage';

/**
 * The offer for whoever views the page: `closed` before sales open, `unavailable` when the plan or whether sales are
 * open couldn't be read (never taken as open), then `sign_in` for a visitor, `manage` for a person who pays, and `buy`
 * for a person on Free. Nothing is bought unless this says `buy`.
 */
export function offerFor(plan: PlanView): Offer {
  if (plan.live === null) return 'unavailable';
  if (!plan.live) return 'closed';
  if (plan.state === 'signed_out') return 'sign_in';
  return plan.tier !== 'free' ? 'manage' : 'buy';
}

/** The plan the person is on, for its card's *Your plan*; null for a visitor or a plan that couldn't be read. */
export function currentTier(plan: PlanView): Tier | null {
  return plan.state === 'known' ? plan.tier : null;
}

/** A link the page offers as a button. */
export interface PlanLink {
  label: string;
  href: string;
}

/**
 * The Free plan's button: *Create your account* for a visitor; for someone signed in, whatever their plan, the way to
 * their dashboard, since there is nothing to sign up for.
 */
export function freeAction(plan: PlanView): PlanLink {
  return plan.state === 'signed_out'
    ? { label: 'Create your account', href: '/signup' }
    : { label: 'Go to your dashboard', href: '/dashboard' };
}
