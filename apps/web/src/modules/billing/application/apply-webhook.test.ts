import { TEST_PRODUCTS, orderEvent, signTestEvent, subscriptionEvent } from '@test/fakes/polar';
import { describe, expect, it, vi } from 'vitest';
import type { AdvancedChange, BillingChange, Catalog } from '../domain/polar-event';
import { MAX_WEBHOOK_BODY, type StoreResult, type WebhookPorts, applyWebhook } from './apply-webhook';

const USER = '00000000-0000-4000-a000-0000000000b1';
const CATALOG: Catalog = {
  products: new Map([[TEST_PRODUCTS.POLAR_PRODUCT_PLUS_MONTHLY, { tier: 'plus', source: 'subscription' }]]),
  foundingDiscountId: null,
  advanced: new Map([[TEST_PRODUCTS.POLAR_PRODUCT_ADVANCED, 'full']]),
  advancedFoundingDiscountId: null,
};

/** Ports whose signature check says `signed`, and whose store answers `stored` (or throws). */
function ports({ signed = true, stored = 'applied' }: { signed?: boolean; stored?: StoreResult | Error } = {}) {
  const applied: [string, BillingChange][] = [];
  const advanced: [string, AdvancedChange][] = [];
  const verify = vi.fn<WebhookPorts['verify']>(async () =>
    signed ? { ok: true, id: 'msg_1', timestamp: 1 } : { ok: false, reason: 'bad-signature' },
  );
  const apply = vi.fn<WebhookPorts['apply']>(async (id, change) => {
    if (stored instanceof Error) throw stored;
    applied.push([id, change]);
    return stored;
  });
  const applyAdvanced = vi.fn<WebhookPorts['applyAdvanced']>(async (id, change) => {
    if (stored instanceof Error) throw stored;
    advanced.push([id, change]);
    return stored;
  });
  return {
    ports: { verify, apply, applyAdvanced, catalog: CATALOG } satisfies WebhookPorts,
    applied,
    advanced,
    verify,
    apply,
    applyAdvanced,
  };
}

const body = (event: unknown) => (typeof event === 'string' ? event : JSON.stringify(event));
const active = body(subscriptionEvent('subscription.active', USER));
const headers = new Headers(signTestEvent(active).headers);

describe('applyWebhook (#421, ADR-0042)', () => {
  it('applies a signed subscription event, by its webhook id', async () => {
    const { ports: p, applied } = ports();
    await expect(applyWebhook(p, headers, active)).resolves.toEqual({
      status: 200,
      outcome: 'applied',
      webhookId: 'msg_1',
      type: 'subscription.active',
    });
    expect(applied).toHaveLength(1);
    expect(applied[0]![0]).toBe('msg_1');
    expect(applied[0]![1]).toMatchObject({ userId: USER, tier: 'plus', status: 'active' });
  });

  it('writes an order of the advanced level to its own writer, never to the plan’s (#620)', async () => {
    const { ports: p, applied, advanced } = ports();
    const paid = body(orderEvent('order.paid', USER, { productId: TEST_PRODUCTS.POLAR_PRODUCT_ADVANCED }));
    await expect(applyWebhook(p, headers, paid)).resolves.toEqual({
      status: 200,
      outcome: 'applied',
      webhookId: 'msg_1',
      type: 'order.paid',
    });
    expect(applied).toEqual([]);
    expect(advanced).toHaveLength(1);
    expect(advanced[0]![1]).toMatchObject({ userId: USER, kind: 'full', refunded: false });
  });

  it('answers 200 to a repeated advanced order, and 500 when its writer fails (#620)', async () => {
    const paid = body(orderEvent('order.paid', USER, { productId: TEST_PRODUCTS.POLAR_PRODUCT_ADVANCED }));
    await expect(applyWebhook(ports({ stored: 'ignored' }).ports, headers, paid)).resolves.toMatchObject({
      status: 200,
      outcome: 'ignored',
    });
    await expect(applyWebhook(ports({ stored: new Error('down') }).ports, headers, paid)).resolves.toMatchObject({
      status: 500,
      outcome: 'database_error',
      type: 'order.paid',
    });
  });

  it('answers 200 to a repeat and to an older event, which the store left alone', async () => {
    for (const stored of ['ignored', 'stale'] as const) {
      const { ports: p } = ports({ stored });
      await expect(applyWebhook(p, headers, active)).resolves.toMatchObject({ status: 200, outcome: stored });
    }
  });

  it('refuses a bad signature with 401, before it reads the body', async () => {
    const { ports: p, apply } = ports({ signed: false });
    const parse = vi.spyOn(JSON, 'parse');
    await expect(applyWebhook(p, headers, active)).resolves.toEqual({
      status: 401,
      outcome: 'bad_signature',
      webhookId: null,
      type: null,
    });
    expect(parse).not.toHaveBeenCalled();
    expect(apply).not.toHaveBeenCalled();
    parse.mockRestore();
  });

  it('refuses a body over the limit with 413, without checking it', async () => {
    const { ports: p, verify } = ports();
    await expect(applyWebhook(p, headers, 'x'.repeat(MAX_WEBHOOK_BODY + 1))).resolves.toMatchObject({
      status: 413,
      outcome: 'too_large',
    });
    expect(verify).not.toHaveBeenCalled();
  });

  it('refuses a signed body that is not JSON, or not one of Polar’s events, with 400', async () => {
    for (const raw of ['{not json', body({ hello: 'world' }), body({ type: 'subscription.active', data: { id: 1 } })]) {
      const { ports: p, apply } = ports();
      await expect(applyWebhook(p, headers, raw)).resolves.toMatchObject({ status: 400, outcome: 'malformed' });
      expect(apply).not.toHaveBeenCalled();
    }
  });

  it('answers 202 to an event no plan depends on, and writes nothing', async () => {
    const { ports: p, apply } = ports();
    await expect(applyWebhook(p, headers, body({ type: 'checkout.created', data: {} }))).resolves.toEqual({
      status: 202,
      outcome: 'skipped:type',
      webhookId: 'msg_1',
      type: 'checkout.created',
    });
    await expect(applyWebhook(p, headers, body(subscriptionEvent('subscription.active', null)))).resolves.toMatchObject(
      { status: 202, outcome: 'skipped:no_account' },
    );
    expect(apply).not.toHaveBeenCalled();
  });

  it('answers 500 when the database fails, so Polar sends the event again', async () => {
    const { ports: p } = ports({ stored: new Error('connection refused') });
    await expect(applyWebhook(p, headers, active)).resolves.toEqual({
      status: 500,
      outcome: 'database_error',
      webhookId: 'msg_1',
      type: 'subscription.active',
    });
  });
});
