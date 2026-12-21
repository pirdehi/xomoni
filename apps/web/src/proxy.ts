import type { NextRequest } from 'next/server';
import { updateSession } from '@/modules/auth/server/proxy';
import { brandBookForSuperadminsOnly, brandBookGate } from '@/modules/brand/server/flag';

/**
 * Next.js proxy (formerly middleware): keeps the session fresh on the signed-in parts of the site. The brand book's
 * pages answer the site's 404 first while its switch is off, whoever asks (#541), and, in preview, to anyone but a
 * signed-in super-admin (#564).
 */
export function proxy(request: NextRequest) {
  return brandBookGate(request) ?? updateSession(request, { superadminsOnly: brandBookForSuperadminsOnly(request) });
}

// Only signed-in and auth pages need the session; marketing pages stay static. The brand book's pages are at the site's
// top level since #765, each root listed here (Next.js reads the matcher as literals): `modules/brand`'s
// `BRAND_PAGE_ROOTS`, which `proxy.test.ts` checks against this list. Their old `/brand/…` addresses redirect before
// the proxy runs (`next.config.ts`).
export const config = {
  matcher: [
    '/dashboard/:path*',
    '/account/:path*',
    '/product/:path*',
    '/journey/:path*',
    '/start/:path*',
    '/tests/:path*',
    '/interview/:path*',
    '/analyses/:path*',
    '/book/:path*',
    '/raters/:path*',
    '/coach/:path*',
    '/calendar/:path*',
    '/content/:path*',
    '/cloud/:path*',
    '/channels/:path*',
    '/reset-password',
    '/login',
    '/login/two-factor',
    '/signup',
    '/forgot-password',
  ],
};
