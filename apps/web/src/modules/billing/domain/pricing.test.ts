import { describe, expect, it } from 'vitest';
import type { PlanView } from './plan';
import { PLAN_CARDS, PRICING_PAGE, currentTier, freeAction, offerFor, priceText } from './pricing';

const FREE: PlanView = { state: 'known', tier: 'free', status: null, validUntil: null, live: true };

describe('/pricing’s plans and their rule (#688)', () => {
  it('has Free, Plus and Pro, in that order, at the placeholder prices, from this one module', () => {
    expect(PLAN_CARDS.map((card) => [card.name, priceText(card.price), card.price.per])).toEqual([
      ['Free', '$0', null],
      ['Plus', '$9', 'month'],
      ['Pro', '$19', 'month'],
    ]);
    expect(PLAN_CARDS.map((card) => card.tier)).toEqual(['free', 'plus', 'pro']);
  });

  it('says what each plan includes, as the approved page does', () => {
    expect(PLAN_CARDS[0].includes).toEqual([
      'Discovery, the basic level',
      'Your brand at a glance',
      'Your data stays yours: export or delete it any time',
    ]);
    expect(PLAN_CARDS[1].includes).toEqual([
      'Discovery in full, every layer',
      'All 20 sections, written with our brand AI',
      'Versions, and a PDF to keep',
    ]);
    expect(PLAN_CARDS[2].includes).toEqual(['Everything in Plus', 'Footprint', 'Planning']);
  });

  it('puts one plan first, Plus, with a tag that claims nobody’s choice', () => {
    expect(PLAN_CARDS.filter((card) => card.tag).map((card) => card.tier)).toEqual(['plus']);
    // Before sales open nobody has chosen a plan: no "most chosen", "popular" or "best-selling".
    for (const card of PLAN_CARDS) expect(card.tag ?? '').not.toMatch(/most|popular|best|chosen|loved/i);
  });

  it('keeps what stays free and the payment line in its words, with no tax or date promised', () => {
    expect(PRICING_PAGE.alwaysFree.title).toBe('Always free, on every plan');
    expect(PRICING_PAGE.payment).toBe(
      'Payments by Polar. The price, with any tax where you live, is shown before you pay.',
    );
    expect(PRICING_PAGE.description.length).toBeLessThan(160);
    expect(JSON.stringify(PRICING_PAGE)).not.toMatch(/202\d|guarantee/i);
  });

  it('offers nothing to buy before sales open, or when it couldn’t tell whether they are', () => {
    expect(offerFor({ state: 'signed_out', live: false })).toBe('closed');
    expect(offerFor({ ...FREE, live: false })).toBe('closed');
    expect(offerFor({ ...FREE, tier: 'plus', status: 'active', live: false })).toBe('closed');
    expect(offerFor({ state: 'signed_out', live: null })).toBe('unavailable');
    expect(offerFor({ state: 'unavailable', live: null })).toBe('unavailable');
  });

  it('once sales are open: a visitor signs in, Free buys, and a person who pays manages their plan', () => {
    expect(offerFor({ state: 'signed_out', live: true })).toBe('sign_in');
    expect(offerFor(FREE)).toBe('buy');
    expect(offerFor({ ...FREE, tier: 'plus', status: 'active' })).toBe('manage');
    expect(offerFor({ ...FREE, tier: 'pro', status: 'canceled' })).toBe('manage');
  });

  it('marks the plan a person is on, never a visitor’s or a plan that couldn’t be read', () => {
    expect(currentTier(FREE)).toBe('free');
    expect(currentTier({ ...FREE, tier: 'pro', status: 'active' })).toBe('pro');
    expect(currentTier({ state: 'signed_out', live: true })).toBeNull();
    expect(currentTier({ state: 'unavailable', live: null })).toBeNull();
  });

  it('sends a visitor to sign up from Free, and anyone signed in to their dashboard', () => {
    expect(freeAction({ state: 'signed_out', live: false })).toEqual({ label: 'Create your account', href: '/signup' });
    expect(freeAction(FREE)).toEqual({ label: 'Go to your dashboard', href: '/dashboard' });
    expect(freeAction({ state: 'unavailable', live: null })).toEqual({
      label: 'Go to your dashboard',
      href: '/dashboard',
    });
  });
});
