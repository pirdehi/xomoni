// The advanced level of the brand tests (#620, ADR-0042 as amended). The basic level of each test is free. The advanced
// level of all five tests and the advanced brand book are one purchase on Polar, not a subscription, valid for six
// calendar months from the purchase. After that the level is out of date: what it made stays readable, and a refresh,
// at half the price, opens it again for six months. The first beta buyers pay a founding price. No amount is written
// here or anywhere in the code: the prices are Polar's, by the products the server's configuration names.
//
// Pure: the orders come from the database (`my_advanced_purchases()`), the time and the sales switch as arguments. The
// database keeps the same rule in `advanced_access_of`, for its own functions, and pgTAP pins both to the same cases.

/** What an order bought: the advanced level (`full`), or a `refresh` of it once it ran out. */
export type AdvancedKind = 'full' | 'refresh';

/** How long a purchase lasts, in calendar months from the moment it was bought. */
export const ADVANCED_VALIDITY_MONTHS = 6;

/** One order of the advanced level, as the database keeps it. */
export interface AdvancedPurchase {
  orderId: string;
  kind: AdvancedKind;
  /** Bought with the founding discount. */
  founding: boolean;
  purchasedAt: Date;
  /** `advancedValidUntil(purchasedAt)`, which the database holds the row to. */
  validUntil: Date;
  /** When it was refunded: a refunded order counts for nothing. */
  refundedAt: Date | null;
}

/** Where an account stands with the advanced level. */
export type AdvancedState =
  /** Never bought, or every order refunded. */
  | 'none'
  /** Bought, and its six months haven't passed. */
  | 'active'
  /** Its six months have passed: the results stay readable, marked out of date, and a refresh may be bought. */
  | 'expired';

/** The advanced level of one account at one moment: the answer the tests' pages (#617) build on. */
export interface AdvancedAccess {
  state: AdvancedState;
  /** When the level ends (`active`) or ended (`expired`); null for `none`. */
  validUntil: Date | null;
  /** Whether a refresh, at half the price, may be bought now: only once the level has run out. */
  refreshEligible: boolean;
  /** Whether the level was first bought at the founding price. */
  founding: boolean;
}

/**
 * The end of a purchase made at `purchasedAt`: six calendar months later, at the same time of day, in UTC. A day the
 * month doesn't have becomes its last (August 31 ends on February 28 or 29), as Postgres adds `interval '6 months'`.
 */
export function advancedValidUntil(purchasedAt: Date): Date {
  const year = purchasedAt.getUTCFullYear();
  const month = purchasedAt.getUTCMonth() + ADVANCED_VALIDITY_MONTHS;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(
      year,
      month,
      Math.min(purchasedAt.getUTCDate(), lastDay),
      purchasedAt.getUTCHours(),
      purchasedAt.getUTCMinutes(),
      purchasedAt.getUTCSeconds(),
      purchasedAt.getUTCMilliseconds(),
    ),
  );
}

/**
 * The orders that count: none refunded, and a refresh only after a full purchase that counts (a refresh alone, or one
 * whose first purchase was refunded, opens nothing).
 */
function counting(purchases: readonly AdvancedPurchase[]): AdvancedPurchase[] {
  const kept = purchases.filter((purchase) => purchase.refundedAt === null);
  const firstFull = Math.min(
    ...kept.filter((purchase) => purchase.kind === 'full').map((purchase) => purchase.purchasedAt.getTime()),
  );
  return kept.filter((purchase) => purchase.kind === 'full' || purchase.purchasedAt.getTime() >= firstFull);
}

/**
 * The advanced level of an account with `purchases` at `now` (milliseconds). `active` while the latest end of an order
 * that counts is still ahead; `expired` from that end on (at exactly six months it has ended), when a refresh may be
 * bought; `none` without an order that counts. Overlapping orders don't add up: the latest end counts.
 */
export function advancedAccessOf(purchases: readonly AdvancedPurchase[], now: number): AdvancedAccess {
  const orders = counting(purchases);
  if (orders.length === 0) return { state: 'none', validUntil: null, refreshEligible: false, founding: false };
  const end = Math.max(...orders.map((purchase) => purchase.validUntil.getTime()));
  const founding = orders.some((purchase) => purchase.kind === 'full' && purchase.founding);
  const active = end > now;
  return { state: active ? 'active' : 'expired', validUntil: new Date(end), refreshEligible: !active, founding };
}

/** What the person may buy now: the advanced level or its refresh, with the founding price or not; or why nothing. */
export type AdvancedOffer =
  | { ok: true; kind: AdvancedKind; founding: boolean }
  /** The level is active: there is nothing to buy until it runs out. */
  | { ok: false; code: 'advanced_active' };

/**
 * What the server sells to a person whose level is `access`. Active: nothing. Expired: a refresh, never at the founding
 * price. None: the advanced level, at the founding price only when the database held a founding seat for them
 * (`foundingSeat`); once the seats are taken, at the full price.
 */
export function advancedOffer(access: AdvancedAccess, foundingSeat: boolean): AdvancedOffer {
  if (access.state === 'active') return { ok: false, code: 'advanced_active' };
  if (access.state === 'expired') return { ok: true, kind: 'refresh', founding: false };
  return { ok: true, kind: 'full', founding: foundingSeat };
}

/** The advanced level as a page reads it for the signed-in person. Plain data, so a server component passes it on. */
export type AdvancedLevel =
  /** No one is signed in: nothing is open, and nothing is known. */
  | { state: 'signed_out' }
  /** The orders couldn't be read: never taken for `none`, and nothing opens (unless the paywall is off). */
  | { state: 'unavailable'; open: boolean }
  | (AdvancedAccess & {
      /** Whether sales are open (ADR-0042, decision 8). */
      live: boolean;
      /**
       * Whether the advanced level may be taken and read now: bought and active; before sales open, for everyone, as a
       * preview; or always, in a build without the paywall (ADR-0042, decision 7).
       */
      open: boolean;
      /** What an open level says about itself: `preview` before sales open, `purchase` when bought, none otherwise. */
      mark: 'preview' | 'purchase' | null;
      /** Its results are out of date: the purchase ran out. They stay readable; a refresh brings them back. */
      outOfDate: boolean;
    });

/**
 * The advanced level for a page, from what was read: `purchases` (null when they couldn't be read), whether sales are
 * open, and whether the paywall is off. Signed out: nothing.
 */
export function advancedLevelOf(
  reading: { signedIn: false } | { signedIn: true; purchases: readonly AdvancedPurchase[] | null; live: boolean },
  now: number,
  paywallOff: boolean,
): AdvancedLevel {
  if (!reading.signedIn) return { state: 'signed_out' };
  if (reading.purchases === null) return { state: 'unavailable', open: paywallOff };
  const access = advancedAccessOf(reading.purchases, now);
  const bought = access.state === 'active';
  const open = paywallOff || !reading.live || bought;
  const mark = paywallOff ? null : !reading.live ? 'preview' : bought ? 'purchase' : null;
  return { ...access, live: reading.live, open, mark, outOfDate: access.state === 'expired' && !paywallOff };
}
