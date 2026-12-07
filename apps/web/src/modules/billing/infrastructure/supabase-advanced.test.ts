import { describe, expect, it, vi } from 'vitest';
import { claimFoundingSeat, readFoundingOpen, readMyAdvancedPurchases } from './supabase-advanced';

const answering = (data: unknown, error: unknown = null) => {
  const rpc = vi.fn(async (_name: string) => ({ data, error }));
  return { supabase: { rpc } as never, rpc };
};

const ROW = {
  order_id: 'ord_1',
  kind: 'full',
  founding: true,
  purchased_at: '2026-12-07T10:00:00+00:00',
  valid_until: '2027-06-07T10:00:00+00:00',
  refunded_at: null,
};

describe('readMyAdvancedPurchases (#620)', () => {
  it('reads the person’s own orders and the switch from my_advanced_purchases()', async () => {
    const { supabase, rpc } = answering({
      purchases: [ROW, { ...ROW, order_id: 'ord_2', kind: 'refresh', refunded_at: '2026-12-08T10:00:00+00:00' }],
      billing_live: true,
    });
    await expect(readMyAdvancedPurchases(supabase)).resolves.toEqual({
      purchases: [
        {
          orderId: 'ord_1',
          kind: 'full',
          founding: true,
          purchasedAt: new Date('2026-12-07T10:00:00Z'),
          validUntil: new Date('2027-06-07T10:00:00Z'),
          refundedAt: null,
        },
        {
          orderId: 'ord_2',
          kind: 'refresh',
          founding: true,
          purchasedAt: new Date('2026-12-07T10:00:00Z'),
          validUntil: new Date('2027-06-07T10:00:00Z'),
          refundedAt: new Date('2026-12-08T10:00:00Z'),
        },
      ],
      live: true,
    });
    expect(rpc).toHaveBeenCalledWith('my_advanced_purchases');
  });

  it('reads no orders as none bought', async () => {
    await expect(readMyAdvancedPurchases(answering({ purchases: [], billing_live: false }).supabase)).resolves.toEqual({
      purchases: [],
      live: false,
    });
  });

  it('gives no reading for an error, two-step verification owed included, or anything that isn’t its answer', async () => {
    for (const [data, error] of [
      [null, { message: 'Enter a code from your authenticator app first.', hint: 'second_factor_required' }],
      [null, null],
      [[], null],
      [{ purchases: {}, billing_live: true }, null],
      [{ purchases: [], billing_live: 'yes' }, null],
      [{ purchases: [{ ...ROW, kind: 'pass' }], billing_live: true }, null],
      [{ purchases: [{ ...ROW, order_id: 7 }], billing_live: true }, null],
      [{ purchases: [{ ...ROW, founding: 'no' }], billing_live: true }, null],
      [{ purchases: [{ ...ROW, purchased_at: 'yesterday' }], billing_live: true }, null],
      [{ purchases: [{ ...ROW, valid_until: null }], billing_live: true }, null],
      [{ purchases: [{ ...ROW, refunded_at: 'soon' }], billing_live: true }, null],
      [{ purchases: ['ord_1'], billing_live: true }, null],
    ] as const)
      await expect(readMyAdvancedPurchases(answering(data, error).supabase), JSON.stringify(data)).resolves.toBeNull();
  });
});

describe('the founding seats (#620)', () => {
  it('holds a seat, or says none is left', async () => {
    const held = answering(true);
    await expect(claimFoundingSeat(held.supabase)).resolves.toBe(true);
    expect(held.rpc).toHaveBeenCalledWith('claim_advanced_founding_seat');
    await expect(claimFoundingSeat(answering(false).supabase)).resolves.toBe(false);
  });

  it('says whether a seat is left', async () => {
    const open = answering(true);
    await expect(readFoundingOpen(open.supabase)).resolves.toBe(true);
    expect(open.rpc).toHaveBeenCalledWith('advanced_founding_open');
  });

  it('gives no answer when the database fails or answers oddly', async () => {
    for (const [data, error] of [
      [null, { message: 'Sign in first.' }],
      ['yes', null],
    ] as const) {
      await expect(claimFoundingSeat(answering(data, error).supabase)).resolves.toBeNull();
      await expect(readFoundingOpen(answering(data, error).supabase)).resolves.toBeNull();
    }
  });
});
