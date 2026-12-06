import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { NextRequest, NextResponse } from 'next/server';
import { describe, expect, it, vi } from 'vitest';
import { ROUTES, isGuestOnly, requiresSession } from '@/modules/auth/domain/routes';
import { updateSession } from '@/modules/auth/server/proxy';
import { config, proxy } from './proxy';

vi.mock('@/modules/auth/server/proxy', () => ({ updateSession: vi.fn() }));

const runsOn = (url: string) => unstable_doesMiddlewareMatch({ config, url });

describe('proxy', () => {
  it('hands every matched request to the auth module’s session refresh', async () => {
    const response = NextResponse.next();
    vi.mocked(updateSession).mockResolvedValue(response);
    const request = new NextRequest('https://xomoni.test/dashboard');

    expect(await proxy(request)).toBe(response);
    expect(updateSession).toHaveBeenCalledWith(request, { superadminsOnly: false });
  });

  it('runs on every page that needs a session and every guest-only page', () => {
    const guarded = Object.values(ROUTES).filter((path) => requiresSession(path) || isGuestOnly(path));

    expect(guarded.length).toBeGreaterThan(0);
    for (const path of guarded) expect(runsOn(path), path).toBe(true);
  });

  it('runs on the two-step code page, so its session is fresh when it asks for the code (#173)', () => {
    expect(runsOn(ROUTES.twoFactor)).toBe(true);
  });

  it.each(['/dashboard/devices', '/dashboard/jobs/j1', '/account/security'])(
    'runs on the protected sub-page %s',
    (path) => {
      expect(runsOn(path)).toBe(true);
    },
  );

  it('answers a brand page with the site’s 404 while the brand book is off, before the session (#541)', async () => {
    vi.mocked(updateSession).mockClear();
    vi.stubEnv('BRAND_BOOK', '');
    try {
      const response = await proxy(new NextRequest('https://xomoni.test/brand/start'));
      expect(new URL(response.headers.get('x-middleware-rewrite') ?? '').pathname).toBe('/_brand-not-found');
      expect(updateSession).not.toHaveBeenCalled();
      vi.stubEnv('BRAND_BOOK', 'on');
      const on = NextResponse.next();
      vi.mocked(updateSession).mockResolvedValue(on);
      expect(await proxy(new NextRequest('https://xomoni.test/brand/start'))).toBe(on);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('keeps a brand page for super-admins only while the brand book is in preview, and nothing else (#564)', async () => {
    vi.mocked(updateSession).mockClear();
    vi.stubEnv('BRAND_BOOK', 'preview');
    try {
      const next = NextResponse.next();
      vi.mocked(updateSession).mockResolvedValue(next);
      const brand = new NextRequest('https://xomoni.test/brand/start');
      expect(await proxy(brand)).toBe(next);
      expect(updateSession).toHaveBeenLastCalledWith(brand, { superadminsOnly: true });
      const dashboard = new NextRequest('https://xomoni.test/dashboard');
      await proxy(dashboard);
      expect(updateSession).toHaveBeenLastCalledWith(dashboard, { superadminsOnly: false });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it.each(['/brand', '/brand/start', '/brand/tests', '/brand/tests/s1/results'])(
    'runs on the brand page %s',
    (path) => {
      expect(runsOn(path)).toBe(true);
    },
  );

  it.each(['/', '/privacy', '/terms', '/auth/callback', '/auth/confirm', '/auth/signout', '/dashboards'])(
    'leaves %s alone, so marketing pages stay static and auth routes do their own checks',
    (path) => {
      expect(runsOn(path)).toBe(false);
    },
  );
});
