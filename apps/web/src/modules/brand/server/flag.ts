import 'server-only';
// The switch that shows the brand book (#541, Phase 21): `BRAND_BOOK=on` in the server's environment. Off, every brand
// page and route answers the site's own 404, with a 404 status, as an address that doesn't exist: the proxy answers
// before any page renders, and the pages, actions and route handlers check again. `BRAND_BOOK=preview` (#564) shows it
// to super-admins only, before the launch: everyone else, signed out or in, gets exactly what they get while it is off.
// This is the one place that reads it; every brand task uses it.
import { cookies } from 'next/headers';
import { type NextRequest, NextResponse } from 'next/server';
import { viewerIsSuperadmin } from '@/modules/auth/server/session';
import { SITE_URL } from '@/shared/config/site';
import { isBrandPath } from '../domain/routes';

/** The environment variable that shows the brand book: exactly `on` for everyone, `preview` for super-admins. Set in Vercel, never in code. */
export const BRAND_BOOK_VARIABLE = 'BRAND_BOOK';

/**
 * The switch's three states (#564): `on` for everyone; `preview` for super-admins only (`public.is_superadmin()`), so the
 * founder and the maintainer use the real journey in production before the launch; `off` for anything else, unset,
 * misspelt or in another case included.
 */
export type BrandBookMode = 'on' | 'preview' | 'off';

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

/** The switch's state from the server's environment: exactly `on` or `preview`, and `off` for anything else. */
export function brandBookMode(env: Env = process.env): BrandBookMode {
  const value = env[BRAND_BOOK_VARIABLE];
  return value === 'on' || value === 'preview' ? value : 'off';
}

/**
 * Whether the server shows the brand book to everyone: only when `BRAND_BOOK` is exactly `on`. What a page that is the
 * same for every visitor reads, such as the home page; `preview` is not on here.
 */
export function brandBookOn(env: Env = process.env): boolean {
  return brandBookMode(env) === 'on';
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
 * `requireBrandSession` and the brand routes check before anything else. On for everyone with `on`; with `preview`, only
 * for a signed-in super-admin, and a check that fails is a no.
 */
export async function brandBookActive(
  isSuperadmin: () => Promise<boolean> = viewerIsSuperadmin,
  env: Env = process.env,
): Promise<boolean> {
  if (brandBookOnFor((await cookies()).get(E2E_BRAND_BOOK_COOKIE)?.value, env)) return true;
  if (brandBookMode(env) !== 'preview') return false;
  return isSuperadmin().catch(() => false);
}

/**
 * Whether rater links work (#619, ADR-0061): the rater page and its route, which a person opens with no account. On
 * while the brand book is on for everyone, and in preview too, since only a super-admin can make a link then, so only
 * the people they invite reach one. Off, both answer the site's 404 (the end-to-end tests' cookie turns them off as it
 * does the brand book).
 */
export async function raterLinksOpen(env: Env = process.env): Promise<boolean> {
  if (brandBookOnFor((await cookies()).get(E2E_BRAND_BOOK_COOKIE)?.value, env)) return true;
  return brandBookMode(env) === 'preview';
}

/**
 * The proxy's check, before the session's: a brand page while the brand book is off gets the site's 404 with a real
 * 404 status (a page's own `notFound()` streams inside a 200 under Cache Components), whoever asks, signed in or not.
 * Null lets the request go on: on, or in preview, where {@link brandBookForSuperadminsOnly} has the session's check
 * answer the same 404 to anyone but a signed-in super-admin.
 */
export function brandBookGate(
  request: NextRequest,
  env: Env = process.env,
  site: string = SITE_URL,
): NextResponse | null {
  if (!isBrandPath(request.nextUrl.pathname)) return null;
  if (brandBookOnFor(request.cookies.get(E2E_BRAND_BOOK_COOKIE)?.value, env, site)) return null;
  if (brandBookMode(env) === 'preview') return null;
  const response = NextResponse.rewrite(new URL(BRAND_NOT_FOUND_PATH, request.nextUrl.origin));
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

/**
 * Whether the proxy's session check must keep this request for super-admins only (#564): a brand page while the brand
 * book is in preview. Auth's `updateSession` then answers the site's 404 to anyone signed out or not a super-admin, as
 * it does for the console's pages, before any page renders.
 */
export function brandBookForSuperadminsOnly(request: NextRequest, env: Env = process.env): boolean {
  return isBrandPath(request.nextUrl.pathname) && brandBookMode(env) === 'preview';
}
