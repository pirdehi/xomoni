import { beforeEach, describe, expect, it, vi } from 'vitest';

const viewer = vi.fn<() => Promise<unknown>>();
const rpc = vi.fn<(name: string) => Promise<unknown>>();
vi.mock('@/modules/auth/server/session', () => ({ currentViewer: () => viewer() }));
vi.mock('@/shared/supabase/server', () => ({ createServerSupabase: async () => ({ rpc }) }));

const { advancedAccess, advancedFoundingOpen } = await import('./advanced');

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

/** `my_advanced_purchases()`'s answer: one full order bought `daysAgo` days ago, valid for `days` more. */
const bought = (daysAgo: number, live = true) => {
  const at = Date.now() - daysAgo * DAY;
  return {
    data: {
      purchases: [
        {
          order_id: 'ord_1',
          kind: 'full',
          founding: true,
          purchased_at: iso(at),
          // The database holds this to six months on; the rule here reads it as stored.
          valid_until: iso(at + 182 * DAY),
          refunded_at: null,
        },
      ],
      billing_live: live,
    },
    error: null,
  };
};

describe('advancedAccess: the port the tests’ pages ask (#620)', () => {
  beforeEach(() => {
    viewer.mockReset();
    rpc.mockReset();
  });

  it('reads nothing for a visitor', async () => {
    viewer.mockResolvedValue(null);
    await expect(advancedAccess({})).resolves.toEqual({ state: 'signed_out' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('opens a level the signed-in person bought, read with their own session', async () => {
    viewer.mockResolvedValue({ id: 'u1' });
    rpc.mockResolvedValue(bought(10));
    await expect(advancedAccess({})).resolves.toMatchObject({
      state: 'active',
      open: true,
      mark: 'purchase',
      founding: true,
      refreshEligible: false,
      outOfDate: false,
    });
    expect(rpc).toHaveBeenCalledWith('my_advanced_purchases');
  });

  it('closes a level that ran out, marked out of date with a refresh to buy', async () => {
    viewer.mockResolvedValue({ id: 'u1' });
    rpc.mockResolvedValue(bought(200));
    await expect(advancedAccess({})).resolves.toMatchObject({
      state: 'expired',
      open: false,
      outOfDate: true,
      refreshEligible: true,
    });
  });

  it('is unavailable, never none, when Supabase fails', async () => {
    viewer.mockResolvedValue({ id: 'u1' });
    rpc.mockResolvedValue({ data: null, error: { message: 'fetch failed' } });
    await expect(advancedAccess({})).resolves.toEqual({ state: 'unavailable', open: false });
  });

  it('opens every level without the paywall, as a build of Xomoni may', async () => {
    viewer.mockResolvedValue({ id: 'u1' });
    rpc.mockResolvedValue({ data: { purchases: [], billing_live: true }, error: null });
    await expect(advancedAccess({ XOMONI_PAYWALL: 'off' })).resolves.toMatchObject({
      state: 'none',
      open: true,
      mark: null,
    });
    await expect(advancedAccess({ XOMONI_PAYWALL: 'on' })).resolves.toMatchObject({ state: 'none', open: false });
  });

  it('reads the server’s own paywall by default', async () => {
    vi.stubEnv('XOMONI_PAYWALL', 'off');
    viewer.mockResolvedValue({ id: 'u1' });
    rpc.mockResolvedValue({ data: { purchases: [], billing_live: true }, error: null });
    await expect(advancedAccess()).resolves.toMatchObject({ open: true });
    vi.unstubAllEnvs();
  });
});

describe('advancedFoundingOpen (#620)', () => {
  it('says whether a founding seat is left, and nothing when it can’t tell', async () => {
    rpc.mockResolvedValueOnce({ data: true, error: null });
    await expect(advancedFoundingOpen()).resolves.toBe(true);
    expect(rpc).toHaveBeenLastCalledWith('advanced_founding_open');
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'down' } });
    await expect(advancedFoundingOpen()).resolves.toBeNull();
    rpc.mockRejectedValueOnce(new Error('network'));
    await expect(advancedFoundingOpen()).resolves.toBeNull();
  });
});
