import { describe, expect, it } from 'vitest';
import {
  ADVANCED_VALIDITY_MONTHS,
  type AdvancedPurchase,
  advancedAccessOf,
  advancedLevelOf,
  advancedOffer,
  advancedValidUntil,
} from './advanced';

const BOUGHT = new Date('2026-12-07T10:30:15.250Z');
const DAY = 86_400_000;

/** An order bought at `at`, valid six months, refunded at `refundedAt` if given. */
const order = (
  at: Date,
  {
    kind = 'full',
    founding = false,
    refundedAt = null,
    id = `ord_${at.getTime()}`,
  }: Partial<{
    kind: 'full' | 'refresh';
    founding: boolean;
    refundedAt: Date | null;
    id: string;
  }> = {},
): AdvancedPurchase => ({
  orderId: id,
  kind,
  founding,
  purchasedAt: at,
  validUntil: advancedValidUntil(at),
  refundedAt,
});

describe('advancedValidUntil: six calendar months, in UTC (#620)', () => {
  it('ends six months later at the same time of day', () => {
    expect(ADVANCED_VALIDITY_MONTHS).toBe(6);
    expect(advancedValidUntil(BOUGHT).toISOString()).toBe('2027-06-07T10:30:15.250Z');
  });

  it('crosses the year, and ends on a short month’s last day as Postgres does', () => {
    expect(advancedValidUntil(new Date('2026-08-31T10:00:00Z')).toISOString()).toBe('2027-02-28T10:00:00.000Z');
    expect(advancedValidUntil(new Date('2027-08-31T00:00:00Z')).toISOString()).toBe('2028-02-29T00:00:00.000Z');
    expect(advancedValidUntil(new Date('2026-12-31T23:59:59Z')).toISOString()).toBe('2027-06-30T23:59:59.000Z');
    expect(advancedValidUntil(new Date('2026-07-15T00:00:00Z')).toISOString()).toBe('2027-01-15T00:00:00.000Z');
  });
});

describe('advancedAccessOf (#620)', () => {
  it('is none for an account that never bought', () => {
    expect(advancedAccessOf([], BOUGHT.getTime())).toEqual({
      state: 'none',
      validUntil: null,
      refreshEligible: false,
      founding: false,
    });
  });

  it('is active once bought, until six months later, with no refresh to buy', () => {
    const access = advancedAccessOf([order(BOUGHT)], BOUGHT.getTime() + DAY);
    expect(access).toEqual({
      state: 'active',
      validUntil: advancedValidUntil(BOUGHT),
      refreshEligible: false,
      founding: false,
    });
  });

  it('has ended at exactly six months, and a refresh may be bought from then on', () => {
    const end = advancedValidUntil(BOUGHT).getTime();
    expect(advancedAccessOf([order(BOUGHT)], end - 1).state).toBe('active');
    expect(advancedAccessOf([order(BOUGHT)], end)).toEqual({
      state: 'expired',
      validUntil: new Date(end),
      refreshEligible: true,
      founding: false,
    });
    expect(advancedAccessOf([order(BOUGHT)], end + 400 * DAY).state).toBe('expired');
  });

  it('is active again for six months from a refresh', () => {
    const refreshed = new Date(advancedValidUntil(BOUGHT).getTime() + 10 * DAY);
    const orders = [order(BOUGHT), order(refreshed, { kind: 'refresh' })];
    expect(advancedAccessOf(orders, refreshed.getTime() + DAY)).toMatchObject({
      state: 'active',
      validUntil: advancedValidUntil(refreshed),
      refreshEligible: false,
    });
    expect(advancedAccessOf(orders, advancedValidUntil(refreshed).getTime())).toMatchObject({
      state: 'expired',
      refreshEligible: true,
    });
  });

  it('counts nothing for a refunded purchase', () => {
    const refunded = order(BOUGHT, { refundedAt: new Date(BOUGHT.getTime() + DAY) });
    expect(advancedAccessOf([refunded], BOUGHT.getTime() + 2 * DAY).state).toBe('none');
  });

  it('goes back to out of date when a refresh is refunded', () => {
    const refreshed = new Date(advancedValidUntil(BOUGHT).getTime() + DAY);
    const orders = [order(BOUGHT), order(refreshed, { kind: 'refresh', refundedAt: refreshed })];
    expect(advancedAccessOf(orders, refreshed.getTime() + DAY)).toMatchObject({
      state: 'expired',
      validUntil: advancedValidUntil(BOUGHT),
      refreshEligible: true,
    });
  });

  it('opens nothing with a refresh alone, or one whose first purchase was refunded or came after it', () => {
    const now = BOUGHT.getTime() + DAY;
    expect(advancedAccessOf([order(BOUGHT, { kind: 'refresh' })], now).state).toBe('none');
    const refundedFirst = order(new Date(BOUGHT.getTime() - DAY), { refundedAt: BOUGHT });
    expect(advancedAccessOf([refundedFirst, order(BOUGHT, { kind: 'refresh' })], now).state).toBe('none');
    const later = order(new Date(BOUGHT.getTime() + 1000));
    expect(advancedAccessOf([order(BOUGHT, { kind: 'refresh' }), later], now)).toMatchObject({
      state: 'active',
      validUntil: later.validUntil,
    });
  });

  it('takes the latest end of overlapping orders, never their sum', () => {
    const second = new Date(BOUGHT.getTime() + 30 * DAY);
    expect(advancedAccessOf([order(BOUGHT), order(second)], second.getTime()).validUntil).toEqual(
      advancedValidUntil(second),
    );
  });

  it('marks a level first bought at the founding price, and a refresh never makes one founding', () => {
    expect(advancedAccessOf([order(BOUGHT, { founding: true })], BOUGHT.getTime()).founding).toBe(true);
    const refreshed = new Date(advancedValidUntil(BOUGHT).getTime() + DAY);
    expect(
      advancedAccessOf([order(BOUGHT), order(refreshed, { kind: 'refresh', founding: true })], refreshed.getTime())
        .founding,
    ).toBe(false);
  });
});

describe('advancedOffer (#620)', () => {
  const none = advancedAccessOf([], 0);
  const active = advancedAccessOf([order(BOUGHT)], BOUGHT.getTime());
  const expired = advancedAccessOf([order(BOUGHT)], advancedValidUntil(BOUGHT).getTime());

  it('sells the advanced level to a person who never bought, at the founding price while a seat was held', () => {
    expect(advancedOffer(none, true)).toEqual({ ok: true, kind: 'full', founding: true });
  });

  it('sells it at the full price once the founding seats are taken', () => {
    expect(advancedOffer(none, false)).toEqual({ ok: true, kind: 'full', founding: false });
  });

  it('sells a refresh, never at the founding price, once the level ran out', () => {
    expect(advancedOffer(expired, true)).toEqual({ ok: true, kind: 'refresh', founding: false });
  });

  it('sells nothing while the level is active', () => {
    expect(advancedOffer(active, true)).toEqual({ ok: false, code: 'advanced_active' });
  });
});

describe('advancedLevelOf: what a page is told (#620)', () => {
  const at = BOUGHT.getTime() + DAY;
  const bought = { signedIn: true as const, purchases: [order(BOUGHT)], live: true };

  it('knows nothing of a visitor', () => {
    expect(advancedLevelOf({ signedIn: false }, at, false)).toEqual({ state: 'signed_out' });
  });

  it('opens a bought level, marked as bought', () => {
    expect(advancedLevelOf(bought, at, false)).toMatchObject({
      state: 'active',
      open: true,
      mark: 'purchase',
      outOfDate: false,
      live: true,
    });
  });

  it('closes a level never bought once sales are open, and one that ran out, marked out of date', () => {
    expect(advancedLevelOf({ ...bought, purchases: [] }, at, false)).toMatchObject({
      state: 'none',
      open: false,
      mark: null,
      outOfDate: false,
    });
    expect(advancedLevelOf(bought, advancedValidUntil(BOUGHT).getTime(), false)).toMatchObject({
      state: 'expired',
      open: false,
      outOfDate: true,
      refreshEligible: true,
    });
  });

  it('opens everyone’s as a preview before sales open', () => {
    expect(advancedLevelOf({ ...bought, purchases: [], live: false }, at, false)).toMatchObject({
      state: 'none',
      open: true,
      mark: 'preview',
    });
  });

  it('opens everything, with no mark, without the paywall', () => {
    expect(advancedLevelOf({ ...bought, purchases: [] }, at, true)).toMatchObject({ open: true, mark: null });
    expect(advancedLevelOf(bought, advancedValidUntil(BOUGHT).getTime(), true)).toMatchObject({
      open: true,
      outOfDate: false,
    });
  });

  it('never takes orders it couldn’t read for none, and opens nothing then unless the paywall is off', () => {
    expect(advancedLevelOf({ signedIn: true, purchases: null, live: true }, at, false)).toEqual({
      state: 'unavailable',
      open: false,
    });
    expect(advancedLevelOf({ signedIn: true, purchases: null, live: true }, at, true)).toEqual({
      state: 'unavailable',
      open: true,
    });
  });
});
