// The advanced level of the brand tests for the signed-in person (#620, ADR-0042 as amended): reading where they stand,
// for the tests' pages (#617) and the billing page, and buying it, or its refresh, on Polar's checkout. Polar and the
// database are ports. Paying never starts, resumes or approves anything on X (ADR-0006).
import {
  type AdvancedKind,
  type AdvancedLevel,
  type AdvancedPurchase,
  advancedAccessOf,
  advancedLevelOf,
  advancedOffer,
} from '../domain/advanced';
import { isPolarPage } from '../domain/checkout';
import type { BillingUrls, PolarFailure, PolarPort, Redirect } from './purchases';

/** The person's orders of the advanced level and whether sales are open, as `my_advanced_purchases()` answers. */
export interface AdvancedReading {
  purchases: AdvancedPurchase[];
  live: boolean;
}

/** What reading the advanced level needs, injected by `server/advanced.ts`. */
export interface AdvancedReadPorts {
  /** Whether a person is signed in (at `aal2` where their account needs it). */
  signedIn(): Promise<boolean>;
  /** Their orders and whether sales are open, or null when they couldn't be read. */
  read(): Promise<AdvancedReading | null>;
}

/**
 * The advanced level of whoever is signed in, at `now`: signed out, unavailable when the orders couldn't be read (never
 * taken for none), or where they stand, with whether it opens (`advancedLevelOf`).
 */
export async function readAdvancedLevel(
  ports: AdvancedReadPorts,
  now: number,
  paywallOff: boolean,
): Promise<AdvancedLevel> {
  if (!(await ports.signedIn())) return advancedLevelOf({ signedIn: false }, now, paywallOff);
  const reading = await ports.read().catch(() => null);
  return advancedLevelOf(
    reading
      ? { signedIn: true, purchases: reading.purchases, live: reading.live }
      : { signedIn: true, purchases: null, live: true },
    now,
    paywallOff,
  );
}

/** What buying the advanced level needs. */
export interface AdvancedCheckoutPorts {
  /** The person's orders and whether sales are open, or null when they couldn't be read. */
  read(): Promise<AdvancedReading | null>;
  /**
   * Holds a founding seat for the person while they pay (`claim_advanced_founding_seat()`): true when one is held,
   * false when every seat is taken, null when the database couldn't be asked.
   */
  claimFoundingSeat(): Promise<boolean | null>;
  /** Polar's product id for the level or its refresh, or null when the server has none set for it. */
  productFor(kind: AdvancedKind): string | null;
  /** The advanced level's founding discount, while it is set. */
  foundingDiscountId: string | null;
  polar: PolarPort | null;
  urls: BillingUrls;
  /** The server's clock, in milliseconds. */
  now: number;
}

const fromPolar = (failure: PolarFailure) =>
  failure === 'refused' || failure === 'invalid' ? ('not_configured' as const) : ('polar_unreachable' as const);

/**
 * Starts a checkout on Polar for the signed-in `userId`: the advanced level for a person who never bought it, or its
 * refresh, at half the price, once it ran out; refused while it is active, before sales open (ADR-0042, decision 8),
 * when the orders can't be read, and when the server sells no such product. The server decides which, so a form can't
 * choose. The first purchase carries the founding discount only while the database holds a seat for the person, so the
 * cap holds on the server; a seat that can't be claimed means the full price, never a refused sale. Polar's answer is
 * followed only to one of Polar's own pages.
 */
export async function startAdvancedCheckout(ports: AdvancedCheckoutPorts, userId: string): Promise<Redirect> {
  const reading = await ports.read().catch(() => null);
  if (!reading) return { ok: false, code: 'unavailable' };
  if (!reading.live) return { ok: false, code: 'not_live' };
  const access = advancedAccessOf(reading.purchases, ports.now);
  const first = advancedOffer(access, false);
  if (!first.ok) return { ok: false, code: first.code };
  const productId = ports.productFor(first.kind);
  if (!productId || !ports.polar) return { ok: false, code: 'not_configured' };

  const seat =
    first.kind === 'full' && ports.foundingDiscountId !== null
      ? ((await ports.claimFoundingSeat().catch(() => null)) ?? false)
      : false;
  const offer = advancedOffer(access, seat);
  const answer = await ports.polar.createCheckout({
    productId,
    userId,
    successUrl: ports.urls.success,
    returnUrl: ports.urls.back,
    discountId: offer.ok && offer.founding ? ports.foundingDiscountId : null,
  });
  if (!answer.ok) return { ok: false, code: fromPolar(answer.failure) };
  if (!isPolarPage(answer.value.url, ports.urls.api)) return { ok: false, code: 'polar_unreachable' };
  return { ok: true, url: answer.value.url };
}
