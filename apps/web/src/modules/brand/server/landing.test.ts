import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeBrandStore } from '@test/fakes/brand';
import type { BrandStore } from '../application/ports';
import { BrandError } from '../domain/problems';
import { type LandingDeps, MAX_NEXT_LENGTH, handleLanding, landingTarget } from './landing';

vi.mock('@/shared/supabase/server', () => ({ createServerSupabase: vi.fn() }));
vi.mock('@/modules/auth/server/session', async () => {
  const { safeNextPath } = await import('@/modules/auth/domain/routes');
  return {
    LANDING_FROM_SIGN_IN: 'sign-in',
    currentAccountDates: vi.fn(),
    sameSitePath: safeNextPath,
    requireViewer: vi.fn(),
    currentViewer: vi.fn(),
  };
});

const SITE = 'https://xomoni.test';
const NOW = Date.parse('2026-12-02T10:00:00Z');
const JUST_SIGNED_UP = { createdAt: '2026-12-02T09:59:00Z', confirmedAt: '2026-12-02T09:59:30Z' };
const LONG_AGO = { createdAt: '2025-06-01T09:00:00Z', confirmedAt: '2025-06-01T09:02:00Z' };

/** A new account's request, with the brand book on and no brand profile yet, unless `over` says otherwise. */
function deps(
  over: Partial<LandingDeps> = {},
  store: BrandStore = fakeBrandStore({ profile: () => Promise.resolve(null) }),
) {
  return {
    active: vi.fn<LandingDeps['active']>(() => Promise.resolve(true)),
    account: vi.fn<LandingDeps['account']>(() => Promise.resolve(JUST_SIGNED_UP)),
    store: vi.fn<LandingDeps['store']>(() => Promise.resolve(store)),
    now: () => NOW,
    ...over,
  };
}

const land = (query: string, d: LandingDeps) => handleLanding(new NextRequest(`${SITE}/auth/landing${query}`), d);

/** Where a redirect response sends the browser. */
function location(response: Response): URL {
  const header = response.headers.get('location');
  expect(header).not.toBeNull();
  return new URL(header!);
}

describe('GET /auth/landing (#544, #565)', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  afterEach(() => error.mockClear());

  it('sends a new account home to the brand roadmap and records it as signed up, once', async () => {
    const store = fakeBrandStore({ profile: () => Promise.resolve(null) });
    const response = await land('', deps({}, store));

    expect(response.status).toBe(303);
    expect(location(response).href).toBe(`${SITE}/journey`);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(store.recordSignedUp).toHaveBeenCalledTimes(1);
  });

  it('keeps the page a new account asked for, such as /welcome from the extension, recording the sign-up', async () => {
    const store = fakeBrandStore({ profile: () => Promise.resolve(null) });
    const response = await land(`?next=${encodeURIComponent('/welcome')}`, deps({}, store));

    expect(location(response).href).toBe(`${SITE}/welcome`);
    expect(store.recordSignedUp).toHaveBeenCalledTimes(1);
  });

  it('sends a returning account home too, with no 30-minute rule, recording nothing', async () => {
    const store = fakeBrandStore({ profile: () => Promise.resolve(null) });
    const response = await land('', deps({ account: () => Promise.resolve(LONG_AGO) }, store));

    expect(location(response).href).toBe(`${SITE}/journey`);
    expect(store.recordSignedUp).not.toHaveBeenCalled();
  });

  it('sends an account that already has a brand profile home, recording nothing again', async () => {
    const store = fakeBrandStore();
    expect(location(await land('', deps({}, store))).href).toBe(`${SITE}/journey`);
    expect(store.recordSignedUp).not.toHaveBeenCalled();
  });

  it('keeps a page a returning account asked for, such as one of the dashboard’s places', async () => {
    const old = deps({ account: () => Promise.resolve(LONG_AGO) }, fakeBrandStore());
    const response = await land(`?next=${encodeURIComponent('/dashboard/reach?period=7d')}`, old);
    expect(location(response).href).toBe(`${SITE}/dashboard/reach?period=7d`);
  });

  it('reads nothing while the brand book is off: today’s landing exactly', async () => {
    const d = deps({ active: () => Promise.resolve(false) });
    expect(location(await land('', d)).href).toBe(`${SITE}/dashboard`);
    expect(location(await land(`?next=${encodeURIComponent('/connect')}`, d)).href).toBe(`${SITE}/connect`);
    expect(d.account).not.toHaveBeenCalled();
    expect(d.store).not.toHaveBeenCalled();
  });

  it('sends a visitor who isn’t signed in, or still owes a code, on to the page, which checks the session', async () => {
    const d = deps({ account: () => Promise.resolve(null) });
    expect(location(await land('', d)).href).toBe(`${SITE}/dashboard`);
    expect(location(await land(`?next=${encodeURIComponent('/tests')}`, d)).href).toBe(`${SITE}/tests`);
    expect(d.store).not.toHaveBeenCalled();
  });

  it.each([
    ['an absolute URL', 'https://evil.example/phish'],
    ['a protocol-relative URL', '//evil.example'],
    ['a backslash trick', '/\\evil.example'],
    ['a path that becomes protocol-relative', '/.//evil.example'],
    ['an encoded protocol-relative path', '/%2F%2Fevil.example'],
    ['a javascript: URL', 'javascript:alert(1)'],
    ['a relative path', 'evil.example'],
    ['an empty next', ''],
  ])('never leaves the site for %s', async (_name, next) => {
    for (const d of [deps(), deps({ account: () => Promise.resolve(LONG_AGO) })]) {
      const target = location(await land(`?next=${encodeURIComponent(next)}`, d));
      expect(target.origin).toBe(SITE);
      expect(['/journey', '/%2F%2Fevil.example']).toContain(target.pathname);
    }
  });

  it('sends home any account whose next leaves the site, as one that asked for no page', async () => {
    expect(location(await land(`?next=${encodeURIComponent('//evil.example')}`, deps())).href).toBe(`${SITE}/journey`);
  });

  it('treats a next longer than it follows as no page asked for', async () => {
    const long = `/connect?x=${'a'.repeat(MAX_NEXT_LENGTH)}`;
    expect(location(await land(`?next=${encodeURIComponent(long)}`, deps())).href).toBe(`${SITE}/journey`);
    const old = deps({ account: () => Promise.resolve(LONG_AGO) });
    expect(location(await land(`?next=${encodeURIComponent(long)}`, old)).href).toBe(`${SITE}/journey`);
  });

  it('redirects on the request’s own origin, whatever the Host claims', async () => {
    const response = await handleLanding(new NextRequest('http://localhost:3000/auth/landing'), deps());
    expect(location(response).href).toBe('http://localhost:3000/journey');
  });

  it('lands home when the brand profile can’t be read, and says why in the logs', async () => {
    const store = fakeBrandStore({ profile: () => Promise.reject(new BrandError('failed', 'brand_profiles: down')) });
    expect(location(await land('', deps({}, store))).href).toBe(`${SITE}/journey`);
    expect(error).toHaveBeenCalledWith('brand: landing', 'failed', 'brand_profiles: down');
  });

  it('still lands home when the sign-up can’t be recorded', async () => {
    const store = fakeBrandStore({
      profile: () => Promise.resolve(null),
      recordSignedUp: () => Promise.reject(new BrandError('signed_out', 'brand_record_event: Sign in first.')),
    });
    expect(location(await land('', deps({}, store))).href).toBe(`${SITE}/journey`);
    expect(error).toHaveBeenCalledWith('brand: landing', 'signed_out', 'brand_record_event: Sign in first.');
  });

  it('never fails a landing, even when the session can’t be read: the page asked for, or home', async () => {
    const d = deps({ account: () => Promise.reject(new Error('Auth is down')) });
    const response = await land(`?next=${encodeURIComponent('/connect')}`, d);
    expect(location(response).href).toBe(`${SITE}/connect`);
    expect(error).toHaveBeenCalledWith('brand: landing', 'failed', 'Auth is down');
    expect(location(await land('', d)).href).toBe(`${SITE}/journey`);
  });

  it('lands a password sign-in home, reading and recording nothing (#565)', async () => {
    const store = fakeBrandStore({ profile: () => Promise.resolve(null) });
    const d = deps({}, store);
    expect(location(await land('?from=sign-in', d)).href).toBe(`${SITE}/journey`);
    expect(d.account).not.toHaveBeenCalled();
    expect(d.store).not.toHaveBeenCalled();
    expect(store.recordSignedUp).not.toHaveBeenCalled();
    // A page it asked for still wins, and a next off the site is still no page.
    const asked = `?from=sign-in&next=${encodeURIComponent('/dashboard/reach')}`;
    expect(location(await land(asked, d)).href).toBe(`${SITE}/dashboard/reach`);
    const evil = `?from=sign-in&next=${encodeURIComponent('//evil.example')}`;
    expect(location(await land(evil, d)).href).toBe(`${SITE}/journey`);
  });

  it('lands a password sign-in on the dashboard while the brand book is off, as before', async () => {
    const d = deps({ active: () => Promise.resolve(false) });
    expect(location(await land('?from=sign-in', d)).href).toBe(`${SITE}/dashboard`);
  });

  it('records a sign-up for any other mark, or none: only `sign-in` skips it', async () => {
    const store = fakeBrandStore({ profile: () => Promise.resolve(null) });
    expect(location(await land('?from=elsewhere', deps({}, store))).href).toBe(`${SITE}/journey`);
    expect(store.recordSignedUp).toHaveBeenCalledTimes(1);
  });

  it('goes on to next when the switch itself can’t be read, as while it is off', async () => {
    const d = deps({ active: () => Promise.reject(new Error('cookies unavailable')) });
    expect(location(await land('', d)).href).toBe(`${SITE}/dashboard`);
    expect(d.account).not.toHaveBeenCalled();
  });
});

describe('landingTarget (#544)', () => {
  it('uses the request’s own switch, account and store by default', async () => {
    const { currentAccountDates } = await import('@/modules/auth/server/session');
    vi.mocked(currentAccountDates).mockResolvedValue(null);
    // The switch reads the request's cookies, which a unit test doesn't have: it says the landing failed, and lands.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await landingTarget(null)).toBe('/dashboard');
  });
});
