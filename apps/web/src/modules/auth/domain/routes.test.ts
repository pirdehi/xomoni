import { describe, expect, it } from 'vitest';
import {
  BRAND_PAGE_PREFIXES,
  LANDING_FROM_SIGN_IN,
  afterSignInPath,
  isConsolePage,
  isGuestOnly,
  isLandingPath,
  isTwoFactorPath,
  landingPath,
  NOT_FOUND_PATH,
  requiresSession,
  ROUTES,
  safeNextPath,
  signInPathFor,
  twoFactorPath,
  withNext,
} from './routes';

describe('safeNextPath', () => {
  it('keeps same-site paths with query and hash', () => {
    expect(safeNextPath('/dashboard')).toBe('/dashboard');
    expect(safeNextPath('/dashboard?tab=jobs#top')).toBe('/dashboard?tab=jobs#top');
  });

  it.each([
    ['absolute URL', 'https://evil.example/phish'],
    ['protocol-relative URL', '//evil.example'],
    ['backslash trick', '/\\evil.example'],
    ['javascript URL', 'javascript:alert(1)'],
    ['relative path', 'dashboard'],
    ['empty', ''],
    ['missing', null],
    // Paths that only become protocol-relative once dot segments are resolved.
    ['dot segment before a double slash', '/.//evil.example'],
    ['parent segment before a double slash', '/x/..//evil.example'],
    ['encoded dot segment before a double slash', '/%2e//evil.example'],
  ])('falls back on %s', (_label, raw) => {
    expect(safeNextPath(raw)).toBe(ROUTES.dashboard);
  });

  it('uses the given fallback', () => {
    expect(safeNextPath('https://evil.example', '/')).toBe('/');
  });

  it('normalizes dot segments instead of escaping the site', () => {
    expect(safeNextPath('/../../etc')).toBe('/etc');
  });
});

describe('route policy', () => {
  it('protects the dashboard and its subpaths only', () => {
    expect(requiresSession('/dashboard')).toBe(true);
    expect(requiresSession('/dashboard/devices')).toBe(true);
    expect(requiresSession('/dashboards')).toBe(false);
    expect(requiresSession('/product')).toBe(true);
    expect(requiresSession('/product/users')).toBe(true);
    expect(requiresSession('/products')).toBe(false);
    expect(requiresSession('/')).toBe(false);
  });

  it('protects the brand book’s pages, whose visitors sign in on the site’s own page (#541)', () => {
    expect(requiresSession('/journey')).toBe(true);
    expect(requiresSession('/start')).toBe(true);
    expect(requiresSession('/tests/s1/results')).toBe(true);
    expect(requiresSession('/brands')).toBe(false);
    expect(signInPathFor('/start')).toBe('/login');
  });

  it('protects every brand page at the site’s top level, and only those addresses (#765)', () => {
    for (const prefix of BRAND_PAGE_PREFIXES) {
      expect(requiresSession(prefix), prefix).toBe(true);
      expect(requiresSession(`${prefix}/x`), prefix).toBe(true);
      expect(requiresSession(`${prefix}s`), `${prefix}s`).toBe(false);
    }
    expect(requiresSession('/cloud')).toBe(true);
    expect(requiresSession('/channels/linkedin')).toBe(true);
    expect(requiresSession('/rate/abc')).toBe(false);
    expect(requiresSession('/pricing')).toBe(false);
  });

  it('lets anyone open the console’s own sign-in page, signed in or not (#516)', () => {
    expect(requiresSession('/product/login')).toBe(false);
    expect(isGuestOnly('/product/login')).toBe(false);
  });

  it('lets anyone open the product document, public since ADR-0049, and exactly that path', () => {
    expect(requiresSession(ROUTES.productDocument)).toBe(false);
    expect(isGuestOnly(ROUTES.productDocument)).toBe(false);
    for (const path of [
      '/product',
      '/product/users',
      '/product/users/u2',
      '/product/documents',
      '/product/roadmap',
      '/product/audit',
      '/product/document/x',
      '/product/document/',
      '/product/documentx',
      '/product/login/x',
    ]) {
      expect(requiresSession(path), path).toBe(true);
    }
  });

  it('treats the sign-in page as guest-only', () => {
    expect(isGuestOnly('/login')).toBe(true);
    expect(isGuestOnly('/dashboard')).toBe(false);
  });
});

describe('withNext (#244)', () => {
  it('carries a same-site page from one auth page to the other, encoded as one parameter', () => {
    expect(withNext('/login', '/welcome')).toBe('/login?next=%2Fwelcome');
    expect(withNext('/signup', '/connect')).toBe('/signup?next=%2Fconnect');
    expect(withNext('/login', '/dashboard/reports?week=1&x=2')).toBe(
      '/login?next=%2Fdashboard%2Freports%3Fweek%3D1%26x%3D2',
    );
  });

  it('leaves out the dashboard, where a sign-in lands anyway, and no next at all', () => {
    expect(withNext('/signup', '/dashboard')).toBe('/signup');
    expect(withNext('/signup', null)).toBe('/signup');
    expect(withNext('/signup')).toBe('/signup');
  });

  it.each(['https://evil.example', '//evil.example', '/\\evil.example', '/.//evil.example', 'javascript:alert(1)'])(
    'drops %s, which leaves the site',
    (next) => {
      expect(withNext('/login', next)).toBe('/login');
    },
  );
});

describe('twoFactorPath (#173)', () => {
  it('keeps a same-site page to return to, encoded as one parameter', () => {
    expect(twoFactorPath('/account')).toBe('/login/two-factor?next=%2Faccount');
    expect(twoFactorPath('/dashboard/reports?week=1&x=2')).toBe(
      '/login/two-factor?next=%2Fdashboard%2Freports%3Fweek%3D1%26x%3D2',
    );
  });

  it('leaves the dashboard, the default, out', () => {
    expect(twoFactorPath('/dashboard')).toBe('/login/two-factor');
    expect(twoFactorPath(null)).toBe('/login/two-factor');
    expect(twoFactorPath()).toBe('/login/two-factor');
  });

  it.each(['https://evil.example', '//evil.example', '/\\evil.example', '/.//evil.example'])(
    'drops %s, which leaves the site',
    (next) => {
      expect(twoFactorPath(next)).toBe('/login/two-factor');
    },
  );

  it('is neither guest-only nor behind the session check itself: its page guards it', () => {
    expect(isGuestOnly(ROUTES.twoFactor)).toBe(false);
    expect(requiresSession(ROUTES.twoFactor)).toBe(false);
  });
});

describe('the super-admin console (#516)', () => {
  it('names the console’s pages: everything under /product but its sign-in and the document route', () => {
    for (const path of [
      '/product',
      '/product/users',
      '/product/users/u2',
      '/product/audit',
      '/product/roadmap',
      '/product/documents',
      '/product/document/x',
    ]) {
      expect(isConsolePage(path), path).toBe(true);
    }
    for (const path of ['/product/login', '/product/document', '/products', '/dashboard', '/']) {
      expect(isConsolePage(path)).toBe(false);
    }
  });

  it('sends a visitor on the way to the console to the console’s own sign-in, and everyone else to the site’s', () => {
    expect(signInPathFor('/product')).toBe('/product/login');
    expect(signInPathFor('/product/users?q=ada&page=2')).toBe('/product/login');
    expect(signInPathFor('/product/document?v=3')).toBe('/product/login');
    expect(signInPathFor('/product/login')).toBe('/login');
    expect(signInPathFor('/products')).toBe('/login');
    expect(signInPathFor('/dashboard')).toBe('/login');
    expect(signInPathFor(null)).toBe('/login');
  });

  it('answers a stranger with an address no page has, so the site’s own 404 shows', () => {
    expect(NOT_FOUND_PATH.startsWith('/_')).toBe(true);
    expect(isConsolePage(NOT_FOUND_PATH)).toBe(false);
    expect(requiresSession(NOT_FOUND_PATH)).toBe(false);
  });
});

describe('landingPath (#544)', () => {
  it('is the landing, carrying a same-site page the person asked for', () => {
    expect(ROUTES.landing).toBe('/auth/landing');
    expect(landingPath('/welcome')).toBe('/auth/landing?next=%2Fwelcome');
    expect(landingPath('/connect?code=1')).toBe('/auth/landing?next=%2Fconnect%3Fcode%3D1');
  });

  it('carries no next for the dashboard, or none at all', () => {
    expect(landingPath('/dashboard')).toBe('/auth/landing');
    expect(landingPath(null)).toBe('/auth/landing');
    expect(landingPath()).toBe('/auth/landing');
  });

  it.each(['https://evil.example', '//evil.example', '/\\evil.example', '/.//evil.example', 'javascript:alert(1)'])(
    'drops %s, which leaves the site',
    (next) => {
      expect(landingPath(next)).toBe('/auth/landing');
    },
  );

  it('needs no session itself: the landing decides for whoever arrives', () => {
    expect(requiresSession('/auth/landing')).toBe(false);
    expect(isGuestOnly('/auth/landing')).toBe(false);
  });
});

describe('afterSignInPath and isLandingPath (#565)', () => {
  it('goes to a same-site page the sign-in asked for, skipping the landing', () => {
    expect(afterSignInPath('/account')).toBe('/account');
    expect(afterSignInPath('/dashboard/reach?period=7d')).toBe('/dashboard/reach?period=7d');
    expect(afterSignInPath('/tests')).toBe('/tests');
  });

  it.each([null, undefined, '', '/dashboard', 'https://evil.example', '//evil.example', '/\\evil.example'])(
    'goes through the landing, marked as a sign-in, for %s: no page asked for, which the server turns into home',
    (next) => {
      expect(LANDING_FROM_SIGN_IN).toBe('sign-in');
      expect(afterSignInPath(next)).toBe('/auth/landing?from=sign-in');
    },
  );

  it('knows the landing, with or without its next, and nothing that only starts like it', () => {
    expect(isLandingPath('/auth/landing')).toBe(true);
    expect(isLandingPath('/auth/landing?next=%2Fconnect')).toBe(true);
    expect(isLandingPath(afterSignInPath(null))).toBe(true);
    expect(isLandingPath('/auth/landingpage')).toBe(false);
    expect(isLandingPath('/dashboard')).toBe(false);
  });
});

describe('isTwoFactorPath (#608)', () => {
  it('is the code page, with or without its query or a fragment', () => {
    expect(isTwoFactorPath(ROUTES.twoFactor)).toBe(true);
    expect(isTwoFactorPath(twoFactorPath('/account'))).toBe(true);
    expect(isTwoFactorPath('/login/two-factor#code')).toBe(true);
  });

  it.each(['/login', '/login/two-factor/more', '/login/two-factorx', '/x/login/two-factor', '/auth/landing', ''])(
    'is not %j',
    (path) => {
      expect(isTwoFactorPath(path)).toBe(false);
    },
  );
});
