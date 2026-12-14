import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { getPathMatch } from 'next/dist/shared/lib/router/utils/path-match';
import { describe, expect, it } from 'vitest';
import { AVATAR_HOST } from '@/modules/auth/domain/viewer';
import {
  CSP_REPORT_PATH,
  EMBEDDABLE_PATHS,
  GOOGLE_AVATARS,
  MY_CLOUD_PATHS,
  contentSecurityPolicy,
  embeddableHeaders,
  myCloudHeaders,
  myCloudPolicy,
  PRIVATE_DOCUMENT_PATHS,
  privateDocumentHeaders,
  privateDocumentPolicy,
  RATER_LINK_PATHS,
  raterLinkHeaders,
  securityHeaders,
} from './security-headers';

const PRODUCTION = { supabaseUrl: 'https://abcd.supabase.co', siteUrl: 'https://xomoni.com', dev: false };
const LOCAL = { supabaseUrl: 'http://127.0.0.1:54321', siteUrl: 'http://localhost:3000', dev: true };

/** The policy as a map from directive to its sources. */
function directives(policy: string): Map<string, string[]> {
  return new Map(
    policy.split('; ').map((part) => {
      const [name = '', ...sources] = part.split(' ');
      return [name, sources];
    }),
  );
}

describe('content security policy (#8)', () => {
  it('lets the browser reach only the site and its own Supabase project, Realtime included', () => {
    expect(directives(contentSecurityPolicy(PRODUCTION)).get('connect-src')).toEqual([
      "'self'",
      'https://abcd.supabase.co',
      'wss://abcd.supabase.co',
    ]);
    expect(directives(contentSecurityPolicy(LOCAL)).get('connect-src')).toEqual([
      "'self'",
      'http://127.0.0.1:54321',
      'ws://127.0.0.1:54321',
    ]);
  });

  it('loads scripts only from the site and Turnstile, and never allows eval in production', () => {
    const production = directives(contentSecurityPolicy(PRODUCTION));
    expect(production.get('script-src')).toEqual(["'self'", "'unsafe-inline'", 'https://challenges.cloudflare.com']);
    expect(production.get('frame-src')).toEqual(['https://challenges.cloudflare.com']);
    expect(contentSecurityPolicy(PRODUCTION)).not.toContain('unsafe-eval');
    expect(directives(contentSecurityPolicy(LOCAL)).get('script-src')).toContain("'unsafe-eval'");
  });

  it('forbids framing, plugins, base-URL changes and posting forms anywhere but the site and Polar', () => {
    const policy = directives(contentSecurityPolicy(PRODUCTION));
    expect(policy.get('frame-ancestors')).toEqual(["'none'"]);
    expect(policy.get('object-src')).toEqual(["'none'"]);
    expect(policy.get('base-uri')).toEqual(["'self'"]);
    // Forms post to the site, and a purchase leads on to Polar's checkout or portal only (#421, ADR-0042).
    expect(policy.get('form-action')).toEqual([
      "'self'",
      'https://polar.sh',
      'https://buy.polar.sh',
      'https://sandbox.polar.sh',
    ]);
    expect(policy.get('default-src')).toEqual(["'self'"]);
  });

  it('upgrades insecure requests over HTTPS, and on previews where the site URL is unset, but not locally', () => {
    expect(directives(contentSecurityPolicy(PRODUCTION)).has('upgrade-insecure-requests')).toBe(true);
    expect(
      directives(contentSecurityPolicy({ ...PRODUCTION, siteUrl: undefined })).has('upgrade-insecure-requests'),
    ).toBe(true);
    expect(directives(contentSecurityPolicy(LOCAL)).has('upgrade-insecure-requests')).toBe(false);
  });

  it('fails loudly on a missing or malformed Supabase URL instead of shipping an open policy', () => {
    expect(() => contentSecurityPolicy({ ...PRODUCTION, supabaseUrl: '' })).toThrow();
    expect(() => contentSecurityPolicy({ ...PRODUCTION, supabaseUrl: 'abcd.supabase.co' })).toThrow();
  });
});

describe('security headers (#8)', () => {
  it('sends the policy with the other protections on every response', () => {
    const headers = new Map(securityHeaders(PRODUCTION).map(({ key, value }) => [key, value]));
    expect(headers.get('Content-Security-Policy')).toBe(contentSecurityPolicy(PRODUCTION));
    expect(headers.get('Strict-Transport-Security')).toBe('max-age=63072000; includeSubDomains');
    expect(headers.get('X-Frame-Options')).toBe('DENY');
    expect(headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(headers.get('Permissions-Policy')).toBe('camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    expect(headers.get('Cross-Origin-Opener-Policy')).toBe('same-origin');
  });
});

describe('Trusted Types, reports, images and resource policy (#147)', () => {
  it('requires Trusted Types for every script sink and allows only the site’s default policy', () => {
    const policy = directives(contentSecurityPolicy(PRODUCTION));
    expect(policy.get('require-trusted-types-for')).toEqual(["'script'"]);
    expect(policy.get('trusted-types')).toEqual(['default']);
  });

  it('leaves Trusted Types out of next dev, which needs eval', () => {
    const policy = directives(contentSecurityPolicy(LOCAL));
    expect(policy.has('require-trusted-types-for')).toBe(false);
    expect(policy.has('trusted-types')).toBe(false);
  });

  it('reports violations to the site, through the Reporting API and the older report-uri', () => {
    for (const settings of [PRODUCTION, LOCAL]) {
      const policy = directives(contentSecurityPolicy(settings));
      expect(policy.get('report-uri')).toEqual([CSP_REPORT_PATH]);
      expect(policy.get('report-to')).toEqual(['csp']);
    }
    const headers = new Map(securityHeaders(PRODUCTION).map(({ key, value }) => [key, value]));
    expect(headers.get('Reporting-Endpoints')).toBe(`csp="${CSP_REPORT_PATH}"`);
    expect(CSP_REPORT_PATH).toBe('/api/csp-report');
  });

  it('loads images only from the site, data: URLs and Google’s avatar host, the one the dashboard accepts', () => {
    expect(directives(contentSecurityPolicy(PRODUCTION)).get('img-src')).toEqual([
      "'self'",
      'data:',
      'https://lh3.googleusercontent.com',
    ]);
    expect(GOOGLE_AVATARS).toBe(AVATAR_HOST);
  });

  it('keeps every response to the site itself, except the files mail apps embed', () => {
    const headers = new Map(securityHeaders(PRODUCTION).map(({ key, value }) => [key, value]));
    expect(headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
    expect(embeddableHeaders()).toEqual([{ key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' }]);
  });

  /** Whether Next.js gives `pathname` the embeddable headers: a `headers()` source in `EMBEDDABLE_PATHS` matches it. */
  const embeddable = (pathname: string) =>
    EMBEDDABLE_PATHS.some((source) => getPathMatch(source, { strict: true, removeUnnamedParams: true })(pathname));

  /** Every share card route in `src/app` (`opengraph-image.tsx` at any depth), as the path it is served at. */
  function shareCardRoutes(dir = path.join(__dirname, '..', '..', 'app'), route = ''): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      if (entry.isDirectory())
        return shareCardRoutes(
          path.join(dir, entry.name),
          /^\(.*\)$/.test(entry.name) ? route : `${route}/${entry.name}`,
        );
      return /^opengraph-image\.tsx?$/.test(entry.name) ? [`${route}/opengraph-image`] : [];
    });
  }

  it('lets link previews load every share card and icon from their own pages (#513)', () => {
    const cards = shareCardRoutes();
    expect(cards).toEqual(
      expect.arrayContaining([
        '/opengraph-image',
        '/install/opengraph-image',
        '/risks/opengraph-image',
        '/privacy/opengraph-image',
        '/terms/opengraph-image',
      ]),
    );
    for (const route of [...cards, '/favicon.ico', '/icon.png', '/apple-icon.png', '/logo.png'])
      expect(embeddable(route), route).toBe(true);
  });

  it('keeps every page, the dashboard’s screenshots and the API to the site itself (#513)', () => {
    for (const route of [
      '/',
      '/install',
      '/privacy',
      '/dashboard',
      '/screens/overview.png',
      '/api/csp-report',
      '/product/document',
      '/opengraph-image/extra',
      '/opengraph-images',
      '/install/opengraph-image.png',
    ])
      expect(embeddable(route), route).toBe(false);
  });

  it('marks as embeddable every site file the auth emails load', () => {
    const templates = path.join(__dirname, '..', '..', '..', '..', '..', 'supabase', 'templates');
    const loaded = new Set<string>();
    for (const name of readdirSync(templates)) {
      const html = readFileSync(path.join(templates, name), 'utf8');
      for (const [, url] of html.matchAll(/src="(https:\/\/xomoni\.com[^"]*)"/g)) loaded.add(new URL(url!).pathname);
    }
    expect(loaded.size).toBeGreaterThan(0);
    for (const file of loaded) expect(EMBEDDABLE_PATHS).toContain(file);
  });
});

describe('rater links (#619, ADR-0061)', () => {
  it('add to the site’s headers on /rate/<token> only: no referrer at all, and never indexed', () => {
    expect(RATER_LINK_PATHS).toEqual(['/rate/:token']);
    expect(raterLinkHeaders()).toEqual([
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
    ]);
    // The site's own policy stays strict-origin-when-cross-origin everywhere else.
    expect(securityHeaders(PRODUCTION)).toContainEqual({
      key: 'Referrer-Policy',
      value: 'strict-origin-when-cross-origin',
    });
  });
});

describe('private documents (ADR-0048)', () => {
  const policy = privateDocumentPolicy();
  const directives = new Map(
    policy.split('; ').map((d) => {
      const [name, ...values] = d.split(' ');
      return [name!, values] as const;
    }),
  );

  it('replaces the site’s policy only on /product/document, never on the console’s own pages (#516)', () => {
    expect(PRIVATE_DOCUMENT_PATHS).toEqual(['/product/document']);
    expect(privateDocumentHeaders()).toEqual([{ key: 'Content-Security-Policy', value: policy }]);
  });

  it('runs the document in a sandbox with an opaque origin: it never shares the site’s cookies or storage', () => {
    const sandbox = directives.get('sandbox') ?? [];
    expect(sandbox).toEqual(['allow-scripts', 'allow-popups', 'allow-popups-to-escape-sandbox']);
    expect(sandbox).not.toContain('allow-same-origin');
    expect(sandbox).not.toContain('allow-top-navigation');
    expect(sandbox).not.toContain('allow-forms');
  });

  it('lets the document fetch nothing, post nothing and be framed by nothing', () => {
    expect(directives.get('default-src')).toEqual(["'none'"]);
    expect(directives.get('connect-src')).toEqual(["'none'"]);
    expect(directives.get('form-action')).toEqual(["'none'"]);
    expect(directives.get('frame-ancestors')).toEqual(["'none'"]);
    expect(directives.get('base-uri')).toEqual(["'none'"]);
  });

  it('allows only its own inline scripts and styles, Google Fonts and data: images', () => {
    expect(directives.get('script-src')).toEqual(["'unsafe-inline'"]);
    expect(directives.get('style-src')).toEqual(["'unsafe-inline'", 'https://fonts.googleapis.com']);
    expect(directives.get('font-src')).toEqual(['https://fonts.gstatic.com']);
    expect(directives.get('img-src')).toEqual(['data:']);
  });
});

describe('My Cloud’s page (ADR-0069 §10)', () => {
  const site = directives(contentSecurityPolicy(PRODUCTION));
  const page = directives(myCloudPolicy(PRODUCTION));

  /** Whether Next.js gives `pathname` My Cloud's headers. */
  const matches = (pathname: string) =>
    MY_CLOUD_PATHS.some((source) => getPathMatch(source, { strict: true, removeUnnamedParams: true })(pathname));

  it('replaces the site’s policy on /brand/cloud alone', () => {
    expect(MY_CLOUD_PATHS).toEqual(['/brand/cloud']);
    expect(myCloudHeaders(PRODUCTION)).toEqual([{ key: 'Content-Security-Policy', value: myCloudPolicy(PRODUCTION) }]);
    expect(matches('/brand/cloud')).toBe(true);
    for (const other of ['/', '/brand', '/brand/book', '/brand/cloud/extra', '/brand/clouds', '/dashboard'])
      expect(matches(other), other).toBe(false);
  });

  it('adds Telegram’s WebSockets, WebAssembly and blob: previews to the site’s policy', () => {
    expect(page.get('connect-src')).toEqual([...(site.get('connect-src') ?? []), 'wss://*.web.telegram.org']);
    expect(page.get('script-src')).toEqual([...(site.get('script-src') ?? []), "'wasm-unsafe-eval'"]);
    expect(page.get('img-src')).toEqual([...(site.get('img-src') ?? []), 'blob:']);
    expect(page.get('media-src')).toEqual(["'self'", 'blob:']);
    expect(page.get('frame-src')).toEqual([...(site.get('frame-src') ?? []), 'blob:']);
  });

  it('keeps every other directive exactly as the site’s, Trusted Types and reports included', () => {
    const changed = new Set(['connect-src', 'script-src', 'img-src', 'media-src', 'frame-src']);
    expect([...page.keys()].filter((name) => !changed.has(name))).toEqual(
      [...site.keys()].filter((name) => !changed.has(name)),
    );
    for (const [name, sources] of site) if (!changed.has(name)) expect(page.get(name), name).toEqual(sources);
    expect(page.get('require-trusted-types-for')).toEqual(["'script'"]);
    expect(page.get('trusted-types')).toEqual(['default']);
  });

  it('allows no JavaScript eval outside development, and leaves the site’s policy without My Cloud’s additions', () => {
    expect(myCloudPolicy(PRODUCTION)).not.toContain("'unsafe-eval'");
    expect(directives(myCloudPolicy(LOCAL)).get('script-src')).toContain("'unsafe-eval'");
    const policy = contentSecurityPolicy(PRODUCTION);
    for (const addition of ['telegram', 'wasm-unsafe-eval', 'blob:', 'media-src'])
      expect(policy).not.toContain(addition);
  });
});
