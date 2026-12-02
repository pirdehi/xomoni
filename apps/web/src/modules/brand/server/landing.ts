import 'server-only';
// `GET /auth/landing` (#544): where an email sign-up's confirmation and a Google sign-in go once signed in. It decides
// on the server where the person lands, then sends them there: with the brand book on, a new account is recorded as
// signed up and starts its brand book, unless it asked for another page; anyone else, and everyone while the brand book
// is off, goes to the page they asked for or the dashboard, as before. It never fails a landing: whatever it can't read
// or record, the person still lands.
import { type NextRequest, NextResponse } from 'next/server';
import { currentAccountDates, sameSitePath } from '@/modules/auth/server/session';
import type { BrandStore } from '../application/ports';
import { landAfterSignUp } from '../application/use-cases';
import { type AccountDates, DEFAULT_LANDING } from '../domain/landing';
import { brandDeps } from './access';
import { brandBookActive } from './flag';

/** The longest `next` the landing follows; a longer one is no page of the site, and goes to the dashboard. */
export const MAX_NEXT_LENGTH = 2048;

/** What the landing needs from the request; tests replace it. */
export interface LandingDeps {
  /** Whether the brand book is on for this request (`flag.ts`). */
  readonly active: () => Promise<boolean>;
  /** The signed-in account's dates, or null when signed out or still owing a code from an authenticator app. */
  readonly account: () => Promise<AccountDates | null>;
  /** The brand store, as the signed-in person. */
  readonly store: () => Promise<BrandStore>;
  /** The time now, in milliseconds. */
  readonly now: () => number;
}

/** The request's own: the switch, auth's account dates, the store on the person's session, and the clock. */
export const landingDeps: LandingDeps = {
  active: brandBookActive,
  account: currentAccountDates,
  store: brandDeps.store,
  /** The server's clock. */
  now: () => Date.now(),
};

/**
 * Where a sign-up lands, from the untrusted `next` of the landing's address: a same-site path, `/dashboard` for anything
 * else (an absolute or protocol-relative URL, a backslash trick, more than {@link MAX_NEXT_LENGTH} characters, nothing).
 * Nothing is read while the brand book is off or for a person not signed in; they go to `next`, whose own page checks
 * the session.
 */
export async function landingTarget(rawNext: string | null, deps: LandingDeps = landingDeps): Promise<string> {
  const next = rawNext && rawNext.length > MAX_NEXT_LENGTH ? DEFAULT_LANDING : sameSitePath(rawNext, DEFAULT_LANDING);
  try {
    if (!(await deps.active())) return next;
    const account = await deps.account();
    if (!account) return next;
    const landing = await landAfterSignUp(await deps.store(), account, next, deps.now());
    if (landing.failure) console.error('brand: landing', landing.failure.problem, landing.failure.detail);
    return landing.to;
  } catch (error) {
    console.error('brand: landing', 'failed', error instanceof Error ? error.message : String(error));
    return next;
  }
}

/** `GET /auth/landing?next=…`: a 303 to where the person lands, never cached. */
export async function handleLanding(request: NextRequest, deps: LandingDeps = landingDeps): Promise<NextResponse> {
  const to = await landingTarget(request.nextUrl.searchParams.get('next'), deps);
  const response = NextResponse.redirect(new URL(to, request.nextUrl.origin), 303);
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}
