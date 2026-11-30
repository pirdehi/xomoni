import { FEATURES } from '@xomoni/entitlements';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanView } from '../domain/plan';

const viewer = vi.fn<() => Promise<unknown>>();
const rpc = vi.fn<(name: string) => Promise<unknown>>();
vi.mock('@/modules/auth/server/session', () => ({ currentViewer: () => viewer() }));
vi.mock('@/shared/supabase/server', () => ({ createServerSupabase: async () => ({ rpc }) }));

const { accessFor, currentPlan, featureAccess, websitePaywall } = await import('./plan');

const NOW = Date.parse('2026-12-01T12:00:00Z');
const ON = { paywall: 'on', pricing: true } as const;

/** A plan the database answered, as `currentPlan()` gives it. */
const known = (tier: 'free' | 'plus' | 'pro', live: boolean, over: Partial<PlanView> = {}): PlanView =>
  ({
    state: 'known',
    tier,
    status: tier === 'free' ? null : 'active',
    validUntil: tier === 'free' ? null : new Date('2026-12-24T00:00:00Z'),
    live,
    ...over,
  }) as PlanView;

/** `my_entitlement()`'s answer for a plan and the switch. */
const answer = (tier: string, live: boolean) => ({
  data: {
    entitlement: { tier, status: tier === 'free' ? null : 'active', valid_until: null },
    billing_live: live,
  },
  error: null,
});

describe('currentPlan (#421, CB.2.5)', () => {
  beforeEach(() => {
    viewer.mockReset();
    rpc.mockReset();
  });

  it('reads no plan for a visitor, only whether sales are open', async () => {
    viewer.mockResolvedValue(null);
    rpc.mockResolvedValue({ data: false, error: null });
    await expect(currentPlan()).resolves.toEqual({ state: 'signed_out', live: false });
    expect(rpc).toHaveBeenCalledWith('billing_live');
    expect(rpc).not.toHaveBeenCalledWith('my_entitlement');
  });

  it('reads the signed-in person’s own plan with their session', async () => {
    viewer.mockResolvedValue({ id: 'u1' });
    rpc.mockResolvedValue({
      data: {
        entitlement: { tier: 'plus', status: 'active', valid_until: '2026-12-24T00:00:00+00:00' },
        billing_live: false,
      },
      error: null,
    });
    await expect(currentPlan()).resolves.toEqual({
      state: 'known',
      tier: 'plus',
      status: 'active',
      validUntil: new Date('2026-12-24T00:00:00Z'),
      live: false,
    });
    expect(rpc).toHaveBeenCalledWith('my_entitlement');
  });

  it('says it couldn’t check when Supabase fails', async () => {
    viewer.mockResolvedValue({ id: 'u1' });
    rpc.mockResolvedValue({ data: null, error: { message: 'fetch failed' } });
    await expect(currentPlan()).resolves.toEqual({ state: 'unavailable', live: null });
  });
});

describe('accessFor: a paid part of the website, as the extension decides it (#423, CB.4.4)', () => {
  it('opens every plan’s part before sales open, marked as a preview', () => {
    for (const tier of ['free', 'plus', 'pro'] as const)
      expect(accessFor(known(tier, false), 'reach-website', NOW, ON)).toEqual({
        open: true,
        mark: 'preview',
        needs: 'plus',
      });
  });

  it('opens for Plus and Pro once sales are open, marked with the plan', () => {
    expect(accessFor(known('plus', true), 'reach-website', NOW, ON)).toEqual({
      open: true,
      mark: 'plan',
      needs: 'plus',
    });
    expect(accessFor(known('pro', true), 'reach-website', NOW, ON)).toEqual({
      open: true,
      mark: 'plan',
      needs: 'plus',
    });
    // A plan canceled at the period's end, or whose payment Polar retries, counts until the database says it ended.
    expect(accessFor(known('plus', true, { status: 'canceled' }), 'reach-website', NOW, ON).open).toBe(true);
    expect(accessFor(known('plus', true, { status: 'past_due' }), 'reach-website', NOW, ON).open).toBe(true);
  });

  it('closes for Free once sales are open, linking to /pricing only while it is shown', () => {
    expect(accessFor(known('free', true), 'reach-website', NOW, ON)).toEqual({
      open: false,
      reason: 'plan',
      needs: 'plus',
      pricing: true,
    });
    expect(accessFor(known('free', true), 'reach-website', NOW, { paywall: 'on', pricing: false })).toMatchObject({
      open: false,
      pricing: false,
    });
    // A plan that was revoked or ran out: the database's tier is already Free, whatever its old status says.
    expect(accessFor(known('free', true, { status: 'revoked' }), 'reach-website', NOW, ON).open).toBe(false);
  });

  it('never opens a plan it couldn’t read, and never calls it Free', () => {
    const unavailable: PlanView = { state: 'unavailable', live: null };
    expect(accessFor(unavailable, 'reach-website', NOW, ON)).toEqual({
      open: false,
      reason: 'unavailable',
      needs: 'plus',
      pricing: true,
    });
  });

  it('opens nothing as a preview when whether sales are open couldn’t be read', () => {
    expect(accessFor({ state: 'signed_out', live: null }, 'reach-website', NOW, ON)).toMatchObject({
      open: false,
      reason: 'unavailable',
    });
    expect(accessFor({ state: 'signed_out', live: true }, 'reach-website', NOW, ON)).toMatchObject({
      open: false,
      reason: 'plan',
    });
    expect(accessFor({ state: 'signed_out', live: false }, 'reach-website', NOW, ON)).toMatchObject({
      open: true,
      mark: 'preview',
    });
  });

  it('opens everything, with no mark, without the paywall, even a plan it couldn’t read', () => {
    const off = { paywall: 'off', pricing: true } as const;
    expect(accessFor(known('free', true), 'reach-website', NOW, off)).toEqual({
      open: true,
      mark: null,
      needs: 'plus',
    });
    expect(accessFor({ state: 'unavailable', live: null }, 'reach-website', NOW, off)).toMatchObject({
      open: true,
      mark: null,
    });
  });

  it('keeps a feature the list doesn’t know closed once sales are open', () => {
    // A forged or stale feature name never opens: the list in @xomoni/entitlements is the only one.
    const unknown = 'reach-everything' as unknown as 'reach-website';
    expect(accessFor(known('pro', true), unknown, NOW, ON)).toMatchObject({ open: false, reason: 'plan' });
  });

  it('marks every part of Reach with the website’s one check: they all need Plus, as Reach on xomoni.com does', () => {
    expect(FEATURES['reach-website']).toBe('plus');
    for (const feature of ['reach-history', 'reach-compare', 'reach-suspects'] as const)
      expect(FEATURES[feature]).toBe(FEATURES['reach-website']);
  });
});

describe('websitePaywall', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('is on unless the server says XOMONI_PAYWALL=off', () => {
    vi.stubEnv('XOMONI_PAYWALL', undefined);
    expect(websitePaywall()).toBe('on');
    vi.stubEnv('XOMONI_PAYWALL', ' OFF ');
    expect(websitePaywall()).toBe('off');
    expect(websitePaywall({ XOMONI_PAYWALL: 'no' })).toBe('on');
  });
});

describe('featureAccess (#423, CB.4.4)', () => {
  beforeEach(() => {
    viewer.mockReset();
    rpc.mockReset();
    vi.stubEnv('XOMONI_PAYWALL', undefined);
    vi.stubEnv('BILLING_PAGES', '1');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('decides from the plan the server reads with the person’s own session', async () => {
    viewer.mockResolvedValue({ id: 'u1' });
    rpc.mockResolvedValue(answer('free', true));
    await expect(featureAccess('reach-website')).resolves.toEqual({
      open: false,
      reason: 'plan',
      needs: 'plus',
      pricing: true,
    });
    expect(rpc).toHaveBeenCalledWith('my_entitlement');
    rpc.mockResolvedValue(answer('plus', true));
    await expect(featureAccess('reach-website')).resolves.toEqual({ open: true, mark: 'plan', needs: 'plus' });
    rpc.mockResolvedValue(answer('free', false));
    await expect(featureAccess('reach-website')).resolves.toEqual({ open: true, mark: 'preview', needs: 'plus' });
  });

  it('closes, unchecked, when Supabase fails, and links nowhere while /pricing is hidden', async () => {
    vi.stubEnv('BILLING_PAGES', undefined);
    viewer.mockResolvedValue({ id: 'u1' });
    rpc.mockResolvedValue({ data: null, error: { message: 'fetch failed' } });
    await expect(featureAccess('reach-website')).resolves.toEqual({
      open: false,
      reason: 'unavailable',
      needs: 'plus',
      pricing: false,
    });
  });

  it('opens everything on a server without the paywall', async () => {
    vi.stubEnv('XOMONI_PAYWALL', 'off');
    viewer.mockResolvedValue({ id: 'u1' });
    rpc.mockResolvedValue(answer('free', true));
    await expect(featureAccess('reach-website')).resolves.toEqual({ open: true, mark: null, needs: 'plus' });
  });
});
