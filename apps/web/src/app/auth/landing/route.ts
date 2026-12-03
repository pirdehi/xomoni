import type { NextRequest } from 'next/server';
import { handleLanding } from '@/modules/brand/server/landing';

/**
 * Where an email sign-up's confirmation, a Google sign-in and a sign-in that asked for no page go once signed in (#544,
 * #565): the server decides where the person lands. With the brand book on, home is the brand roadmap, and a new
 * account is recorded as signed up; a page the person asked for wins. While it is off, everyone goes where they were
 * going.
 */
export function GET(request: NextRequest) {
  return handleLanding(request);
}
