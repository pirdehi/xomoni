/**
 * HTTP security headers sent with every response from xomoni.com (#8, #147, ADR-0014). Pure: `next.config.ts`
 * passes in the deployment's settings, so the policy can be checked in unit tests without Next.js.
 */
import { TRUSTED_TYPES_POLICY } from './trusted-types';

/** One response header, in the shape `headers()` in `next.config.ts` returns. */
export interface Header {
  key: string;
  value: string;
}

/** The deployment settings the policy depends on. */
export interface SecurityHeaderSettings {
  /** The Supabase project URL. The browser calls it over HTTP(S) and, for Realtime, over WebSockets. */
  supabaseUrl: string;
  /**
   * The site's public origin. Over plain HTTP (local runs and CI), insecure requests are not upgraded,
   * because that would break the page's own requests. Vercel preview deployments leave it unset; they are
   * always HTTPS.
   */
  siteUrl?: string;
  /** `next dev`: React needs `eval` for its error overlay, in development only. */
  dev: boolean;
}

/** Cloudflare Turnstile: its script and its widget frame on the auth forms. */
const TURNSTILE = 'https://challenges.cloudflare.com';
/** Profile pictures from Google sign-in, shown on the dashboard. `viewerFromClaims` keeps no other avatar host. */
export const GOOGLE_AVATARS = 'https://lh3.googleusercontent.com';

/**
 * Polar's pages a form may lead to (ADR-0042): its checkout and customer portal, in production and in its sandbox,
 * named exactly. A purchase's Server Action answers with a redirect to one of them, which a form submitted without
 * JavaScript follows under `form-action`. `modules/billing` sends the browser to these origins only.
 */
export const POLAR_FORM_TARGETS = ['https://polar.sh', 'https://buy.polar.sh', 'https://sandbox.polar.sh'] as const;

/** Where browsers send Content-Security-Policy violation reports (`app/api/csp-report/route.ts`). */
export const CSP_REPORT_PATH = '/api/csp-report';

/** The `Reporting-Endpoints` name the policy's `report-to` refers to. */
export const CSP_REPORT_GROUP = 'csp';

/**
 * Files other sites may embed despite `Cross-Origin-Resource-Policy: same-origin`, each a picture of Xomoni and never
 * anyone's data:
 * - the logo in Supabase's auth emails (`supabase/templates/`), which mail apps load from their own pages;
 * - the icons (`app/favicon.ico`, `app/icon.png`, `app/apple-icon.png`), which link previews and bookmarks show;
 * - every share card (`opengraph-image` at any depth, #513), which LinkedIn, X, Slack, Discord, Bluesky and Mastodon
 *   load from their own pages in the person's browser.
 *
 * The entries are `headers()` sources (`next.config.ts`): `/:path*` matches any number of segments, none included.
 */
export const EMBEDDABLE_PATHS = [
  '/logo.png',
  '/favicon.ico',
  '/icon.png',
  '/apple-icon.png',
  '/:path*/opengraph-image',
] as const;

/**
 * The Content-Security-Policy. Scripts may come only from the site and Turnstile, the browser may talk only
 * to the site and Supabase, nothing may frame the site, and forms may post only to it. Inline scripts stay
 * allowed: Next.js streams each page's data in inline scripts, and the nonce alternative would make every
 * page dynamic (ADR-0014).
 *
 * Outside development, script sinks such as `innerHTML` and `script.src` take only Trusted Types values, made by
 * the site's one `default` policy (`trusted-types.ts`); `next dev` needs `eval`, which that policy refuses.
 * Violations are reported to `CSP_REPORT_PATH`: `report-to` for browsers with the Reporting API, `report-uri`
 * for the rest.
 */
export function contentSecurityPolicy(settings: SecurityHeaderSettings): string {
  return buildPolicy(settings, {});
}

/** Sources a page's own policy adds to the site's, by directive; a directive the site lacks is added after `img-src`. */
type PolicyAdditions = Partial<Record<string, readonly string[]>>;

/** The site's policy (`contentSecurityPolicy`) with `additions` appended to their directives, all else identical. */
function buildPolicy({ supabaseUrl, siteUrl, dev }: SecurityHeaderSettings, additions: PolicyAdditions): string {
  const supabase = new URL(supabaseUrl);
  const realtime = `${supabase.protocol === 'https:' ? 'wss:' : 'ws:'}//${supabase.host}`;
  const add = (name: string): string[] => [...(additions[name] ?? [])];
  const directives: [string, ...string[]][] = [
    ['default-src', "'self'"],
    ['script-src', "'self'", "'unsafe-inline'", TURNSTILE, ...(dev ? ["'unsafe-eval'"] : []), ...add('script-src')],
    ['style-src', "'self'", "'unsafe-inline'"],
    ['img-src', "'self'", 'data:', GOOGLE_AVATARS, ...add('img-src')],
    ...(additions['media-src'] ? [['media-src', ...add('media-src')] as [string, ...string[]]] : []),
    ['font-src', "'self'"],
    ['connect-src', "'self'", supabase.origin, realtime, ...add('connect-src')],
    ['frame-src', TURNSTILE, ...add('frame-src')],
    ['object-src', "'none'"],
    ['base-uri', "'self'"],
    ['form-action', "'self'", ...POLAR_FORM_TARGETS],
    ['frame-ancestors', "'none'"],
    ...(dev
      ? []
      : ([
          ['require-trusted-types-for', "'script'"],
          ['trusted-types', TRUSTED_TYPES_POLICY],
        ] as [string, ...string[]][])),
    ['report-uri', CSP_REPORT_PATH],
    ['report-to', CSP_REPORT_GROUP],
  ];
  const policy = directives.map((directive) => directive.join(' '));
  if (!siteUrl?.startsWith('http:')) policy.push('upgrade-insecure-requests');
  return policy.join('; ');
}

/**
 * Every security header, for all paths. HSTS covers subdomains too: every xomoni.com host is served over
 * HTTPS. The site uses no camera, microphone, location, payment or USB, so pages can't ask for them. No other
 * site may load its responses as images, scripts or frames (`Cross-Origin-Resource-Policy`), except
 * `EMBEDDABLE_PATHS` (`embeddableHeaders`).
 */
export function securityHeaders(settings: SecurityHeaderSettings): Header[] {
  return [
    { key: 'Content-Security-Policy', value: contentSecurityPolicy(settings) },
    { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    // Only features browsers still know: an unknown one, like the retired `browsing-topics`, logs an error on every page.
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
    { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
    // A relative endpoint, so previews and local runs report to themselves.
    { key: 'Reporting-Endpoints', value: `${CSP_REPORT_GROUP}="${CSP_REPORT_PATH}"` },
  ];
}

/** The headers that replace `securityHeaders`' for `EMBEDDABLE_PATHS`, which other sites may load. */
export function embeddableHeaders(): Header[] {
  return [{ key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' }];
}

/**
 * Where a rater's personal link leads (#619, ADR-0061): `/rate/<token>`, whose address is the only key to one person's
 * form. Their headers are added to the site's: no `Referer` ever carries the token to another site (not even its
 * origin), and no search engine indexes or follows it.
 */
export const RATER_LINK_PATHS = ['/rate/:token'] as const;

/** The headers added to `securityHeaders`' for `RATER_LINK_PATHS`. */
export function raterLinkHeaders(): Header[] {
  return [
    { key: 'Referrer-Policy', value: 'no-referrer' },
    { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
  ];
}

/**
 * Where xomoni.com serves a document kept in its database as a whole HTML page with its own inline scripts and styles
 * (ADR-0048): the product document, public by link since ADR-0049 and linked from the super-admin console (#516). The
 * console's own pages around it keep the site's policy. The page's routes are in the product-docs module.
 */
export const PRIVATE_DOCUMENT_PATHS = ['/product/document'] as const;

/**
 * The Content-Security-Policy of a private document, which replaces the site's on `PRIVATE_DOCUMENT_PATHS`. The page
 * runs sandboxed with an opaque origin, so its scripts can never read xomoni.com's cookies, storage or session, even
 * though they are allowed inline. It may load Google Fonts and data: images; it may not fetch anything, post a form,
 * set a base URL or be framed. Links to other sites open in a new tab (`allow-popups-to-escape-sandbox`, so the new tab
 * is an ordinary page).
 */
export function privateDocumentPolicy(): string {
  return [
    "default-src 'none'",
    "script-src 'unsafe-inline'",
    "style-src 'unsafe-inline' https://fonts.googleapis.com",
    'font-src https://fonts.gstatic.com',
    'img-src data:',
    "connect-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
    'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox',
  ].join('; ');
}

/** The headers that replace `securityHeaders`' for `PRIVATE_DOCUMENT_PATHS`: the document's own policy. */
export function privateDocumentHeaders(): Header[] {
  return [{ key: 'Content-Security-Policy', value: privateDocumentPolicy() }];
}

/**
 * The My Cloud page (ADR-0067 §10), the only page that runs a Telegram client in the browser: it gets the site's
 * policy with `myCloudPolicy`'s additions, and every other path keeps the site's. The entries are `headers()` sources
 * (`next.config.ts`), listed after the site-wide one, whose header of the same name they replace. A policy is the
 * document's: a client-side navigation into the page keeps the policy of the page it came from, so links to it must
 * load it as a new document.
 */
export const MY_CLOUD_PATHS = ['/brand/cloud'] as const;

/** Telegram's web transport: secure WebSockets to its `*.web.telegram.org` hosts, as its own web clients use. */
export const TELEGRAM_WEB_SOCKETS = 'wss://*.web.telegram.org';

/**
 * The My Cloud page's policy: the site's (`contentSecurityPolicy`), identical but for these additions, Trusted Types
 * still required outside development:
 * - `connect-src` `TELEGRAM_WEB_SOCKETS`, so the browser talks to Telegram directly;
 * - `script-src 'wasm-unsafe-eval'`, for mtcute's WebAssembly crypto; it allows compiling WebAssembly and still no
 *   JavaScript `eval` (`'unsafe-eval'` stays development-only);
 * - `blob:` in `img-src`, a new `media-src 'self' blob:`, and `blob:` in `frame-src`, for previews of the person's own
 *   files, which the page makes in memory.
 */
export function myCloudPolicy(settings: SecurityHeaderSettings): string {
  return buildPolicy(settings, {
    'script-src': ["'wasm-unsafe-eval'"],
    'img-src': ['blob:'],
    'media-src': ["'self'", 'blob:'],
    'connect-src': [TELEGRAM_WEB_SOCKETS],
    'frame-src': ['blob:'],
  });
}

/** The headers that replace `securityHeaders`' for `MY_CLOUD_PATHS`: the page's own policy. */
export function myCloudHeaders(settings: SecurityHeaderSettings): Header[] {
  return [{ key: 'Content-Security-Policy', value: myCloudPolicy(settings) }];
}
