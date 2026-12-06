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

// Only signed-in and auth pages need the session; marketing pages stay static.
export const config = {
  matcher: [
    '/dashboard/:path*',
    '/account/:path*',
    '/product/:path*',
    '/brand/:path*',
    '/reset-password',
    '/login',
    '/login/two-factor',
    '/signup',
    '/forgot-password',
  ],
};
