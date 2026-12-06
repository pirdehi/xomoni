import { describe, expect, it } from 'vitest';
import { CLOCK_SKEW_MS, DEFAULT_LANDING, NEW_ACCOUNT_WINDOW_MS, isNewAccount, landingFor } from './landing';
import { BRAND_CONSENT_VERSION, type BrandProfile } from './start';

const NOW = Date.parse('2026-12-02T10:00:00Z');
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const MINUTE = 60_000;
const LANDED: BrandProfile = {
  goal: null,
  role: null,
  careerStage: null,
  stage: 'signed_up',
  consentAt: null,
  consentVersion: null,
};

describe('a new account (#544)', () => {
  it('is one whose email was confirmed just now and that has no brand profile', () => {
    // An email sign-up, made an hour ago and confirmed now: the confirmation is its first sign-in.
    expect(isNewAccount({ createdAt: ago(60 * MINUTE), confirmedAt: ago(2_000) }, null, NOW)).toBe(true);
    // Google's first sign-in makes the account and confirms its email at once.
    expect(isNewAccount({ createdAt: ago(1_000), confirmedAt: ago(1_000) }, null, NOW)).toBe(true);
  });

  it('counts up to the window’s end, and not a moment after', () => {
    expect(isNewAccount({ createdAt: ago(0), confirmedAt: ago(NEW_ACCOUNT_WINDOW_MS) }, null, NOW)).toBe(true);
    expect(isNewAccount({ createdAt: ago(0), confirmedAt: ago(NEW_ACCOUNT_WINDOW_MS + 1) }, null, NOW)).toBe(false);
  });

  it('is not a returning account, whose email was confirmed long ago', () => {
    expect(isNewAccount({ createdAt: ago(400 * MINUTE), confirmedAt: ago(390 * MINUTE) }, null, NOW)).toBe(false);
  });

  it('is not an account that already has a brand profile, even one only recorded as signed up', () => {
    const fresh = { createdAt: ago(MINUTE), confirmedAt: ago(MINUTE) };
    expect(isNewAccount(fresh, LANDED, NOW)).toBe(false);
    expect(
      isNewAccount(
        fresh,
        { ...LANDED, stage: 'started', consentAt: ago(0), consentVersion: BRAND_CONSENT_VERSION },
        NOW,
      ),
    ).toBe(false);
  });

  it('uses the account’s creation without a confirmation date', () => {
    expect(isNewAccount({ createdAt: ago(MINUTE), confirmedAt: null }, null, NOW)).toBe(true);
    expect(isNewAccount({ createdAt: ago(NEW_ACCOUNT_WINDOW_MS * 2), confirmedAt: null }, null, NOW)).toBe(false);
  });

  it('allows Supabase’s clock to run a little ahead of ours, but no more', () => {
    expect(isNewAccount({ createdAt: ago(0), confirmedAt: ago(-CLOCK_SKEW_MS) }, null, NOW)).toBe(true);
    expect(isNewAccount({ createdAt: ago(0), confirmedAt: ago(-CLOCK_SKEW_MS - 1) }, null, NOW)).toBe(false);
  });

  it('is not new when a date can’t be read', () => {
    expect(isNewAccount({ createdAt: 'yesterday', confirmedAt: null }, null, NOW)).toBe(false);
    expect(isNewAccount({ createdAt: ago(0), confirmedAt: '' }, null, NOW)).toBe(false);
  });
});

describe('where a sign-in lands: the brand roadmap is home (#565)', () => {
  it('sends a sign-in that asked for no page to the roadmap, new account or not', () => {
    expect(DEFAULT_LANDING).toBe('/dashboard');
    expect(landingFor('/dashboard')).toBe('/brand');
  });

  it('keeps a page the sign-in asked for, such as /connect or /welcome from the extension', () => {
    expect(landingFor('/connect')).toBe('/connect');
    expect(landingFor('/welcome')).toBe('/welcome');
    expect(landingFor('/brand/start')).toBe('/brand/start');
    expect(landingFor('/account')).toBe('/account');
  });

  it('treats only the dashboard itself as no page: one of its places, or a query, is a page asked for', () => {
    expect(landingFor('/dashboard/reach?period=7d')).toBe('/dashboard/reach?period=7d');
    expect(landingFor('/dashboard?account=ada')).toBe('/dashboard?account=ada');
    expect(landingFor('/dashboard/')).toBe('/dashboard/');
  });
});
