import 'server-only';
// Billing's settings from the server's environment (ADR-0042, `apps/web/.env.example`): Xomoni's products on Polar
// and the founders' discount, and the webhook's secret. All are server-only; none is `NEXT_PUBLIC_`. Missing ones
// make the billing routes answer that billing isn't configured, never break the build, so xomoni.com deploys before
// the maintainer has set Polar up.
import type { AdvancedKind } from '../domain/advanced';
import type { Purchase } from '../domain/checkout';
import type { Catalog, Product } from '../domain/polar-event';

/** How long the one-time pass lasts. */
export const PASS_DAYS = 30;

/** The server's billing environment, by name; each name is documented in `apps/web/.env.example`. */
export interface BillingEnv {
  POLAR_PRODUCT_PLUS_MONTHLY?: string;
  POLAR_PRODUCT_PLUS_YEARLY?: string;
  POLAR_PRODUCT_PRO_MONTHLY?: string;
  POLAR_PRODUCT_PRO_YEARLY?: string;
  POLAR_PRODUCT_PLUS_PASS?: string;
  POLAR_FOUNDING_DISCOUNT_ID?: string;
  POLAR_PRODUCT_ADVANCED?: string;
  POLAR_PRODUCT_ADVANCED_REFRESH?: string;
  POLAR_ADVANCED_FOUNDING_DISCOUNT_ID?: string;
  POLAR_WEBHOOK_SECRET?: string;
  POLAR_API_URL?: string;
  POLAR_ACCESS_TOKEN?: string;
}

/** The variables as the server has them, each named literally so `npm run docs:check` finds it documented. */
export function billingEnv(): BillingEnv {
  return {
    POLAR_PRODUCT_PLUS_MONTHLY: process.env.POLAR_PRODUCT_PLUS_MONTHLY,
    POLAR_PRODUCT_PLUS_YEARLY: process.env.POLAR_PRODUCT_PLUS_YEARLY,
    POLAR_PRODUCT_PRO_MONTHLY: process.env.POLAR_PRODUCT_PRO_MONTHLY,
    POLAR_PRODUCT_PRO_YEARLY: process.env.POLAR_PRODUCT_PRO_YEARLY,
    POLAR_PRODUCT_PLUS_PASS: process.env.POLAR_PRODUCT_PLUS_PASS,
    POLAR_FOUNDING_DISCOUNT_ID: process.env.POLAR_FOUNDING_DISCOUNT_ID,
    POLAR_PRODUCT_ADVANCED: process.env.POLAR_PRODUCT_ADVANCED,
    POLAR_PRODUCT_ADVANCED_REFRESH: process.env.POLAR_PRODUCT_ADVANCED_REFRESH,
    POLAR_ADVANCED_FOUNDING_DISCOUNT_ID: process.env.POLAR_ADVANCED_FOUNDING_DISCOUNT_ID,
    POLAR_WEBHOOK_SECRET: process.env.POLAR_WEBHOOK_SECRET,
    POLAR_API_URL: process.env.POLAR_API_URL,
    POLAR_ACCESS_TOKEN: process.env.POLAR_ACCESS_TOKEN,
  };
}

const PRODUCTS: [keyof BillingEnv, Product][] = [
  ['POLAR_PRODUCT_PLUS_MONTHLY', { tier: 'plus', source: 'subscription' }],
  ['POLAR_PRODUCT_PLUS_YEARLY', { tier: 'plus', source: 'subscription' }],
  ['POLAR_PRODUCT_PRO_MONTHLY', { tier: 'pro', source: 'subscription' }],
  ['POLAR_PRODUCT_PRO_YEARLY', { tier: 'pro', source: 'subscription' }],
  ['POLAR_PRODUCT_PLUS_PASS', { tier: 'plus', source: 'pass', passDays: PASS_DAYS }],
];

/** The advanced level's two products (#620): the level, and its refresh at half the price (set on Polar, not here). */
const ADVANCED: [keyof BillingEnv, AdvancedKind][] = [
  ['POLAR_PRODUCT_ADVANCED', 'full'],
  ['POLAR_PRODUCT_ADVANCED_REFRESH', 'refresh'],
];

/**
 * Xomoni's products on Polar, by the product ids the environment sets, and the founders' discounts if they are set:
 * the plans', and the advanced level's (#620). No price is configured anywhere: Polar holds the products' prices.
 */
export function billingCatalog(env: BillingEnv = billingEnv()): Catalog {
  const products = new Map<string, Product>();
  for (const [name, product] of PRODUCTS) {
    const id = env[name]?.trim();
    if (id) products.set(id, product);
  }
  const advanced = new Map<string, AdvancedKind>();
  for (const [name, kind] of ADVANCED) {
    const id = env[name]?.trim();
    if (id) advanced.set(id, kind);
  }
  return {
    products,
    foundingDiscountId: env.POLAR_FOUNDING_DISCOUNT_ID?.trim() || null,
    advanced,
    advancedFoundingDiscountId: env.POLAR_ADVANCED_FOUNDING_DISCOUNT_ID?.trim() || null,
  };
}

/** Polar's product id for the advanced level (`full`) or its refresh, or null when the server has none set for it. */
export function advancedProductFor(kind: AdvancedKind, env: BillingEnv = billingEnv()): string | null {
  return (kind === 'full' ? env.POLAR_PRODUCT_ADVANCED : env.POLAR_PRODUCT_ADVANCED_REFRESH)?.trim() || null;
}

/** Polar's API: production's unless `POLAR_API_URL` names another (its sandbox, or the tests' fake). */
export const POLAR_API_DEFAULT = 'https://api.polar.sh';

/** Where Polar's API is, and the server's token for it; null until the token is set. */
export function polarSettings(env: BillingEnv = billingEnv()): { baseUrl: string; token: string } | null {
  const token = env.POLAR_ACCESS_TOKEN?.trim();
  if (!token) return null;
  return { baseUrl: env.POLAR_API_URL?.trim() || POLAR_API_DEFAULT, token };
}

/** Polar's product id for a purchase, or null when the server has none set for it. */
export function productFor(purchase: Purchase, env: BillingEnv = billingEnv()): string | null {
  const name: keyof BillingEnv =
    purchase.plan === 'pass'
      ? 'POLAR_PRODUCT_PLUS_PASS'
      : `POLAR_PRODUCT_${purchase.plan === 'plus' ? 'PLUS' : 'PRO'}_${purchase.interval === 'month' ? 'MONTHLY' : 'YEARLY'}`;
  return env[name]?.trim() || null;
}
