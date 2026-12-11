import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { SIGNED_IN_COOKIE } from '@/shared/config/theme';
import { crossSiteRefused, isSameOriginRequest } from '@/shared/http/same-origin';
import { completeOAuthSignIn, signOut } from '../application/use-cases';
import { AUTH_ERROR_MESSAGES } from '../domain/auth-error';
import { ROUTES, safeNextPath } from '../domain/routes';
import { authDeps } from './deps';

/** `GET /auth/callback`: the identity provider returns here with a one-time code. */
export async function handleOAuthCallback(request: NextRequest): Promise<NextResponse> {
  const { searchParams, origin } = request.nextUrl;
  const result = await completeOAuthSignIn(await authDeps(), {
    code: searchParams.get('code'),
    next: searchParams.get('next'),
    error: searchParams.get('error_description'),
  });
  if (result.ok) return NextResponse.redirect(new URL(result.next, origin));

  console.warn('oauth callback failed', result.detail);
  const target = new URL(ROUTES.signIn, origin);
  target.searchParams.set('error', AUTH_ERROR_MESSAGES[result.code]);
  return NextResponse.redirect(target);
}

/**
 * `POST /auth/signout`: ends the session and returns home, or to a same-site `?next=` path. With
 * `?scope=everywhere` it ends every session of the account (#83). POST only, so links can't sign people out,
 * and only from the site's own pages (#147): a form on another site gets 403 and the session stays. It also removes
 * the theme's signed-in marker (#640, ADR-0065), so the page it lands on is light from its first paint.
 */
export async function handleSignOut(request: NextRequest): Promise<Response> {
  if (!isSameOriginRequest(request, request.nextUrl.origin)) return crossSiteRefused();
  const everywhere = request.nextUrl.searchParams.get('scope') === 'everywhere';
  await signOut(await authDeps(), { everywhere });
  // `?next=` lets "Sign in again" end on the sign-in page; only same-site paths are followed.
  const next = safeNextPath(request.nextUrl.searchParams.get('next'), ROUTES.home);
  const response = NextResponse.redirect(new URL(next, request.url), 303);
  // Removed by an expiry in the past, not `Max-Age=0`: Next.js re-parses this response's cookies when it adds the ones
  // Supabase's sign-out changed, and its parser drops a zero `Max-Age`, which would leave an empty marker for the session.
  response.cookies.set(SIGNED_IN_COOKIE, '', { path: '/', expires: new Date(0), sameSite: 'lax' });
  return response;
}
