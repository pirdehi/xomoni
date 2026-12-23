import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { NextRequest, NextResponse } from 'next/server';
import { describe, expect, it, vi } from 'vitest';
import { BRAND_PAGE_PREFIXES, ROUTES, isGuestOnly, requiresSession } from '@/modules/auth/domain/routes';
import { BRAND_PAGE_ROOTS, BRAND_ROUTES, isBrandPath } from '@/modules/brand/domain/routes';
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
      const response = await proxy(new NextRequest('https://xomoni.test/start'));
      expect(new URL(response.headers.get('x-middleware-rewrite') ?? '').pathname).toBe('/_brand-not-found');
      expect(updateSession).not.toHaveBeenCalled();
      vi.stubEnv('BRAND_BOOK', 'on');
      const on = NextResponse.next();
      vi.mocked(updateSession).mockResolvedValue(on);
      expect(await proxy(new NextRequest('https://xomoni.test/start'))).toBe(on);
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
      const brand = new NextRequest('https://xomoni.test/start');
      expect(await proxy(brand)).toBe(next);
      expect(updateSession).toHaveBeenLastCalledWith(brand, { superadminsOnly: true });
      const dashboard = new NextRequest('https://xomoni.test/dashboard');
      await proxy(dashboard);
      expect(updateSession).toHaveBeenLastCalledWith(dashboard, { superadminsOnly: false });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it.each(['/journey', '/start', '/tests', '/tests/s1/results'])('runs on the brand page %s', (path) => {
    expect(runsOn(path)).toBe(true);
  });

  it('knows the same brand pages as the brand module, the session’s guard and its own matcher (#765)', () => {
    expect([...BRAND_PAGE_PREFIXES].sort()).toEqual([...BRAND_PAGE_ROOTS].sort());
    const matched = config.matcher.filter((entry) => entry.endsWith('/:path*')).map((entry) => entry.slice(0, -7));
    for (const root of BRAND_PAGE_ROOTS) {
      expect(matched, root).toContain(root);
      expect(runsOn(root), root).toBe(true);
      expect(runsOn(`${root}/x/y`), root).toBe(true);
      expect(requiresSession(root), root).toBe(true);
      expect(isBrandPath(root), root).toBe(true);
    }
  });

  it.each(Object.values(BRAND_ROUTES).filter((path) => !path.startsWith('/privacy')))(
    'guards every brand page, %s included, with the brand book’s switch and the session (#765)',
    (path) => {
      const pathname = path.split('?')[0] ?? path;
      expect(runsOn(path)).toBe(true);
      expect(isBrandPath(pathname)).toBe(true);
      expect(requiresSession(pathname)).toBe(true);
    },
  );

  it('answers Cloud at /cloud with the site’s 404 while the brand book is off, and lets it through when on (#765)', async () => {
    vi.mocked(updateSession).mockClear();
    vi.stubEnv('BRAND_BOOK', '');
    try {
      const response = await proxy(new NextRequest('https://xomoni.test/cloud'));
      expect(new URL(response.headers.get('x-middleware-rewrite') ?? '').pathname).toBe('/_brand-not-found');
      expect(updateSession).not.toHaveBeenCalled();
      vi.stubEnv('BRAND_BOOK', 'on');
      const on = NextResponse.next();
      vi.mocked(updateSession).mockResolvedValue(on);
      expect(await proxy(new NextRequest('https://xomoni.test/cloud'))).toBe(on);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it.each(['/brand', '/brand/cloud', '/journeys', '/clouds', '/rate/abc', '/brand-kit/xomoni-mark-colour.svg'])(
    'leaves %s alone: an old address redirects before the proxy, and a look-alike is no brand page (#765)',
    (path) => {
      expect(runsOn(path)).toBe(false);
    },
  );

  it.each(['/', '/privacy', '/terms', '/auth/callback', '/auth/confirm', '/auth/signout', '/dashboards'])(
    'leaves %s alone, so marketing pages stay static and auth routes do their own checks',
    (path) => {
      expect(runsOn(path)).toBe(false);
    },
  );
});
