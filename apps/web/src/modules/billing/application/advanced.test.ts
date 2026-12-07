import { TEST_ACCESS_TOKEN, fakePolarFetch } from '@test/fakes/polar';
import { describe, expect, it, vi } from 'vitest';
import { type AdvancedPurchase, advancedValidUntil } from '../domain/advanced';
import { polarApi } from '../infrastructure/polar-client';
import { type AdvancedCheckoutPorts, readAdvancedLevel, startAdvancedCheckout } from './advanced';

const USER = '00000000-0000-4000-a000-0000000000b1';
const NOW = Date.parse('2026-12-07T12:00:00Z');
const DAY = 86_400_000;

const order = (at: number, kind: 'full' | 'refresh' = 'full'): AdvancedPurchase => ({
  orderId: `ord_${at}`,
  kind,
  founding: false,
  purchasedAt: new Date(at),
  validUntil: advancedValidUntil(new Date(at)),
  refundedAt: null,
});

describe('readAdvancedLevel (#620)', () => {
  it('reads nothing for a visitor', async () => {
    const read = vi.fn();
    await expect(readAdvancedLevel({ signedIn: async () => false, read }, NOW, false)).resolves.toEqual({
      state: 'signed_out',
    });
    expect(read).not.toHaveBeenCalled();
  });

  it('tells a person where they stand from their own orders', async () => {
    const level = await readAdvancedLevel(
      { signedIn: async () => true, read: async () => ({ purchases: [order(NOW - DAY)], live: true }) },
      NOW,
      false,
    );
    expect(level).toMatchObject({
      state: 'active',
      open: true,
      mark: 'purchase',
      validUntil: order(NOW - DAY).validUntil,
    });
  });

  it('is unavailable, never none, when the orders can’t be read or the read throws', async () => {
    for (const read of [async () => null, () => Promise.reject(new Error('down'))])
      await expect(readAdvancedLevel({ signedIn: async () => true, read }, NOW, false)).resolves.toEqual({
        state: 'unavailable',
        open: false,
      });
  });
});

describe('startAdvancedCheckout (#620)', () => {
  function setup(overrides: Partial<AdvancedCheckoutPorts> = {}) {
    const fake = fakePolarFetch({ url: 'http://127.0.0.1:4010' });
    const polar = polarApi({ baseUrl: fake.url, token: TEST_ACCESS_TOKEN, fetch: fake.fetch, timeoutMs: 50 });
    const claimFoundingSeat = vi.fn<AdvancedCheckoutPorts['claimFoundingSeat']>(async () => true);
    const ports: AdvancedCheckoutPorts = {
      read: async () => ({ purchases: [], live: true }),
      claimFoundingSeat,
      productFor: (kind) => (kind === 'full' ? 'prod_advanced' : 'prod_advanced_refresh'),
      foundingDiscountId: 'disc_advanced_founding',
      polar,
      urls: {
        success: 'https://xomoni.com/account/billing?checkout=done',
        back: 'https://xomoni.com/b',
        api: fake.url,
      },
      now: NOW,
      ...overrides,
    };
    const sent = () => fake.requests.map((request) => request.body as Record<string, unknown>);
    return { fake, ports, claimFoundingSeat, sent };
  }

  it('sells a first purchase at the founding price while a seat is held, for the account only', async () => {
    const { ports, sent, claimFoundingSeat } = setup();
    expect(await startAdvancedCheckout(ports, USER)).toMatchObject({
      ok: true,
      url: expect.stringMatching(/^http:\/\/127\.0\.0\.1:4010\/checkout\//),
    });
    expect(claimFoundingSeat).toHaveBeenCalledOnce();
    expect(sent()).toEqual([
      {
        products: ['prod_advanced'],
        external_customer_id: USER,
        success_url: 'https://xomoni.com/account/billing?checkout=done',
        return_url: 'https://xomoni.com/b',
        discount_id: 'disc_advanced_founding',
      },
    ]);
  });

  it('sells it at the full price once the founding seats are taken, or the seat can’t be asked for', async () => {
    for (const claim of [async () => false, async () => null, () => Promise.reject(new Error('down'))]) {
      const { ports, sent } = setup({ claimFoundingSeat: claim });
      expect(await startAdvancedCheckout(ports, USER)).toMatchObject({ ok: true });
      expect(sent()[0]).not.toHaveProperty('discount_id');
    }
  });

  it('asks for no seat when no founding discount is set', async () => {
    const { ports, claimFoundingSeat, sent } = setup({ foundingDiscountId: null });
    expect(await startAdvancedCheckout(ports, USER)).toMatchObject({ ok: true });
    expect(claimFoundingSeat).not.toHaveBeenCalled();
    expect(sent()[0]).not.toHaveProperty('discount_id');
  });

  it('sells a refresh, at its own product and never the founding price, once the level ran out', async () => {
    const bought = NOW - 200 * DAY;
    const { ports, sent, claimFoundingSeat } = setup({
      read: async () => ({ purchases: [order(bought)], live: true }),
    });
    expect(await startAdvancedCheckout(ports, USER)).toMatchObject({ ok: true });
    expect(claimFoundingSeat).not.toHaveBeenCalled();
    expect(sent()[0]).toMatchObject({ products: ['prod_advanced_refresh'] });
    expect(sent()[0]).not.toHaveProperty('discount_id');
  });

  it('sells nothing while the level is active, before sales open, or when the orders can’t be read', async () => {
    const active = setup({ read: async () => ({ purchases: [order(NOW - DAY)], live: true }) });
    expect(await startAdvancedCheckout(active.ports, USER)).toEqual({ ok: false, code: 'advanced_active' });
    const closed = setup({ read: async () => ({ purchases: [], live: false }) });
    expect(await startAdvancedCheckout(closed.ports, USER)).toEqual({ ok: false, code: 'not_live' });
    const unread = setup({ read: () => Promise.reject(new Error('down')) });
    expect(await startAdvancedCheckout(unread.ports, USER)).toEqual({ ok: false, code: 'unavailable' });
    for (const { fake, claimFoundingSeat } of [active, closed, unread]) {
      expect(fake.requests).toEqual([]);
      expect(claimFoundingSeat).not.toHaveBeenCalled();
    }
  });

  it('says payments aren’t set up without the product or Polar, and holds no seat then', async () => {
    const noProduct = setup({ productFor: () => null });
    expect(await startAdvancedCheckout(noProduct.ports, USER)).toEqual({ ok: false, code: 'not_configured' });
    const noPolar = setup({ polar: null });
    expect(await startAdvancedCheckout(noPolar.ports, USER)).toEqual({ ok: false, code: 'not_configured' });
    expect(noProduct.claimFoundingSeat).not.toHaveBeenCalled();
  });

  it('says Polar is unreachable or refused us, and never follows Polar’s answer off Polar', async () => {
    const down = setup();
    down.fake.failNext('server');
    expect(await startAdvancedCheckout(down.ports, USER)).toEqual({ ok: false, code: 'polar_unreachable' });
    const refused = setup();
    refused.fake.failNext('unauthorized');
    expect(await startAdvancedCheckout(refused.ports, USER)).toEqual({ ok: false, code: 'not_configured' });
    const evil = setup();
    evil.ports.polar = {
      ...evil.ports.polar!,
      createCheckout: async () => ({ ok: true, value: { url: 'https://evil.example/pay' } }),
    };
    expect(await startAdvancedCheckout(evil.ports, USER)).toEqual({ ok: false, code: 'polar_unreachable' });
  });
});
