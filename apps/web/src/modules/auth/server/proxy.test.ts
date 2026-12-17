import type { CookieMethodsServer } from '@supabase/ssr';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { updateSession } from './proxy';

const createServerClient = vi.hoisted(() =>
  vi.fn<(url: string, key: string, options: { cookies: CookieMethodsServer }) => object>(),
);
vi.mock('@supabase/ssr', () => ({ createServerClient }));

const SITE = 'https://xomoni.test';
const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-cache, no-store, must-revalidate, max-age=0' };

/** A refreshed or cleared auth cookie, as `@supabase/ssr` writes it through `setAll`. */
type Refresh = { name: string; value: string; options: { path: string; maxAge?: number; httpOnly?: boolean } }[];

const getClaims = vi.fn();
const listFactors = vi.fn();
const rpc = vi.fn();

/** A verified authenticator app, as Supabase lists it (#173). */
const PHONE = { id: 'f1', factor_type: 'totp', status: 'verified', friendly_name: 'Phone', created_at: '2026-11-01' };

/**
 * Makes the Supabase client the proxy creates report a session (or none). With `refresh`, reading the session
 * writes those cookies first, as Supabase does when it renews an expiring token or clears an invalid one. `aal` is the
 * token's assurance level and `factors` the account's MFA factors (#173).
 */
function supabaseSession(
  signedIn: boolean,
  refresh?: Refresh,
  {
    aal = 'aal1',
    factors = [] as object[],
    superadmin = false,
  }: { aal?: string; factors?: object[]; superadmin?: boolean | 'error' } = {},
) {
  getClaims.mockReset();
  listFactors.mockReset().mockResolvedValue({ data: { all: factors }, error: null });
  rpc
    .mockReset()
    .mockResolvedValue(
      superadmin === 'error'
        ? { data: null, error: { message: 'JWT expired', code: 'PGRST301' } }
        : { data: superadmin, error: null },
    );
  createServerClient.mockImplementation((_url, _key, options) => {
    getClaims.mockImplementation(async () => {
      if (refresh) await options.cookies.setAll?.(refresh, NO_STORE_HEADERS);
      return { data: signedIn ? { claims: { sub: 'u1', aal } } : null, error: null };
    });
    return { auth: { getClaims, mfa: { listFactors } }, rpc };
  });
}

const visit = (path: string) => updateSession(new NextRequest(`${SITE}${path}`));
const visitSuperadminsOnly = (path: string) =>
  updateSession(new NextRequest(`${SITE}${path}`), { superadminsOnly: true });

function redirectTarget(response: Response): URL {
  expect(response.status).toBe(307);
  const header = response.headers.get('location');
  expect(header).not.toBeNull();
  return new URL(header!);
}

function expectPassThrough(response: Response) {
  expect(response.status).toBe(200);
  expect(response.headers.get('location')).toBeNull();
  expect(response.headers.get('x-middleware-next')).toBe('1');
  expect(response.headers.get('cache-control')).toBe('private, no-store');
}

beforeEach(() => {
  createServerClient.mockReset();
});

describe('updateSession: signed-out visitors', () => {
  beforeEach(() => supabaseSession(false));

  it.each(['/dashboard', '/dashboard/devices', '/account', '/account/security', '/reset-password'])(
    'sends %s to sign in, then back',
    async (path) => {
      const target = redirectTarget(await visit(path));

      expect(target.origin).toBe(SITE);
      expect(target.pathname).toBe('/login');
      expect(target.searchParams.get('next')).toBe(path);
    },
  );

  it('returns to the same query afterwards, as one encoded next parameter', async () => {
    const target = redirectTarget(await visit('/dashboard?tab=jobs&next=https://evil.example'));

    expect([...target.searchParams.keys()]).toEqual(['next']);
    expect(target.searchParams.get('next')).toBe('/dashboard?tab=jobs&next=https://evil.example');
  });

  it('keeps the redirect on this site, whatever the protected path contains', async () => {
    const target = redirectTarget(await visit('/dashboard//evil.example'));

    expect(target.origin).toBe(SITE);
    expect(target.searchParams.get('next')).toBe('/dashboard//evil.example');
  });

  it.each(['/login', '/signup', '/forgot-password'])('lets them open %s', async (path) => {
    expectPassThrough(await visit(path));
  });

  it.each(['/', '/dashboards', '/accounting', '/reset-password-help', '/auth/callback'])(
    'does not guard %s, which only looks like a protected path',
    async (path) => {
      expectPassThrough(await visit(path));
    },
  );

  it('carries the cleared session cookies to the sign-in redirect', async () => {
    supabaseSession(false, [{ name: 'sb-auth-token', value: '', options: { path: '/', maxAge: 0 } }]);

    const response = await visit('/account');

    redirectTarget(response);
    expect(response.headers.get('set-cookie')).toMatch(/^sb-auth-token=;.*Max-Age=0/i);
  });
});

describe('updateSession: signed-in visitors', () => {
  beforeEach(() => supabaseSession(true));

  // Home, through the landing, which decides on the server: Your journey while the brand book is on for them (#736).
  const HOME = `${SITE}/auth/landing?from=sign-in`;

  it.each(['/login', '/signup', '/forgot-password'])('sends %s home, through the landing (#736)', async (path) => {
    const target = redirectTarget(await visit(path));

    expect(target.href).toBe(HOME);
  });

  it('follows the guest page’s own next when it is a page of this site, as a sign-in would', async () => {
    const target = redirectTarget(await visit(`/login?next=${encodeURIComponent('/brand/tests')}`));

    expect(target.href).toBe(`${SITE}/brand/tests`);
  });

  it.each(['https://evil.example', '//evil.example', '/\\evil.example', '/dashboard'])(
    'goes home instead of following a next of %s',
    async (next) => {
      const target = redirectTarget(await visit(`/login?next=${encodeURIComponent(next)}`));

      expect(target.href).toBe(HOME);
    },
  );

  it.each(['/dashboard', '/account', '/reset-password'])('lets them open %s, never cached', async (path) => {
    expectPassThrough(await visit(path));
  });

  it('passes a renewed session cookie on to the page', async () => {
    supabaseSession(true, [{ name: 'sb-auth-token', value: 'fresh', options: { path: '/', httpOnly: true } }]);

    const response = await visit('/dashboard');

    expectPassThrough(response);
    expect(response.headers.get('set-cookie')).toMatch(/^sb-auth-token=fresh;.*HttpOnly/i);
  });

  it('passes a renewed session cookie on with the redirect home', async () => {
    supabaseSession(true, [{ name: 'sb-auth-token', value: 'fresh', options: { path: '/', httpOnly: true } }]);

    const response = await visit('/login');

    expect(redirectTarget(response).href).toBe(`${SITE}/auth/landing?from=sign-in`);
    expect(response.headers.get('set-cookie')).toMatch(/^sb-auth-token=fresh;/);
  });
});

describe('updateSession: a session that owes a code from the account’s authenticator app (#173)', () => {
  beforeEach(() => supabaseSession(true, undefined, { aal: 'aal1', factors: [PHONE] }));

  it.each(['/account', '/dashboard/reports?week=2', '/reset-password'])(
    'sends %s to the code page, then back',
    async (path) => {
      const target = redirectTarget(await visit(path));

      expect(target.origin).toBe(SITE);
      expect(target.pathname).toBe('/login/two-factor');
      expect([...target.searchParams.keys()]).toEqual(['next']);
      expect(target.searchParams.get('next')).toBe(path);
    },
  );

  it('sends the dashboard to the code page, which returns there by default', async () => {
    expect(redirectTarget(await visit('/dashboard')).href).toBe(`${SITE}/login/two-factor`);
  });

  it.each(['/login', '/signup', '/forgot-password'])('sends the guest page %s to the code page too', async (path) => {
    expect(redirectTarget(await visit(path)).pathname).toBe('/login/two-factor');
  });

  it('keeps a guest page’s same-site next, and drops one to another site', async () => {
    expect(redirectTarget(await visit(`/login?next=${encodeURIComponent('/connect')}`)).href).toBe(
      `${SITE}/login/two-factor?next=%2Fconnect`,
    );
    expect(redirectTarget(await visit(`/login?next=${encodeURIComponent('//evil.example')}`)).href).toBe(
      `${SITE}/login/two-factor`,
    );
  });

  it('lets the same account in once the session verified a code (aal2), asking the provider nothing', async () => {
    supabaseSession(true, undefined, { aal: 'aal2', factors: [PHONE] });

    expectPassThrough(await visit('/account'));
    expect(listFactors).not.toHaveBeenCalled();
  });

  it('asks nothing more of an account with only an app it never confirmed', async () => {
    supabaseSession(true, undefined, { aal: 'aal1', factors: [{ ...PHONE, status: 'unverified' }] });

    expectPassThrough(await visit('/account'));
    expect(redirectTarget(await visit('/login')).href).toBe(`${SITE}/auth/landing?from=sign-in`);
  });

  it('treats a token the provider no longer knows as signed out, so sign-in and the page never loop', async () => {
    // Signed out everywhere from another browser: the token still verifies, but Supabase knows no session.
    listFactors.mockResolvedValue({ data: null, error: { message: 'Session not found' } });

    const target = redirectTarget(await visit('/account'));
    expect(target.pathname).toBe('/login');
    expect(target.searchParams.get('next')).toBe('/account');
    expectPassThrough(await visit('/login'));
  });

  it('asks nothing more on a page that is neither guarded nor guest-only', async () => {
    expectPassThrough(await visit('/login/two-factor'));
    expect(listFactors).not.toHaveBeenCalled();
  });
});

/** Where a rewrite sends the request, as Next.js reads it from the proxy's response. */
function rewriteTarget(response: Response): URL {
  const header = response.headers.get('x-middleware-rewrite');
  expect(header).not.toBeNull();
  return new URL(header!);
}

describe('updateSession: the super-admin console (#516)', () => {
  it.each(['/product', '/product/users', '/product/users/u2?x=1', '/product/audit', '/product/documents'])(
    'sends a signed-out visitor on %s to the console’s own sign-in, then back',
    async (path) => {
      supabaseSession(false);
      const target = redirectTarget(await visit(path));

      expect(target.origin).toBe(SITE);
      expect(target.pathname).toBe('/product/login');
      expect(target.searchParams.get('next')).toBe(path);
      expect(rpc).not.toHaveBeenCalled();
    },
  );

  it.each(['/product/roadmap', '/product/document/x', '/product/documents?x=1'])(
    'keeps the gate on %s, next to the public document',
    async (path) => {
      supabaseSession(false);
      const target = redirectTarget(await visit(path));
      expect(target.pathname).toBe('/product/login');
      expect(target.searchParams.get('next')).toBe(path);
    },
  );

  it.each(['/product/document', '/product/document?lang=fa', '/product/document?lang=en', '/product/document?v=2'])(
    'lets a signed-out visitor through to %s, public since ADR-0049: the route itself gates ?v=',
    async (path) => {
      supabaseSession(false);
      const response = await visit(path);
      expectPassThrough(response);
      expect(response.headers.get('x-middleware-rewrite')).toBeNull();
      expect(rpc).not.toHaveBeenCalled();
      expect(listFactors).not.toHaveBeenCalled();
    },
  );

  it('still refreshes the session on the public document, for a super-admin’s next page', async () => {
    supabaseSession(true, [{ name: 'sb-auth-token', value: 'fresh', options: { path: '/', httpOnly: true } }], {
      aal: 'aal2',
    });
    const response = await visit('/product/document?lang=fa');
    expectPassThrough(response);
    expect(response.headers.get('set-cookie')).toMatch(/^sb-auth-token=fresh;/);
  });

  it('never sends someone who owes a code away from the public document', async () => {
    supabaseSession(true, undefined, { aal: 'aal1', factors: [PHONE], superadmin: true });
    expectPassThrough(await visit('/product/document'));
    expect(listFactors).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each(['/product', '/product/users', '/product/documents', '/product/users/u2'])(
    'answers anyone signed in who isn’t a super-admin on %s with the site’s 404, before the page renders',
    async (path) => {
      supabaseSession(true, undefined, { aal: 'aal2' });
      const response = await visit(path);

      expect(response.headers.get('location')).toBeNull();
      expect(rewriteTarget(response).href).toBe(`${SITE}/_console-not-found`);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      expect(rpc).toHaveBeenCalledWith('is_superadmin');
    },
  );

  it('keeps the console closed when the database can’t say who is a super-admin', async () => {
    supabaseSession(true, undefined, { aal: 'aal2', superadmin: 'error' });
    expect(rewriteTarget(await visit('/product')).pathname).toBe('/_console-not-found');
  });

  it('answers a stranger who owes a code with the 404 too, never the code page: nothing says the console exists', async () => {
    supabaseSession(true, undefined, { aal: 'aal1', factors: [PHONE] });
    const response = await visit('/product/users');
    expect(response.headers.get('location')).toBeNull();
    expect(rewriteTarget(response).pathname).toBe('/_console-not-found');
  });

  it('lets a super-admin through to the console, never cached', async () => {
    supabaseSession(true, undefined, { aal: 'aal2', superadmin: true });
    for (const path of ['/product', '/product/users?q=ada', '/product/audit']) {
      const response = await visit(path);
      expectPassThrough(response);
      expect(response.headers.get('x-middleware-rewrite')).toBeNull();
    }
  });

  it('sends a super-admin who owes a code to the code page, then back to the console', async () => {
    supabaseSession(true, undefined, { aal: 'aal1', factors: [PHONE], superadmin: true });
    const target = redirectTarget(await visit('/product/users'));
    expect(target.pathname).toBe('/login/two-factor');
    expect(target.searchParams.get('next')).toBe('/product/users');
  });

  it('carries a renewed session cookie on the 404 too', async () => {
    supabaseSession(true, [{ name: 'sb-auth-token', value: 'fresh', options: { path: '/', httpOnly: true } }], {
      aal: 'aal2',
    });
    const response = await visit('/product');
    expect(rewriteTarget(response).pathname).toBe('/_console-not-found');
    expect(response.headers.get('set-cookie')).toMatch(/^sb-auth-token=fresh;/);
  });

  it.each([
    ['signed out', false],
    ['signed in', true],
  ])('lets anyone %s open the console’s sign-in page, asking the database nothing', async (_label, signedIn) => {
    supabaseSession(signedIn, undefined, { aal: 'aal2' });
    expectPassThrough(await visit('/product/login?next=%2Fproduct'));
    expect(rpc).not.toHaveBeenCalled();
  });

  it('leaves the document route to answer for itself once signed in', async () => {
    supabaseSession(true, undefined, { aal: 'aal2' });
    expectPassThrough(await visit('/product/document'));
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe('updateSession: reading the session', () => {
  it('reads the session once per request, before deciding anything', async () => {
    supabaseSession(true);
    await visit('/dashboard');
    expect(getClaims).toHaveBeenCalledOnce();
  });

  it('treats a session without verified claims as signed out', async () => {
    getClaims.mockReset();
    createServerClient.mockImplementation(() => {
      getClaims.mockResolvedValue({ data: { claims: null }, error: { message: 'invalid JWT' } });
      return { auth: { getClaims } };
    });

    expect(redirectTarget(await visit('/dashboard')).pathname).toBe('/login');
  });
});

describe('updateSession: a page for super-admins only, such as the brand book’s preview (#564)', () => {
  it.each(['/brand', '/brand/start', '/brand/tests/s1/results'])(
    'answers a signed-out visitor on %s with the site’s 404, never a sign-in page that says it exists',
    async (path) => {
      supabaseSession(false);
      const response = await visitSuperadminsOnly(path);
      expect(response.headers.get('location')).toBeNull();
      expect(rewriteTarget(response).href).toBe(`${SITE}/_console-not-found`);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      expect(rpc).not.toHaveBeenCalled();
    },
  );

  it('answers anyone signed in who isn’t a super-admin with the 404 too', async () => {
    supabaseSession(true, undefined, { aal: 'aal2' });
    const response = await visitSuperadminsOnly('/brand/start');
    expect(rewriteTarget(response).pathname).toBe('/_console-not-found');
    expect(rpc).toHaveBeenCalledWith('is_superadmin');
  });

  it('stays closed when the database can’t say who is a super-admin', async () => {
    supabaseSession(true, undefined, { aal: 'aal2', superadmin: 'error' });
    expect(rewriteTarget(await visitSuperadminsOnly('/brand/tests')).pathname).toBe('/_console-not-found');
  });

  it('answers a stranger who owes a code with the 404, never the code page', async () => {
    supabaseSession(true, undefined, { aal: 'aal1', factors: [PHONE] });
    const response = await visitSuperadminsOnly('/brand/start');
    expect(response.headers.get('location')).toBeNull();
    expect(rewriteTarget(response).pathname).toBe('/_console-not-found');
  });

  it('lets a signed-in super-admin through, never cached', async () => {
    supabaseSession(true, undefined, { aal: 'aal2', superadmin: true });
    for (const path of ['/brand', '/brand/start', '/brand/book']) {
      const response = await visitSuperadminsOnly(path);
      expectPassThrough(response);
      expect(response.headers.get('x-middleware-rewrite')).toBeNull();
    }
  });

  it('carries a renewed session cookie on the 404 too', async () => {
    supabaseSession(true, [{ name: 'sb-auth-token', value: 'fresh', options: { path: '/', httpOnly: true } }], {
      aal: 'aal2',
    });
    const response = await visitSuperadminsOnly('/brand/start');
    expect(rewriteTarget(response).pathname).toBe('/_console-not-found');
    expect(response.headers.get('set-cookie')).toMatch(/^sb-auth-token=fresh;/);
  });

  it('changes nothing without the option: a brand page is the brand pages’ own to check', async () => {
    supabaseSession(false);
    const response = await visit('/brand/start');
    expect(response.headers.get('x-middleware-rewrite')).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });
});
