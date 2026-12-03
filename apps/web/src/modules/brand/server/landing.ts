import 'server-only';
// `GET /auth/landing` (#544, #565): where an email sign-up's confirmation, a Google sign-in and a password sign-in that
// asked for no page go once signed in. It decides on the server where the person lands, then sends them there: with the
// brand book on, home, the brand roadmap, for every account, unless it asked for another page, and a new account is
// recorded as signed up (never from a password sign-in, marked `?from=sign-in`, which only lands home); while the brand
// book is off, the page they asked for or the dashboard, as before. It never fails a landing: whatever it can't read or
// record, the person still lands.
import { type NextRequest, NextResponse } from 'next/server';
import { LANDING_FROM_SIGN_IN, currentAccountDates, sameSitePath } from '@/modules/auth/server/session';
import type { BrandStore } from '../application/ports';
import { landAfterSignIn } from '../application/use-cases';
import { type AccountDates, DEFAULT_LANDING, landingFor } from '../domain/landing';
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
 * Where a sign-in lands, from the untrusted `next` of the landing's address: a same-site path, `/dashboard` (no page
 * asked for) for anything else (an absolute or protocol-relative URL, a backslash trick, more than
 * {@link MAX_NEXT_LENGTH} characters, nothing). With the brand book on, no page asked for means home, the brand roadmap
 * (#565), also when the session or the profile can't be read; a person not signed in goes on to `next`, whose own page
 * checks the session. `signUp` false (a password sign-in, or the code after it) lands home with nothing read or
 * recorded. Nothing is read while the brand book is off: `next`, as before.
 */
export async function landingTarget(
  rawNext: string | null,
  deps: LandingDeps = landingDeps,
  signUp = true,
): Promise<string> {
  const next = rawNext && rawNext.length > MAX_NEXT_LENGTH ? DEFAULT_LANDING : sameSitePath(rawNext, DEFAULT_LANDING);
  let home = next;
  try {
    if (!(await deps.active())) return next;
    home = landingFor(next);
    if (!signUp) return home;
    const account = await deps.account();
    if (!account) return next;
    const landing = await landAfterSignIn(await deps.store(), account, next, deps.now());
    if (landing.failure) console.error('brand: landing', landing.failure.problem, landing.failure.detail);
    return landing.to;
  } catch (error) {
    console.error('brand: landing', 'failed', error instanceof Error ? error.message : String(error));
    return home;
  }
}

/**
 * `GET /auth/landing?next=…`: a 303 to where the person lands, never cached. `from=sign-in` marks a sign-in that is no
 * sign-up (auth's `LANDING_FROM_SIGN_IN`): home, with nothing recorded. Anyone can add or drop the mark, and it only
 * decides whether their own sign-up is recorded.
 */
export async function handleLanding(request: NextRequest, deps: LandingDeps = landingDeps): Promise<NextResponse> {
  const { searchParams } = request.nextUrl;
  const to = await landingTarget(searchParams.get('next'), deps, searchParams.get('from') !== LANDING_FROM_SIGN_IN);
  const response = NextResponse.redirect(new URL(to, request.nextUrl.origin), 303);
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}
