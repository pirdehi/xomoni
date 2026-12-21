/** Paths the auth module owns or guards. */
export const ROUTES = {
  home: '/',
  signIn: '/login',
  twoFactor: '/login/two-factor',
  signUp: '/signup',
  forgotPassword: '/forgot-password',
  resetPassword: '/reset-password',
  account: '/account',
  dashboard: '/dashboard',
  oauthCallback: '/auth/callback',
  emailConfirm: '/auth/confirm',
  landing: '/auth/landing',
  signOut: '/auth/signout',
  product: '/product',
  productSignIn: '/product/login',
  productDocument: '/product/document',
} as const;

/**
 * The brand book's pages (#541), at the site's top level since #765 (under `/brand` before): each address and everything
 * under it. The same roots as `modules/brand`'s `BRAND_PAGE_ROOTS`, kept here because one module's domain doesn't import
 * another's; `proxy.test.ts` checks the two lists and the proxy's matcher agree.
 */
export const BRAND_PAGE_PREFIXES: readonly string[] = [
  '/journey',
  '/start',
  '/tests',
  '/interview',
  '/analyses',
  '/book',
  '/raters',
  '/coach',
  '/calendar',
  '/content',
  '/cloud',
  '/channels',
];

/** Paths that need a signed-in session; the proxy sends signed-out visitors to sign in. The brand book's too (#541). */
const PROTECTED_PREFIXES: readonly string[] = [
  ROUTES.dashboard,
  ROUTES.account,
  ROUTES.resetPassword,
  ROUTES.product,
  ...BRAND_PAGE_PREFIXES,
];

/**
 * Paths under a protected prefix that anyone may open, exactly these and nothing under them: the console's own sign-in
 * (#516), and the product document, public since ADR-0049, whose route answers for itself (`?v=` stays a
 * super-admin's: the route sends a signed-out visitor to sign in).
 */
const OPEN_PATHS: readonly string[] = [ROUTES.productSignIn, ROUTES.productDocument];

/** Paths only for signed-out visitors; the proxy sends signed-in visitors home, through the landing (#736). */
const GUEST_ONLY_PATHS: readonly string[] = [ROUTES.signIn, ROUTES.signUp, ROUTES.forgotPassword];

const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

/** Whether `path` needs a session. */
export function requiresSession(path: string): boolean {
  return !OPEN_PATHS.includes(path) && PROTECTED_PREFIXES.some((prefix) => under(path, prefix));
}

/**
 * Whether `path` is one of the super-admin console's pages (#516), which the proxy opens only to a super-admin: every
 * path under `/product` but its sign-in page and the product document, which anyone may open (ADR-0049), its route
 * deciding what each person gets.
 */
export function isConsolePage(path: string): boolean {
  return under(path, ROUTES.product) && path !== ROUTES.productSignIn && path !== ROUTES.productDocument;
}

/**
 * Where the proxy sends anyone signed in who isn't a super-admin on a console page: an address no page answers, so they
 * get the site's own 404, with a real 404 status, the same as for any address that doesn't exist.
 */
export const NOT_FOUND_PATH = '/_console-not-found';

/**
 * The sign-in page for a visitor on their way to `path` (a path, maybe with a query): the super-admin console's own
 * (`/product/login`, #516) for the console's pages, the site's (`/login`) for everything else.
 */
export function signInPathFor(path: string | null | undefined): string {
  const pathname = (path ?? '').split(/[?#]/)[0] ?? '';
  return under(pathname, ROUTES.product) && pathname !== ROUTES.productSignIn ? ROUTES.productSignIn : ROUTES.signIn;
}

/** Whether `path` is only for signed-out visitors. */
export function isGuestOnly(path: string): boolean {
  return GUEST_ONLY_PATHS.includes(path);
}

/**
 * `path` with `?next=` added, for a page that sends the person on and then back (#244): kept only when `next` is a
 * same-site path other than the dashboard, where a sign-in lands anyway; anything else gives `path` alone. The page that
 * follows it checks `next` again.
 */
export function withNext(path: string, next?: string | null): string {
  const target = safeNextPath(next);
  return target === ROUTES.dashboard ? path : `${path}?next=${encodeURIComponent(target)}`;
}

/**
 * Where a sign-up goes once signed in (#544): `/auth/landing`, which decides on the server where the person lands, then
 * on to `next`. An email sign-up's confirmation and a Google sign-in go there, as either can be an account's first
 * sign-in; with the brand book on, a new account that asked for no page starts the brand book. `next` is kept as
 * {@link withNext} keeps it, and the landing checks it again.
 */
export function landingPath(next?: string | null): string {
  return withNext(ROUTES.landing, next);
}

/** Whether `path` is the landing (`/auth/landing`), with or without its `next`: a route handler, loaded as a new page. */
export function isLandingPath(path: string): boolean {
  return path === ROUTES.landing || path.startsWith(`${ROUTES.landing}?`);
}

/**
 * The landing's `from` for a sign-in that is no sign-up (#565): a password, or the code after it. The landing then
 * only decides home and records nothing, since an account's sign-up is its email's confirmation or its first Google
 * sign-in; a person who deleted their brand data and signs in again isn't signed up anew.
 */
export const LANDING_FROM_SIGN_IN = 'sign-in';

/**
 * Where a sign-in goes once the session is complete (#565): `next` when it is a same-site page other than the
 * dashboard; otherwise, when it asked for no page, the landing marked as a sign-in ({@link LANDING_FROM_SIGN_IN}),
 * which decides home on the server (the brand roadmap while the brand book is on, the dashboard otherwise). A page
 * asked for skips the landing, as it did before.
 */
export function afterSignInPath(next?: string | null): string {
  const target = safeNextPath(next);
  return target === ROUTES.dashboard ? `${ROUTES.landing}?from=${LANDING_FROM_SIGN_IN}` : target;
}

/**
 * The page that asks for a code from an authenticator app (#173), returning to `next` afterwards. `next` is kept only
 * when it is a same-site path; the page checks it again before following it.
 */
export function twoFactorPath(next?: string | null): string {
  return withNext(ROUTES.twoFactor, next);
}

/** Whether `path`, with or without its query, is the code page's (#608). */
export function isTwoFactorPath(path: string): boolean {
  return path.split(/[?#]/)[0] === ROUTES.twoFactor;
}

/**
 * Turns an untrusted `next` value into a same-site path, or `fallback`.
 * Rejects absolute URLs, protocol-relative `//host` and backslash tricks, so links in emails
 * and OAuth round-trips can't be turned into open redirects. The check runs again on the normalized
 * path: dot segments can turn `/.//evil.example` into `//evil.example`, which a browser reads as another site.
 */
export function safeNextPath(raw: string | null | undefined, fallback: string = ROUTES.dashboard): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return fallback;
  try {
    const url = new URL(raw, 'https://xomoni.invalid');
    if (url.origin !== 'https://xomoni.invalid') return fallback;
    const path = `${url.pathname}${url.search}${url.hash}`;
    return path.startsWith('//') || path.includes('\\') ? fallback : path;
  } catch {
    return fallback;
  }
}
