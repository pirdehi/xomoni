import 'server-only';
// The switch that shows the brand book (#541, Phase 21): `BRAND_BOOK=on` in the server's environment. Off, every brand
// page and route answers the site's own 404, with a 404 status, as an address that doesn't exist: the proxy answers
// before any page renders, and the pages, actions and route handlers check again. This is the one place that reads it;
// every brand task uses it.
import { cookies } from 'next/headers';
import { type NextRequest, NextResponse } from 'next/server';
import { SITE_URL } from '@/shared/config/site';
import { isBrandPath } from '../domain/routes';

/** The environment variable that shows the brand book: exactly `on`. Set in Vercel, never in code. */
export const BRAND_BOOK_VARIABLE = 'BRAND_BOOK';

/**
 * Only in the end-to-end tests' build (`playwright.config.ts` sets it to `1`), and only on a local site: lets a test
 * turn the brand book off for its own browser with {@link E2E_BRAND_BOOK_COOKIE}, to prove what visitors get while it
 * is off. A stray setting on a deployed site does nothing.
 */
export const E2E_BRAND_FLAG_VARIABLE = 'XOMONI_E2E_BRAND_FLAG';

/** The end-to-end tests' cookie: `off` turns the brand book off for that browser, where {@link E2E_BRAND_FLAG_VARIABLE} allows it. */
export const E2E_BRAND_BOOK_COOKIE = 'xomoni-e2e-brand-book';

/** An address no page answers, so the proxy's rewrite to it shows the site's own 404 with a 404 status. */
export const BRAND_NOT_FOUND_PATH = '/_brand-not-found';

type Env = Readonly<Record<string, string | undefined>>;

const LOCAL_SITE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/** Whether the server shows the brand book: only when `BRAND_BOOK` is exactly `on`. */
export function brandBookOn(env: Env = process.env): boolean {
  return env[BRAND_BOOK_VARIABLE] === 'on';
}

/**
 * Whether the brand book is on for a request carrying `testCookie` (the value of {@link E2E_BRAND_BOOK_COOKIE}): the
 * server's switch, which only a local end-to-end build lets that cookie turn off.
 */
export function brandBookOnFor(
  testCookie: string | undefined,
  env: Env = process.env,
  site: string = SITE_URL,
): boolean {
  if (!brandBookOn(env)) return false;
  const testable = env[E2E_BRAND_FLAG_VARIABLE] === '1' && LOCAL_SITE.test(site);
  return !(testable && testCookie === 'off');
}

/**
 * Whether the brand book is on for the current request (a page, a Server Action or a route handler): what
 * `requireBrandSession` and the brand routes check before anything else.
 */
export async function brandBookActive(): Promise<boolean> {
  return brandBookOnFor((await cookies()).get(E2E_BRAND_BOOK_COOKIE)?.value);
}

/**
 * The proxy's check, before the session's: a brand page while the brand book is off gets the site's 404 with a real
 * 404 status (a page's own `notFound()` streams inside a 200 under Cache Components), whoever asks, signed in or not.
 * Null lets the request go on.
 */
export function brandBookGate(
  request: NextRequest,
  env: Env = process.env,
  site: string = SITE_URL,
): NextResponse | null {
  if (!isBrandPath(request.nextUrl.pathname)) return null;
  if (brandBookOnFor(request.cookies.get(E2E_BRAND_BOOK_COOKIE)?.value, env, site)) return null;
  const response = NextResponse.rewrite(new URL(BRAND_NOT_FOUND_PATH, request.nextUrl.origin));
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}
