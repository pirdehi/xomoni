import type { NextRequest } from 'next/server';
import { handleLanding } from '@/modules/brand/server/landing';

/**
 * Where an email sign-up's confirmation and a Google sign-in go once signed in (#544): the server decides where the
 * person lands. With the brand book on, a new account starts it; everyone else goes where they were going.
 */
export function GET(request: NextRequest) {
  return handleLanding(request);
}
